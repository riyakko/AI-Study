/**
 * Topic segmentation.
 *
 * Splits cleaned blocks into study TOPICS — the units for per-topic practice
 * and progress tracking. Uses the document's own headings when it has them
 * (docx headings, slide titles, markdown/PDF headings), merges thin sections
 * so every topic has enough material for a 10+ question bank, and falls back
 * to even chunks named after their strongest key phrase when there are no
 * headings (pasted notes).
 */
import { blocksToSentences, countWords, capitalize, truncate, uid } from './textUtils.js';

const MIN_TOPIC_SENTENCES = 5;
const MAX_TOPICS = 10;
const CHUNK_TARGET = 12;

/** Segments by heading level; `level` is the shallowest level with ≥2 headings (else 2). */
function segmentByHeadings(blocks) {
  const levels = blocks.filter((b) => b.type === 'heading').map((b) => b.level || 2);
  if (!levels.length) return null;
  const counts = new Map();
  levels.forEach((l) => counts.set(l, (counts.get(l) || 0) + 1));
  const topicLevel = [...counts.keys()].sort((a, b) => a - b).find((l) => counts.get(l) >= 2) ?? Math.max(...levels);

  const segments = [];
  let current = { title: '', blocks: [] };
  blocks.forEach((b) => {
    if (b.type === 'heading' && (b.level || 2) <= topicLevel) {
      if (current.blocks.length || current.title) segments.push(current);
      current = { title: b.text, blocks: [] };
    } else current.blocks.push(b);
  });
  if (current.blocks.length || current.title) segments.push(current);
  return segments.filter((s) => s.blocks.some((b) => b.type !== 'heading'));
}

const sentenceTotal = (seg) => blocksToSentences(seg.blocks).length;

/** Merge the smallest adjacent segments until all are big enough and there are ≤ MAX_TOPICS. */
function mergeSmall(segments) {
  const segs = segments.map((s) => ({ ...s, titles: s.title ? [s.title] : [], blocks: [...s.blocks] }));
  const merge = (i) => {
    const a = segs[i];
    const b = segs[i + 1];
    segs.splice(i, 2, { title: a.title || b.title, titles: [...a.titles, ...b.titles], blocks: [...a.blocks, ...b.blocks] });
  };
  for (;;) {
    if (segs.length <= 1) break;
    const sizes = segs.map(sentenceTotal);
    const smallest = sizes.indexOf(Math.min(...sizes));
    const tooMany = segs.length > MAX_TOPICS;
    if (sizes[smallest] >= MIN_TOPIC_SENTENCES && !tooMany) break;
    // Merge the small segment with its smaller neighbour.
    const left = smallest > 0 ? sizes[smallest - 1] : Infinity;
    const right = smallest < segs.length - 1 ? sizes[smallest + 1] : Infinity;
    merge(left <= right ? smallest - 1 : smallest);
  }
  return segs;
}

function topicTitle(seg, index) {
  const titles = [...new Set(seg.titles?.length ? seg.titles : seg.title ? [seg.title] : [])];
  if (!titles.length) return `Topic ${index + 1}`;
  if (titles.length === 1) return truncate(titles[0], 60);
  if (titles.length === 2) return truncate(`${titles[0]} & ${titles[1]}`, 70);
  return truncate(`${titles[0]}, ${titles[1]} & ${titles.length - 2} more`, 70);
}

/** Heading-less text: even chunks at paragraph boundaries, titled by key phrase. */
function chunkBlocks(blocks, nameChunk) {
  const body = blocks.filter((b) => b.type !== 'heading');
  const total = blocksToSentences(body).length;
  const n = Math.max(1, Math.min(8, Math.round(total / CHUNK_TARGET)));
  const target = total / n;
  const chunks = [];
  let current = [];
  let count = 0;
  body.forEach((b) => {
    current.push(b);
    count += blocksToSentences([b]).length;
    if (count >= target && chunks.length < n - 1) {
      chunks.push(current);
      current = [];
      count = 0;
    }
  });
  if (current.length) chunks.push(current);
  return chunks.map((bs, i) => ({ title: nameChunk(bs, i), titles: [], blocks: bs }));
}

/**
 * @param {object[]} blocks cleaned blocks (see contentFilter.cleanBlocks)
 * @param {(blocks:object[], index:number)=>string} nameChunk title generator for heading-less chunks
 * @returns {{id:string,title:string,blocks:object[],sentences:object[]}[]}
 */
export function buildTopicSegments(blocks, nameChunk) {
  let segments = segmentByHeadings(blocks);
  if (!segments || segments.length < 2) {
    const total = blocksToSentences(blocks).length;
    if (total >= CHUNK_TARGET * 1.5) segments = chunkBlocks(blocks, nameChunk); // long text with ≤1 heading
    else if (!segments?.length) {
      const heading = blocks.find((b) => b.type === 'heading');
      segments = [{ title: heading?.text || nameChunk(blocks, 0), blocks: blocks.filter((b) => b.type !== 'heading') }];
    }
  }
  const merged = mergeSmall(segments);
  // Disambiguate duplicate titles.
  const used = new Map();
  return merged.map((seg, i) => {
    let title = topicTitle(seg, i);
    const n = (used.get(title) || 0) + 1;
    used.set(title, n);
    if (n > 1) title = `${title} (${n})`;
    return { id: uid('topic'), title: capitalize(title), blocks: seg.blocks, sentences: blocksToSentences(seg.blocks) };
  });
}

export { countWords };
