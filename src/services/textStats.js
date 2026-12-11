import { countWords, splitSentences, normalizeText } from './textUtils.js';

/** Average adult silent-reading speed for study material (words per minute). */
const READING_WPM = 238;
/** Active study (reading + note-taking + recall) runs ~2.5× slower than reading. */
const STUDY_FACTOR = 2.5;

/**
 * Compute size and time estimates for a source document.
 * @param {string} text
 * @returns {{characters:number, words:number, sentences:number, readingMinutes:number, studyMinutes:number}}
 */
export function computeStats(text = '') {
  const clean = normalizeText(text);
  const words = countWords(clean);
  const readingMinutes = words ? Math.max(1, Math.round(words / READING_WPM)) : 0;
  return {
    characters: clean.length,
    words,
    sentences: clean ? splitSentences(clean.replace(/\n+/g, ' ')).length : 0,
    readingMinutes,
    studyMinutes: words ? Math.max(5, Math.round(readingMinutes * STUDY_FACTOR)) : 0,
  };
}

/** "75" → "1 h 15 min", "8" → "8 min". */
export function formatMinutes(minutes = 0) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatNumber(n = 0) {
  return new Intl.NumberFormat().format(n);
}
