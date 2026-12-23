/**
 * localStorage persistence plus JSON export/import for study sets.
 *
 * Everything lives under one versioned key so the whole library loads in one
 * read. Writes are guarded: if the browser quota is exceeded, the oldest sets'
 * source text is trimmed (their decks/progress are kept) and the write retried.
 */
import { normalizeReviewer } from './reviewerGenerator.js';
import { computeStats } from './textStats.js';
import { uid } from './textUtils.js';
import { attachSourceReferences, persistSourceReferences } from './sourceReferences.js';

const STORAGE_KEY = 'ai-reviewer:library:v1';
export const EXPORT_SCHEMA = 'ai-reviewer/study-set';
export const EXPORT_VERSION = 1;
/** Max source characters kept per set in storage (keeps the library under quota). */
export const MAX_STORED_SOURCE = 150000;

export function emptyProgress() {
  return {
    cards: {}, // cardId → 'learning' | 'mastered'
    cardReviews: {}, // cardId → { dueAt, intervalDays, repetitions, lastReviewedAt }
    activity: [], // bounded, dated study events used by progress trends
    quizAttempts: [], // [{ score, total, at }]
    quizAnswers: {}, // questionId → chosen index (latest attempt)
    cloze: {}, // clozeId → { correct: boolean, attempts: number }
    focusMinutes: 0, // from the Pomodoro timer
    pomodoros: 0,
    // topicId → { attempts: [{ score, total, at, byDifficulty }], seen: { questionId: { correct, n } } }
    topics: {},
  };
}

/** Build a new study set record. */
export function createStudySet({ source, reviewer, meta, courseMeta }) {
  const now = new Date().toISOString();
  const text = source.text || '';
  const storedText = text.slice(0, MAX_STORED_SOURCE);
  return {
    id: uid('set'),
    title: reviewer.title,
    createdAt: now,
    updatedAt: now,
    lastStudiedAt: now,
    source: {
      name: source.name || 'Pasted notes',
      type: source.type || 'text',
      pages: source.pages,
      text: storedText,
      truncated: text.length > MAX_STORED_SOURCE,
      references: persistSourceReferences(storedText, source.references || []),
      stats: source.stats || computeStats(text),
      courseMeta: courseMeta || { codes: [], titles: [] }, // identifies the course itself; kept out of questions
    },
    reviewer,
    meta: meta || { engine: 'local' },
    progress: emptyProgress(),
    chat: [],
  };
}

/* ------------------------------------------------------------------------ */
/* Library load/save                                                        */
/* ------------------------------------------------------------------------ */

export function loadLibrary() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { sets: [], activeId: null };
    const parsed = JSON.parse(raw);
    const sets = Array.isArray(parsed.sets) ? parsed.sets.map(sanitizeSet).filter(Boolean) : [];
    const activeId = sets.some((s) => s.id === parsed.activeId) ? parsed.activeId : null;
    return { sets, activeId };
  } catch {
    return { sets: [], activeId: null };
  }
}

/**
 * Persist the library. Returns { ok, trimmed, error }.
 * On quota errors, progressively drops source text from the oldest sets.
 */
export function saveLibrary(library) {
  const attempt = (lib) => localStorage.setItem(STORAGE_KEY, JSON.stringify(lib));
  try {
    attempt(library);
    return { ok: true };
  } catch (err) {
    if (!isQuotaError(err)) return { ok: false, error: 'Browser storage is unavailable.' };
  }
  // Trim source text from oldest → newest until it fits.
  const sets = [...library.sets].sort((a, b) => a.lastStudiedAt.localeCompare(b.lastStudiedAt));
  const trimmedSets = library.sets.map((s) => ({ ...s, source: { ...s.source } }));
  for (const s of sets) {
    const target = trimmedSets.find((t) => t.id === s.id);
    if (!target.source.text) continue;
    target.source.text = '';
    target.source.references = [];
    target.source.truncated = true;
    try {
      attempt({ ...library, sets: trimmedSets });
      return { ok: true, trimmed: true, library: { ...library, sets: trimmedSets } };
    } catch (err) {
      if (!isQuotaError(err)) break;
    }
  }
  return { ok: false, error: 'Storage is full. Export and delete some study sets to free space.' };
}

function isQuotaError(err) {
  return err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
}

/* ------------------------------------------------------------------------ */
/* Export / import                                                          */
/* ------------------------------------------------------------------------ */

export function isStudySetExport(data) {
  return Boolean(data && data.schema === EXPORT_SCHEMA && data.set && data.set.reviewer);
}

/** Trigger a browser download of a study set as JSON. */
export function exportStudySet(set) {
  const payload = { schema: EXPORT_SCHEMA, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), set };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safe = (set.title || 'study-set').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase();
  a.href = url;
  a.download = `${safe || 'study-set'}.reviewer.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Validate an exported payload and return a fresh set (new id, keeps progress). */
export function importStudySet(data) {
  if (!isStudySetExport(data)) throw new Error('This file is not a Reviewer study-set export.');
  const set = sanitizeSet({ ...data.set, id: uid('set') });
  if (!set) throw new Error('The study set in this file is incomplete or corrupted.');
  return { ...set, title: set.title, updatedAt: new Date().toISOString() };
}

/** Defensive normalisation of a stored/imported set. Returns null if unusable. */
function sanitizeSet(set) {
  if (!set || typeof set !== 'object' || !set.reviewer) return null;
  const reviewer = normalizeReviewer(set.reviewer, set.title || 'Imported set');
  if (!reviewer.flashcards.length && !reviewer.quiz.length && !reviewer.studyGuide.summary) return null;
  const progress = { ...emptyProgress(), ...(set.progress || {}) };
  if (!progress.topics || typeof progress.topics !== 'object') progress.topics = {};
  if (!progress.cardReviews || typeof progress.cardReviews !== 'object') progress.cardReviews = {};
  if (!Array.isArray(progress.activity)) progress.activity = [];
  const now = new Date().toISOString();
  const text = typeof set.source?.text === 'string' ? set.source.text : '';
  const validReferences = Array.isArray(set.source?.references)
    ? set.source.references.filter(
        (reference) =>
          Number.isInteger(reference.start) &&
          Number.isInteger(reference.end) &&
          reference.start >= 0 &&
          reference.end > reference.start &&
          reference.end <= text.length,
      )
    : [];
  const hasCitations =
    Boolean(reviewer.studyGuide.summarySource) ||
    reviewer.flashcards.some((c) => c.sourceRef) ||
    reviewer.quiz.some((q) => q.sourceRef) ||
    reviewer.cloze.some((c) => c.sourceRef);
  return {
    id: set.id || uid('set'),
    title: String(set.title || reviewer.title),
    createdAt: set.createdAt || now,
    updatedAt: set.updatedAt || now,
    lastStudiedAt: set.lastStudiedAt || set.updatedAt || now,
    source: {
      name: set.source?.name || 'Imported',
      type: set.source?.type || 'text',
      pages: set.source?.pages,
      text,
      truncated: Boolean(set.source?.truncated),
      references: validReferences,
      stats: set.source?.stats || computeStats(text),
      courseMeta: set.source?.courseMeta || { codes: [], titles: [] },
    },
    reviewer:
      text && !hasCitations
        ? attachSourceReferences(reviewer, {
            text,
            name: set.source?.name || 'Imported',
            references: validReferences,
          })
        : reviewer,
    meta: set.meta || { engine: 'local' },
    progress,
    chat: Array.isArray(set.chat)
      ? set.chat
          .filter((m) => m && m.role && typeof m.content === 'string')
          .map((m) => ({ ...m, sourceRef: m.sourceRef?.quote ? m.sourceRef : undefined }))
      : [],
  };
}
