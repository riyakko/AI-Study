/**
 * Reviewer generation service.
 *
 * generateReviewer() tries the configured LLM first and validates its JSON
 * against REVIEWER_SCHEMA. Any section the model omits or gets wrong is
 * back-filled by the deterministic local extractor; if the AI call fails
 * entirely (no key, network, bad JSON), the local extractor produces the whole
 * reviewer. The returned object always has the same normalised shape.
 */
import { chatComplete, getLlmConfig, isLlmConfigured, parseJsonFromModel } from './llmClient.js';
import { extractLocally } from './localExtractor.js';
import { uid, truncate } from './textUtils.js';

/**
 * JSON schema the model is asked to follow. Also documents the in-app shape
 * (after normalisation each flashcard/quiz/cloze item gets an `id`).
 */
export const REVIEWER_SCHEMA = {
  type: 'object',
  required: ['title', 'studyGuide', 'flashcards', 'quiz', 'cloze'],
  properties: {
    title: { type: 'string', description: 'Short, specific title for the study set (≤ 8 words).' },
    studyGuide: {
      type: 'object',
      required: ['summary', 'takeaways', 'glossary'],
      properties: {
        summary: { type: 'string', description: '3–5 sentence executive summary.' },
        takeaways: { type: 'array', items: { type: 'string' }, description: '5–8 key takeaways, one idea each.' },
        sections: {
          type: 'array',
          items: {
            type: 'object',
            properties: { heading: { type: 'string' }, points: { type: 'array', items: { type: 'string' } } },
          },
          description: 'Structured outline following the source’s own topics (2–4 points each).',
        },
        glossary: {
          type: 'array',
          items: { type: 'object', properties: { term: { type: 'string' }, definition: { type: 'string' } } },
          description: '8–20 important terms with concise definitions taken from the source.',
        },
        keyTerms: { type: 'array', items: { type: 'string' } },
      },
    },
    flashcards: {
      type: 'array',
      items: {
        type: 'object',
        required: ['front', 'back'],
        properties: {
          front: { type: 'string', description: 'Question or term.' },
          back: { type: 'string', description: 'Answer, 1–3 sentences.' },
          tag: { type: 'string', description: 'Topic label.' },
        },
      },
    },
    quiz: {
      type: 'array',
      items: {
        type: 'object',
        required: ['question', 'options', 'answerIndex', 'explanation'],
        properties: {
          question: { type: 'string' },
          options: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
          answerIndex: { type: 'integer', minimum: 0, maximum: 3 },
          explanation: { type: 'string', description: 'Why the answer is correct (1–2 sentences).' },
        },
      },
    },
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

export const DEFAULT_COUNTS = { flashcards: 20, quiz: 10, cloze: 10 };

function buildPrompt(text, counts, truncated) {
  return `Create a complete study reviewer from the SOURCE MATERIAL below.

Return ONLY a JSON object (no markdown fences, no commentary) that matches this JSON Schema:
${JSON.stringify(REVIEWER_SCHEMA)}

Requirements:
- Ground every item strictly in the source. Do not invent facts.
- flashcards: about ${counts.flashcards} cards mixing definitions, "why/how" questions and key facts.
- quiz: exactly ${counts.quiz} multiple-choice questions, each with 4 plausible options of similar length, one correct "answerIndex" (0-based), and a brief explanation.
- cloze: ${counts.cloze} fill-in-the-blank sentences; each "sentence" contains exactly one "_____" and "answer" is the missing 1–3 words.
- Vary the position of the correct answer across quiz questions.
- Use clear, student-friendly language.${truncated ? '\n- The source was truncated for length; focus on what is provided.' : ''}

SOURCE MATERIAL:
"""
${text}
"""`;
}

/* ------------------------------------------------------------------------ */
/* Validation / normalisation                                               */
/* ------------------------------------------------------------------------ */

const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

function normalizeGuide(guide = {}) {
  const glossary = Array.isArray(guide.glossary)
    ? guide.glossary
        .map((g) => ({ term: str(g?.term), definition: str(g?.definition) }))
        .filter((g) => g.term && g.definition)
    : [];
  return {
    summary: str(guide.summary),
    takeaways: Array.isArray(guide.takeaways) ? guide.takeaways.map(str).filter(Boolean) : [],
    sections: Array.isArray(guide.sections)
      ? guide.sections
          .map((s) => ({
            heading: str(s?.heading),
            points: Array.isArray(s?.points) ? s.points.map(str).filter(Boolean) : [],
          }))
          .filter((s) => s.heading && s.points.length)
      : [],
    glossary,
    keyTerms: Array.isArray(guide.keyTerms) ? guide.keyTerms.map(str).filter(Boolean) : [],
  };
}

function normalizeFlashcards(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => ({ id: str(c?.id) || uid('card'), front: str(c?.front), back: str(c?.back), tag: str(c?.tag) }))
    .filter((c) => c.front && c.back);
}

function normalizeQuiz(list) {
  return (Array.isArray(list) ? list : [])
    .map((q) => {
      const options = Array.isArray(q?.options) ? q.options.map(str).filter(Boolean) : [];
      let answerIndex = Number(q?.answerIndex);
      // Some models return the answer text instead of an index.
      if (!Number.isInteger(answerIndex) && typeof q?.answer === 'string') answerIndex = options.indexOf(q.answer.trim());
      return {
        id: str(q?.id) || uid('q'),
        question: str(q?.question),
        options,
        answerIndex,
        explanation: str(q?.explanation),
      };
    })
    .filter(
      (q) =>
        q.question &&
        q.options.length >= 2 &&
        Number.isInteger(q.answerIndex) &&
        q.answerIndex >= 0 &&
        q.answerIndex < q.options.length,
    );
}

function normalizeCloze(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => {
      let sentence = str(c?.sentence);
      const answer = str(c?.answer);
      // Normalise any run of underscores to a single 5-char blank.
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
      };
    })
    .filter((c) => c.answer && c.sentence.includes('_____'));
}

/** Normalise any raw reviewer object (from AI, local extractor or import). */
export function normalizeReviewer(raw = {}, fallbackTitle = 'Study set') {
  return {
    title: truncate(str(raw.title) || fallbackTitle, 80),
    studyGuide: normalizeGuide(raw.studyGuide),
    flashcards: normalizeFlashcards(raw.flashcards),
    quiz: normalizeQuiz(raw.quiz),
    cloze: normalizeCloze(raw.cloze),
  };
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
/* Public API                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Generate a reviewer for the given source text.
 * @param {string} text
 * @param {{counts?:{flashcards:number,quiz:number,cloze:number}, preferAi?:boolean, signal?:AbortSignal, onStatus?:(msg:string)=>void}} [opts]
 * @returns {Promise<{reviewer:object, meta:{engine:'ai'|'local'|'hybrid', model?:string, notice?:string}}>}
 */
export async function generateReviewer(text, { counts = DEFAULT_COUNTS, preferAi = true, signal, onStatus } = {}) {
  onStatus?.('Analyzing structure and key terms…');
  // Yield one frame so the UI can paint the loading state before heavy local work.
  await new Promise((resolve) => setTimeout(resolve, 30));
  // Local extraction is fast and also serves as a safety net for the AI result.
  const localRaw = extractLocally(text, {
    maxCards: counts.flashcards,
    maxQuiz: counts.quiz,
    maxCloze: counts.cloze,
  });
  const local = normalizeReviewer(localRaw);

  const config = getLlmConfig();
  if (!preferAi || !isLlmConfigured(config)) {
    return { reviewer: local, meta: { engine: 'local' } };
  }

  try {
    onStatus?.(`Generating with ${config.model}…`);
    const truncated = text.length > config.maxChars;
    const source = truncated ? text.slice(0, config.maxChars) : text;
    const output = await chatComplete({
      system:
        'You are an expert teacher and exam writer. You turn study material into accurate, well-structured review content and reply with strict JSON only.',
      messages: [{ role: 'user', content: buildPrompt(source, counts, truncated) }],
      maxTokens: 8000,
      temperature: 0.2,
      signal,
    });
    onStatus?.('Validating AI output…');
    const ai = normalizeReviewer(parseJsonFromModel(output), local.title);
    const { merged, filled } = mergeWithLocal(ai, local);
    return {
      reviewer: merged,
      meta: {
        engine: filled.length ? 'hybrid' : 'ai',
        model: config.model,
        notice: filled.length ? `Some sections (${filled.join(', ')}) were filled by the local extractor.` : undefined,
      },
    };
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    return {
      reviewer: local,
      meta: { engine: 'local', notice: `${err.message} Used the local extractor instead.` },
    };
  }
}
