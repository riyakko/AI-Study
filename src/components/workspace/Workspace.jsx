import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Layers,
  ListChecks,
  MessagesSquare,
  Download,
  Printer,
  FileText,
  RefreshCw,
  RotateCcw,
  MoreHorizontal,
  Pencil,
  Check,
  Loader2,
  Sparkles,
  Cpu,
  Timer,
  GraduationCap,
  Info,
  Minimize2,
  Play,
  Pause,
  ArrowLeft,
} from 'lucide-react';
import StudyGuide from './StudyGuide.jsx';
import Flashcards from './Flashcards.jsx';
import PracticeQuiz from './PracticeQuiz.jsx';
import Tutor from './Tutor.jsx';
import TopicLearning from './TopicLearning.jsx';
import ProgressBar from '../common/ProgressBar.jsx';
import Modal from '../common/Modal.jsx';
import ConfirmModal from '../common/ConfirmModal.jsx';
import SourceStats from '../ingest/SourceStats.jsx';
import { appendStudyActivity, computeProgress, dueCardCount, pct, scheduleCardReview } from '../../services/progress.js';
import { exportStudySet, emptyProgress } from '../../services/storage.js';
import { generateReviewer } from '../../services/reviewerGenerator.js';
import ProgressTrends from './ProgressTrends.jsx';

const MODES = [
  { id: 'guide', label: 'Study Guide', icon: BookOpen },
  { id: 'cards', label: 'Flashcards', icon: Layers },
  { id: 'learn', label: 'Learn', icon: GraduationCap },
  { id: 'quiz', label: 'Practice', icon: ListChecks },
  { id: 'tutor', label: 'Tutor', icon: MessagesSquare },
];

/** The study workspace for one set: header, progress, mode tabs and the active mode. */
export default function Workspace({ set, lib, onNotify, engineVersion, focusMode = false, onExitFocus, onOpenShortcuts, onBackToLibrary, pomodoro, modeRequest }) {
  const [mode, setMode] = useState('guide');

  useEffect(() => {
    if (modeRequest?.mode) setMode(modeRequest.mode);
  }, [modeRequest]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [weightInfoOpen, setWeightInfoOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(set.title);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);

  // Navigation requests from the interactive mastery bar or "Ask Tutor about this" buttons.
  const [cardJump, setCardJump] = useState(null);
  const [learningJump, setLearningJump] = useState(null);
  const [quizJump, setQuizJump] = useState(null);
  const [practiceSubMode, setPracticeSubMode] = useState(set.reviewer.quiz.length ? 'mcq' : 'cloze');
  const [tutorDraft, setTutorDraft] = useState(null);

  const { reviewer } = set;
  const progress = useMemo(() => computeProgress(set), [set]);
  const cardsDue = useMemo(
    () => dueCardCount(reviewer.flashcards, set.progress.cardReviews),
    [reviewer.flashcards, set.progress.cardReviews],
  );

  /* ------------------------------ handlers ------------------------------- */
  const setCardStatus = (cardId, status) =>
    lib.updateProgress(set.id, (p) => {
      const cards = { ...p.cards };
      const cardReviews = { ...p.cardReviews };
      let activity = p.activity || [];
      if (status) cards[cardId] = status;
      else delete cards[cardId];
      if (status) {
        cardReviews[cardId] = scheduleCardReview(cardReviews[cardId], status);
        activity = appendStudyActivity(activity, { type: 'card', cardId });
      } else delete cardReviews[cardId];
      return { ...p, cards, cardReviews, activity };
    });

  const editCard = (cardId, { front, back }) => {
    lib.updateSet(set.id, (s) => ({
      ...s,
      reviewer: {
        ...s.reviewer,
        flashcards: s.reviewer.flashcards.map((c) => (c.id === cardId ? { ...c, front, back } : c)),
      },
    }));
    onNotify('Flashcard updated.', 'success');
  };

  /** Store one finished topic round: attempt history + per-question seen/correct. */
  const recordTopicAttempt = (topicId, attempt) =>
    lib.updateProgress(set.id, (p) => {
      const rec = p.topics?.[topicId] || { attempts: [], seen: {} };
      const { correctById, ...summary } = attempt;
      const seen = { ...rec.seen };
      Object.entries(correctById).forEach(([qid, ok]) => {
        seen[qid] = { correct: ok, n: (seen[qid]?.n || 0) + 1 };
      });
      return {
        ...p,
        topics: { ...p.topics, [topicId]: { attempts: [...rec.attempts, summary].slice(-30), seen } },
        activity: appendStudyActivity(p.activity, { type: 'topic', topicId, score: attempt.score, total: attempt.total, at: attempt.at }),
      };
    });

  const recordQuiz = ({ score, total, answers, full }) =>
    lib.updateProgress(set.id, (p) => {
      const at = new Date().toISOString();
      return {
        ...p,
        quizAnswers: { ...p.quizAnswers, ...answers },
        quizAttempts: full ? [...p.quizAttempts, { score, total, at }].slice(-50) : p.quizAttempts,
        activity: appendStudyActivity(p.activity, { type: 'quiz', score, total, at }),
      };
    });

  const recordCloze = (id, correct) =>
    lib.updateProgress(set.id, (p) => {
      const at = new Date().toISOString();
      return {
        ...p,
        cloze: { ...p.cloze, [id]: { correct, attempts: (p.cloze[id]?.attempts || 0) + 1, at } },
        activity: appendStudyActivity(p.activity, { type: 'recall', score: correct ? 1 : 0, total: 1, at }),
      };
    });

  const saveTitle = () => {
    const t = titleDraft.trim();
    if (t && t !== set.title) lib.updateSet(set.id, (s) => ({ ...s, title: t, reviewer: { ...s.reviewer, title: t } }));
    setEditingTitle(false);
  };

  const askTutor = useCallback((promptText) => {
    setTutorDraft({ text: promptText, nonce: Date.now() });
    setMode('tutor');
  }, []);

  const jumpToCards = () => {
    const filter = progress.cardsLearning > 0 ? 'learning' : progress.cardsUnseen > 0 ? 'unseen' : 'all';
    setCardJump({ filter, nonce: Date.now() });
    setMode('cards');
  };

  const jumpToDueCards = () => {
    setCardJump({ filter: 'due', nonce: Date.now() });
    setMode('cards');
  };

  const jumpToRecommendedTopic = (topicId) => {
    setLearningJump({ topicId, nonce: Date.now() });
    setMode('learn');
  };

  const jumpToQuiz = () => {
    setQuizJump({ subMode: 'mcq', focusMissed: true, nonce: Date.now() });
    setMode('quiz');
  };

  const jumpToRecall = () => {
    setQuizJump({ subMode: 'cloze', focusUnmastered: true, nonce: Date.now() });
    setMode('quiz');
  };

  const runRegenerate = async () => {
    setRegenerating(true);
    try {
      const { reviewer: next, meta, courseMeta } = await generateReviewer(set.source.text, {
        source: { name: set.source.name, meta: set.source.courseMeta, references: set.source.references },
      });
      lib.updateSet(set.id, (s) => ({
        ...s,
        source: { ...s.source, courseMeta },
        reviewer: { ...next, title: s.title },
        meta,
        progress: { ...emptyProgress(), focusMinutes: s.progress.focusMinutes, pomodoros: s.progress.pomodoros },
      }));
      onNotify(meta.notice || 'Study kit regenerated.', meta.notice ? 'warning' : 'success');
    } catch (err) {
      onNotify(err.message || 'Regeneration failed.', 'error');
    } finally {
      setRegenerating(false);
    }
  };

  const regenerate = () => {
    setMenuOpen(false);
    if (!set.source.text) {
      onNotify('The original text for this set is no longer stored, so it can’t be regenerated.', 'warning');
      return;
    }
    setConfirmAction({
      title: 'Regenerate study kit?',
      message: 'New flashcards, quizzes, and topics will replace the current ones and your study progress for this set will reset.',
      confirmLabel: 'Regenerate',
      danger: true,
      onConfirm: runRegenerate,
    });
  };

  const engineBadge =
    set.meta?.engine === 'local'
      ? { icon: Cpu, text: 'Local extractor' }
      : { icon: Sparkles, text: `${set.meta?.engine === 'hybrid' ? 'AI + local' : 'AI'}${set.meta?.model ? ` · ${set.meta.model}` : ''}` };

  return (
    <div className={`mx-auto max-w-6xl px-4 sm:px-6 ${focusMode ? 'py-4' : 'py-6 lg:py-8'}`}>
      {focusMode ? (
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-stone-200/80 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="rounded-full bg-ink-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-700 ring-1 ring-ink-200">
              Focus
            </span>
            <h1 className="truncate font-sans text-sm font-semibold text-stone-800 sm:text-base">{set.title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {pomodoro && (
              <button
                type="button"
                className={`btn-secondary btn-sm tabular-nums ${
                  pomodoro.running
                    ? 'border-ink-300 bg-ink-50 text-ink-800 dark:border-ink-700 dark:bg-ink-950/70 dark:text-ink-200'
                    : ''
                }`}
                onClick={pomodoro.toggle}
                title={pomodoro.running ? 'Pause Pomodoro timer' : 'Start Pomodoro timer'}
              >
                {pomodoro.running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{pomodoro.formatted}</span>
              </button>
            )}
            {onOpenShortcuts && (
              <button
                className="btn-ghost h-8 w-8 p-0"
                onClick={onOpenShortcuts}
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-[11px] font-semibold leading-none">
                  ?
                </span>
              </button>
            )}
            <button className="btn-secondary btn-sm" onClick={onExitFocus} title="Exit Focus mode (Esc)">
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Exit Focus</span>
              <kbd className="hidden rounded border border-stone-300 bg-stone-50 px-1 py-0.5 font-sans text-[10px] text-stone-500 sm:inline">
                Esc
              </kbd>
            </button>
          </div>
        </div>
      ) : (
        <>
          {onBackToLibrary && (
            <button
              type="button"
              className="btn-ghost btn-sm -ml-2 mb-2 text-stone-500 hover:text-stone-900 dark:text-stone-400"
              onClick={onBackToLibrary}
            >
              <ArrowLeft className="h-3.5 w-3.5" /> All study sets
            </button>
          )}
          {/* Title row */}
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {editingTitle ? (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveTitle();
                  }}
                >
                  <input
                    className="input max-w-lg font-serif text-xl"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    autoFocus
                    onBlur={saveTitle}
                    aria-label="Study set title"
                  />
                  <button className="btn-secondary p-2" aria-label="Save title">
                    <Check className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <button
                  className="group flex items-center gap-2 text-left"
                  onClick={() => {
                    setTitleDraft(set.title);
                    setEditingTitle(true);
                  }}
                >
                  <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">{set.title}</h1>
                  <Pencil className="h-4 w-4 text-stone-300 group-hover:text-stone-500" />
                </button>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                <span className="pill">
                  <FileText className="h-3.5 w-3.5 text-stone-400" /> {set.source.name}
                </span>
                <span className="pill">
                  <engineBadge.icon className="h-3.5 w-3.5 text-stone-400" /> {engineBadge.text}
                </span>
                {set.progress.focusMinutes > 0 && (
                  <span className="pill">
                    <Timer className="h-3.5 w-3.5 text-stone-400" /> {set.progress.focusMinutes} focus min
                  </span>
                )}
              </div>
            </div>

            <div className="relative flex items-center gap-2">
              <button className="btn-secondary btn-sm" onClick={() => exportStudySet(set)}>
                <Download className="h-4 w-4" /> <span className="hidden sm:inline">Export</span>
              </button>
              <button className="btn-secondary btn-sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> <span className="hidden sm:inline">Print summary</span>
              </button>
              <button className="btn-secondary btn-sm px-2" onClick={() => setMenuOpen((o) => !o)} aria-label="More actions" aria-expanded={menuOpen}>
                {regenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                  <div className="absolute right-0 top-full z-30 mt-2 w-56 rounded-xl border border-stone-200 bg-white p-1 shadow-xl" role="menu">
                    <MenuItem icon={FileText} onClick={() => { setMenuOpen(false); setSourceOpen(true); }}>
                      View source text
                    </MenuItem>
                    <MenuItem icon={RefreshCw} onClick={regenerate} disabled={regenerating}>
                      Regenerate reviewer
                    </MenuItem>
                    <MenuItem
                      icon={RotateCcw}
                      danger
                      onClick={() => {
                        setMenuOpen(false);
                        setConfirmAction({
                          title: 'Reset progress?',
                          message: 'Reset all progress (card statuses, quiz scores, recall results, and tutor chat) for this study set?',
                          confirmLabel: 'Reset progress',
                          danger: true,
                          onConfirm: () => {
                            lib.resetProgress(set.id);
                            onNotify('Progress reset.', 'success');
                          },
                        });
                      }}
                    >
                      Reset progress
                    </MenuItem>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Interactive mastery overview */}
          <div className="card mb-5 grid grid-cols-2 gap-3 p-4 lg:grid-cols-6">
            <div className="relative col-span-2 flex flex-col justify-between border-b border-stone-100 pb-3 lg:col-span-1 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-3">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Overall</p>
                <button
                  type="button"
                  onClick={() => setWeightInfoOpen((o) => !o)}
                  onBlur={() => setWeightInfoOpen(false)}
                  aria-label="How overall mastery is calculated"
                  aria-expanded={weightInfoOpen}
                  title="Weighted average: Topics ×3, Flashcards ×2, Mixed quiz ×1, Active recall ×1 (for available sections)"
                  className="rounded-full p-0.5 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="font-serif text-3xl font-semibold text-stone-900">{pct(progress.overall)}</p>
              <p className="mt-1 text-[11px] text-stone-400">Topics 3× · Cards 2× · Quiz 1× · Recall 1×</p>
              {weightInfoOpen && (
                <div className="absolute left-0 top-full z-20 mt-2 w-64 rounded-xl border border-stone-200 bg-white p-3 text-xs text-stone-600 shadow-lg">
                  <p className="font-semibold text-stone-800">Overall mastery formula</p>
                  <p className="mt-1 leading-relaxed">
                    Weighted average across available sections: <strong>Topics ×3</strong>, <strong>Flashcards ×2</strong>,{' '}
                    <strong>Mixed quiz ×1</strong>, and <strong>Active recall ×1</strong>.
                  </p>
                </div>
              )}
            </div>

            <Stat
              label="Topics learned"
              value={`${progress.learning.started}/${progress.learning.topicCount} started`}
              progress={progress.learning.overall}
              active={mode === 'learn'}
              hint="Open Learn"
              onClick={() => setMode('learn')}
            />
            <Stat
              label="Cards mastered"
              value={`${progress.cardsMastered}/${progress.cardsTotal}`}
              progress={progress.cardMastery}
              active={mode === 'cards'}
              hint={progress.cardsLearning > 0 ? 'Review learning cards' : 'Open Flashcards'}
              onClick={jumpToCards}
            />
            <Stat
              label="Due for review"
              value={`${cardsDue} cards`}
              progress={progress.cardsTotal ? cardsDue / progress.cardsTotal : 0}
              tone="amber"
              active={mode === 'cards'}
              hint="Review cards that are due now"
              onClick={jumpToDueCards}
            />
            <Stat
              label="Best quiz score"
              value={progress.quizAttempts ? pct(progress.quizBest) : '—'}
              progress={progress.quizBest}
              active={mode === 'quiz' && practiceSubMode === 'mcq'}
              hint="Open Mixed quiz"
              onClick={jumpToQuiz}
            />
            <Stat
              label="Recall correct"
              value={`${progress.clozeCorrect}/${progress.clozeTotal}`}
              progress={progress.clozeTotal ? progress.clozeCorrect / progress.clozeTotal : 0}
              tone="green"
              active={mode === 'quiz' && practiceSubMode === 'cloze'}
              hint="Review Active recall"
              onClick={jumpToRecall}
            />
          </div>
        </>
      )}

      {!focusMode && <ProgressTrends set={set} onStudyNext={jumpToRecommendedTopic} />}

      {/* Mode tabs */}
      <nav
        className={`sticky z-10 -mx-4 mb-5 bg-paper/95 px-3 py-2 backdrop-blur sm:mx-0 sm:px-0 ${focusMode ? 'top-0' : 'top-14'}`}
        aria-label="Study modes"
      >
        <div className="grid grid-cols-5 gap-1 rounded-xl bg-stone-100 p-1 sm:flex" role="tablist">
          {MODES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={mode === id}
              className={`tab flex-col justify-center gap-0.5 px-1 py-1.5 text-[11px] sm:flex-1 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${mode === id ? 'tab-active' : ''}`}
              onClick={() => setMode(id)}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label === 'Study Guide' ? 'Guide' : label}</span>
            </button>
          ))}
        </div>
      </nav>

      <div key={mode} className="animate-fade-up">
        {mode === 'guide' && <StudyGuide title={set.title} guide={reviewer.studyGuide} onAskTutor={askTutor} onNotify={onNotify} />}
        {mode === 'cards' && (
          <Flashcards
            cards={reviewer.flashcards}
            statuses={set.progress.cards}
            cardReviews={set.progress.cardReviews}
            onSetStatus={setCardStatus}
            onEditCard={editCard}
            onResetStatuses={() => lib.updateProgress(set.id, (p) => ({ ...p, cards: {}, cardReviews: {} }))}
            jumpFilter={cardJump}
            onAskTutor={askTutor}
          />
        )}
        {mode === 'learn' && (
          <TopicLearning
            set={set}
            lib={lib}
            onRecord={recordTopicAttempt}
            onNotify={onNotify}
            onAskTutor={askTutor}
            jumpRequest={learningJump}
            onConsumeJump={() => setLearningJump(null)}
          />
        )}
        {mode === 'quiz' && (
          <PracticeQuiz
            key={set.id}
            quiz={reviewer.quiz}
            cloze={reviewer.cloze}
            progress={set.progress}
            onQuizFinished={recordQuiz}
            onClozeResult={recordCloze}
            onResetCloze={() => lib.updateProgress(set.id, (p) => ({ ...p, cloze: {} }))}
            jumpRequest={quizJump}
            onConsumeJump={() => setQuizJump(null)}
            onSubModeChange={setPracticeSubMode}
            onAskTutor={askTutor}
          />
        )}
        {mode === 'tutor' && (
          <Tutor
            set={set}
            engineVersion={engineVersion}
            onNotify={onNotify}
            onAppendMessages={(msgs) => lib.updateSet(set.id, (s) => ({ ...s, chat: [...s.chat, ...msgs].slice(-100) }))}
            onClearChat={() => lib.updateSet(set.id, (s) => ({ ...s, chat: [] }))}
            draftRequest={tutorDraft}
          />
        )}
      </div>

      <Modal open={sourceOpen} onClose={() => setSourceOpen(false)} title="Source text" size="lg">
        <SourceStats stats={set.source.stats} pages={set.source.pages} compact />
        {set.source.truncated && (
          <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
            {set.source.text ? 'Only the first part of this source is stored to save space.' : 'The source text was removed to free storage. Decks and progress are intact.'}
          </p>
        )}
        <pre className="mt-3 whitespace-pre-wrap rounded-xl border border-stone-200 bg-stone-50 p-4 font-mono text-[12.5px] leading-relaxed text-stone-700">
          {set.source.text || '—'}
        </pre>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        confirmLabel={confirmAction?.confirmLabel}
        danger={confirmAction?.danger}
        onConfirm={confirmAction?.onConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

function Stat({ label, value, progress, tone = 'ink', onClick, active, hint }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint}
      className={`group flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all ${
        active
          ? 'border-ink-200 bg-ink-50/50 dark:border-ink-800 dark:bg-ink-950/50'
          : 'border-transparent hover:border-stone-200 hover:bg-stone-50 dark:hover:border-stone-800 dark:hover:bg-stone-800/60'
      }`}
    >
      <div className="flex w-full items-baseline justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500 group-hover:text-ink-700">{label}</p>
        <p className="text-sm font-semibold tabular-nums text-stone-800">{value}</p>
      </div>
      <ProgressBar value={progress} tone={tone} size="sm" className="mt-2 w-full" ariaLabel={label} />
    </button>
  );
}

function MenuItem({ icon: Icon, children, onClick, danger, disabled }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm disabled:opacity-50 ${
        danger ? 'text-rose-700 hover:bg-rose-50' : 'text-stone-700 hover:bg-stone-100'
      }`}
    >
      <Icon className="h-4 w-4" />
      {children}
    </button>
  );
}
