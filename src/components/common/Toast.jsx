import { useEffect } from 'react';
import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

const STYLES = {
  success: {
    icon: CheckCircle2,
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/95 dark:text-emerald-200',
  },
  info: {
    icon: Info,
    cls: 'border-ink-200 bg-ink-50 text-ink-900 dark:border-ink-800/80 dark:bg-ink-950/95 dark:text-ink-200',
  },
  warning: {
    icon: AlertTriangle,
    cls: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/95 dark:text-amber-200',
  },
  error: {
    icon: AlertTriangle,
    cls: 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/95 dark:text-rose-200',
  },
};

/** Single transient notification. `toast` = { message, tone } | null. */
export default function Toast({ toast, onDismiss }) {
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(onDismiss, toast.tone === 'error' || toast.tone === 'warning' ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast, onDismiss]);

  if (!toast) return null;
  const { icon: Icon, cls } = STYLES[toast.tone] || STYLES.info;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4 sm:bottom-4 print:hidden">
      <div role="status" aria-live="polite" className={`animate-scale-in pointer-events-auto flex max-w-md items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${cls}`}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="flex-1">{toast.message}</p>
        <button onClick={onDismiss} className="opacity-60 hover:opacity-100" aria-label="Dismiss notification">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
