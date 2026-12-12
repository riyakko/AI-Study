import { useMemo, useState } from 'react';
import { Search, Lightbulb, ListTree, BookMarked, Tags } from 'lucide-react';
import SourceReference from '../common/SourceReference.jsx';

/** Study Guide: executive summary, takeaways, outline and searchable glossary. */
export default function StudyGuide({ guide }) {
  const [query, setQuery] = useState('');
  const glossary = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...guide.glossary].sort((a, b) => a.term.localeCompare(b.term));
    return q ? sorted.filter((g) => g.term.toLowerCase().includes(q) || g.definition.toLowerCase().includes(q)) : sorted;
  }, [guide.glossary, query]);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="space-y-5">
        <section className="card p-5 sm:p-6">
          <h3 className="mb-3 flex items-center gap-2 text-lg font-semibold">
            <BookMarked className="h-4 w-4 text-ink-600" /> Executive summary
          </h3>
          <p className="font-serif text-[1.05rem] leading-relaxed text-stone-800">{guide.summary || 'No summary available.'}</p>
          <div className="mt-3"><SourceReference reference={guide.summarySource} /></div>
          {guide.keyTerms?.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <Tags className="h-3.5 w-3.5 text-stone-400" />
              {guide.keyTerms.map((t) => (
                <span key={t} className="rounded-md bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
                  {t}
                </span>
              ))}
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
                <div key={i} className="border-l-2 border-ink-100 pl-4">
                  <h4 className="font-semibold text-stone-900">{s.heading}</h4>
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

      <section className="card h-fit p-5 sm:p-6 xl:sticky xl:top-20">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Glossary</h3>
          <span className="pill">{guide.glossary.length} terms</span>
        </div>
        {guide.glossary.length > 0 ? (
          <>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                className="input pl-9"
                placeholder="Search terms…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search glossary"
              />
            </div>
            <dl className="max-h-[65vh] divide-y divide-stone-100 overflow-y-auto pr-1 scrollbar-thin">
              {glossary.map((g) => (
                <div key={g.term} className="py-3">
                  <dt className="font-semibold text-stone-900">{g.term}</dt>
                  <dd className="mt-0.5 text-sm leading-relaxed text-stone-600">{g.definition}</dd>
                  <div className="mt-1.5"><SourceReference reference={g.sourceRef} /></div>
                </div>
              ))}
              {!glossary.length && <p className="py-6 text-center text-sm text-stone-500">No terms match “{query}”.</p>}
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
