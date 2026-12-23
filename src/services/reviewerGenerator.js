/**
 * Reviewer generation service.
 *
 * generateReviewer() runs the deterministic local extractor first (instant, and
 * the safety net), then — when an LLM is configured — asks the model for:
 *   1. the study guide, flashcards, mixed quiz and cloze items (one call), and
 *   2. ≥ 10 questions PER TOPIC (one call per topic, a few in parallel).
 * Every AI item is validated against the schemas below and passed through the
 * content filter (no course title / code / admin questions). Anything missing
 * or invalid is back-filled from the local result, so the returned reviewer
 * always has the same normalised shape and every topic has ≥ 10 questions
 * whenever the material allows.
 */
import { chatComplete, getLlmConfig, isLlmConfigured, parseJsonFromModel } from './llmClient.js';
import { extractLocally, buildQuestionsFromExcerpt, TOPIC_QUESTION_TARGET } from './localExtractor.js';
import { detectCourseMeta, isAdminQuestion, isAdminCloze, isAdminText, isCourseTitle, containsCourseCode } from './contentFilter.js';
import { questionKey } from './questionBuilder.js';
import { uid, truncate } from './textUtils.js';
import { attachSourceReferences } from './sourceReferences.js';

export const MIN_TOPIC_QUESTIONS = 10;

/* ------------------------------------------------------------------------ */
/* Schemas (sent to the model and documenting the in-app shapes)            */
/* ------------------------------------------------------------------------ */

const QUESTION_SCHEMA = {
  type: 'object',
  required: ['question', 'options', 'answerIndex', 'explanation', 'difficulty'],
  properties: {
    question: { type: 'string', description: 'Concise stem, ideally ≤ 25 words.' },
    options: {
      type: 'array',
      items: { type: 'string' },
      minItems: 2,
      maxItems: 4,
      description: 'Four short, plausible options (or ["True","False"] for true/false). Similar length; no "all of the above".',
    },
    answerIndex: { type: 'integer', minimum: 0, maximum: 3 },
    explanation: { type: 'string', description: 'Why the answer is right, 1–2 sentences.' },
    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
    type: {
      type: 'string',
      description: 'recall | concept | application | analysis | compare | cause-effect | spot-the-error | true-false',
    },
  },
};

/** Whole-reviewer schema (also documents the stored shape; `topics` are filled by per-topic calls). */
export const REVIEWER_SCHEMA = {
  type: 'object',
  required: ['title', 'studyGuide', 'flashcards', 'quiz', 'cloze'],
  properties: {
    title: { type: 'string', description: 'Short, specific title for the study set (≤ 8 words).' },
    studyGuide: {
      type: 'object',
      required: ['summary', 'takeaways', 'glossary'],
      properties: {
        summary: { type: 'string', description: '3–5 sentence executive summary of the SUBJECT MATTER.' },
        takeaways: { type: 'array', items: { type: 'string' }, description: '5–8 key takeaways, one idea each.' },
        sections: {
          type: 'array',
          items: { type: 'object', properties: { heading: { type: 'string' }, points: { type: 'array', items: { type: 'string' } } } },
          description: 'Structured outline following the source’s own topics (2–4 points each).',
        },
        glossary: {
          type: 'array',
          items: { type: 'object', properties: { term: { type: 'string' }, definition: { type: 'string' } } },
          description: '8–20 important concepts with concise definitions taken from the source.',
        },
        keyTerms: { type: 'array', items: { type: 'string' } },
      },
    },
    flashcards: {
      type: 'array',
      items: {
        type: 'object',
        required: ['front', 'back'],
        properties: { front: { type: 'string' }, back: { type: 'string', description: '1–3 sentences.' }, tag: { type: 'string' } },
      },
    },
    quiz: { type: 'array', items: QUESTION_SCHEMA, description: 'Mixed-difficulty questions spanning all topics.' },
    cloze: {
      type: 'array',
      items: {
        type: 'object',
        required: ['sentence', 'answer'],
        properties: {
          sentence: { type: 'string', description: 'A fact from the source with the key word replaced by _____.' },
          answer: { type: 'string', description: 'The exact missing word or short phrase (1–3 words).' },
          hint: { type: 'string' },
        },
      },
    },
  },
};

/** Per-topic call: { questions: [...] } with at least MIN_TOPIC_QUESTIONS items. */
export const TOPIC_QUESTIONS_SCHEMA = {
  type: 'object',
  required: ['questions'],
  properties: { questions: { type: 'array', items: QUESTION_SCHEMA, minItems: MIN_TOPIC_QUESTIONS } },
};

export const DEFAULT_COUNTS = { flashcards: 20, quiz: 10, cloze: 10 };

/* ------------------------------------------------------------------------ */
/* Prompts                                                                  */
/* ------------------------------------------------------------------------ */

const QUESTION_RULES = `QUESTION QUALITY RULES (follow strictly):
- Make questions from the SUBJECT CONTENT only. Ignore learning objectives / outcomes (e.g. "By the end of this lesson, students should be able to…", "Explain how…", "Describe…") — do not turn them into questions or topics; ask about the facts themselves instead. Every question must be a complete, self-contained, sensible sentence (never a cut-off phrase). NEVER ask about the course title, course code, course name, instructor, institution, semester, schedule, syllabus, grading, prerequisites, agenda/objectives slides, references, or the document itself. Ignore any such text completely.
- Be concise: stems ≤ 25 words, options ≤ 12 words each, explanations 1–2 sentences.
- Mix difficulty: about 30% easy (recall), 40% medium (understand / distinguish), 30% hard (apply to a short scenario, analyse cause and effect, compare two ideas, or spot the false statement). Do NOT make every question a simple definition lookup.
- Options must be plausible and similar in length and style; distractors should reflect real misconceptions. Never use "all of the above" or "none of the above". Vary the position of the correct answer.
- Ground every question in the provided material; do not invent facts. Each question must test a different fact or idea.`;

function metaLine(meta) {
  const bits = [...(meta.codes || []).map((c) => `code ${c}`), ...(meta.titles || []).map((t) => `title “${t}”`)];
  return bits.length ? `\nThe following identify the COURSE ITSELF and must NOT appear in any question, option or answer: ${bits.join('; ')}.` : '';
}

function buildReviewerPrompt(text, counts, truncated, meta) {
  return `Create a complete study reviewer from the SOURCE MATERIAL below.

Return ONLY a JSON object (no markdown fences, no commentary) that matches this JSON Schema:
${JSON.stringify(REVIEWER_SCHEMA)}

Requirements:
- Ground every item strictly in the source. Do not invent facts.
- flashcards: about ${counts.flashcards} cards mixing definitions, "why/how" questions and key facts (no course/admin facts).
- quiz: exactly ${counts.quiz} multiple-choice questions spread across all topics, each with a difficulty label.
- cloze: ${counts.cloze} fill-in-the-blank sentences; each "sentence" contains exactly one "_____" and "answer" is the missing 1–3 words.
- Use clear, student-friendly language.${truncated ? '\n- The source was truncated for length; focus on what is provided.' : ''}

${QUESTION_RULES}${metaLine(meta)}

SOURCE MATERIAL:
"""
${text}
"""`;
}

function buildTopicPrompt(topic, count, glossaryHint, meta, existing) {
  return `Write ${count} multiple-choice practice questions for ONE study topic: “${topic.title}”.

Return ONLY a JSON object matching this JSON Schema (no fences, no commentary):
${JSON.stringify(TOPIC_QUESTIONS_SCHEMA)}

Requirements:
- At least ${Math.max(count, MIN_TOPIC_QUESTIONS)} questions, every one drawn from the TOPIC MATERIAL below; check the material thoroughly so the questions cover all of its important ideas.
- Include a spread of types: recall, concept, application (short scenario), analysis / cause-and-effect, compare/contrast, and spot-the-error (true/false with options ["True","False"]).

${QUESTION_RULES}${metaLine(meta)}
${existing.length ? `\nDo NOT repeat these existing questions:\n${existing.slice(0, 40).map((q) => `- ${q}`).join('\n')}\n` : ''}
${glossaryHint ? `KEY TERMS FROM THE WHOLE DOCUMENT (for context only):\n${glossaryHint}\n` : ''}
TOPIC MATERIAL:
"""
${topic.excerpt}
"""`;
}

/* ------------------------------------------------------------------------ */
/* Validation / normalisation                                               */
/* ------------------------------------------------------------------------ */

const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const DIFFICULTIES = ['easy', 'medium', 'hard'];
const normalizeSourceRef = (ref) =>
  ref && typeof ref === 'object' && typeof ref.quote === 'string' && ref.quote.trim()
    ? { sourceName: str(ref.sourceName) || 'Source', location: str(ref.location), quote: ref.quote.trim() }
    : undefined;

function normalizeGuide(guide = {}) {
  const glossary = Array.isArray(guide.glossary)
    ? guide.glossary
        .map((g) => ({ term: str(g?.term), definition: str(g?.definition), sourceRef: normalizeSourceRef(g?.sourceRef) }))
        .filter((g) => g.term && g.definition)
    : [];
  return {
    summary: str(guide.summary),
    summarySource: normalizeSourceRef(guide.summarySource),
    takeaways: Array.isArray(guide.takeaways) ? guide.takeaways.map(str).filter(Boolean) : [],
    sections: Array.isArray(guide.sections)
      ? guide.sections
          .map((s) => ({ heading: str(s?.heading), points: Array.isArray(s?.points) ? s.points.map(str).filter(Boolean) : [] }))
          .filter((s) => s.heading && s.points.length)
      : [],
    glossary,
    keyTerms: Array.isArray(guide.keyTerms) ? guide.keyTerms.map(str).filter(Boolean) : [],
  };
}

function normalizeFlashcards(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => ({ id: str(c?.id) || uid('card'), front: str(c?.front), back: str(c?.back), tag: str(c?.tag), sourceRef: normalizeSourceRef(c?.sourceRef) }))
    .filter((c) => c.front && c.back);
}

/** Validate one question; returns null when unusable. */
function normalizeQuestion(q) {
  const options = Array.isArray(q?.options) ? q.options.map(str).filter(Boolean) : [];
  let answerIndex = Number(q?.answerIndex);
  if (!Number.isInteger(answerIndex) && typeof q?.answer === 'string') answerIndex = options.indexOf(q.answer.trim());
  const difficulty = DIFFICULTIES.includes(str(q?.difficulty).toLowerCase()) ? str(q.difficulty).toLowerCase() : 'medium';
  const out = {
    id: str(q?.id) || uid('q'),
    question: str(q?.question),
    options,
    answerIndex,
    explanation: str(q?.explanation),
    difficulty,
    type: str(q?.type) || 'concept',
    sourceRef: normalizeSourceRef(q?.sourceRef),
  };
  const uniqueOptions = new Set(options.map((o) => o.toLowerCase())).size === options.length;
  const ok =
    out.question &&
    options.length >= 2 &&
    options.length <= 6 &&
    uniqueOptions &&
    Number.isInteger(answerIndex) &&
    answerIndex >= 0 &&
    answerIndex < options.length;
  return ok ? out : null;
}

function normalizeQuiz(list) {
  return (Array.isArray(list) ? list : []).map(normalizeQuestion).filter(Boolean);
}

function normalizeCloze(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => {
      let sentence = str(c?.sentence);
      const answer = str(c?.answer);
      sentence = sentence.replace(/_{2,}/g, '_____');
      if (!sentence.includes('_____') && answer) {
        const re = new RegExp(answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        sentence = sentence.replace(re, '_____');
      }
      return {
        id: str(c?.id) || uid('cz'),
        sentence,
        answer,
        hint: str(c?.hint) || (answer ? `${answer.length} letters, starts with “${answer[0].toUpperCase()}”` : ''),
        sourceRef: normalizeSourceRef(c?.sourceRef),
      };
    })
    .filter((c) => c.answer && c.sentence.includes('_____'));
}

function normalizeTopics(list) {
  return (Array.isArray(list) ? list : [])
    .map((t) => ({
      id: str(t?.id) || uid('topic'),
      title: truncate(str(t?.title) || 'Topic', 80),
      excerpt: str(t?.excerpt).slice(0, 8000),
      questions: normalizeQuiz(t?.questions),
      sourceRef: normalizeSourceRef(t?.sourceRef),
    }))
    .filter((t) => t.title);
}

/** Normalise any raw reviewer object (from AI, local extractor or import). */
export function normalizeReviewer(raw = {}, fallbackTitle = 'Study set') {
  return {
    title: truncate(str(raw.title) || fallbackTitle, 80),
    studyGuide: normalizeGuide(raw.studyGuide),
    flashcards: normalizeFlashcards(raw.flashcards),
    quiz: normalizeQuiz(raw.quiz),
    cloze: normalizeCloze(raw.cloze),
    topics: normalizeTopics(raw.topics),
  };
}

/** Drop anything about the course itself from an AI reviewer. */
function applyContentFilter(reviewer, meta) {
  const guide = reviewer.studyGuide;
  const cleanText = (t) => !isAdminText(t, meta);
  return {
    ...reviewer,
    studyGuide: {
      ...guide,
      takeaways: guide.takeaways.filter(cleanText),
      sections: guide.sections.filter((s) => !isCourseTitle(s.heading, meta) && !containsCourseCode(s.heading, meta)),
      glossary: guide.glossary.filter((g) => !isCourseTitle(g.term, meta) && !containsCourseCode(`${g.term} ${g.definition}`, meta) && cleanText(g.definition)),
      keyTerms: guide.keyTerms.filter((t) => !isCourseTitle(t, meta) && !containsCourseCode(t, meta)),
    },
    flashcards: reviewer.flashcards.filter((c) => cleanText(c.front) && cleanText(c.back) && !isCourseTitle(c.front, meta)),
    quiz: reviewer.quiz.filter((q) => !isAdminQuestion(q, meta)),
    cloze: reviewer.cloze.filter((c) => !isAdminCloze(c, meta)),
  };
}

/** Merge question lists, de-duplicating by normalised stem. */
function mergeQuestions(primary, extra, limit = Infinity) {
  const seen = new Set();
  const out = [];
  [...primary, ...extra].forEach((q) => {
    const key = questionKey(q);
    if (seen.has(key) || out.length >= limit) return;
    seen.add(key);
    out.push(q);
  });
  return out;
}

/** Fill any thin/missing AI sections from the local result. */
function mergeWithLocal(ai, local) {
  const merged = { ...ai, studyGuide: { ...ai.studyGuide } };
  const filled = [];
  if (!merged.studyGuide.summary) {
    merged.studyGuide.summary = local.studyGuide.summary;
    filled.push('summary');
  }
  if (merged.studyGuide.takeaways.length < 3) {
    merged.studyGuide.takeaways = local.studyGuide.takeaways;
    filled.push('takeaways');
  }
  if (!merged.studyGuide.sections.length) merged.studyGuide.sections = local.studyGuide.sections;
  if (merged.studyGuide.glossary.length < 3 && local.studyGuide.glossary.length) {
    merged.studyGuide.glossary = local.studyGuide.glossary;
    filled.push('glossary');
  }
  if (!merged.studyGuide.keyTerms.length) merged.studyGuide.keyTerms = local.studyGuide.keyTerms;
  ['flashcards', 'quiz', 'cloze'].forEach((k) => {
    if (merged[k].length < 3 && local[k].length) {
      merged[k] = local[k];
      filled.push(k);
    }
  });
  return { merged, filled };
}

/* ------------------------------------------------------------------------ */
/* Per-topic question generation                                            */
/* ------------------------------------------------------------------------ */

/** Run async tasks with limited concurrency. */
async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await worker(items[i], i);
      }
    }),
  );
  return results;
}

/**
 * Ask the AI for questions for one topic (≥ count). Throws on transport/parse errors.
 */
async function aiTopicQuestions({ topic, count, glossary, meta, existing, signal }) {
  const hint = glossary.slice(0, 25).map((g) => `- ${g.term}`).join('\n');
  const output = await chatComplete({
    system:
      'You are an expert teacher and exam writer. You write precise, concise, varied exam questions grounded in the supplied material and reply with strict JSON only.',
    messages: [{ role: 'user', content: buildTopicPrompt(topic, count, hint, meta, existing) }],
    maxTokens: 4500,
    temperature: 0.3,
    json: true,
    signal,
  });
  const parsed = parseJsonFromModel(output);
  return normalizeQuiz(parsed.questions).filter((q) => !isAdminQuestion(q, meta));
}

/**
 * Generate (more) questions for a single topic of an existing set.
 * AI first when configured; the local builder tops up so at least `count`
 * NEW questions are returned whenever the material allows.
 * @returns {Promise<{questions:object[], engine:'ai'|'local'|'hybrid', notice?:string}>}
 */
export async function generateTopicQuestions(set, topic, { count = MIN_TOPIC_QUESTIONS, signal } = {}) {
  const meta = set.source?.courseMeta || detectCourseMeta({ text: set.source?.text || '', filename: set.source?.name });
  const existing = topic.questions.map((q) => q.question);
  const existingKeys = new Set(topic.questions.map(questionKey));
  const guide = set.reviewer.studyGuide;
  const localRaw = buildQuestionsFromExcerpt({
    excerpt: topic.excerpt,
    allGlossary: guide.glossary,
    keyTerms: guide.keyTerms,
    meta,
    count: count + 6,
    seed: topic.questions.length + 1,
    exclude: [...existingKeys],
  });
  const local = normalizeQuiz(localRaw);

  const config = getLlmConfig();
  let ai = [];
  let notice;
  if (isLlmConfigured(config)) {
    try {
      ai = await aiTopicQuestions({ topic, count, glossary: guide.glossary, meta, existing, signal });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      notice = `${err.message} Used the local question builder instead.`;
    }
  }
  const fresh = mergeQuestions(ai, local).filter((q) => !existingKeys.has(questionKey(q)));
  const questions = fresh.slice(0, Math.max(count, ai.length));
  const engine = ai.length && ai.length >= count ? 'ai' : ai.length ? 'hybrid' : 'local';
  return { questions, engine, notice };
}

/* ------------------------------------------------------------------------ */
/* Public API                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Generate a reviewer for the given source text.
 * @param {string} text
 * @param {{counts?:object, preferAi?:boolean, signal?:AbortSignal, onStatus?:(msg:string)=>void, source?:{name?:string, meta?:object}}} [opts]
 * @returns {Promise<{reviewer:object, courseMeta:object, meta:{engine:'ai'|'local'|'hybrid', model?:string, notice?:string}}>}
 */
export async function generateReviewer(text, { counts = DEFAULT_COUNTS, preferAi = true, signal, onStatus, source = {} } = {}) {
  onStatus?.('Analyzing structure and key terms…');
  await new Promise((resolve) => setTimeout(resolve, 30)); // let the UI paint the loading state

  const courseMeta = detectCourseMeta({ text, filename: source.name, hints: source.meta });
  const localRaw = extractLocally(text, {
    maxCards: counts.flashcards,
    maxQuiz: counts.quiz,
    maxCloze: counts.cloze,
    meta: courseMeta,
  });
  const local = normalizeReviewer(localRaw);
  const withReferences = (reviewer) => attachSourceReferences(reviewer, { text, name: source.name, references: source.references });

  const config = getLlmConfig();
  if (!preferAi || !isLlmConfigured(config)) {
    return { reviewer: withReferences(local), courseMeta, meta: { engine: 'local' } };
  }

  try {
    onStatus?.(`Generating study guide with ${config.model}…`);
    const truncated = text.length > config.maxChars;
    const body = truncated ? text.slice(0, config.maxChars) : text;
    const output = await chatComplete({
      system:
        'You are an expert teacher and exam writer. You turn study material into accurate, well-structured review content and reply with strict JSON only.',
      messages: [{ role: 'user', content: buildReviewerPrompt(body, counts, truncated, courseMeta) }],
      maxTokens: 8000,
      temperature: 0.2,
      json: true,
      signal,
    });
    const aiRaw = normalizeReviewer(parseJsonFromModel(output), local.title);
    const ai = applyContentFilter(aiRaw, courseMeta);
    const { merged, filled } = mergeWithLocal(ai, local);

    // Per-topic question banks (≥ 10 each), a few topics in parallel.
    let done = 0;
    const topics = await pool(local.topics, 3, async (topic) => {
      let aiQuestions = [];
      try {
        aiQuestions = await aiTopicQuestions({
          topic,
          count: TOPIC_QUESTION_TARGET,
          glossary: merged.studyGuide.glossary,
          meta: courseMeta,
          existing: [],
          signal,
        });
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        filled.push(`questions for “${truncate(topic.title, 30)}”`);
      }
      done += 1;
      onStatus?.(`Writing topic questions (${done}/${local.topics.length})…`);
      // AI questions first; local ones top the bank up to the target.
      const questions = mergeQuestions(aiQuestions, topic.questions, Math.max(TOPIC_QUESTION_TARGET, aiQuestions.length));
      return { ...topic, questions };
    });
    merged.topics = topics;
    // The mixed quiz falls back to topic questions if the AI quiz was thin.
    if (merged.quiz.length < Math.min(counts.quiz, 5)) merged.quiz = mergeQuestions(merged.quiz, topics.flatMap((t) => t.questions), counts.quiz);

    return {
      reviewer: withReferences(merged),
      courseMeta,
      meta: {
        engine: filled.length ? 'hybrid' : 'ai',
        model: config.model,
        notice: filled.length ? `Some parts (${[...new Set(filled)].slice(0, 4).join(', ')}) were filled by the local extractor.` : undefined,
      },
    };
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    return {
      reviewer: withReferences(local),
      courseMeta,
      meta: { engine: 'local', notice: `${err.message} Used the local extractor instead.` },
    };
  }
}

/**
 * Build topics for an older saved set that has none (created before topic
 * practice existed). Local builder only — no network.
 */
export function buildTopicsForSet(set) {
  if (!set.source?.text) return [];
  const meta = set.source.courseMeta || detectCourseMeta({ text: set.source.text, filename: set.source.name });
  const raw = extractLocally(set.source.text, { meta });
  return normalizeReviewer(raw).topics;
}
