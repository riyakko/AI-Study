/**
 * Print-only one-pager of the study guide (hidden on screen, shown by
 * window.print()). Uses plain typographic styles that print well in B/W.
 */
export default function PrintableSummary({ set }) {
  if (!set) return null;
  const { studyGuide, flashcards } = set.reviewer;
  return (
    <article className="hidden text-[11pt] leading-relaxed text-black print:block">
      <header className="mb-4 border-b border-black pb-2">
        <h1 className="font-serif text-2xl font-bold">{set.title}</h1>
        <p className="text-xs">
          Source: {set.source.name} · {set.source.stats.words.toLocaleString()} words · Printed{' '}
          {new Date().toLocaleDateString()}
        </p>
      </header>

      <section className="mb-4">
        <h2 className="mb-1 font-serif text-lg font-bold">Summary</h2>
        <p>{studyGuide.summary}</p>
      </section>

      {studyGuide.takeaways.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-1 font-serif text-lg font-bold">Key takeaways</h2>
          <ul className="list-disc pl-5">
            {studyGuide.takeaways.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </section>
      )}

      {studyGuide.sections.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-1 font-serif text-lg font-bold">Outline</h2>
          {studyGuide.sections.map((s, i) => (
            <div key={i} className="mb-2 break-inside-avoid">
              <h3 className="font-semibold">{s.heading}</h3>
              <ul className="list-disc pl-5">
                {s.points.map((p, j) => (
                  <li key={j}>{p}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {studyGuide.glossary.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-1 font-serif text-lg font-bold">Glossary</h2>
          <dl>
            {studyGuide.glossary.map((g, i) => (
              <div key={i} className="mb-1 break-inside-avoid">
                <dt className="inline font-semibold">{g.term}: </dt>
                <dd className="inline">{g.definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {flashcards.length > 0 && (
        <section style={{ breakBefore: 'page' }}>
          <h2 className="mb-2 font-serif text-lg font-bold">Flashcards (fold along the line to self-test)</h2>
          <table className="w-full border-collapse text-[10pt]">
            <tbody>
              {flashcards.map((c) => (
                <tr key={c.id} className="break-inside-avoid border-b border-gray-400 align-top">
                  <td className="w-2/5 border-r border-dashed border-gray-500 py-1 pr-2 font-semibold">{c.front}</td>
                  <td className="py-1 pl-2">{c.back}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </article>
  );
}
