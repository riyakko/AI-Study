/**
 * Accessible horizontal progress bar.
 * `value` is 0–1. `tone` picks the fill colour.
 */
const TONES = {
  ink: 'bg-ink-600',
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
};

export default function ProgressBar({ value = 0, label, ariaLabel, tone = 'ink', size = 'md', showValue = false, className = '' }) {
  const clamped = Math.max(0, Math.min(1, value || 0));
  const percent = Math.round(clamped * 100);
  return (
    <div className={className}>
      {(label || showValue) && (
        <div className="mb-1 flex items-center justify-between text-xs text-stone-500">
          {label && <span>{label}</span>}
          {showValue && <span className="font-medium tabular-nums text-stone-700">{percent}%</span>}
        </div>
      )}
      <div
        className={`w-full overflow-hidden rounded-full bg-stone-200 ${size === 'sm' ? 'h-1.5' : 'h-2'}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={ariaLabel || label || 'Progress'}
      >
        <div className={`h-full rounded-full transition-all duration-500 ${TONES[tone]}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
