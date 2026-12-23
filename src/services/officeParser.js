/**
 * Microsoft Office parsers (.docx and .pptx) built on JSZip + DOMParser.
 * Both formats are zipped XML, so no heavy dependency is needed.
 *
 * Output is the same lightweight markdown-ish text every other parser
 * produces ("# Heading", "- bullet", blank-line separated paragraphs,
 * "Term: definition" for two-column tables) so the extractor treats all
 * file types identically.
 *
 * .docx : headings (Heading 1–6, Title), bullets/numbering, tables, text boxes
 * .pptx : slide order, slide titles, bullets, tables, SPEAKER NOTES; the title
 *         slide and repeated footers are dropped.
 */
import { isAdminHeading } from './contentFilter.js';
import { normalizeText } from './textUtils.js';

const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
};

let jszipPromise = null;
const loadJsZip = () =>
  (jszipPromise ||= import('jszip')
    .then((m) => m.default || m)
    .catch((err) => {
      jszipPromise = null;
      throw err;
    }));

async function openZip(file, kind) {
  const JSZip = await loadJsZip();
  try {
    return await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new Error(
      `Could not open “${file.name}”. It may be corrupted, password-protected, or an old .${kind === 'docx' ? 'doc' : 'ppt'} file — re-save it as .${kind} and try again.`,
    );
  }
}

async function readXml(zip, path) {
  const entry = zip.file(path);
  if (!entry) return null;
  const doc = new DOMParser().parseFromString(await entry.async('string'), 'application/xml');
  return doc.getElementsByTagName('parsererror').length ? null : doc;
}

const els = (node, ns, name) => Array.from(node.getElementsByTagNameNS(NS[ns], name));
const attr = (node, ns, name) => node?.getAttributeNS(NS[ns], name) ?? node?.getAttribute(name) ?? null;
const kids = (node, ns, name) => Array.from(node.childNodes).filter((n) => n.localName === name && n.namespaceURI === NS[ns]);
const wordCount = (s = '') => (s.match(/\S+/g) || []).length;

/* ------------------------------------------------------------------------ */
/* Shared helpers                                                           */
/* ------------------------------------------------------------------------ */

/** Two-column tables read as glossaries ("Term: definition"); others as "A; B; C". */
function tableToLines(rows) {
  const clean = rows.map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim())).filter((r) => r.some(Boolean));
  if (!clean.length) return [];
  const twoCols = clean.every((r) => r.length === 2);
  const headerLike = twoCols && /^(term|concept|word|name|keyword|item)s?$/i.test(clean[0][0]);
  const body = headerLike ? clean.slice(1) : clean;
  if (twoCols && body.every((r) => r[0] && r[1] && wordCount(r[0]) <= 6)) {
    return body.map((r) => `${r[0].replace(/[:\s]+$/, '')}: ${r[1]}`);
  }
  const header = clean.length > 1 ? clean[0] : null;
  const rest = header ? clean.slice(1) : clean;
  return rest.map((r) => {
    const cells = header ? r.map((c, i) => (c && header[i] ? `${header[i]}: ${c}` : c)) : r;
    return `${cells.filter(Boolean).join('; ')}.`;
  });
}

/** Drop short lines that repeat on many slides/pages (footers, running headers). */
function removeRepeatedLines(units) {
  if (units.length < 4) return units;
  const counts = new Map();
  units.forEach((u) => new Set(u.lines.map((l) => l.text.trim())).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const threshold = Math.max(3, Math.ceil(units.length * 0.4));
  return units.map((u) => ({
    ...u,
    lines: u.lines.filter((l) => !(wordCount(l.text) <= 10 && (counts.get(l.text.trim()) || 0) >= threshold)),
  }));
}

/* ------------------------------------------------------------------------ */
/* DOCX                                                                     */
/* ------------------------------------------------------------------------ */

/** Run text of a w:p, honouring tabs and line breaks. */
function docxParagraphText(p) {
  let out = '';
  const walk = (node) => {
    node.childNodes.forEach((n) => {
      if (n.namespaceURI !== NS.w) {
        if (n.childNodes?.length) walk(n); // mc:AlternateContent, etc.
        return;
      }
      if (n.localName === 't') out += n.textContent;
      else if (n.localName === 'tab') out += ' ';
      else if (n.localName === 'br' || n.localName === 'cr') out += ' ';
      else if (n.localName === 'del' || n.localName === 'delText') return; // ignore tracked deletions
      else if (n.localName === 'pPr' || n.localName === 'rPr') return;
      else walk(n);
    });
  };
  walk(p);
  return out.replace(/\s+/g, ' ').trim();
}

async function docxStyleNames(zip) {
  const doc = await readXml(zip, 'word/styles.xml');
  const map = new Map();
  if (!doc) return map;
  els(doc, 'w', 'style').forEach((s) => {
    const id = attr(s, 'w', 'styleId');
    const name = attr(els(s, 'w', 'name')[0], 'w', 'val');
    if (id) map.set(id, (name || id).toLowerCase());
  });
  return map;
}

export async function parseDocx(file) {
  const zip = await openZip(file, 'docx');
  const doc = await readXml(zip, 'word/document.xml');
  if (!doc) throw new Error(`“${file.name}” does not look like a Word document.`);
  const styles = await docxStyleNames(zip);
  const body = els(doc, 'w', 'body')[0];
  const lines = [];
  const titles = [];
  let lastWasBullet = false;

  const pushParagraph = (p) => {
    const text = docxParagraphText(p);
    if (!text) {
      lines.push('');
      return;
    }
    const pPr = kids(p, 'w', 'pPr')[0];
    const styleId = pPr ? attr(kids(pPr, 'w', 'pStyle')[0], 'w', 'val') : null;
    const style = (styleId && (styles.get(styleId) || styleId.toLowerCase())) || '';
    const numPr = pPr ? kids(pPr, 'w', 'numPr')[0] : null;
    const heading = style.match(/^heading\s*(\d)/);

    if (style === 'title' || style === 'subtitle') {
      if (style === 'title') titles.push(text);
      lines.push(`${style === 'title' ? '#' : ''} ${text}`.trim(), '');
      lastWasBullet = false;
    } else if (heading) {
      lines.push('', `${'#'.repeat(Math.min(Number(heading[1]), 4))} ${text}`, '');
      lastWasBullet = false;
    } else if (numPr || /list/.test(style)) {
      lines.push(`- ${text}`);
      lastWasBullet = true;
    } else {
      if (lastWasBullet) lines.push('');
      lines.push(text, '');
      lastWasBullet = false;
    }
  };

  const walkBody = (container) => {
    Array.from(container.childNodes).forEach((node) => {
      if (node.namespaceURI !== NS.w) return;
      if (node.localName === 'p') pushParagraph(node);
      else if (node.localName === 'tbl') {
        const rows = kids(node, 'w', 'tr').map((tr) => kids(tr, 'w', 'tc').map((tc) => kids(tc, 'w', 'p').map(docxParagraphText).filter(Boolean).join(' ')));
        lines.push('', ...tableToLines(rows).flatMap((l) => [l, '']), '');
      } else if (node.localName === 'sdt') {
        const content = kids(node, 'w', 'sdtContent')[0];
        if (content) walkBody(content);
      }
    });
  };
  walkBody(body);

  const text = normalizeText(lines.join('\n'));
  return { text, meta: { titles }, pages: undefined };
}

/* ------------------------------------------------------------------------ */
/* PPTX                                                                     */
/* ------------------------------------------------------------------------ */

const SKIP_PLACEHOLDERS = new Set(['sldNum', 'dt', 'ftr', 'hdr', 'sldImg']);

function placeholderType(sp) {
  const ph = els(sp, 'p', 'ph')[0];
  return ph ? attr(ph, 'p', 'type') || 'body' : null;
}

function drawingParagraphs(sp) {
  return els(sp, 'a', 'p')
    .map((p) => {
      let text = '';
      p.childNodes.forEach((n) => {
        if (n.namespaceURI !== NS.a) return;
        if (n.localName === 'r' || n.localName === 'fld') text += els(n, 'a', 't').map((t) => t.textContent).join('');
        else if (n.localName === 'br') text += ' ';
      });
      const pPr = kids(p, 'a', 'pPr')[0];
      const lvl = Number(pPr?.getAttribute('lvl') || 0);
      return { text: text.replace(/\s+/g, ' ').trim(), lvl };
    })
    .filter((p) => p.text);
}

/** Ordered slide paths using presentation.xml + its rels (falls back to numeric order). */
async function pptxSlidePaths(zip) {
  const pres = await readXml(zip, 'ppt/presentation.xml');
  const rels = await readXml(zip, 'ppt/_rels/presentation.xml.rels');
  if (pres && rels) {
    const target = new Map(els(rels, 'rel', 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const ordered = els(pres, 'p', 'sldId')
      .map((s) => target.get(attr(s, 'r', 'id')))
      .filter(Boolean)
      .map((t) => `ppt/${t.replace(/^\/?(ppt\/)?/, '')}`);
    if (ordered.length) return ordered;
  }
  return Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)[1]) - Number(b.match(/(\d+)\.xml$/)[1]));
}

async function slideNotes(zip, slidePath) {
  const relPath = slidePath.replace(/slides\/(slide\d+\.xml)$/, 'slides/_rels/$1.rels');
  const rels = await readXml(zip, relPath);
  if (!rels) return [];
  const rel = els(rels, 'rel', 'Relationship').find((r) => /notesSlide$/.test(r.getAttribute('Type') || ''));
  if (!rel) return [];
  const notesPath = `ppt/${rel.getAttribute('Target').replace(/^(\.\.\/)+/, '').replace(/^\/?(ppt\/)?/, '')}`;
  const notes = await readXml(zip, notesPath);
  if (!notes) return [];
  return els(notes, 'p', 'sp')
    .filter((sp) => placeholderType(sp) === 'body')
    .flatMap(drawingParagraphs)
    .map((p) => p.text)
    .filter((t) => wordCount(t) >= 4); // skip stray "1" or "click to add notes"
}

export async function parsePptx(file) {
  const zip = await openZip(file, 'pptx');
  const paths = await pptxSlidePaths(zip);
  if (!paths.length) throw new Error(`“${file.name}” does not contain any slides.`);

  const slides = [];
  for (const [index, path] of paths.entries()) {
    const doc = await readXml(zip, path);
    if (!doc) continue;
    let title = '';
    let subtitle = '';
    let isTitleSlide = false;
    const lines = [];

    els(doc, 'p', 'sp').forEach((sp) => {
      const type = placeholderType(sp);
      if (type && SKIP_PLACEHOLDERS.has(type)) return;
      const paras = drawingParagraphs(sp);
      if (!paras.length) return;
      if (type === 'title' || type === 'ctrTitle') {
        if (type === 'ctrTitle') isTitleSlide = true;
        title = title || paras.map((p) => p.text).join(' ');
      } else if (type === 'subTitle') {
        subtitle = paras.map((p) => p.text).join(' ');
      } else {
        paras.forEach((p) => lines.push({ text: p.text, lvl: p.lvl, bodyShape: type === 'body' || type === 'obj' || type === null }));
      }
    });
    els(doc, 'a', 'tbl').forEach((tbl) => {
      const rows = els(tbl, 'a', 'tr').map((tr) => els(tr, 'a', 'tc').map((tc) => drawingParagraphs(tc).map((p) => p.text).join(' ')));
      tableToLines(rows).forEach((text) => lines.push({ text, lvl: 0, bodyShape: false }));
    });

    const notes = await slideNotes(zip, path);
    const bodyWords = lines.reduce((n, l) => n + wordCount(l.text), 0);
    // A first slide with a centred title / very little text is the title slide.
    if (index === 0 && (isTitleSlide || (bodyWords <= 30 && !lines.some((l) => /[.!?]$/.test(l.text))))) {
      slides.push({ index, title, subtitle, lines: [], notes: [], titleSlide: true, extra: lines.map((l) => l.text) });
      continue;
    }
    slides.push({ index, title, lines, notes, titleSlide: false });
  }

  const cleaned = removeRepeatedLines(slides.filter((s) => !s.titleSlide)).map((s) => ({
    ...s,
    lines: s.lines,
  }));
  const titleSlide = slides.find((s) => s.titleSlide);
  const meta = { titles: titleSlide?.title ? [titleSlide.title] : [] };
  const codeSource = titleSlide ? [titleSlide.title, titleSlide.subtitle, ...(titleSlide.extra || [])].join('\n') : '';

  const out = [];
  cleaned.forEach((s) => {
    if (s.title && isAdminHeading(s.title)) return; // Agenda / References / Thank you…
    if (s.title) out.push('', `## ${s.title}`, '');
    s.lines.forEach((l) => {
      const long = wordCount(l.text) > 28;
      out.push(long ? `${l.text}\n` : `${'  '.repeat(Math.min(l.lvl, 2))}- ${l.text}`);
    });
    if (s.notes.length) out.push('', ...s.notes.flatMap((n) => [n, '']));
  });

  const text = normalizeText(out.join('\n'));
  return {
    text,
    meta,
    pages: paths.length,
    frontMatter: codeSource,
    references: cleaned.map((slide) => ({
      text: [slide.title, ...slide.lines.map((line) => line.text), ...slide.notes].filter(Boolean).join('\n'),
      sourceName: file.name,
      location: `Slide ${slide.index + 1}`,
      anchor: slide.title,
    })),
  };
}
