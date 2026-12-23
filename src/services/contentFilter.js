/**
 * Content filter: keeps administrative / front-matter material out of the
 * study content so no question is ever asked about it.
 *
 * "Administrative" means things like the course title, course codes
 * (CS 3304, IT-214, COMP1234), instructor names, office hours, syllabus and
 * grading info, agenda / objectives / references slides, "Thank you" slides,
 * emails and URLs, and repeated headers / footers.
 *
 * The same rules are applied to (a) the source text before local extraction,
 * (b) generated sentences / terms, and (c) every AI-written question, so the
 * model cannot sneak them back in.
 */
import { normalizeAnswer, stem, splitSentences, STOPWORDS } from './textUtils.js';

/** Course-code shape: 2–5 letters, optional space/hyphen, 2–4 digits, optional letter. */
const CODE_SOURCE = '\\b[A-Z]{2,5}[\\s-]?\\d{2,4}[A-Z]?\\b';
const CODE_RE = new RegExp(CODE_SOURCE, 'g');
const LABELLED_CODE_RE = /\b(?:course|subject|class|module|unit)\s*(?:code|no\.?|number|#)\s*[:\-–]?\s*([A-Za-z]{1,6}[\s-]?\d{1,4}[A-Za-z]?)/gi;
/** Common technical/scientific standards & identifiers that match CODE_RE but are not course codes. */
const NON_COURSE_CODE_RE =
  /^(?:SHA|AES|DES|RSA|UTF|ISO|RFC|IEEE|ANSI|ITU|HTTP|HTML|CSS|TLS|SSL|TCP|UDP|IPV|SQL|XML|ES|ECMA|COVID|SARS|HIV|CRC|MPEG|MP|WIN|ARM|AMD|USB|PCI|NVME|HDMI|BASE|RGB|RGBA|CMYK|ASCII|POSIX)\d/i;

const normCode = (c = '') => c.toUpperCase().replace(/[\s-]+/g, '');
const isLikelyCourseCode = (c = '') => !NON_COURSE_CODE_RE.test(normCode(c));

/** Headings (slides / sections) that never contain study content. */
const ADMIN_HEADING_RE =
  /^((?:by|at) the end of (?:this|the|our)?\s*[\w\s-]{0,30}?,?\s*(?:students|learners|you)?.{0,40}?(?:should|will|must|shall) be able to|(?:students|learners) should be able to|you will be able to|after (?:this|the) (?:lesson|lecture|session|discussion|module|unit|chapter),?.{0,50}|(?:intended |specific |lesson |unit |module )?(?:learning )?(?:objectives?|outcomes?|competenc(?:y|ies))|ilos?|lesson (?:overview|outline|objectives?)|agenda|today'?s agenda|outline|course outline|lecture outline|objectives?|learning (objectives?|outcomes?|goals?)|course (objectives?|outcomes?|info(?:rmation)?|overview|details|policies|description|schedule|syllabus)|syllabus|grading|grade breakdown|assessment(?:s)? (?:and|&) grading|schedule|calendar|prerequisites?|textbooks?|required (?:reading|materials)|reading list|references?|bibliography|sources|further reading|acknowledg(?:e)?ments?|thank you|thanks|questions\??|q\s*&\s*a|contact(?: us| info)?|about (?:me|the instructor)|instructor|office hours|announcements?|housekeeping|recap|next (?:class|week|lecture)|homework|assignments?|title|cover)$/i;

/** Lines / sentences that are administrative wherever they appear. */
const ADMIN_LINE_RE = new RegExp(
  [
    String.raw`^(course|subject|class|module|unit|lecture|week|session|chapter|topic)\s*(code|title|name|no\.?|number|#)\s*[:\-–]`,
    String.raw`^(prepared|presented|submitted|compiled|taught|created|written)\s+by\b`,
    String.raw`^(instructor|professor|lecturer|teacher|facilitator|presenter|author|department|faculty|college|university|school|institution)\s*[:\-–]`,
    String.raw`^(semester|term|academic year|school year|section|schedule|room|venue|time|date|credits?|units?)\s*[:\-–]`,
    String.raw`\b(office hours?|consultation hours?|syllabus|prerequisites?|co-?requisites?|grading (?:system|scheme|policy)|attendance policy|late (?:work|submission)s?|academic (?:integrity|honesty)|course requirements?|class schedule|learning management system)\b`,
    String.raw`\b(all rights reserved|copyright|©)\b`,
    String.raw`^(thank you|thanks for|any questions|questions\?|end of (?:lecture|slides|presentation))`,
    String.raw`[\w.+-]+@[\w-]+\.[\w.-]+`,
    String.raw`\b(?:https?://|www\.)\S+`,
    String.raw`^(?:slide|page)\s*\d+(?:\s*(?:of|/)\s*\d+)?$`,
    String.raw`^(?:lecture|week|module|unit|chapter|session)\s*\d+\s*[:\-–.]?\s*$`,
  ].join('|'),
  'i',
);

/** Learning-objective phrasing ("Explain how…", "Students should be able to…") — instructions, not facts. */
const OBJECTIVE_RE = new RegExp(
  [
    String.raw`^(?:explain|describe|identify|discuss|define|list|compare|contrast|differentiate|distinguish|analy[sz]e|apply|demonstrate|understand|recogni[sz]e|illustrate|outline|summari[sz]e|evaluate|enumerate|appreciate|determine|justify)\s+(?:how|why|what|when|where|the|a|an|of|between|different|various|their|its|and|that|your|each|which|[a-z]+)\b`,
    String.raw`^(?:students|learners|you|participants)\s+(?:should|will|must|shall|are expected to|are able to)\b`,
    String.raw`\b(?:should|will|shall) be able to\b`,
    String.raw`\blearning (?:outcome|objective)s?\b`,
  ].join('|'),
  'i',
);

/** A cut-off line (wrapped slide text): ends on a function word like "between different". */
export function isFragment(text = '') {
  const words = text.trim().replace(/[.!?;:,]+$/, '').toLowerCase().split(/\s+/);
  const last = words[words.length - 1] || '';
  return words.length < 3 || STOPWORDS.has(last) || /^(and|or|of|to|the|a|an|in|on|with|between|for|by)$/.test(last);
}

/** Question stems that are about the course itself. */
const META_QUESTION_RE =
  /\b(course (?:title|code|name|number|outline|description|syllabus)|title of (?:this|the) (?:course|lecture|module|document|presentation)|(?:this|the) (?:course|class|module) (?:is called|is named|code)|which course|what course|who (?:teaches|is teaching|is the instructor|prepared|presented)|instructor|professor|lecturer|office hours?|syllabus|semester|academic year|how many (?:credits|units)|grading|prerequisite)\b/i;

/* ------------------------------------------------------------------------ */
/* Metadata detection                                                       */
/* ------------------------------------------------------------------------ */

/**
 * Work out which strings identify the course itself (so we can keep them out).
 * @param {{text?:string, filename?:string, hints?:{titles?:string[], codes?:string[]}}} input
 * @returns {{codes:string[], titles:string[]}} codes are normalised (CS101); titles are lowercase.
 */
export function detectCourseMeta({ text = '', filename = '', hints = {} } = {}) {
  const codes = new Set((hints.codes || []).map(normCode));
  const titles = new Set();
  const addTitle = (t) => {
    [t, mainTitle(t)].forEach((variant) => {
      const clean = cleanTitle(variant || '');
      if (clean && clean.length >= 4) titles.add(clean);
    });
  };

  // 1) File name: "CS101 - Operating Systems (Week 3).pptx"
  if (filename && !/^(pasted notes|sample|\d+ files)/i.test(filename)) {
    const base = filename.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ');
    (base.match(CODE_RE) || []).filter(isLikelyCourseCode).forEach((c) => codes.add(normCode(c)));
    addTitle(base.replace(CODE_RE, ' ').replace(/\b(week|lecture|module|unit|chapter|session|part)\s*\d+\b/gi, ' '));
  }

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const frontLines = String(hints.frontMatter || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const head = [...frontLines, ...lines.slice(0, 14)];

  // 2) Codes in the front matter or explicitly labelled anywhere.
  head.forEach((line) => {
    if (line.split(/\s+/).length <= 14) (line.match(CODE_RE) || []).filter(isLikelyCourseCode).forEach((c) => codes.add(normCode(c)));
  });
  let m;
  LABELLED_CODE_RE.lastIndex = 0;
  while ((m = LABELLED_CODE_RE.exec(text))) codes.add(normCode(m[1]));

  // 3) Codes repeated in short lines (running headers / footers).
  const shortCodeCounts = new Map();
  lines.forEach((line) => {
    if (line.split(/\s+/).length > 12) return;
    (line.match(CODE_RE) || [])
      .filter(isLikelyCourseCode)
      .forEach((c) => shortCodeCounts.set(normCode(c), (shortCodeCounts.get(normCode(c)) || 0) + 1));
  });
  shortCodeCounts.forEach((n, c) => {
    if (n >= 3) codes.add(c);
  });

  // 4) Titles: the leading heading(s), "Course title: X", and repeated short lines.
  const firstHeading = lines.find((l) => /^#\s+/.test(l)); // only a level-1 heading can be the document title
  if (firstHeading && lines.indexOf(firstHeading) <= 3) addTitle(firstHeading.replace(/^#+\s+/, ''));
  lines.slice(0, 20).forEach((line) => {
    const labelled = line.match(/^(?:course|subject|class|module)\s*(?:title|name)?\s*[:\-–]\s*(.+)$/i);
    if (labelled) addTitle(labelled[1]);
  });
  (hints.titles || []).forEach(addTitle);

  return { codes: [...codes], titles: [...titles] };
}

function cleanTitle(t = '') {
  return normalizeAnswer(
    t
      .replace(/\.(docx?|pptx?|pdf|txt|md)$/i, '')
      .replace(CODE_RE, ' ')
      .replace(/^[\s:\-–—|]+|[\s:\-–—|]+$/g, ''),
  );
}

/** The part of a "Title: Subtitle" heading before the separator ("Operating Systems"). */
function mainTitle(t = '') {
  const [head] = t.split(/\s*[:–—|]\s+/);
  return head && head !== t ? head : '';
}

/** Remove course codes from a string (used to keep a usable set title). */
export function stripCourseCodes(text = '') {
  return text.replace(CODE_RE, ' ').replace(/^[\s:\-–—|,]+|[\s:\-–—|,]+$/g, '').replace(/\s{2,}/g, ' ').trim();
}

/* ------------------------------------------------------------------------ */
/* Predicates                                                               */
/* ------------------------------------------------------------------------ */

export function containsCourseCode(text = '', meta = { codes: [] }) {
  if (!meta.codes?.length) return false;
  const found = (text.match(CODE_RE) || []).map(normCode);
  return found.some((c) => meta.codes.includes(c));
}

/** True when the text *is* the course title (not just mentions the topic). */
export function isCourseTitle(text = '', meta = { titles: [] }) {
  const n = normalizeAnswer(text);
  if (!n || !meta.titles?.length) return false;
  const stemmed = n.split(' ').map(stem).join(' ');
  return meta.titles.some((t) => {
    const ts = t.split(' ').map(stem).join(' ');
    return ts === stemmed || (ts.length > 10 && n.includes(t) && n.split(' ').length <= t.split(' ').length + 2);
  });
}

export function isAdminHeading(heading = '') {
  return ADMIN_HEADING_RE.test(heading.trim().replace(/[:.\s]+$/, ''));
}

/** Administrative sentence / line? Pass `meta` to also catch course codes and the title. */
export function isAdminText(text = '', meta = { codes: [], titles: [] }) {
  const t = text.trim();
  if (!t) return true;
  if (ADMIN_LINE_RE.test(t)) return true;
  if (OBJECTIVE_RE.test(t) && wordsIn(t) <= 30) return true;
  if (containsCourseCode(t, meta)) return true;
  if (isCourseTitle(t, meta)) return true;
  return false;
}

/** Does this generated question (stem, options or explanation) touch course admin? */
export function isAdminQuestion(q, meta) {
  const parts = [q.question, q.explanation, ...(q.options || [])].filter(Boolean);
  if (META_QUESTION_RE.test(q.question || '')) return true;
  if (parts.some((p) => containsCourseCode(p, meta))) return true;
  // An option or answer that is exactly the course title.
  if ((q.options || []).some((o) => isCourseTitle(o, meta))) return true;
  if (ADMIN_LINE_RE.test(q.question || '')) return true;
  // Questions built from learning objectives ("True or false: Explain how…") make no sense.
  if (OBJECTIVE_RE.test((q.question || '').replace(/^(true or false|fill in the blank|complete):\s*/i, ''))) return true;
  return false;
}

export function isAdminCloze(c, meta) {
  return (
    containsCourseCode(`${c.sentence} ${c.answer}`, meta) ||
    isCourseTitle(c.answer, meta) ||
    ADMIN_LINE_RE.test(c.sentence || '')
  );
}

/* ------------------------------------------------------------------------ */
/* Block cleaning                                                           */
/* ------------------------------------------------------------------------ */

const SUBSTANTIAL_WORDS = 8;
const wordsIn = (s = '') => (s.match(/\S+/g) || []).length;

/**
 * Clean parsed blocks:
 *  • remove administrative SENTENCES inside paragraphs (a stray "CS 3304 covers…"
 *    never costs the rest of the paragraph) and administrative bullets/lines
 *  • drop front matter (title, code, subtitle, author lines) before the first
 *    substantial content — keeping the heading that directly introduces it
 *  • drop administrative sections (Agenda, Objectives, References, Thank you…)
 * @returns {{blocks:object[], removed:string[]}}
 */
export function cleanBlocks(blocks, meta) {
  const removed = [];

  // 1) Sentence-level cleanup.
  const pass1 = [];
  blocks.forEach((b) => {
    if (b.type === 'heading') {
      pass1.push(b);
      return;
    }
    if (b.type === 'bullet') {
      if (isAdminText(b.text, meta)) removed.push(b.text);
      else pass1.push(b);
      return;
    }
    const sentences = splitSentences(b.text);
    const kept = sentences.filter((s) => !isAdminText(s, meta));
    sentences.filter((s) => !kept.includes(s)).forEach((s) => removed.push(s));
    if (kept.length) pass1.push(kept.length === sentences.length ? b : { ...b, text: kept.join(' ') });
  });

  // 2) Front matter: everything before the first substantial content block,
  //    except the heading that introduces it.
  const firstContent = pass1.findIndex((b) => (b.type === 'para' || b.type === 'bullet') && wordsIn(b.text) >= SUBSTANTIAL_WORDS);
  let start = 0;
  if (firstContent > 0) {
    start = pass1[firstContent - 1].type === 'heading' ? firstContent - 1 : firstContent;
    pass1.slice(0, start).forEach((b) => removed.push(b.text));
  }

  // 3) Administrative sections.
  const out = [];
  let skipSection = false;
  pass1.slice(start).forEach((b) => {
    if (b.type === 'heading') {
      skipSection = isAdminHeading(b.text) || isCourseTitle(b.text, meta);
      if (skipSection) removed.push(b.text);
      else out.push(b);
      return;
    }
    if (skipSection) removed.push(b.text);
    else out.push(b);
  });

  const keptHeadings = new Set(out.filter((b) => b.type === 'heading').map((b) => b.text));
  out.forEach((b) => {
    if (b.type !== 'heading' && b.section && !keptHeadings.has(b.section)) b.section = '';
  });
  return { blocks: out, removed };
}
