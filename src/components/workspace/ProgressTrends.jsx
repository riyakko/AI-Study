import { useEffect, useMemo, useState } from 'react';
import { Target, ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import { nextStudyRecommendation, pct, topicMasteryTrend } from '../../services/progress.js';

const SERIES_COLORS = ['#3563b0', '#059669', '#d97706', '#e11d48', '#0891b2', '#7c3aed'];
const CHART = { left: 42, right: 620, top: 14, bottom: 166 };
const EXPANDED_KEY = 'ai-reviewer:trends-expanded';

/**
 * Compact "What to study next" strip that expands on demand to show the 14-day
 * rolling topic mastery chart—keeping study modes above the fold by default.
 */
export default function ProgressTrends({ set, onStudyNext }) {
  const [expanded, setExpanded] = useState(() => {
    try {
      return localStorage.getItem(EXPANDED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(EXPANDED_KEY, String(expanded));
    } catch {
      /* ignore */
    }
  }, [expanded]);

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
    <section className="card mb-5 overflow-hidden" aria-label="Study recommendation and topic mastery trends">
      {/* Compact always-visible bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        {recommendation ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-ink-50 text-ink-600 dark:bg-ink-950/70 dark:text-ink-300">
              <Target className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Next up</span>
                {recommendation.title}
              </p>
              <p className="truncate text-xs text-stone-500 dark:text-stone-400">{recommendation.reason}</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm font-medium text-stone-700 dark:text-stone-200">
            <TrendingUp className="h-4 w-4 text-ink-600 dark:text-ink-300" />
            <span>14-day topic mastery trends</span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {recommendation && (
            <button type="button" className="btn-primary btn-sm" onClick={() => onStudyNext?.(recommendation.topicId)}>
              Practise topic
            </button>
          )}
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{expanded ? 'Hide trends' : '14-day trends'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable 14-day chart */}
      {expanded && (
        <div className="border-t border-stone-100 px-4 pb-4 pt-3 dark:border-stone-800/80">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs font-medium text-stone-600 dark:text-stone-300">Rolling practice mastery — last 14 days</p>
            <p className="text-xs text-stone-400">Each point reflects the last two practice rounds</p>
          </div>

          {hasPoints ? (
            <>
              <svg
                className="aspect-[3/1] w-full overflow-visible"
                viewBox="0 0 640 200"
                role="img"
                aria-label="Topic mastery scores over the last 14 days"
              >
                {[0, 0.5, 1].map((score) => (
                  <g key={score}>
                    <line x1={CHART.left} x2={CHART.right} y1={y(score)} y2={y(score)} stroke="currentColor" strokeOpacity="0.12" />
                    <text x="4" y={y(score) + 4} className="fill-stone-400" fontSize="11">
                      {Math.round(score * 100)}%
                    </text>
                  </g>
                ))}
                {trend.topics.map((topic, topicIndex) => {
                  const color = SERIES_COLORS[topicIndex % SERIES_COLORS.length];
                  const points = topic.points.map((point) => `${x(point.index)},${y(point.score)}`).join(' ');
                  return (
                    <g key={topic.topicId}>
                      {topic.points.length > 1 && (
                        <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                      )}
                      {topic.points.map((point) => (
                        <circle
                          key={`${point.date}-${point.index}`}
                          cx={x(point.index)}
                          cy={y(point.score)}
                          r="4"
                          fill={color}
                          className="stroke-white dark:stroke-stone-900"
                          strokeWidth="1.5"
                        >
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
                  <span key={topic.topicId} className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-300">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }} />
                    {topic.title}{' '}
                    <span className="tabular-nums text-stone-400">{topic.points.length ? pct(topic.score) : '--'}</span>
                  </span>
                ))}
              </div>
            </>
          ) : (
            <p className="py-4 text-center text-sm text-stone-500 dark:text-stone-400">
              Complete a topic practice round to start tracking mastery over time.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
