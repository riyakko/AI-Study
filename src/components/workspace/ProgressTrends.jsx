import { progressTrend, pct } from '../../services/progress.js';

export default function ProgressTrends({ set }) {
  const days = progressTrend(set);
  const maxEvents = Math.max(1, ...days.map((day) => day.events));
  const eventCount = days.reduce((sum, day) => sum + day.events, 0);
  const practice = days.reduce((sum, day) => ({ correct: sum.correct + day.correct, total: sum.total + day.total }), { correct: 0, total: 0 });

  return (
    <section className="card mb-5 p-4" aria-label="Seven-day study progress">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-stone-900">Progress trends</h2>
        <p className="text-xs text-stone-500">
          {eventCount} study actions · Practice accuracy {practice.total ? pct(practice.correct / practice.total) : '—'}
        </p>
      </div>
      <div className="grid grid-cols-7 gap-2" role="img" aria-label={`${eventCount} study actions in the last seven days`}>
        {days.map((day) => (
          <div key={day.date} className="text-center" title={`${day.date}: ${day.events} study actions${day.accuracy === null ? '' : `, ${pct(day.accuracy)} practice accuracy`}`}>
            <div className="flex h-12 items-end justify-center rounded-md bg-stone-100 px-1">
              <div
                className="w-full max-w-8 rounded-t bg-ink-500 transition-all"
                style={{ height: day.events ? `${Math.max(10, (day.events / maxEvents) * 100)}%` : '0%' }}
              />
            </div>
            <p className="mt-1 text-[11px] text-stone-500">{day.label}</p>
            <p className="text-[10px] tabular-nums text-stone-400">{day.events || ''}</p>
          </div>
        ))}
      </div>
      {!eventCount && <p className="mt-2 text-xs text-stone-500">Complete a study activity to start your seven-day trend.</p>}
    </section>
  );
}