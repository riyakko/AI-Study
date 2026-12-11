/**
 * Deterministic local reviewer generator.
 *
 * Works fully offline with no API key. Given the same text it always produces
 * the same study guide, flashcards, quiz and cloze items (randomness is seeded
 * from a hash of the text). Techniques used:
 *   • frequency-based keyword & key-phrase scoring (unigrams + bigrams)
 *   • extractive summarisation (sentence scoring with length/position priors)
 *   • pattern-based definition mining ("X is a …", "X: …", "X refers to …", acronyms)
 *   • distractor selection from sibling definitions/terms for MCQs
 *   • keyword blanking for cloze (fill-in-the-blank) recall items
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
  shuffle,
  termRegex,
  truncate,
  capitalize,
  countWords,
  stripInlineMarkdown,
} from './textUtils.js';

/** Frequent but uninformative words that make poor flashcard/quiz answers. */
const GENERIC_WORDS = new Set(
  'time times number numbers way area level form value amount large small high low require requires required produce produces provide provides given based need needs means mean result results case cases point points state states term terms process step steps called show shows change changes exceed exceeds rise rises fall falls cause causes occur occurs increase increases decrease decreases'.split(' '),
);

const LEADING_ARTICLE = /^(the|a|an)\s+/i;
const BAD_TERM_START = /^(it|this|that|these|those|they|there|he|she|we|you|i|which|what|when|where|why|how|here|each|one|some|many|most|all|both|such|another|other|its|their|our|his|her|if|so|but|and|or|then|also|however)\b/i;

/* ------------------------------------------------------------------------ */
/* Keyword scoring                                                          */
/* ------------------------------------------------------------------------ */

function buildKeywordIndex(sentences) {
  const freq = new Map();
  const surface = new Map(); // lowercased phrase → most common original casing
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
      // Prefer lowercase for common words unless the term is mostly capitalised (proper nouns/acronyms).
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

  // Drop unigrams that mostly occur inside a selected bigram.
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
      score *= 1.25; // topic sentences carry the main idea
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
  // Keep balanced parentheses ("Operating system (OS)"), drop stray ones.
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

function extractDefinitions(blocks, sentences) {
  const found = new Map();
  const add = (term, definition, source) => {
    const t = cleanTerm(term);
    const d = cleanDefinition(definition);
    if (!validTerm(t) || countWords(d) < 3) return;
    const key = t.toLowerCase();
    if (found.has(key)) return;
    found.set(key, { term: t, definition: truncate(d, 260), source });
  };

  // 1) Explicit "Term: definition" / "Term — definition" lines (bullets, CSV/JSON conversions, notes).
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
      // Avoid evaluative statements ("X is important because…").
      // Avoid predicate adjectives ("Demand is elastic when …").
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

  // Display terms with a leading capital ("mutex" → "Mutex"); acronyms are unchanged.
  return [...found.values()].map((g) => ({ ...g, term: capitalize(g.term) }));
}

/* ------------------------------------------------------------------------ */
/* Builders                                                                 */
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
    .slice(0, 10)
    .map((s) => {
      const candidates = s.items
        .flatMap((t) => (t.length > 220 ? t.split(/(?<=[.!?])\s+/) : [t]))
        .map((t) => ({ text: t, score: scoredByText.get(t) ?? 0.1 }));
      const top = [...candidates].sort((a, b) => b.score - a.score).slice(0, 3);
      const ordered = candidates.filter((c) => top.includes(c)).map((c) => truncate(c.text, 220));
      return { heading: s.heading, points: ordered };
    });
}

function findTermInSentence(sentence, terms) {
  // Prefer the longest matching term so "cell membrane" beats "cell".
  const sorted = [...terms].sort((a, b) => b.length - a.length);
  for (const term of sorted) {
    const m = sentence.match(termRegex(term));
    if (m) return { term, matched: m[2], index: m.index + m[1].length };
  }
  return null;
}

function blankOut(sentence, hit) {
  return `${sentence.slice(0, hit.index)}_____${sentence.slice(hit.index + hit.matched.length)}`;
}

function buildFlashcards(glossary, rankedSentences, keyTerms, max) {
  const cards = glossary.map((g) => ({ front: g.term, back: g.definition, tag: 'Definition' }));
  const used = new Set(glossary.map((g) => g.source));
  for (const s of rankedSentences) {
    if (cards.length >= max) break;
    if (used.has(s.text) || s.wordCount < 7 || s.wordCount > 40) continue;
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

function placeAnswer(correct, distractors, rng) {
  const options = shuffle([correct, ...distractors.slice(0, 3)], rng);
  return { options, answerIndex: options.indexOf(correct) };
}

function buildQuiz(glossary, rankedSentences, keyTerms, rng, max) {
  const items = [];
  const usedTerms = new Set();

  // Definition-based questions need at least 4 glossary entries for distractors.
  if (glossary.length >= 4) {
    shuffle(glossary, rng).forEach((g, i) => {
      if (items.length >= Math.ceil(max * 0.7)) return;
      const others = shuffle(
        glossary.filter((o) => o.term.toLowerCase() !== g.term.toLowerCase()),
        rng,
      );
      usedTerms.add(g.term.toLowerCase());
      if (i % 2 === 0) {
        const correct = truncate(g.definition, 150);
        const { options, answerIndex } = placeAnswer(correct, others.map((o) => truncate(o.definition, 150)), rng);
        items.push({
          question: `Which statement best describes “${g.term}”?`,
          options,
          answerIndex,
          explanation: `${g.term}: ${g.definition}`,
        });
      } else {
        const { options, answerIndex } = placeAnswer(g.term, others.map((o) => o.term), rng);
        items.push({
          question: `Which term matches this description? “${truncate(g.definition, 180)}”`,
          options,
          answerIndex,
          explanation: `That describes ${g.term}. ${g.definition}`,
        });
      }
    });
  }

  // Statement-completion questions from the strongest sentences.
  const pool = keyTerms.filter((t) => t.length > 2);
  for (const s of rankedSentences) {
    if (items.length >= max) break;
    if (s.wordCount < 7 || s.wordCount > 42) continue;
    const hit = findTermInSentence(s.text, pool.filter((t) => !usedTerms.has(t.toLowerCase())));
    if (!hit) continue;
    const distractors = shuffle(
      pool.filter((t) => t.toLowerCase() !== hit.term.toLowerCase() && !termRegex(t).test(s.text)),
      rng,
    );
    if (distractors.length < 3) continue;
    usedTerms.add(hit.term.toLowerCase());
    const { options, answerIndex } = placeAnswer(hit.term, distractors, rng);
    items.push({
      question: `Fill in the blank: ${blankOut(s.text, hit)}`,
      options,
      answerIndex,
      explanation: s.text,
    });
  }
  return items.slice(0, max);
}

function buildCloze(rankedSentences, terms, max) {
  const items = [];
  const usedAnswers = new Set();
  for (const s of rankedSentences) {
    if (items.length >= max) break;
    if (s.wordCount < 6 || s.wordCount > 40) continue;
    const hit = findTermInSentence(
      s.text,
      terms.filter((t) => !usedAnswers.has(t.toLowerCase())),
    );
    if (!hit) continue;
    // Don't blank the very first word of a definition sentence about that same word only.
    usedAnswers.add(hit.term.toLowerCase());
    items.push({
      sentence: blankOut(s.text, hit),
      answer: hit.matched,
      hint: `${hit.matched.length} letters, starts with “${hit.matched[0].toUpperCase()}”`,
    });
  }
  return items;
}

/* ------------------------------------------------------------------------ */
/* Public API                                                               */
/* ------------------------------------------------------------------------ */

/**
 * Generate a full reviewer from raw text without any network calls.
 * Output matches the schema in reviewerGenerator.js (before id normalisation).
 */
export function extractLocally(text, { maxCards = 24, maxQuiz = 10, maxCloze = 10 } = {}) {
  const blocks = toBlocks(text);
  const sentences = blocksToSentences(blocks).filter((s) => tokenize(s.text).length >= 3);
  if (!sentences.length) {
    throw new Error('Not enough readable text to build a reviewer. Add a few complete sentences.');
  }

  const rng = seededRandom(hashString(text));
  const index = buildKeywordIndex(sentences);
  const keyPhrases = rankKeyPhrases(index, 24);
  const scored = scoreSentences(sentences, index.freq);
  const ranked = [...scored].sort((a, b) => b.score - a.score || a.index - b.index);
  const scoredByText = new Map(scored.map((s) => [s.text, s.score]));

  const glossary = extractDefinitions(blocks, scored).slice(0, 30);

  // Summary: top sentences (non-bullet preferred) in original reading order.
  const summaryCount = Math.min(5, Math.max(2, Math.round(sentences.length / 12)));
  const summaryPicks = ranked
    .filter((s) => !s.isBullet && s.wordCount >= 8 && s.wordCount <= 45)
    .slice(0, summaryCount);
  const summarySource = summaryPicks.length ? summaryPicks : ranked.slice(0, summaryCount);
  const summary = [...summarySource].sort((a, b) => a.index - b.index).map((s) => s.text).join(' ');

  const summarySet = new Set(summarySource.map((s) => s.text));
  const takeaways = ranked
    .filter((s) => !summarySet.has(s.text) && s.wordCount >= 6)
    .slice(0, 7)
    .sort((a, b) => a.index - b.index)
    .map((s) => truncate(s.text, 220));

  // Answer pool for blanks/MCQs: glossary terms (sans "(ABBR)" suffix), key bigrams and frequent unigrams.
  const glossaryTerms = glossary.map((g) => g.term.replace(/\s*\([^)]*\)$/, ''));
  const strongPhrases = keyPhrases.filter((k) => k.key.includes(' ') || k.count >= 3).map((k) => k.term);
  const keyTerms = [...new Set([...glossaryTerms, ...strongPhrases])];

  const sections = buildSections(blocks, scoredByText);
  const flashcards = buildFlashcards(glossary, ranked, keyTerms, maxCards);
  const quiz = buildQuiz(glossary, ranked, keyTerms, rng, maxQuiz);
  const cloze = buildCloze(ranked, keyTerms, maxCloze);

  const firstHeading = blocks.find((b) => b.type === 'heading');
  return {
    title: firstHeading ? truncate(firstHeading.text, 70) : truncate(keyPhrases[0]?.term ? capitalize(keyPhrases[0].term) : 'Study set', 70),
    studyGuide: {
      summary,
      takeaways,
      sections,
      glossary: glossary.map(({ term, definition }) => ({ term, definition })),
      keyTerms: keyPhrases.slice(0, 14).map((k) => k.term),
    },
    flashcards,
    quiz,
    cloze,
  };
}
