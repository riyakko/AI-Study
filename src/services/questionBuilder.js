/**
 * Deterministic question builder (used by the local extractor and as the
 * back-fill when an AI response is thin).
 *
 * Produces CONCISE questions across three difficulty levels — not just recall:
 *
 *   easy   – definition → term, true statement (True/False)
 *   medium – term → definition, fill-in-the-blank with look-alike options
 *   hard   – spot the false True/False statement, “which is NOT in the list”,
 *            “which statement is INCORRECT”, finish-the-clause (cause/effect,
 *            contrast) where every option is a real clause from the material.
 *
 * Distractors are chosen for SIMILARITY to the right answer (shared words,
 * similar length), so options are plausible instead of obviously wrong.
 * Anything touching course titles / codes / admin text is rejected.
 */
import { isAdminQuestion, isFragment } from './contentFilter.js';
import {
  countWords,
  contentTokens,
  termRegex,
  truncate,
  capitalize,
  shuffle,
  normalizeAnswer,
  STOPWORDS,
} from './textUtils.js';

export const DIFFICULTIES = ['easy', 'medium', 'hard'];

const MAX_STEM_WORDS = 26;
const OPTION_CHARS = 105;

/* ------------------------------------------------------------------------ */
/* Helpers                                                                  */
/* ------------------------------------------------------------------------ */

const stripEnd = (s = '') => s.replace(/[\s.;:,]+$/, '');
const lowerFirst = (s = '') => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

export function findTermInSentence(sentence, terms) {
  const sorted = [...terms].sort((a, b) => b.length - a.length);
  for (const term of sorted) {
    const m = sentence.match(termRegex(term));
    if (m) return { term, matched: m[2], index: m.index + m[1].length };
  }
  return null;
}

export function blankOut(sentence, hit) {
  return `${sentence.slice(0, hit.index)}_____${sentence.slice(hit.index + hit.matched.length)}`;
}

/** The term must stand alone (not sit inside a longer phrase like "remote procedure call"). */
function standsAlone(sentence, hit) {
  const before = sentence.slice(0, hit.index).trim().split(/\s+/).pop() || '';
  const after = sentence.slice(hit.index + hit.matched.length).trim().split(/\s+/)[0] || '';
  const edge = (w) => !w || !/[A-Za-z]/.test(w[0] === '(' ? w[1] || '' : w) || STOPWORDS.has(w.toLowerCase().replace(/[^a-z']/g, ''));
  return edge(before) && edge(after);
}

function swapTerm(sentence, hit, replacement) {
  const atStart = hit.index === 0;
  const rep = atStart ? capitalize(replacement) : /^[A-Z]{2,}/.test(replacement) ? replacement : lowerFirst(replacement);
  let before = sentence.slice(0, hit.index);
  // Keep a/an agreement with the new term so the swap isn't given away by grammar.
  const vowel = /^[aeiou]/i.test(rep) && !/^(uni|use|eu)/i.test(rep);
  before = before.replace(/\b(a|an)(\s+)$/i, (m, art, sp) => `${art[0] === 'A' ? (vowel ? 'An' : 'A') : vowel ? 'an' : 'a'}${sp}`);
  return `${before}${rep}${sentence.slice(hit.index + hit.matched.length)}`;
}

/** Rank pool entries by similarity to `correct`, pick n (with a little randomness). */
function pickDistractors(correct, pool, n, rng, { preferred = new Set() } = {}) {
  const cn = normalizeAnswer(correct);
  const cTokens = new Set(contentTokens(correct));
  const seen = new Set([cn]);
  const scored = [];
  pool.forEach((cand) => {
    const norm = normalizeAnswer(cand);
    if (!norm || seen.has(norm)) return;
    if (norm.includes(cn) || cn.includes(norm)) return; // too close to be a fair distractor
    seen.add(norm);
    const tokens = contentTokens(cand);
    const shared = tokens.filter((t) => cTokens.has(t)).length;
    const lenGap = Math.abs(cand.length - correct.length) / Math.max(correct.length, 10);
    const score = shared * 1.5 - lenGap * 2 + (preferred.has(cand) ? 1.2 : 0) + rng() * 0.8;
    scored.push({ cand, score });
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, n).map((s) => s.cand);
}

function placeAnswer(correct, distractors, rng) {
  const options = shuffle([correct, ...distractors], rng);
  return { options, answerIndex: options.indexOf(correct) };
}

const concise = (s) => truncate(stripEnd(s), OPTION_CHARS);

/* ------------------------------------------------------------------------ */
/* Question templates — each returns a question object or null              */
/* ------------------------------------------------------------------------ */

function termToDefinition(g, defPool, preferred, rng) {
  const correct = concise(g.definition);
  const distractors = pickDistractors(correct, defPool.map(concise), 3, rng, { preferred: new Set([...preferred].map(concise)) });
  if (distractors.length < 3) return null;
  const { options, answerIndex } = placeAnswer(correct, distractors, rng);
  return {
    type: 'term-to-definition',
    difficulty: 'medium',
    question: `Which best describes “${g.term}”?`,
    options,
    answerIndex,
    explanation: `${g.term}: ${truncate(g.definition, 200)}`,
  };
}

function definitionToTerm(g, termPool, preferred, rng) {
  const distractors = pickDistractors(g.term, termPool, 3, rng, { preferred });
  if (distractors.length < 3) return null;
  const { options, answerIndex } = placeAnswer(g.term, distractors, rng);
  return {
    type: 'definition-to-term',
    difficulty: 'easy',
    question: `Which term fits: “${truncate(stripEnd(g.definition), 130)}”?`,
    options,
    answerIndex,
    explanation: `${g.term}: ${truncate(g.definition, 200)}`,
  };
}

function blankQuestion(sentence, hit, termPool, preferred, rng) {
  // Options already visible in the sentence would give the answer away or confuse.
  const pool = termPool.filter((t) => !termRegex(t).test(sentence));
  const distractors = pickDistractors(hit.matched, pool, 3, rng, { preferred });
  if (distractors.length < 3) return null;
  const { options, answerIndex } = placeAnswer(hit.matched, distractors, rng);
  return {
    type: 'fill-blank',
    difficulty: 'medium',
    question: `Fill in the blank: ${blankOut(sentence, hit)}`,
    options,
    answerIndex,
    explanation: sentence,
  };
}

function trueStatement(sentence) {
  return {
    type: 'true-false',
    difficulty: 'easy',
    question: `True or false: ${sentence}`,
    options: ['True', 'False'],
    answerIndex: 0,
    explanation: `True. ${sentence}`,
  };
}

function falseStatement(sentence, hit, termPool, preferred, rng) {
  const [replacement] = pickDistractors(
    hit.matched,
    termPool.filter((t) => !termRegex(t).test(sentence)),
    1,
    rng,
    { preferred },
  );
  if (!replacement) return null;
  return {
    type: 'spot-the-error',
    difficulty: 'hard',
    question: `True or false: ${swapTerm(sentence, hit, replacement)}`,
    options: ['True', 'False'],
    answerIndex: 1,
    explanation: `False — it should read: ${sentence}`,
  };
}

const CONNECTOR_RE =
  /\s*,?\s*\b(because|which is why|so that|therefore|which means|which allows|which makes|which improves|which causes|which reduces|resulting in|results in|leads to|can cause|but|while|whereas|unlike|although)\b\s*/i;

function tailOf(sentence) {
  const m = sentence.match(CONNECTOR_RE);
  if (!m) return null;
  const before = sentence.slice(0, m.index).replace(/\s+(and|or|but|so)$/i, '');
  const after = stripEnd(sentence.slice(m.index + m[0].length));
  if (countWords(before) < 4 || countWords(after) < 3 || countWords(after) > 16) return null;
  return { before: stripEnd(before), connector: m[1].toLowerCase(), after };
}

function completionQuestion(sentence, otherTails, rng) {
  const t = tailOf(sentence);
  if (!t) return null;
  const pool = otherTails.filter((o) => o !== t.after);
  const distractors = pickDistractors(t.after, pool, 3, rng);
  if (distractors.length < 3) return null;
  const { options, answerIndex } = placeAnswer(t.after, distractors, rng);
  return {
    type: 'complete-the-clause',
    difficulty: 'hard',
    question: `Complete: “${truncate(t.before, 120)}, ${t.connector} …”`,
    options: options.map((o) => truncate(lowerFirst(o), OPTION_CHARS)),
    answerIndex,
    explanation: sentence,
  };
}

const LIST_RE = /((?:[^,;:.()]{2,38},\s+){2,}(?:and|or)\s+[^,;:.()]{2,38})/;

function listItems(sentence) {
  const m = sentence.match(LIST_RE);
  if (!m) return null;
  const items = m[1].split(/,\s*(?:and\s+|or\s+)?/).map((s) => stripEnd(s.trim())).filter(Boolean);
  const prefix = stripEnd(sentence.slice(0, m.index).replace(/[:\-–]\s*$/, '').trim());
  if (items.length < 3 || items.length > 6 || countWords(prefix) < 3) return null;
  if (items.some((i) => countWords(i) > 5)) return null;
  return { items, prefix };
}

function notInListQuestion(sentence, foilPool, rng) {
  const parsed = listItems(sentence);
  if (!parsed) return null;
  const { items, prefix } = parsed;
  const itemTokens = new Set(items.flatMap(contentTokens));
  const foils = foilPool.filter((f) => !contentTokens(f).some((t) => itemTokens.has(t)) && !items.some((i) => normalizeAnswer(i) === normalizeAnswer(f)));
  const [foil] = pickDistractors(items[0], foils, 1, rng);
  if (!foil) return null;
  const shown = shuffle(items, rng).slice(0, 3);
  const { options, answerIndex } = placeAnswer(foil, shown, rng);
  return {
    type: 'not-in-list',
    difficulty: 'hard',
    question: `${truncate(prefix, 110)} — which option is NOT one of them?`,
    options,
    answerIndex,
    explanation: `${truncate(sentence, 180)}`,
  };
}

function incorrectStatementQuestion(shortSentences, swapCandidates, rng) {
  if (shortSentences.length < 4) return null;
  const picks = shuffle(shortSentences, rng);
  for (const falseBase of picks) {
    const swapped = swapCandidates(falseBase);
    if (!swapped) continue;
    const trues = picks.filter((s) => s !== falseBase).slice(0, 3);
    if (trues.length < 3) return null;
    const { options, answerIndex } = placeAnswer(truncate(stripEnd(swapped), 125), trues.map((s) => truncate(stripEnd(s), 125)), rng);
    return {
      type: 'incorrect-statement',
      difficulty: 'hard',
      question: 'Which statement is INCORRECT?',
      options,
      answerIndex,
      explanation: `Correct version: ${truncate(falseBase, 200)}`,
    };
  }
  return null;
}

/* ------------------------------------------------------------------------ */
/* Orchestration                                                            */
/* ------------------------------------------------------------------------ */

const TARGET_ORDER = ['hard', 'medium', 'easy', 'medium', 'hard', 'easy', 'medium', 'hard', 'medium', 'easy'];

/** Pick `count` questions: ~30% easy / 40% medium / 30% hard, varied types, capped True/False. */
export function selectBalanced(candidates, count, rng) {
  const buckets = { easy: [], medium: [], hard: [] };
  shuffle(candidates, rng).forEach((q) => buckets[q.difficulty].push(q));
  // Interleave types inside each bucket so one template doesn't dominate.
  DIFFICULTIES.forEach((d) => {
    const byType = new Map();
    buckets[d].forEach((q) => byType.set(q.type, [...(byType.get(q.type) || []), q]));
    const lists = [...byType.values()];
    const out = [];
    while (lists.some((l) => l.length)) lists.forEach((l) => l.length && out.push(l.shift()));
    buckets[d] = out;
  });

  const chosen = [];
  const typeCount = new Map();
  const tfCap = Math.max(2, Math.ceil(count * 0.3));
  const cap = (type) => (type === 'true-false' || type === 'spot-the-error' ? tfCap : Math.ceil(count * 0.35));
  const take = (respectCaps) => {
    let progress = true;
    let i = 0;
    while (chosen.length < count && progress) {
      progress = false;
      const d = TARGET_ORDER[i % TARGET_ORDER.length];
      i += 1;
      const idx = buckets[d].findIndex((q) => !respectCaps || (typeCount.get(q.type) || 0) < cap(q.type));
      if (idx !== -1) {
        const [q] = buckets[d].splice(idx, 1);
        chosen.push(q);
        typeCount.set(q.type, (typeCount.get(q.type) || 0) + 1);
        progress = true;
      } else if (DIFFICULTIES.some((x) => buckets[x].length)) progress = i < TARGET_ORDER.length * 6;
    }
  };
  take(true);
  if (chosen.length < count) take(false);
  return shuffle(chosen, rng);
}

/**
 * Build questions for one topic.
 * @param {object} ctx
 * @param {{text:string}[]} ctx.sentences  sentences of the topic
 * @param {{term:string,definition:string}[]} ctx.glossary  definitions mined from the topic
 * @param {{term:string,definition:string}[]} ctx.allGlossary  whole-document glossary (distractors)
 * @param {string[]} ctx.terms  answer-worthy terms appearing in the topic
 * @param {string[]} ctx.poolTerms  whole-document terms (distractors)
 * @param {object} ctx.meta  course metadata to keep out of questions
 * @param {number} ctx.count
 * @param {() => number} ctx.rng
 * @param {Set<string>} [ctx.exclude]  normalised question stems to skip (for "more questions")
 */
export function buildTopicQuestions({ sentences, glossary, allGlossary, terms, poolTerms, meta, count = 12, rng, exclude = new Set() }) {
  const candidates = [];
  const topicTerms = [...new Set([...glossary.map((g) => g.term.replace(/\s*\([^)]*\)$/, '')), ...terms])];
  const termPool = [...new Set([...topicTerms, ...poolTerms])];
  const preferredTerms = new Set(topicTerms);
  const defPool = [...new Set([...glossary, ...allGlossary].map((g) => g.definition))];
  const preferredDefs = new Set(glossary.map((g) => g.definition));
  const usable = sentences.filter((s) => {
    const w = countWords(s.text);
    return w >= 7 && w <= MAX_STEM_WORDS && !isFragment(s.text);
  });
  const otherTails = sentences.map((s) => tailOf(s.text)?.after).filter(Boolean);
  // Clause fragments from any sentence make additional look-alike options.
  const fragments = sentences.flatMap((s) => {
    const words = stripEnd(s.text).split(/\s+/);
    return words.length >= 9 ? [words.slice(-Math.min(10, words.length - 4)).join(' ')] : [];
  });
  const foilPool = [...new Set([...termPool])];
  // Swaps (false statements) only use real glossary concepts, so they read as plausible, not as nonsense.
  const conceptTerms = [...new Set([...glossary, ...allGlossary].map((g) => g.term.replace(/\s*\([^)]*\)$/, '')))];
  const swapTerms = conceptTerms.length >= 4 ? conceptTerms : [...conceptTerms, ...termPool.filter((t) => /\s/.test(t))];
  const canSwap = swapTerms.length >= 3;

  glossary.forEach((g) => {
    candidates.push(termToDefinition(g, defPool, preferredDefs, rng));
    candidates.push(definitionToTerm(g, termPool, preferredTerms, rng));
  });

  usable.forEach((s) => {
    const hit = findTermInSentence(s.text, topicTerms);
    if (hit) candidates.push(blankQuestion(s.text, hit, termPool, preferredTerms, rng));
    const swapHit = canSwap ? findTermInSentence(s.text, swapTerms) : null;
    if (swapHit && standsAlone(s.text, swapHit)) candidates.push(falseStatement(s.text, swapHit, swapTerms, preferredTerms, rng));
    candidates.push(trueStatement(s.text));
    candidates.push(completionQuestion(s.text, [...otherTails, ...fragments], rng));
  });
  sentences.forEach((s) => candidates.push(notInListQuestion(s.text, foilPool, rng)));

  const short = usable.map((s) => s.text).filter((t) => countWords(t) <= 20);
  const swapOne = (text) => {
    const hit = canSwap ? findTermInSentence(text, swapTerms) : null;
    if (!hit || !standsAlone(text, hit)) return null;
    const [rep] = pickDistractors(hit.matched, swapTerms.filter((t) => !termRegex(t).test(text)), 1, rng, { preferred: preferredTerms });
    return rep ? swapTerm(text, hit, rep) : null;
  };
  for (let i = 0; i < 2; i += 1) candidates.push(incorrectStatementQuestion(short, swapOne, rng));

  const seen = new Set(exclude);
  const valid = candidates.filter(Boolean).filter((q) => {
    const key = normalizeAnswer(q.question);
    if (seen.has(key)) return false;
    if (new Set(q.options.map(normalizeAnswer)).size !== q.options.length) return false;
    if (q.options.length < 2 || q.answerIndex < 0) return false;
    if (isAdminQuestion(q, meta)) return false;
    seen.add(key);
    return true;
  });
  return selectBalanced(valid, count, rng);
}

/** Normalised stem used to avoid repeating a question. */
export const questionKey = (q) => normalizeAnswer(q.question);
