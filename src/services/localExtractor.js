/**
 * Deterministic local reviewer generator.
 *
 * Works fully offline with no API key. Given the same text it always produces
 * the same study guide, flashcards, topics, quiz and cloze items (randomness is
 * seeded from a hash of the text). Pipeline:
 *
 *   parse blocks → CLEAN (drop course title / codes / admin slides & lines)
 *     → keyword index + extractive summary + definition mining
 *     → split into TOPICS → ≥10 mixed-difficulty questions per topic
 *     → mixed quiz, flashcards, cloze recall
 */
import {
  toBlocks,
  blocksToSentences,
  tokenize,
  contentTokens,
  STOPWORDS,
  stem,
  hashString,
  seededRandom,
  termRegex,
  truncate,
  capitalize,
  countWords,
  stripInlineMarkdown,
  uid,
} from './textUtils.js';
import { detectCourseMeta, cleanBlocks, isAdminText, isAdminCloze, isCourseTitle, containsCourseCode, stripCourseCodes } from './contentFilter.js';
import { buildTopicQuestions, selectBalanced, findTermInSentence, blankOut, questionKey } from './questionBuilder.js';
import { buildTopicSegments } from './topicBuilder.js';

export const TOPIC_QUESTION_TARGET = 12; // generated per topic (always ≥ 10 when the material allows)

const LEADING_ARTICLE = /^(the|a|an)\s+/i;
const BAD_TERM_START = /^(it|this|that|these|those|they|there|he|she|we|you|i|which|what|when|where|why|how|here|each|one|some|many|most|all|both|such|another|other|its|their|our|his|her|if|so|but|and|or|then|also|however)\b/i;

/** Frequent but uninformative words that make poor flashcard/quiz answers. */
const GENERIC_WORDS = new Set(
  'time times number numbers way area level form value amount large small high low require requires required produce produces provide provides given based need needs means mean result results case cases point points state states term terms process step steps called show shows change changes exceed exceeds rise rises fall falls cause causes occur occurs increase increases decrease decreases'.split(' '),
);

/* ------------------------------------------------------------------------ */
/* Keyword scoring                                                          */
/* ------------------------------------------------------------------------ */

function buildKeywordIndex(sentences) {
  const freq = new Map();
  const surface = new Map();
  const surfaceCounts = new Map();

  const note = (key, original) => {
    freq.set(key, (freq.get(key) || 0) + 1);
    const sc = surfaceCounts.get(key) || new Map();
    sc.set(original, (sc.get(original) || 0) + 1);
    surfaceCounts.set(key, sc);
  };

  sentences.forEach(({ text }) => {
    const words = text.match(/[A-Za-z0-9][A-Za-z0-9'’-]*[A-Za-z0-9]|[A-Za-z0-9]/g) || [];
    words.forEach((w, i) => {
      const lw = w.toLowerCase();
      const isContent = lw.length > 2 && !STOPWORDS.has(lw) && !/^\d+$/.test(lw);
      if (isContent) note(lw, w);
      const next = words[i + 1];
      if (next && isContent) {
        const ln = next.toLowerCase();
        if (ln.length > 2 && !STOPWORDS.has(ln) && !/^\d+$/.test(ln)) note(`${lw} ${ln}`, `${w} ${next}`);
      }
    });
  });

  surfaceCounts.forEach((map, key) => {
    let best = '';
    let bestCount = -1;
    map.forEach((count, form) => {
      if (count > bestCount || (count === bestCount && form === form.toLowerCase())) {
        best = form;
        bestCount = count;
      }
    });
    surface.set(key, best);
  });

  return { freq, surface };
}

function rankKeyPhrases({ freq, surface }, limit = 20) {
  const scored = [];
  freq.forEach((count, key) => {
    const isBigram = key.includes(' ');
    if (isBigram && count < 2) return;
    const score = isBigram ? count * 2.4 : count * (1 + Math.min(key.length, 12) / 24);
    scored.push({ key, term: surface.get(key), count, score });
  });
  scored.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));

  const picked = [];
  const stems = new Set();
  for (const item of scored) {
    if (picked.length >= limit) break;
    const stemKey = item.key.split(' ').map(stem).join(' ');
    if (stems.has(stemKey)) continue;
    if (item.key.includes(' ') && item.key.split(' ').some((w) => GENERIC_WORDS.has(w))) continue;
    if (!item.key.includes(' ')) {
      if (GENERIC_WORDS.has(item.key) || /(ing|ed)$/.test(item.key)) continue;
      const covered = picked.some((p) => p.key.includes(' ') && p.key.split(' ').includes(item.key) && p.count >= item.count * 0.7);
      if (covered) continue;
    }
    stems.add(stemKey);
    picked.push(item);
  }
  return picked;
}

function scoreSentences(sentences, freq) {
  const maxFreq = Math.max(1, ...freq.values());
  const firstInSection = new Set();
  return sentences.map((s) => {
    const tokens = contentTokens(s.text);
    const wordCount = countWords(s.text);
    let score = tokens.reduce((sum, t) => sum + (freq.get(t) || 0) / maxFreq, 0);
    score /= Math.pow(Math.max(tokens.length, 1), 0.55);
    if (wordCount < 6) score *= 0.4;
    if (wordCount > 45) score *= 0.6;
    if (!firstInSection.has(s.section)) {
      firstInSection.add(s.section);
      score *= 1.25;
    }
    if (/\b(is|are|refers to|means|defined as|because|therefore|results in|causes)\b/i.test(s.text)) score *= 1.1;
    if (/[?]$/.test(s.text)) score *= 0.5;
    return { ...s, score, wordCount };
  });
}

/* ------------------------------------------------------------------------ */
/* Definition mining                                                        */
/* ------------------------------------------------------------------------ */

function cleanTerm(raw = '') {
  let t = stripInlineMarkdown(raw)
    .replace(LEADING_ARTICLE, '')
    .replace(/^["'“”‘’]+|["'“”‘’:,]+$/g, '')
    .trim();
  const open = (t.match(/\(/g) || []).length;
  const close = (t.match(/\)/g) || []).length;
  if (open !== close) t = t.replace(/[()]/g, '').trim();
  return t;
}

function validTerm(term) {
  if (!term || term.length < 2 || term.length > 60) return false;
  const words = term.split(/\s+/);
  if (words.length > 6) return false;
  if (BAD_TERM_START.test(term)) return false;
  if (!/[A-Za-z]/.test(term)) return false;
  if (/[.!?:;]/.test(term.replace(/\.$/, ''))) return false;
  return true;
}

function cleanDefinition(def = '') {
  const d = def.trim().replace(/^[,:;–—-]\s*/, '').replace(/\s+/g, ' ');
  if (!d) return '';
  return capitalize(/[.!?]$/.test(d) ? d : `${d}.`);
}

function extractDefinitions(blocks, sentences, meta) {
  const found = new Map();
  const add = (term, definition, source) => {
    const t = cleanTerm(term);
    const d = cleanDefinition(definition);
    if (!validTerm(t) || countWords(d) < 3) return;
    if (isCourseTitle(t, meta) || containsCourseCode(t, meta) || isAdminText(d, meta)) return;
    const key = t.toLowerCase();
    if (found.has(key)) return;
    found.set(key, { term: t, definition: truncate(d, 260), source });
  };

  // 1) Explicit "Term: definition" / "Term — definition" lines.
  blocks.forEach((b) => {
    if (b.type === 'heading') return;
    const m = b.text.match(/^([^:–—]{2,60}?)\s*(?::|\s[–—-]\s)\s*(.{8,})$/);
    if (m) add(m[1], m[2], b.text);
  });

  // 2) Copular / defining verbs inside sentences.
  const verbPattern =
    /^(.{2,60}?)\s+(is defined as|are defined as|refers to|refer to|is known as|are known as|is called|means|is|are|was|were|describes|represents)\s+(.+)$/i;
  sentences.forEach(({ text }) => {
    const m = text.match(verbPattern);
    if (!m) return;
    const [, rawTerm, verb, rest] = m;
    const term = cleanTerm(rawTerm);
    const verbLower = verb.toLowerCase();
    const isWeakVerb = ['is', 'are', 'was', 'were'].includes(verbLower);
    if (isWeakVerb) {
      const startsWithArticle = /^(a|an|the|one|any)\s/i.test(rest);
      const shortTerm = term.split(/\s+/).length <= 3;
      if (!startsWithArticle && !(shortTerm && countWords(rest) >= 6)) return;
      if (/^\w+\s+(when|if|because|than|for|to|in)\b/i.test(rest)) return;
      if (/^(important|essential|necessary|useful|crucial|key|common|often|usually|also|not|very|more|less)\b/i.test(rest)) return;
    }
    add(term, verbLower === 'means' ? rest.replace(/^that\s+/i, '') : rest, text);
  });

  // 3) Acronyms: "Central Processing Unit (CPU)".
  sentences.forEach(({ text }) => {
    const re = /((?:[A-Z][a-z]+[\s-]){1,5}[A-Z][a-z]+)\s+\(([A-Z]{2,8}s?)\)/g;
    let m;
    while ((m = re.exec(text))) {
      const [, expansion, acronym] = m;
      const initials = expansion.split(/[\s-]+/).map((w) => w[0]).join('');
      const alreadyDefined = [...found.keys()].some((k) => k.includes(`(${acronym.toLowerCase()})`));
      if (!alreadyDefined && initials.toUpperCase().startsWith(acronym.replace(/s$/, '').slice(0, 2))) {
        add(acronym, `Short for ${expansion}.`, text);
      }
    }
  });

  return [...found.values()].map((g) => ({ ...g, term: capitalize(g.term) }));
}

/* ------------------------------------------------------------------------ */
/* Study-guide builders                                                     */
/* ------------------------------------------------------------------------ */

function buildSections(blocks, scoredByText) {
  const sections = [];
  let current = null;
  blocks.forEach((b) => {
    if (b.type === 'heading') {
      current = { heading: b.text, items: [] };
      sections.push(current);
      return;
    }
    if (!current) return;
    current.items.push(b.text);
  });
  return sections
    .filter((s) => s.items.length)
    .slice(0, 12)
    .map((s) => {
      const candidates = s.items
        .flatMap((t) => (t.length > 220 ? t.split(/(?<=[.!?])\s+/) : [t]))
        .map((t) => ({ text: t, score: scoredByText.get(t) ?? 0.1 }));
      const top = [...candidates].sort((a, b) => b.score - a.score).slice(0, 3);
      const ordered = candidates.filter((c) => top.includes(c)).map((c) => truncate(c.text, 220));
      return { heading: s.heading, points: ordered };
    });
}

function buildFlashcards(glossary, rankedSentences, keyTerms, max, meta) {
  const cards = glossary.map((g) => ({ front: g.term, back: g.definition, tag: 'Definition' }));
  const used = new Set(glossary.map((g) => g.source));
  for (const s of rankedSentences) {
    if (cards.length >= max) break;
    if (used.has(s.text) || s.wordCount < 7 || s.wordCount > 40 || isAdminText(s.text, meta)) continue;
    const hit = findTermInSentence(s.text, keyTerms);
    if (!hit) continue;
    used.add(s.text);
    cards.push({
      front: `Complete the idea: ${blankOut(s.text, hit)}`,
      back: `${capitalize(hit.matched)} — ${s.text}`,
      tag: s.section || 'Concept',
    });
  }
  return cards.slice(0, max);
}

function buildCloze(rankedSentences, terms, max, meta) {
  const items = [];
  const usedAnswers = new Set();
  for (const s of rankedSentences) {
    if (items.length >= max) break;
    if (s.wordCount < 6 || s.wordCount > 40) continue;
    const hit = findTermInSentence(s.text, terms.filter((t) => !usedAnswers.has(t.toLowerCase())));
    if (!hit) continue;
    const item = {
      sentence: blankOut(s.text, hit),
      answer: hit.matched,
      hint: `${hit.matched.length} letters, starts with “${hit.matched[0].toUpperCase()}”`,
    };
    if (isAdminCloze(item, meta)) continue;
    usedAnswers.add(hit.matched.toLowerCase());
    items.push(item);
  }
  return items;
}

/* ------------------------------------------------------------------------ */
/* Topics                                                                   */
/* ------------------------------------------------------------------------ */

function blocksToExcerpt(blocks, maxChars = 8000) {
  const lines = blocks.map((b) => (b.type === 'heading' ? `## ${b.text}` : b.type === 'bullet' ? `- ${b.text}` : b.text));
  return lines.join('\n').slice(0, maxChars);
}

function topicTermsFor(sentences, glossary, globalTerms) {
  const index = buildKeywordIndex(sentences);
  const local = rankKeyPhrases(index, 16)
    .filter((k) => k.key.includes(' ') || k.count >= 2)
    .map((k) => k.term);
  const text = sentences.map((s) => s.text).join(' ');
  const present = globalTerms.filter((t) => termRegex(t).test(text));
  return [...new Set([...glossary.map((g) => g.term.replace(/\s*\([^)]*\)$/, '')), ...local, ...present])];
}

/**
 * Build the question bank for ONE topic from its excerpt text. Used for the
 * initial generation and for "more questions" requests (different seed +
 * `exclude` keeps new questions distinct).
 * @returns {{question:string,options:string[],answerIndex:number,explanation:string,difficulty:string,type:string}[]}
 */
export function buildQuestionsFromExcerpt({ excerpt, allGlossary = [], keyTerms = [], meta, count = TOPIC_QUESTION_TARGET, seed = 0, exclude = [] }) {
  const { blocks } = cleanBlocks(toBlocks(excerpt), meta || { codes: [], titles: [] });
  const sentences = blocksToSentences(blocks).filter((s) => tokenize(s.text).length >= 3);
  const scored = scoreSentences(sentences, buildKeywordIndex(sentences).freq);
  const glossary = extractDefinitions(blocks, scored, meta);
  const globalTerms = [...new Set([...allGlossary.map((g) => g.term.replace(/\s*\([^)]*\)$/, '')), ...keyTerms])];
  const terms = topicTermsFor(sentences, glossary, globalTerms);
  return buildTopicQuestions({
    sentences,
    glossary,
    allGlossary: [...glossary, ...allGlossary],
    terms,
    poolTerms: globalTerms,
    meta,
    count,
    rng: seededRandom(hashString(`${excerpt.slice(0, 400)}:${seed}`)),
    exclude: new Set(exclude),
  });
}

/* ------------------------------------------------------------------------ */
/* Public API                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Generate a full reviewer from raw text without any network calls.
 * @param {string} text
 * @param {{maxCards?:number,maxQuiz?:number,maxCloze?:number,topicQuestions?:number,filename?:string,hints?:object,meta?:object}} [opts]
 */
export function extractLocally(
  text,
  { maxCards = 24, maxQuiz = 10, maxCloze = 10, topicQuestions = TOPIC_QUESTION_TARGET, filename = '', hints = {}, meta: givenMeta } = {},
) {
  const courseMeta = givenMeta || detectCourseMeta({ text, filename, hints });
  const rawBlocks = toBlocks(text);
  const firstHeading = rawBlocks.find((b) => b.type === 'heading');

  // Remove title slide / course code / admin material BEFORE anything is mined.
  const { blocks } = cleanBlocks(rawBlocks, courseMeta);
  const sentences = blocksToSentences(blocks).filter((s) => tokenize(s.text).length >= 3 && !isAdminText(s.text, courseMeta));
  if (!sentences.length) {
    throw new Error('Not enough readable study content to build a reviewer. Add a few complete sentences (title pages and admin slides are ignored).');
  }

  const rng = seededRandom(hashString(text));
  const index = buildKeywordIndex(sentences);
  const keyPhrases = rankKeyPhrases(index, 24);
  const scored = scoreSentences(sentences, index.freq);
  const ranked = [...scored].sort((a, b) => b.score - a.score || a.index - b.index);
  const scoredByText = new Map(scored.map((s) => [s.text, s.score]));

  const glossary = extractDefinitions(blocks, scored, courseMeta).slice(0, 40);

  // Summary: top sentences (non-bullet preferred) in original reading order.
  const summaryCount = Math.min(5, Math.max(2, Math.round(sentences.length / 12)));
  const summaryPicks = ranked.filter((s) => !s.isBullet && s.wordCount >= 8 && s.wordCount <= 45).slice(0, summaryCount);
  const summarySource = summaryPicks.length ? summaryPicks : ranked.slice(0, summaryCount);
  const summary = [...summarySource].sort((a, b) => a.index - b.index).map((s) => s.text).join(' ');
  const summarySet = new Set(summarySource.map((s) => s.text));
  const takeaways = ranked
    .filter((s) => !summarySet.has(s.text) && s.wordCount >= 6)
    .slice(0, 7)
    .sort((a, b) => a.index - b.index)
    .map((s) => truncate(s.text, 220));

  // Answer pool: glossary terms (sans "(ABBR)"), key bigrams and frequent unigrams.
  const glossaryTerms = glossary.map((g) => g.term.replace(/\s*\([^)]*\)$/, ''));
  const strongPhrases = keyPhrases.filter((k) => k.key.includes(' ') || k.count >= 3).map((k) => k.term);
  const keyTerms = [...new Set([...glossaryTerms, ...strongPhrases])].filter((t) => !isCourseTitle(t, courseMeta) && !containsCourseCode(t, courseMeta));

  const sections = buildSections(blocks, scoredByText);
  const flashcards = buildFlashcards(glossary, ranked, keyTerms, maxCards, courseMeta);
  const cloze = buildCloze(ranked, keyTerms, maxCloze, courseMeta);

  // Topics, each with a bank of mixed-difficulty questions.
  const nameChunk = (bs, i) => {
    const sents = blocksToSentences(bs);
    const top = rankKeyPhrases(buildKeywordIndex(sents), 1)[0];
    return top ? capitalize(top.term) : `Topic ${i + 1}`;
  };
  const segments = buildTopicSegments(blocks, nameChunk);
  const topics = segments.map((seg) => {
    const segTexts = new Set([...seg.blocks.map((b) => b.text), ...seg.sentences.map((s) => s.text)]);
    const segGlossary = glossary.filter((g) => segTexts.has(g.source));
    const segScored = scoreSentences(seg.sentences, buildKeywordIndex(seg.sentences).freq);
    const terms = topicTermsFor(seg.sentences, segGlossary, keyTerms).filter((t) => !isCourseTitle(t, courseMeta));
    const questions = buildTopicQuestions({
      sentences: segScored,
      glossary: segGlossary,
      allGlossary: glossary,
      terms,
      poolTerms: keyTerms,
      meta: courseMeta,
      count: topicQuestions,
      rng: seededRandom(hashString(`${text.length}:${seg.title}`)),
    });
    return { id: seg.id, title: seg.title, excerpt: blocksToExcerpt(seg.blocks), questions };
  });

  // Mixed quiz: a balanced sample of every topic's questions.
  const quiz = selectBalanced(
    topics.flatMap((t) => t.questions),
    maxQuiz,
    rng,
  );

  // The set name may reuse the document's own title (minus any course code); it is never used as study content.
  const titleCandidate = firstHeading ? stripCourseCodes(firstHeading.text) : '';
  return {
    title: truncate(titleCandidate || (keyPhrases[0]?.term ? capitalize(keyPhrases[0].term) : 'Study set'), 70),
    studyGuide: {
      summary,
      takeaways,
      sections,
      glossary: glossary.map(({ term, definition }) => ({ term, definition })),
      keyTerms: keyPhrases.slice(0, 14).map((k) => k.term).filter((t) => !isCourseTitle(t, courseMeta)),
    },
    flashcards,
    quiz,
    cloze,
    topics,
    courseMeta,
  };
}

export { questionKey, uid };
