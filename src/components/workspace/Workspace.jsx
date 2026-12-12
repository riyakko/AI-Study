import { useMemo, useState } from 'react';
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
} from 'lucide-react';
import StudyGuide from './StudyGuide.jsx';
import Flashcards from './Flashcards.jsx';
import PracticeQuiz from './PracticeQuiz.jsx';
import Tutor from './Tutor.jsx';
import TopicLearning from './TopicLearning.jsx';
import ProgressBar from '../common/ProgressBar.jsx';
import Modal from '../common/Modal.jsx';
import SourceStats from '../ingest/SourceStats.jsx';
import { computeProgress, pct } from '../../services/progress.js';
import { exportStudySet, emptyProgress } from '../../services/storage.js';
import { generateReviewer } from '../../services/reviewerGenerator.js';

const MODES = [
  { id: 'guide', label: 'Study Guide', icon: BookOpen },
  { id: 'cards', label: 'Flashcards', icon: Layers },
  { id: 'learn', label: 'Learn', icon: GraduationCap },
  { id: 'quiz', label: 'Practice', icon: ListChecks },
  { id: 'tutor', label: 'Tutor', icon: MessagesSquare },
];

/** The study workspace for one set: header, progress, mode tabs and the active mode. */
export default function Workspace({ set, lib, onNotify, engineVersion }) {
  const [mode, setMode] = useState('guide');
  const [menuOpen, setMenuOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(set.title);
  const [regenerating, setRegenerating] = useState(false);

  const progress = useMemo(() => computeProgress(set), [set]);
  const { reviewer } = set;

  /* ------------------------------ handlers ------------------------------- */
  const setCardStatus = (cardId, status) =>
    lib.updateProgress(set.id, (p) => {
      const cards = { ...p.cards };
      if (status) cards[cardId] = status;
      else delete cards[cardId];
      return { ...p, cards };
    });

  /** Store one finished topic round: attempt history + per-question seen/correct. */
  const recordTopicAttempt = (topicId, attempt) =>
    lib.updateProgress(set.id, (p) => {
      const rec = p.topics?.[topicId] || { attempts: [], seen: {} };
      const { correctById, ...summary } = attempt;
      const seen = { ...rec.seen };
      Object.entries(correctById).forEach(([qid, ok]) => {
        seen[qid] = { correct: ok, n: (seen[qid]?.n || 0) + 1 };
      });
      return { ...p, topics: { ...p.topics, [topicId]: { attempts: [...rec.attempts, summary].slice(-30), seen } } };
    });

  const recordQuiz = ({ score, total, answers, full }) =>
    lib.updateProgress(set.id, (p) => ({
      ...p,
      quizAnswers: { ...p.quizAnswers, ...answers },
      quizAttempts: full ? [...p.quizAttempts, { score, total, at: new Date().toISOString() }].slice(-50) : p.quizAttempts,
    }));

  const recordCloze = (id, correct) =>
    lib.updateProgress(set.id, (p) => ({
      ...p,
      cloze: { ...p.cloze, [id]: { correct, attempts: (p.cloze[id]?.attempts || 0) + 1 } },
    }));

  const saveTitle = () => {
    const t = titleDraft.trim();
    if (t && t !== set.title) lib.updateSet(set.id, (s) => ({ ...s, title: t, reviewer: { ...s.reviewer, title: t } }));
    setEditingTitle(false);
  };

  const regenerate = async () => {
    setMenuOpen(false);
    if (!set.source.text) {
      onNotify('The original text for this set is no longer stored, so it can’t be regenerated.', 'warning');
      return;
    }
    if (!window.confirm('Regenerate this reviewer? New cards and questions replace the current ones and progress resets.')) return;
    setRegenerating(true);
    try {
      const { reviewer: next, meta, courseMeta } = await generateReviewer(set.source.text, {
        source: { name: set.source.name, meta: set.source.courseMeta },
      });
      lib.updateSet(set.id, (s) => ({
        ...s,
        source: { ...s.source, courseMeta },
        reviewer: { ...next, title: s.title },
        meta,
        progress: { ...emptyProgress(), focusMinutes: s.progress.focusMinutes, pomodoros: s.progress.pomodoros },
      }));
      onNotify(meta.notice || 'Reviewer regenerated.', meta.notice ? 'warning' : 'success');
    } catch (err) {
      onNotify(err.message || 'Regeneration failed.', 'error');
    } finally {
      setRegenerating(false);
    }
  };

  const engineBadge =
    set.meta?.engine === 'local'
      ? { icon: Cpu, text: 'Local extractor' }
      : { icon: Sparkles, text: `${set.meta?.engine === 'hybrid' ? 'AI + local' : 'AI'}${set.meta?.model ? ` · ${set.meta.model}` : ''}` };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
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
                    if (window.confirm('Reset all progress (card statuses, quiz scores, recall results and chat) for this set?')) {
                      lib.resetProgress(set.id);
                      onNotify('Progress reset.', 'success');
                    }
                  }}
                >
                  Reset progress
                </MenuItem>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Progress overview */}
      <div className="card mb-5 grid grid-cols-2 gap-4 p-4 lg:grid-cols-5">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Overall</p>
          <p className="font-serif text-3xl font-semibold text-stone-900">{pct(progress.overall)}</p>
        </div>
        <Stat label="Topics learned" value={`${progress.learning.started}/${progress.learning.topicCount} started`} progress={progress.learning.overall} />
        <Stat label="Cards mastered" value={`${progress.cardsMastered}/${progress.cardsTotal}`} progress={progress.cardMastery} />
        <Stat label="Best quiz score" value={progress.quizAttempts ? pct(progress.quizBest) : '—'} progress={progress.quizBest} />
        <Stat
          label="Recall correct"
          value={`${progress.clozeCorrect}/${progress.clozeTotal}`}
          progress={progress.clozeTotal ? progress.clozeCorrect / progress.clozeTotal : 0}
          tone="green"
        />
      </div>

      {/* Mode tabs */}
      <nav className="sticky top-14 z-10 -mx-4 mb-5 bg-paper/95 px-4 py-2 backdrop-blur sm:mx-0 sm:px-0" aria-label="Study modes">
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-stone-100 p-1" role="tablist">
          {MODES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              aria-selected={mode === id}
              className={`tab flex-1 flex-col justify-center gap-0.5 px-2 text-xs sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${mode === id ? 'tab-active' : ''}`}
              onClick={() => setMode(id)}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </nav>

      {mode === 'guide' && <StudyGuide guide={reviewer.studyGuide} />}
      {mode === 'cards' && (
        <Flashcards
          cards={reviewer.flashcards}
          statuses={set.progress.cards}
          onSetStatus={setCardStatus}
          onResetStatuses={() => lib.updateProgress(set.id, (p) => ({ ...p, cards: {} }))}
        />
      )}
      {mode === 'learn' && <TopicLearning set={set} lib={lib} onRecord={recordTopicAttempt} onNotify={onNotify} />}
      {mode === 'quiz' && (
        <PracticeQuiz
          key={set.id}
          quiz={reviewer.quiz}
          cloze={reviewer.cloze}
          progress={set.progress}
          onQuizFinished={recordQuiz}
          onClozeResult={recordCloze}
          onResetCloze={() => lib.updateProgress(set.id, (p) => ({ ...p, cloze: {} }))}
        />
      )}
      {mode === 'tutor' && (
        <Tutor
          set={set}
          engineVersion={engineVersion}
          onNotify={onNotify}
          onAppendMessages={(msgs) => lib.updateSet(set.id, (s) => ({ ...s, chat: [...s.chat, ...msgs].slice(-100) }))}
          onClearChat={() => lib.updateSet(set.id, (s) => ({ ...s, chat: [] }))}
        />
      )}

      <Modal open={sourceOpen} onClose={() => setSourceOpen(false)} title="Source text" size="lg">
        <SourceStats stats={set.source.stats} pages={set.source.pages} compact />
        {set.source.truncated && (
          <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
            {set.source.text ? 'Only the first part of this source is stored to save space.' : 'The source text was removed to free storage. Cards and progress are intact.'}
          </p>
        )}
        <pre className="mt-3 whitespace-pre-wrap rounded-xl border border-stone-200 bg-stone-50 p-4 font-mono text-[12.5px] leading-relaxed text-stone-700">
          {set.source.text || '—'}
        </pre>
      </Modal>
    </div>
  );
}

function Stat({ label, value, progress, tone = 'ink' }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
        <p className="text-sm font-semibold tabular-nums text-stone-800">{value}</p>
      </div>
      <ProgressBar value={progress} tone={tone} size="sm" className="mt-2" ariaLabel={label} />
    </div>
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
