import { useMemo } from 'react';
import { Target } from 'lucide-react';
import { nextStudyRecommendation, pct, topicMasteryTrend } from '../../services/progress.js';

const SERIES_COLORS = ['#3563b0', '#059669', '#d97706', '#e11d48', '#0891b2', '#7c3aed'];
const CHART = { left: 42, right: 620, top: 14, bottom: 166 };

export default function ProgressTrends({ set, onStudyNext }) {
  const trend = useMemo(() => topicMasteryTrend(set), [set]);
  const recommendation = useMemo(() => nextStudyRecommendation(set), [set]);
  const hasPoints = trend.topics.some((topic) => topic.points.length);
  const x = (index) => CHART.left + (index / Math.max(1, trend.days.length - 1)) * (CHART.right - CHART.left);
  const y = (score) => CHART.bottom - score * (CHART.bottom - CHART.top);
  const middleIndex = Math.floor((trend.days.length - 1) / 2);
  const dateLabels = [
    { day: trend.days[0], index: 0, anchor: 'start' },
    { day: trend.days[middleIndex], index: middleIndex, anchor: 'middle' },
    { day: trend.days.at(-1), index: trend.days.length - 1, anchor: 'end' },
  ];

  return (
    <section className="card mb-5 p-4" aria-label="Topic mastery trends">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">Topic mastery trends</h2>
          <p className="mt-0.5 text-xs text-stone-500">Rolling practice mastery - last 14 days</p>
        </div>
        <p className="text-xs text-stone-500">Each point reflects the last two practice rounds</p>
      </div>

      {hasPoints ? (
        <>
          <svg className="aspect-[3/1] w-full overflow-visible" viewBox="0 0 640 200" role="img" aria-label="Topic mastery scores over the last 14 days">
            {[0, 0.5, 1].map((score) => (
              <g key={score}>
                <line x1={CHART.left} x2={CHART.right} y1={y(score)} y2={y(score)} stroke="currentColor" strokeOpacity="0.12" />
                <text x="4" y={y(score) + 4} className="fill-stone-400" fontSize="11">{Math.round(score * 100)}%</text>
              </g>
            ))}
            {trend.topics.map((topic, topicIndex) => {
              const color = SERIES_COLORS[topicIndex % SERIES_COLORS.length];
              const points = topic.points.map((point) => `${x(point.index)},${y(point.score)}`).join(' ');
              return (
                <g key={topic.topicId}>
                  {topic.points.length > 1 && <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
                  {topic.points.map((point) => (
                    <circle key={`${point.date}-${point.index}`} cx={x(point.index)} cy={y(point.score)} r="4" fill={color} className="stroke-white dark:stroke-stone-900" strokeWidth="1.5">
                      <title>{`${topic.title}: ${pct(point.score)} on ${point.date}`}</title>
                    </circle>
                  ))}
                </g>
              );
            })}
            {dateLabels.map(({ day, index, anchor }) => (
              <text key={day.date} x={x(index)} y="190" textAnchor={anchor} className="fill-stone-500" fontSize="11">
                {day.label}
              </text>
            ))}
          </svg>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
            {trend.topics.map((topic, index) => (
              <span key={topic.topicId} className="inline-flex items-center gap-1.5 text-xs text-stone-600">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }} />
                {topic.title} <span className="tabular-nums text-stone-400">{topic.points.length ? pct(topic.score) : '--'}</span>
              </span>
            ))}
          </div>
        </>
      ) : (
        <p className="py-5 text-center text-sm text-stone-500">Complete a topic practice round to start tracking mastery over time.</p>
      )}

      {recommendation && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
          <div className="flex min-w-0 items-start gap-2.5">
            <Target className="mt-0.5 h-4 w-4 shrink-0 text-ink-600" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">What to study next</p>
              <p className="mt-0.5 text-sm font-semibold text-stone-900">{recommendation.title}</p>
              <p className="text-xs text-stone-500">{recommendation.reason}</p>
            </div>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={() => onStudyNext?.(recommendation.topicId)}>
            Practise this topic
          </button>
        </div>
      )}
    </section>
  );
}