import { useEffect } from 'react';
import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

const STYLES = {
  success: { icon: CheckCircle2, cls: 'border-emerald-200 bg-emerald-50 text-emerald-900' },
  info: { icon: Info, cls: 'border-ink-200 bg-ink-50 text-ink-900' },
  warning: { icon: AlertTriangle, cls: 'border-amber-200 bg-amber-50 text-amber-900' },
  error: { icon: AlertTriangle, cls: 'border-rose-200 bg-rose-50 text-rose-900' },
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
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4 print:hidden">
      <div role="status" aria-live="polite" className={`pointer-events-auto flex max-w-md items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${cls}`}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="flex-1">{toast.message}</p>
        <button onClick={onDismiss} className="opacity-60 hover:opacity-100" aria-label="Dismiss notification">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
