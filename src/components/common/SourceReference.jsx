import { BookOpen } from 'lucide-react';

export default function SourceReference({ reference }) {
  if (!reference?.quote) return null;
  const label = [reference.sourceName, reference.location === 'Source' ? '' : reference.location].filter(Boolean).join(' · ') || 'Source passage';
  return (
    <details className="text-left">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-ink-700 hover:text-ink-900">
        <BookOpen className="h-3.5 w-3.5" /> Source · {label}
      </summary>
      <blockquote className="mt-2 border-l-2 border-ink-200 pl-3 text-xs leading-relaxed text-stone-600">
        “{reference.quote}”
      </blockquote>
    </details>
  );
}