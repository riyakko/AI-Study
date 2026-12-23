import { useMemo, useRef, useState } from 'react';
import { Search, Lightbulb, ListTree, BookMarked, Tags, Copy, Check, MessagesSquare, X } from 'lucide-react';
import SourceReference from '../common/SourceReference.jsx';

function guideToMarkdown(title, guide) {
  const lines = [`# ${title || 'Study Guide'}`, '', '## Executive Summary', guide.summary || '—', ''];
  if (guide.takeaways?.length) {
    lines.push('## Key Takeaways', ...guide.takeaways.map((t, i) => `${i + 1}. ${t}`), '');
  }
  if (guide.sections?.length) {
    lines.push('## Outline');
    guide.sections.forEach((s) => {
      lines.push(`### ${s.heading}`, ...s.points.map((p) => `- ${p}`), '');
    });
  }
  if (guide.glossary?.length) {
    lines.push('## Glossary', ...guide.glossary.map((g) => `- **${g.term}**: ${g.definition}`), '');
  }
  return lines.join('\n').trim();
}

/** Interactive Study Guide: summary, clickable key terms, outline, searchable glossary, copy & tutor handoff. */
export default function StudyGuide({ title, guide, onAskTutor, onNotify }) {
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const glossaryRef = useRef(null);

  const glossary = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...guide.glossary].sort((a, b) => a.term.localeCompare(b.term));
    return q ? sorted.filter((g) => g.term.toLowerCase().includes(q) || g.definition.toLowerCase().includes(q)) : sorted;
  }, [guide.glossary, query]);

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(guideToMarkdown(title, guide));
      setCopied(true);
      onNotify?.('Study guide copied as Markdown.', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.('Could not access the clipboard.', 'error');
    }
  };

  const handleTermChip = (term) => {
    const next = query.toLowerCase() === term.toLowerCase() ? '' : term;
    setQuery(next);
    if (next && glossaryRef.current) {
      glossaryRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="space-y-5">
        <section className="card p-5 sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              <BookMarked className="h-4 w-4 text-ink-600" /> Executive summary
            </h3>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={handleCopyMarkdown}
              title="Copy entire study guide as Markdown"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Markdown'}
            </button>
          </div>
          <p className="font-serif text-[1.05rem] leading-relaxed text-stone-800">{guide.summary || 'No summary available.'}</p>
          <div className="mt-3">
            <SourceReference reference={guide.summarySource} />
          </div>
          {guide.keyTerms?.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <Tags className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
              {guide.keyTerms.map((t) => {
                const active = query.toLowerCase() === t.toLowerCase();
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTermChip(t)}
                    title={active ? 'Clear glossary filter' : `Filter glossary for “${t}”`}
                    className={`rounded-md px-2 py-0.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-ink-700 text-white dark:bg-ink-500 dark:text-white'
                        : 'bg-stone-100 text-stone-600 hover:bg-ink-50 hover:text-ink-700 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-ink-950/70 dark:hover:text-ink-200'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {guide.takeaways.length > 0 && (
          <section className="card p-5 sm:p-6">
            <h3 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <Lightbulb className="h-4 w-4 text-amber-500" /> Key takeaways
            </h3>
            <ol className="space-y-3">
              {guide.takeaways.map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-50 text-xs font-semibold text-ink-700">
                    {i + 1}
                  </span>
                  <span className="text-stone-700">{t}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {guide.sections.length > 0 && (
          <section className="card p-5 sm:p-6">
            <h3 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <ListTree className="h-4 w-4 text-ink-600" /> Outline
            </h3>
            <div className="space-y-4">
              {guide.sections.map((s, i) => (
                <div key={i} className="group border-l-2 border-ink-100 pl-4">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-semibold text-stone-900">{s.heading}</h4>
                    {onAskTutor && (
                      <button
                        type="button"
                        className="btn-ghost btn-sm -mr-2 -mt-1 shrink-0 text-[11px] opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                        onClick={() =>
                          onAskTutor(
                            `Explain the section “${s.heading}” in simple terms and give a quick example:\n\n${s.points.map((p) => `- ${p}`).join('\n')}`,
                          )
                        }
                      >
                        <MessagesSquare className="h-3 w-3" /> Ask Tutor
                      </button>
                    )}
                  </div>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-stone-600 marker:text-stone-300">
                    {s.points.map((p, j) => (
                      <li key={j}>{p}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <section ref={glossaryRef} className="card h-fit p-5 sm:p-6 xl:sticky xl:top-20">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Glossary</h3>
          <span className="pill">{guide.glossary.length} terms</span>
        </div>
        {guide.glossary.length > 0 ? (
          <>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                className="input pl-9 pr-8"
                placeholder="Search terms…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search glossary"
              />
              {query && (
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700"
                  onClick={() => setQuery('')}
                  aria-label="Clear glossary search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <dl className="max-h-[65vh] divide-y divide-stone-100 overflow-y-auto pr-1 scrollbar-thin">
              {glossary.map((g) => (
                <div key={g.term} className="group py-3">
                  <div className="flex items-start justify-between gap-2">
                    <dt className="font-semibold text-stone-900">{g.term}</dt>
                    {onAskTutor && (
                      <button
                        type="button"
                        className="btn-ghost btn-sm -mr-2 -mt-1 shrink-0 text-[11px] opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                        onClick={() =>
                          onAskTutor(`Explain “${g.term}” with an everyday example and how it connects to the rest of the material:\n\n${g.definition}`)
                        }
                        title={`Ask Tutor about ${g.term}`}
                      >
                        <MessagesSquare className="h-3 w-3" /> Ask
                      </button>
                    )}
                  </div>
                  <dd className="mt-0.5 text-sm leading-relaxed text-stone-600">{g.definition}</dd>
                  <div className="mt-1.5">
                    <SourceReference reference={g.sourceRef} />
                  </div>
                </div>
              ))}
              {!glossary.length && (
                <div className="py-6 text-center text-sm text-stone-500">
                  <p>No terms match “{query}”.</p>
                  <button type="button" className="mt-2 text-xs font-medium text-ink-700 hover:underline" onClick={() => setQuery('')}>
                    Show all terms
                  </button>
                </div>
              )}
            </dl>
          </>
        ) : (
          <p className="text-sm text-stone-500">
            No explicit definitions were detected. Notes written as “Term: definition” or “X is a …” produce a richer
            glossary.
          </p>
        )}
      </section>
    </div>
  );
}
