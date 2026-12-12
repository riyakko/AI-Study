import { useEffect, useMemo, useState } from 'react';
import { Play, Route, Plus, Loader2, Target, AlertTriangle, Wand2 } from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import TopicSession from './TopicSession.jsx';
import { LevelBadge, DeltaBadge, DifficultyMix, barToneFor } from './LearningBits.jsx';
import { learningProgress, pct } from '../../services/progress.js';
import { generateTopicQuestions, buildTopicsForSet, MIN_TOPIC_QUESTIONS } from '../../services/reviewerGenerator.js';

/**
 * "Learn" mode: per-topic practice banks (≥ 10 questions each) with progress
 * tracking. Start one topic, or run the whole learning path and finish with a
 * full progress report.
 */
export default function TopicLearning({ set, lib, onRecord, onNotify, onAskTutor, jumpRequest, onConsumeJump }) {
  const [session, setSession] = useState(null); // { queue: string[], mode: 'single' | 'path' }
  const [busyTopic, setBusyTopic] = useState(null);
  const [building, setBuilding] = useState(false);
  const topics = set.reviewer.topics || [];
  const learning = useMemo(() => learningProgress(set), [set]);

  useEffect(() => {
    if (!jumpRequest?.topicId || !topics.some((topic) => topic.id === jumpRequest.topicId)) return;
    setSession({ queue: [jumpRequest.topicId], mode: 'single', nonce: jumpRequest.nonce });
    onConsumeJump?.();
  }, [jumpRequest, topics, onConsumeJump]);

  const updateTopics = (updater) =>
    lib.updateSet(set.id, (s) => ({ ...s, reviewer: { ...s.reviewer, topics: updater(s.reviewer.topics || []) } }));

  const addMore = async (topic) => {
    setBusyTopic(topic.id);
    try {
      const { questions, engine, notice } = await generateTopicQuestions(set, topic, { count: MIN_TOPIC_QUESTIONS });
      if (!questions.length) {
        onNotify('No further distinct questions could be made from this topic’s material.', 'warning');
        return;
      }
      updateTopics((ts) => ts.map((t) => (t.id === topic.id ? { ...t, questions: [...t.questions, ...questions] } : t)));
      onNotify(notice || `Added ${questions.length} new ${engine === 'local' ? '' : 'AI '}questions to “${topic.title}”.`, notice ? 'warning' : 'success');
    } catch (err) {
      if (err?.name !== 'AbortError') onNotify(err.message || 'Could not generate questions.', 'error');
    } finally {
      setBusyTopic(null);
    }
  };

  const buildMissingTopics = () => {
    setBuilding(true);
    setTimeout(() => {
      const built = buildTopicsForSet(set);
      if (!built.length) onNotify('This set’s source text is no longer stored, so topics can’t be built. Regenerate it from the original file.', 'warning');
      else updateTopics(() => built);
      setBuilding(false);
    }, 30);
  };

  if (session) {
    return (
      <TopicSession
        key={session.queue.join('-') + session.nonce}
        set={set}
        queue={session.queue}
        mode={session.mode}
        onRecord={onRecord}
        onExit={() => setSession(null)}
        onAskTutor={onAskTutor}
      />
    );
  }

  if (!topics.length) {
    return (
      <div className="card mx-auto max-w-2xl p-8 text-center">
        <Wand2 className="mx-auto mb-3 h-8 w-8 text-ink-600" />
        <h3 className="text-xl font-semibold">Build topic practice</h3>
        <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
          This set was created before topic practice existed. Split it into topics, each with a bank of at least {MIN_TOPIC_QUESTIONS} questions, so you can track what you’ve learned.
        </p>
        <button className="btn-primary mt-5" onClick={buildMissingTopics} disabled={building}>
          {building ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Build topics
        </button>
      </div>
    );
  }

  const start = (queue, mode) => setSession({ queue, mode, nonce: Date.now() });
  const next = learning.nextUp;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-700">Learning progress</p>
            <p className="mt-1 font-serif text-4xl font-semibold text-stone-900">{pct(learning.overall)}</p>
            <p className="text-sm text-stone-600">
              {learning.started}/{learning.topicCount} topics started · {learning.mastered} mastered · {learning.totalAttempts} practice rounds
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => start(topics.map((t) => t.id), 'path')}>
              <Route className="h-4 w-4" /> Start learning path
            </button>
            {next && (
              <button className="btn-secondary" onClick={() => start([next.topicId], 'single')}>
                <Target className="h-4 w-4" /> {next.attempts ? 'Practise weakest' : 'Next topic'}
              </button>
            )}
          </div>
        </div>
        <ProgressBar value={learning.overall} className="mt-4" ariaLabel="Overall learning progress" />
        <p className="mt-3 text-xs text-stone-500">
          Each topic has its own question bank of {MIN_TOPIC_QUESTIONS}+ concise questions (easy, medium and hard). A round asks 10 of them, favouring ones you missed. Finish a round — or the whole path — to see your progress report.
        </p>
      </section>

      <ul className="space-y-3">
        {topics.map((topic, i) => {
          const p = learning.items[i];
          const thin = topic.questions.length < MIN_TOPIC_QUESTIONS;
          return (
            <li key={topic.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-100 text-xs font-semibold text-stone-600">{i + 1}</span>
                    <h3 className="font-sans text-base font-semibold text-stone-900">{topic.title}</h3>
                    <LevelBadge level={p.level} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                    <span>{topic.questions.length} questions</span>
                    <DifficultyMix questions={topic.questions} />
                    {p.attempts > 0 && (
                      <span>
                        {p.attempts} round{p.attempts === 1 ? '' : 's'} · best{' '}
                        <span className="font-medium text-stone-600">{pct(p.best)}</span> · {p.secure}/{topic.questions.length} secured
                      </span>
                    )}
                    {p.change !== null && <DeltaBadge delta={p.change} />}
                  </div>
                  {thin && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> Only {topic.questions.length} questions could be made from this topic’s material.
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <button className="btn-secondary btn-sm" onClick={() => addMore(topic)} disabled={busyTopic === topic.id} title="Generate more questions for this topic">
                    {busyTopic === topic.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} More
                  </button>
                  <button className="btn-primary btn-sm" onClick={() => start([topic.id], 'single')} disabled={!topic.questions.length}>
                    <Play className="h-3.5 w-3.5" /> {p.attempts ? 'Practise' : 'Start'}
                  </button>
                </div>
              </div>
              <ProgressBar value={p.score} size="sm" tone={barToneFor(p.level)} className="mt-3" ariaLabel={`${topic.title} progress`} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
