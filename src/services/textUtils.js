/**
 * Text utilities shared by the parser, the local extractor and the tutor.
 * Everything here is pure and deterministic.
 */

export const STOPWORDS = new Set(
  `a about above after again against all also am an and any are aren't as at be because been before being
  below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during
  each either etc few for from further get gets got had hadn't has hasn't have haven't having he he'd he'll he's
  her here here's hers herself him himself his how how's however i i'd i'll i'm i've if in into is isn't it it's
  its itself just let's like made make makes many may me might more most much must mustn't my myself no nor not
  now of off often on once one only or other ought our ours ourselves out over own per rather same several shall
  shan't she she'd she'll she's should shouldn't since so some such than that that's the their theirs them
  themselves then there there's these they they'd they'll they're they've this those though through thus to
  too under until up upon us use used uses using very via was wasn't we we'd we'll we're we've were weren't what
  what's when when's where where's whether which while who who's whom whose why why's will with within without
  won't would wouldn't yet you you'd you'll you're you've your yours yourself yourselves also e.g i.e called
  known include includes including different important example examples well within across among another
  each every first second third new way ways thing things kind type types part parts lot lots can't`
    .split(/\s+/)
    .filter(Boolean),
);

/** Collapse whitespace and normalise line endings while keeping paragraph breaks. */
export function normalizeText(text = '') {
  return String(text)
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Remove simple markdown emphasis/inline code so patterns match cleanly. */
export function stripInlineMarkdown(text = '') {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/(^|[^*])\*(?!\s)([^*]+?)\*(?!\*)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

const DEF_SEPARATOR = /\s[-–—]\s|:\s/;

/** Heuristic: is a standalone line a heading (e.g. from a PDF) rather than prose? */
function isLikelyHeading(line) {
  if (line.length > 70) return false;
  if (/:$/.test(line)) return true;
  if (/[.!?,;]$/.test(line)) return false;
  if (DEF_SEPARATOR.test(line)) return false;
  const words = line.split(/\s+/);
  if (words.length > 9) return false;
  return /^[A-Z0-9IVX]/.test(line);
}

/**
 * Split raw text into typed blocks: headings, bullets and prose paragraphs.
 * Consecutive prose lines are joined (PDFs wrap lines mid-sentence).
 * Each block remembers the heading it sits under.
 */
export function toBlocks(text = '') {
  const lines = normalizeText(text).split('\n');
  const blocks = [];
  let para = [];
  let section = '';

  const flush = () => {
    if (para.length) {
      blocks.push({ type: 'para', text: stripInlineMarkdown(para.join(' ')), section });
      para = [];
    }
  };
  // "Term: definition" on its own line (glossary-style notes) stays a separate block.
  const TERM_LINE = /^[A-Z][^:.!?]{1,50}:\s+\S.{10,}$/;
  let prevLine = '';

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const md = line.match(/^(#{1,6})\s+(.*)$/);
    if (md) {
      flush();
      section = stripInlineMarkdown(md[2]).replace(/:$/, '');
      blocks.push({ type: 'heading', text: section, section, level: md[1].length });
      prevLine = '';
      continue;
    }
    const bullet = line.match(/^(?:[-*•▪◦‣]|\d{1,2}[.)])\s+(.*)$/);
    if (bullet) {
      flush();
      blocks.push({ type: 'bullet', text: stripInlineMarkdown(bullet[1]), section });
      continue;
    }
    if (para.length === 0 && isLikelyHeading(stripInlineMarkdown(line))) {
      flush();
      section = stripInlineMarkdown(line).replace(/:$/, '');
      blocks.push({ type: 'heading', text: section, section, level: 2 });
      prevLine = '';
      continue;
    }
    if (TERM_LINE.test(line) && (para.length === 0 || /[.!?]$/.test(prevLine))) {
      flush();
      blocks.push({ type: 'para', text: stripInlineMarkdown(line), section });
      prevLine = line;
      continue;
    }
    para.push(line);
    prevLine = line;
  }
  flush();
  return blocks;
}

/** Split a paragraph into sentences without breaking on common abbreviations. */
export function splitSentences(text = '') {
  const protectedText = text
    .replace(/\b(e\.g|i\.e|etc|vs|approx|Dr|Mr|Mrs|Ms|Prof|Fig|No)\./gi, (m) => m.replace(/\./g, '§'));
  return protectedText
    .split(/(?<=[.!?])\s+(?=["'“(\[]?[A-Z0-9])/)
    .map((s) => s.replace(/§/g, '.').trim())
    .filter((s) => s.length > 0);
}

/** Collect sentence objects from blocks (bullets count as one sentence each). */
export function blocksToSentences(blocks) {
  const out = [];
  blocks.forEach((block) => {
    if (block.type === 'heading') return;
    const parts = block.type === 'bullet' && block.text.length < 220 ? [block.text] : splitSentences(block.text);
    parts.forEach((text) => {
      out.push({ text, section: block.section, isBullet: block.type === 'bullet', index: out.length });
    });
  });
  return out;
}

/** Lowercase word tokens (letters, digits, internal hyphens/apostrophes). */
export function tokenize(text = '') {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9'’-]*[a-z0-9]|[a-z0-9]/g) || []).map((t) =>
    t.replace(/’/g, "'"),
  );
}

/** Content words only: no stopwords, no pure numbers, length > 2. */
export function contentTokens(text = '') {
  return tokenize(text).filter((t) => t.length > 2 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
}

export function countWords(text = '') {
  return (text.match(/\S+/g) || []).length;
}

/** FNV-1a 32-bit string hash — used to seed deterministic randomness. */
export function hashString(str = '') {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32 seeded PRNG → returns a function producing floats in [0, 1). */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle using the supplied rng (defaults to Math.random). */
export function shuffle(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function escapeRegExp(s = '') {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-insensitive whole-word match regex for a term. */
export function termRegex(term, flags = 'i') {
  // Tolerates a plural suffix ("context switch" also matches "context switches").
  return new RegExp(`(^|[^A-Za-z0-9])(${escapeRegExp(term)}(?:e?s)?)(?=$|[^A-Za-z0-9])`, flags);
}

export function truncate(text = '', max = 160) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > max * 0.6 ? lastSpace : max).replace(/[,;:\s]+$/, '')}…`;
}

export function capitalize(text = '') {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Normalise a free-text answer for comparison. */
export function normalizeAnswer(text = '') {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Classic Levenshtein edit distance. */
export function levenshtein(a = '', b = '') {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const curr = [i];
    for (let j = 1; j <= b.length; j += 1) {
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = curr;
  }
  return prev[b.length];
}

/**
 * Forgiving answer check for cloze recall: ignores case, articles and
 * punctuation, and tolerates small typos on longer answers.
 */
export function isAnswerCorrect(given, expected) {
  const g = normalizeAnswer(given);
  const e = normalizeAnswer(expected);
  if (!g || !e) return false;
  if (g === e) return true;
  // Accept singular/plural slips.
  if (g.replace(/s$/, '') === e.replace(/s$/, '')) return true;
  const tolerance = e.length >= 10 ? 2 : e.length >= 5 ? 1 : 0;
  return levenshtein(g, e) <= tolerance;
}

/** Fraction of expected content words present in the given text (0–1). */
export function keywordOverlap(given, expected) {
  const exp = new Set(contentTokens(expected).map(stem));
  if (!exp.size) return 0;
  const giv = new Set(contentTokens(given).map(stem));
  let hit = 0;
  exp.forEach((t) => {
    if (giv.has(t)) hit += 1;
  });
  return hit / exp.size;
}

/** Very light suffix stripper — good enough for fuzzy keyword matching. */
export function stem(word = '') {
  return word
    .replace(/'s$/, '')
    .replace(/(ies)$/, 'y')
    .replace(/(sses)$/, 'ss')
    .replace(/([^s])s$/, '$1')
    .replace(/(ing|ed|ly)$/, '')
    .replace(/(ation|ations)$/, 'ate');
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
