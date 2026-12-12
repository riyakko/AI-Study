import { contentTokens, normalizeText, splitSentences } from './textUtils.js';

export function buildSourceReferences(text, sourceName = 'Source') {
  let section = '';
  return normalizeText(text)
    .split(/\n{2,}/)
    .map((part, index) => {
      const headingLine = part.split('\n', 1)[0];
      let markerLength = 0;
      while (markerLength < 6 && headingLine[markerLength] === '#') markerLength += 1;
      if (markerLength > 0 && headingLine[markerLength] === ' ') section = headingLine.slice(markerLength + 1).trim();
      return { text: part, sourceName, location: section ? `Section: ${section}` : `Paragraph ${index + 1}` };
    })
    .filter((reference) => reference.text.trim());
}

export function persistSourceReferences(sourceText, references = []) {
  let cursor = 0;
  return references.flatMap((reference) => {
    const text = normalizeText(reference.text || '');
    let start = text ? sourceText.indexOf(text, cursor) : -1;
    let usedAnchor = false;
    if (start < 0 && reference.anchor) {
      start = sourceText.indexOf(`## ${reference.anchor}`, cursor);
      usedAnchor = start >= 0;
    }
    if (start < 0) return [];
    let end = start + text.length;
    if (usedAnchor) {
      const nextHeading = sourceText.indexOf('\n## ', start + 1);
      end = nextHeading < 0 ? sourceText.length : nextHeading;
    }
    if (end <= start) return [];
    cursor = end;
    return [{ start, end, sourceName: reference.sourceName || reference.name || 'Source', location: reference.location || '' }];
  });
}

function referenceCandidates(references, sourceText, sourceName) {
  const sourceRefs = references?.length ? references : [{ text: sourceText, sourceName, location: 'Source' }];
  return sourceRefs.flatMap((reference) => {
    const text = normalizeText(reference.text || sourceText.slice(reference.start, reference.end) || '');
    const sentences = splitSentences(text);
    return (sentences.length ? sentences : [text])
      .filter(Boolean)
      .map((quote) => ({ ...reference, quote: quote.slice(0, 360), tokens: new Set(contentTokens(quote)) }));
  });
}

function bestReference(text, candidates) {
  const tokens = new Set(contentTokens(text));
  if (tokens.size < 2) return null;
  let best = null;
  candidates.forEach((candidate) => {
    let shared = 0;
    tokens.forEach((token) => {
      if (candidate.tokens.has(token)) shared += 1;
    });
    const score = shared / tokens.size;
    if (shared >= 2 && score >= 0.18 && (!best || score > best.score)) best = { ...candidate, score };
  });
  if (!best) return null;
  return { sourceName: best.sourceName || sourceNameFrom(best), location: best.location || '', quote: best.quote };
}

function sourceNameFrom(reference) {
  return reference.name || 'Source';
}

export function findSourceReference(text, options = {}) {
  return bestReference(text, referenceCandidates(options.references, options.text || '', options.name || 'Source'));
}

/** Attach short, verbatim evidence excerpts to generated reviewer content. */
export function attachSourceReferences(reviewer, { text = '', name = '', references = [] } = {}) {
  const candidates = referenceCandidates(references, text, name);
  const cite = (content) => bestReference(content, candidates);
  const guide = reviewer.studyGuide || {};
  return {
    ...reviewer,
    studyGuide: {
      ...guide,
      summarySource: cite(guide.summary || ''),
      glossary: (guide.glossary || []).map((item) => ({ ...item, sourceRef: cite(`${item.term} ${item.definition}`) })),
    },
    flashcards: (reviewer.flashcards || []).map((card) => ({ ...card, sourceRef: cite(`${card.front} ${card.back}`) })),
    quiz: (reviewer.quiz || []).map((question) => ({
      ...question,
      sourceRef: cite(`${question.question} ${question.options?.[question.answerIndex] || ''} ${question.explanation || ''}`),
    })),
    cloze: (reviewer.cloze || []).map((item) => ({ ...item, sourceRef: cite(`${item.sentence} ${item.answer}`) })),
    topics: (reviewer.topics || []).map((topic) => ({
      ...topic,
      sourceRef: cite(topic.excerpt || topic.title),
      questions: (topic.questions || []).map((question) => ({
        ...question,
        sourceRef: cite(`${question.question} ${question.options?.[question.answerIndex] || ''} ${question.explanation || ''}`),
      })),
    })),
  };
}