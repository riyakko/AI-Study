import { Fragment } from 'react';

/**
 * Minimal, safe markdown renderer for tutor replies and study content.
 * Supports **bold**, *italic*, `code`, "- " / "• " bullets, "1. " lists and
 * paragraphs. No HTML is injected — everything is rendered as React nodes.
 */
function renderInline(text, keyPrefix) {
  const tokens = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) tokens.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyPrefix}-${i++}`;
    if (tok.startsWith('**')) tokens.push(<strong key={key} className="font-semibold text-stone-900">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) tokens.push(<code key={key} className="rounded bg-stone-100 px-1 py-0.5 text-[0.85em]">{tok.slice(1, -1)}</code>);
    else tokens.push(<em key={key}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) tokens.push(text.slice(last));
  return tokens;
}

export default function RichText({ text = '', className = '' }) {
  const lines = text.split('\n');
  const blocks = [];
  let list = null;

  const flushList = () => {
    if (list) {
      blocks.push(list);
      list = null;
    }
  };

  lines.forEach((raw) => {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-•*]\s+(.*)$/);
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { type: 'list', ordered, items: [] };
      }
      list.items.push(bullet ? bullet[1] : numbered[2]);
      return;
    }
    flushList();
    if (!line.trim()) blocks.push({ type: 'gap' });
    else blocks.push({ type: 'p', text: line.replace(/^#{1,6}\s+/, '') , heading: /^#{1,6}\s+/.test(line) });
  });
  flushList();

  return (
    <div className={`space-y-2 leading-relaxed ${className}`}>
      {blocks.map((b, idx) => {
        if (b.type === 'gap') return <Fragment key={idx} />;
        if (b.type === 'list') {
          const Tag = b.ordered ? 'ol' : 'ul';
          return (
            <Tag key={idx} className={`space-y-1 pl-5 ${b.ordered ? 'list-decimal' : 'list-disc'} marker:text-stone-400`}>
              {b.items.map((item, j) => (
                <li key={j}>{renderInline(item, `${idx}-${j}`)}</li>
              ))}
            </Tag>
          );
        }
        return (
          <p key={idx} className={b.heading ? 'font-semibold text-stone-900' : ''}>
            {renderInline(b.text, String(idx))}
          </p>
        );
      })}
    </div>
  );
}
