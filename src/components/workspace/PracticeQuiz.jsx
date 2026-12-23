import { useEffect, useState } from 'react';
import { ListChecks, PenLine } from 'lucide-react';
import McqQuiz from './McqQuiz.jsx';
import ClozeRecall from './ClozeRecall.jsx';

/** Practice: multiple-choice quiz + fill-in-the-blank active recall. */
export default function PracticeQuiz({
  quiz,
  cloze,
  progress,
  onQuizFinished,
  onClozeResult,
  onResetCloze,
  jumpRequest,
  onConsumeJump,
  onSubModeChange,
  onAskTutor,
}) {
  const [mode, setMode] = useState(() => jumpRequest?.subMode || (quiz.length ? 'mcq' : 'cloze'));

  useEffect(() => {
    if (!jumpRequest?.subMode) return;
    setMode(jumpRequest.subMode);
  }, [jumpRequest]);

  useEffect(() => {
    onSubModeChange?.(mode);
  }, [mode, onSubModeChange]);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex gap-1 rounded-xl bg-stone-100 p-1" role="tablist" aria-label="Practice mode">
        <button
          role="tab"
          aria-selected={mode === 'mcq'}
          className={`tab flex-1 justify-center ${mode === 'mcq' ? 'tab-active' : ''}`}
          onClick={() => setMode('mcq')}
        >
          <ListChecks className="h-4 w-4" /> Mixed quiz{' '}
          <span className="text-xs font-normal text-stone-400">({quiz.length})</span>
        </button>
        <button
          role="tab"
          aria-selected={mode === 'cloze'}
          className={`tab flex-1 justify-center ${mode === 'cloze' ? 'tab-active' : ''}`}
          onClick={() => setMode('cloze')}
        >
          <PenLine className="h-4 w-4" /> Active recall{' '}
          <span className="text-xs font-normal text-stone-400">({cloze.length})</span>
        </button>
      </div>
      {mode === 'mcq' ? (
        <McqQuiz
          quiz={quiz}
          attempts={progress.quizAttempts}
          savedAnswers={progress.quizAnswers}
          onFinished={onQuizFinished}
          jumpRequest={jumpRequest}
          onConsumeJump={onConsumeJump}
          onAskTutor={onAskTutor}
        />
      ) : (
        <ClozeRecall
          items={cloze}
          results={progress.cloze}
          onResult={onClozeResult}
          onReset={onResetCloze}
          jumpRequest={jumpRequest}
          onConsumeJump={onConsumeJump}
          onAskTutor={onAskTutor}
        />
      )}
    </div>
  );
}
