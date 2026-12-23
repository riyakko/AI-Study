/**
 * AI Study Tutor.
 *
 * With an LLM configured, the tutor answers through the model, grounded in the
 * source text, the generated glossary and the learner's weak spots.
 * Without one, a deterministic local tutor handles the quick-prompt intents
 * (weak spots, definition drills, cram sheet, summary) and answers free-form
 * questions by retrieving the most relevant sentences from the source.
 */
import { chatComplete, getLlmConfig, isLlmConfigured } from './llmClient.js';
import { findWeakSpots, computeProgress, pct } from './progress.js';
import {
  toBlocks,
  blocksToSentences,
  contentTokens,
  stem,
  keywordOverlap,
  termRegex,
  truncate,
  shuffle,
} from './textUtils.js';

export const QUICK_PROMPTS = [
  { id: 'weak', label: 'Summarize weak spots', prompt: 'Summarize my weak spots and tell me what to review next.' },
  { id: 'define', label: 'Quiz me on definitions', prompt: 'Quiz me on definitions, one at a time.' },
  { id: 'cram', label: "Explain like I'm cramming", prompt: "Explain this material like I'm cramming the night before the exam." },
  { id: 'summary', label: 'Give me the big picture', prompt: 'Give me the big picture of this material in a few sentences.' },
  { id: 'mnemonic', label: 'Make a mnemonic', prompt: 'Create a memorable mnemonic for the key terms.' },
];

/**
 * Get the tutor's reply.
 * @param {{set:object, history:{role:string,content:string}[], message:string, tutorState:object, signal?:AbortSignal}} args
 * @returns {Promise<{content:string, tutorState:object, engine:'ai'|'local', notice?:string}>}
 */
export async function getTutorReply({ set, history, message, tutorState = {}, signal }) {
  const config = getLlmConfig();
  if (isLlmConfigured(config)) {
    try {
      const content = await chatComplete({
        system: buildSystemPrompt(set, config.maxChars),
        messages: [...history.slice(-12), { role: 'user', content: message }].map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
        maxTokens: 1200,
        temperature: 0.4,
        signal,
      });
      return { content: content.trim(), tutorState: {}, engine: 'ai' };
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      const local = localTutorReply({ set, message, tutorState });
      return { ...local, notice: `${err.message} Answered with the offline tutor.` };
    }
  }
  return localTutorReply({ set, message, tutorState });
}

function buildSystemPrompt(set, maxChars) {
  const { reviewer, source } = set;
  const weak = findWeakSpots(set);
  const progress = computeProgress(set);
  const sourceText = (source.text || '').slice(0, Math.min(maxChars, 40000));
  const glossary = reviewer.studyGuide.glossary.map((g) => `- ${g.term}: ${g.definition}`).join('\n');
  const weakList = [
    ...weak.weakTopics.map((t) => `- Weak topic: ${t.title} (${pct(t.score)} over ${t.attempts} practice attempts)`),
    ...weak.learningCards.map((c) => `- Flashcard still learning: ${c.front}`),
    ...weak.missedQuiz.map((q) => `- Missed quiz question: ${q.question} (correct: ${q.options[q.answerIndex]})`),
    ...weak.missedCloze.map((c) => `- Missed recall: ${c.sentence} (answer: ${c.answer})`),
  ]
    .slice(0, 25)
    .join('\n');

  return `You are a patient, encouraging study tutor helping a student review "${set.title}".

Rules:
- Ground every answer in the SOURCE MATERIAL and GLOSSARY below. If something is not covered, say so plainly and offer what the material does cover.
- Be concise and scannable: short paragraphs, bullets for lists, **bold** for key terms.
- When quizzing, ask ONE question at a time, wait for the answer, then give feedback and the correct answer.
- Use the learner's weak spots to prioritise what to review.

LEARNER PROGRESS: ${progress.cardsMastered}/${progress.cardsTotal} flashcards mastered; best quiz score ${pct(progress.quizBest)}; ${progress.clozeCorrect}/${progress.clozeTotal} recall items correct.

WEAK SPOTS:
${weakList || '- None recorded yet.'}

GLOSSARY:
${glossary || '- (none extracted)'}

SUMMARY:
${reviewer.studyGuide.summary}

SOURCE MATERIAL${source.text && source.text.length > sourceText.length ? ' (truncated)' : ''}:
"""
${sourceText || '(Source text not stored — rely on the glossary and summary.)'}
"""`;
}

/* ------------------------------------------------------------------------ */
/* Offline tutor                                                            */
/* ------------------------------------------------------------------------ */

const sentenceCache = new Map();
const MAX_SENTENCE_CACHE = 10;
function getSentences(set) {
  const key = set.id + ':' + (set.source.text || '').length;
  if (!sentenceCache.has(key)) {
    const fromSource = set.source.text ? blocksToSentences(toBlocks(set.source.text)) : [];
    // Fall back to the reviewer content when the source text was trimmed from storage.
    const fallback = [
      ...set.reviewer.studyGuide.takeaways,
      ...set.reviewer.studyGuide.glossary.map((g) => `${g.term}: ${g.definition}`),
      ...set.reviewer.flashcards.map((c) => `${c.front} — ${c.back}`),
    ].map((text) => ({ text, section: '' }));
    if (sentenceCache.size >= MAX_SENTENCE_CACHE) {
      const oldestKey = sentenceCache.keys().next().value;
      sentenceCache.delete(oldestKey);
    }
    sentenceCache.set(key, fromSource.length ? fromSource : fallback);
  }
  return sentenceCache.get(key);
}

function detectIntent(message, tutorState) {
  const m = message.toLowerCase().trim();
  if (tutorState.pending?.type === 'define') {
    if (/^(skip|pass|idk|i don'?t know|no idea|reveal|show)/.test(m)) return 'define-skip';
    if (/^(stop|quit|end|done|exit)\b/.test(m)) return 'define-stop';
    return 'define-answer';
  }
  if (/weak|struggl|review next|what should i (study|review)/.test(m)) return 'weak';
  if (/quiz me|definition|test me|drill|ask me/.test(m)) return 'define';
  if (/^(next|another|again|more)\b/.test(m) && tutorState.lastIntent === 'define') return 'define';
  if (/cram|eli5|like i'?m five|night before|quick review|tl;?dr/.test(m)) return 'cram';
  if (/mnemonic|memor/.test(m)) return 'mnemonic';
  if (/summar|big picture|overview|main idea/.test(m)) return 'summary';
  return 'ask';
}

export function localTutorReply({ set, message, tutorState = {} }) {
  const intent = detectIntent(message, tutorState);
  const { reviewer } = set;
  const guide = reviewer.studyGuide;
  const reply = (content, state = {}) => ({ content, tutorState: { ...state, lastIntent: intent.startsWith('define') ? 'define' : intent }, engine: 'local' });

  switch (intent) {
    case 'weak': {
      const weak = findWeakSpots(set);
      const progress = computeProgress(set);
      if (!weak.total) {
        return reply(
          `No weak spots recorded yet — nice. You've mastered **${progress.cardsMastered}/${progress.cardsTotal}** flashcards` +
            (progress.quizAttempts ? ` and your best quiz score is **${pct(progress.quizBest)}**.` : '.') +
            `\n\nTo surface weak spots, mark cards as **Still learning** in Flashcards or take the **Practice Quiz**. Want me to quiz you on definitions now?`,
        );
      }
      const lines = ['Here’s what to focus on next:'];
      if (weak.weakTopics.length) {
        lines.push(`\n**Topics to practise (${weak.weakTopics.length})**`);
        weak.weakTopics.slice(0, 5).forEach((t) => lines.push(`- **${t.title}** — ${pct(t.score)} (${t.level.label.toLowerCase()}); open *Learn* and run its practice again`));
      }
      if (weak.learningCards.length) {
        lines.push(`\n**Flashcards still learning (${weak.learningCards.length})**`);
        weak.learningCards.slice(0, 6).forEach((c) => lines.push(`- **${truncate(c.front, 80)}** — ${truncate(c.back, 140)}`));
      }
      if (weak.missedQuiz.length) {
        lines.push(`\n**Quiz questions you missed (${weak.missedQuiz.length})**`);
        weak.missedQuiz.slice(0, 5).forEach((q) => lines.push(`- ${truncate(q.question, 110)} → **${q.options[q.answerIndex]}**`));
      }
      if (weak.missedCloze.length) {
        lines.push(`\n**Recall items to retry (${weak.missedCloze.length})**`);
        weak.missedCloze.slice(0, 5).forEach((c) => lines.push(`- ${c.sentence.replace('_____', `**${c.answer}**`)}`));
      }
      lines.push('\nTip: review these, then say “quiz me on definitions” to test yourself.');
      return reply(lines.join('\n'));
    }

    case 'define': {
      const pool = guide.glossary.length
        ? guide.glossary
        : reviewer.flashcards.map((c) => ({ term: c.front, definition: c.back }));
      if (!pool.length) return reply('I couldn’t find defined terms in this material. Try asking me a question about it instead.');
      const asked = new Set(tutorState.asked || []);
      // Prioritise terms whose flashcards are still being learned.
      const learning = new Set(
        reviewer.flashcards.filter((c) => set.progress.cards[c.id] === 'learning').map((c) => c.front.toLowerCase()),
      );
      const remaining = pool.filter((g) => !asked.has(g.term));
      const candidates = remaining.length ? remaining : pool;
      const prioritized = [...candidates.filter((g) => learning.has(g.term.toLowerCase())), ...shuffle(candidates)];
      const pick = prioritized[0];
      const nextAsked = remaining.length ? [...asked, pick.term] : [pick.term];
      return reply(
        `**Define:** ${pick.term}\n\nType your answer in your own words (or say “skip”).`,
        { pending: { type: 'define', term: pick.term, definition: pick.definition }, asked: nextAsked, score: tutorState.score || { right: 0, total: 0 } },
      );
    }

    case 'define-answer':
    case 'define-skip': {
      const { term, definition } = tutorState.pending;
      const score = { ...(tutorState.score || { right: 0, total: 0 }) };
      score.total += 1;
      let verdict;
      if (intent === 'define-skip') verdict = `No problem — here it is.`;
      else {
        const overlap = keywordOverlap(message, definition);
        if (overlap >= 0.45) {
          verdict = '✅ **Nice — that captures it.**';
          score.right += 1;
        } else if (overlap >= 0.2) {
          verdict = '🟡 **Partially right.** You’ve got some of the key ideas.';
          score.right += 0.5;
        } else verdict = '❌ **Not quite.**';
      }
      return reply(
        `${verdict}\n\n**${term}:** ${definition}\n\nScore so far: ${score.right}/${score.total}. Say **next** for another, or **stop** to finish.`,
        { asked: tutorState.asked, score },
      );
    }

    case 'define-stop': {
      const s = tutorState.score || { right: 0, total: 0 };
      return reply(`Drill finished — you scored **${s.right}/${s.total}**. Mark any shaky terms as *Still learning* in Flashcards so they show up in your weak spots.`);
    }

    case 'cram': {
      const lines = ['**Cram sheet — the essentials:**', '', `**Big idea:** ${truncate(guide.summary, 320)}`, ''];
      if (guide.glossary.length) {
        lines.push('**Must-know terms**');
        guide.glossary.slice(0, 8).forEach((g) => lines.push(`- **${g.term}** — ${truncate(g.definition, 110)}`));
        lines.push('');
      }
      if (guide.takeaways.length) {
        lines.push('**Remember**');
        guide.takeaways.slice(0, 5).forEach((t) => lines.push(`- ${truncate(t, 140)}`));
      }
      lines.push('', 'Last step: run the Practice Quiz once — retrieval beats rereading.');
      return reply(lines.join('\n'));
    }

    case 'mnemonic': {
      const terms = (guide.glossary.length ? guide.glossary.map((g) => g.term) : guide.keyTerms).slice(0, 6);
      if (terms.length < 2) return reply('There aren’t enough key terms for a mnemonic here. Try “quiz me on definitions” instead.');
      const letters = terms.map((t) => t[0].toUpperCase()).join('');
      return reply(
        `**Acronym:** ${letters}\n\n${terms.map((t) => `- **${t[0].toUpperCase()}** — ${t}`).join('\n')}\n\nTry turning **${letters}** into a silly sentence where each word starts with those letters — the weirder, the stickier.`,
      );
    }

    case 'summary':
      return reply(
        `**The big picture:** ${guide.summary}\n\n${guide.takeaways.length ? `**Key takeaways**\n${guide.takeaways.slice(0, 5).map((t) => `- ${t}`).join('\n')}` : ''}`.trim(),
      );

    default:
      return reply(answerFromSource(set, message));
  }
}

/** Retrieve the best-matching sentences for a free-form question. */
function answerFromSource(set, question) {
  const guide = set.reviewer.studyGuide;
  const qTokens = new Set(contentTokens(question).map(stem));
  const parts = [];

  // Direct glossary hit: "what is X?"
  const termHit = guide.glossary.find((g) => termRegex(g.term).test(question));
  if (termHit) parts.push(`**${termHit.term}:** ${termHit.definition}`);

  if (!qTokens.size && !termHit) {
    return 'Ask me anything about your material — e.g. “What is …?”, “How does … work?”, or tap a quick prompt below.';
  }

  const scored = getSentences(set)
    .map((s) => {
      const tokens = contentTokens(s.text).map(stem);
      const hits = tokens.filter((t) => qTokens.has(t));
      const unique = new Set(hits).size;
      return { ...s, score: unique * 2 + hits.length * 0.3 - tokens.length * 0.01 };
    })
    .filter((s) => s.score > 1.5 && (!termHit || s.text !== termHit.definition))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  if (scored.length) {
    parts.push(`${termHit ? '\n' : ''}**From your notes:**`);
    scored.forEach((s) => parts.push(`- ${truncate(s.text, 260)}${s.section ? ` *(${s.section})*` : ''}`));
  }

  if (!parts.length) {
    const suggestions = (guide.keyTerms.length ? guide.keyTerms : guide.glossary.map((g) => g.term)).slice(0, 5);
    return `I couldn’t find that in your uploaded material.${suggestions.length ? `\n\nTopics it does cover: ${suggestions.map((t) => `**${t}**`).join(', ')}.` : ''}\n\n*Tip: switch to Gemini AI in Study Engine settings for open-ended explanations.*`;
  }
  return parts.join('\n');
}
