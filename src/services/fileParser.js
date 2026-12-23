/**
 * File ingestion: turns uploaded files into plain study text.
 *
 * Supported: PDF (pdfjs-dist, lazy-loaded), DOCX and PPTX (officeParser.js),
 * .txt, .md/.markdown, .csv, .json.
 * CSV/JSON that look like term/definition or Q/A data are converted into
 * "Term: Definition" lines so the extractor picks them up as glossary items.
 * A JSON file that is a previously exported study set is detected and returned
 * as `{ kind: 'studyset' }` so the UI can import it directly.
 */
import { normalizeText } from './textUtils.js';
import { isStudySetExport } from './storage.js';
import { parseDocx, parsePptx } from './officeParser.js';
import { buildSourceReferences } from './sourceReferences.js';
import { extractTextFromImage } from './llmClient.js';

export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
export const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.txt', '.md', '.markdown', '.csv', '.json', ...IMAGE_EXTENSIONS];
export const ACCEPT_ATTR =
  ACCEPTED_EXTENSIONS.join(',') +
  ',application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/markdown,text/csv,application/json,image/jpeg,image/png,image/webp';
export const FILE_TYPE_LABEL = 'PDF, DOCX, PPTX, JPG, PNG, TXT, MD, CSV or JSON';
export const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

function extensionOf(name = '') {
  const m = name.toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : '';
}

/**
 * Parse a File into text.
 * @param {File} file
 * @param {(p:{page:number,total:number})=>void} [onProgress] PDF page progress callback
 * @returns {Promise<{kind:'text', text:string, name:string, type:string, pages?:number} | {kind:'studyset', data:object, name:string}>}
 */
export async function parseFile(file, onProgress) {
  if (!file) throw new Error('No file selected.');
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`“${file.name}” is larger than 25 MB. Try splitting it into smaller files.`);
  }
  const ext = extensionOf(file.name);
  const isPdf = ext === '.pdf' || file.type === 'application/pdf';
  const isImage = IMAGE_EXTENSIONS.includes(ext) || /^image\/(jpeg|png|webp)$/i.test(file.type || '');

  if (isImage) {
    const text = await parseImage(file);
    return {
      kind: 'text',
      text,
      name: file.name,
      type: ext ? ext.slice(1) : 'image',
      pages: 1,
      references: [{ text, sourceName: file.name, location: 'Image' }],
    };
  }

  if (ext === '.doc' || ext === '.ppt') {
    throw new Error(`Old Office format (${ext}) isn't supported. Re-save “${file.name}” as ${ext}x and upload again.`);
  }
  if (ext === '.docx' || ext === '.pptx') {
    const parsed = ext === '.docx' ? await parseDocx(file) : await parsePptx(file);
    if (!parsed.text || parsed.text.replace(/\s/g, '').length < 20) {
      throw new Error(
        `No readable text found in “${file.name}”.${ext === '.pptx' ? ' (Slides that are only images need OCR or pasted text.)' : ''}`,
      );
    }
    return {
      kind: 'text',
      text: parsed.text,
      name: file.name,
      type: ext.slice(1),
      pages: parsed.pages,
      meta: parsed.meta,
      frontMatter: parsed.frontMatter,
      references: parsed.references || buildSourceReferences(parsed.text, file.name),
    };
  }

  if (isPdf) {
    const { text, pages, references } = await parsePdf(file, onProgress);
    return { kind: 'text', text, name: file.name, type: 'pdf', pages, references };
  }

  if (!ACCEPTED_EXTENSIONS.includes(ext) && !file.type.startsWith('text/')) {
    throw new Error(`Unsupported file type “${ext || file.type}”. Use ${FILE_TYPE_LABEL}.`);
  }

  const raw = await file.text();
  if (ext === '.csv') {
    const text = csvToStudyText(raw);
    return { kind: 'text', text, name: file.name, type: 'csv', references: buildSourceReferences(text, file.name) };
  }
  if (ext === '.json') {
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(`“${file.name}” is not valid JSON.`);
    }
    if (isStudySetExport(data)) return { kind: 'studyset', data, name: file.name };
    const text = jsonToStudyText(data);
    return { kind: 'text', text, name: file.name, type: 'json', references: buildSourceReferences(text, file.name) };
  }
  const text = normalizeText(raw);
  return { kind: 'text', text, name: file.name, type: ext === '.txt' ? 'txt' : 'md', references: buildSourceReferences(text, file.name) };
}

/* ------------------------------------------------------------------------ */
/* Images (JPG / PNG / WebP) via Gemini Vision                              */
/* ------------------------------------------------------------------------ */

const MAX_IMAGE_EDGE = 1600;

/** Resize/compress an image Blob into a base64 JPEG payload suitable for OCR. */
export async function prepareImageForOcr(blob) {
  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    try {
      const bitmap = await createImageBitmap(blob);
      const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0, width, height);
      bitmap.close?.();
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      return { base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' };
    } catch {
      /* fall back to raw FileReader */
    }
  }
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(blob);
  });
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+)/);
  return { base64, mimeType: mimeMatch?.[1] || blob.type || 'image/jpeg' };
}

async function parseImage(file) {
  const { base64, mimeType } = await prepareImageForOcr(file);
  const raw = await extractTextFromImage({ base64, mimeType, name: file.name });
  const text = normalizeText(raw);
  if (!text || text.replace(/\s/g, '').length < 15) {
    throw new Error(`No readable study text found in “${file.name}”. Try a clearer, well-lit photo.`);
  }
  return text;
}

/* ------------------------------------------------------------------------ */
/* PDF                                                                      */
/* ------------------------------------------------------------------------ */

let pdfjsPromise = null;

/** Lazy-load pdfjs and its worker only when a PDF is actually uploaded. */
async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ])
      .then(([pdfjs, worker]) => {
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        return pdfjs;
      })
      .catch((err) => {
        pdfjsPromise = null;
        throw err;
      });
  }
  return pdfjsPromise;
}

async function parsePdf(file, onProgress) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  let doc;
  try {
    doc = await pdfjs.getDocument({ data }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException') throw new Error('This PDF is password-protected.');
    throw new Error(`Could not read “${file.name}” as a PDF.`);
  }

  const pageTexts = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    pageTexts.push(pageItemsToText(content.items));
    onProgress?.({ page: p, total: doc.numPages });
    page.cleanup();
  }
  await doc.destroy();

  const cleanedPages = removeRepeatedHeaders(pageTexts);
  const text = normalizeText(cleanedPages.join('\n\n'));
  if (!text || text.replace(/\s/g, '').length < 20) {
    throw new Error(
      'No selectable text found in this PDF (it may be a scanned image). Try a text-based PDF or paste the text instead.',
    );
  }
  return {
    text,
    pages: doc.numPages,
    references: cleanedPages.map((pageText, index) => ({ text: pageText, sourceName: file.name, location: `Page ${index + 1}` })),
  };
}

/**
 * Rebuild lines from pdf.js text items using their y-coordinates, and insert
 * paragraph breaks where the vertical gap is unusually large.
 */
function pageItemsToText(items) {
  const lines = [];
  let current = null;
  let lastY = null;
  let lastGap = 0;

  items.forEach((item) => {
    if (!('str' in item)) return;
    const y = item.transform[5];
    const height = Math.abs(item.transform[3]) || 10;
    if (current === null || lastY === null || Math.abs(y - lastY) > height * 0.5) {
      if (current !== null) lines.push(current);
      const gap = lastY === null ? 0 : Math.abs(lastY - y);
      // A gap much larger than the line height marks a paragraph boundary.
      if (lastY !== null && gap > height * 1.8 && gap > lastGap * 1.3) lines.push('');
      lastGap = gap || lastGap;
      current = item.str;
      lastY = y;
    } else {
      const needsSpace = current && !current.endsWith(' ') && !item.str.startsWith(' ');
      current += (needsSpace ? ' ' : '') + item.str;
    }
    if (item.hasEOL) {
      lines.push(current);
      current = '';
    }
  });
  if (current) lines.push(current);

  // Re-join words hyphenated across line breaks: "photo-\nsynthesis".
  return lines
    .join('\n')
    .replace(/([a-z])-\n([a-z])/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n');
}

/** Drop running headers/footers/page numbers that repeat on most pages. */
function removeRepeatedHeaders(pageTexts) {
  if (pageTexts.length < 3) return pageTexts;
  const counts = new Map();
  pageTexts.forEach((t) => {
    const lines = new Set(t.split('\n').map((l) => l.trim()).filter(Boolean));
    lines.forEach((l) => counts.set(l, (counts.get(l) || 0) + 1));
  });
  const threshold = Math.ceil(pageTexts.length * 0.6);
  return pageTexts.map((t) =>
    t
      .split('\n')
      .filter((l) => {
        const s = l.trim();
        if (/^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i.test(s)) return false;
        return !(s.length < 80 && (counts.get(s) || 0) >= threshold);
      })
      .join('\n'),
  );
}

/* ------------------------------------------------------------------------ */
/* CSV                                                                      */
/* ------------------------------------------------------------------------ */

/** RFC-4180-ish CSV parser (quotes, escaped quotes, commas/semicolons/tabs). */
export function parseCsv(raw = '') {
  const firstLine = raw.split(/\r?\n/)[0] || '';
  const delimiter = [',', ';', '\t'].reduce(
    (best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best),
    ',',
  );
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw[i];
    if (inQuotes) {
      if (c === '"' && raw[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && raw[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

const TERM_KEYS = ['term', 'concept', 'word', 'keyword', 'name', 'front', 'question', 'q', 'prompt', 'title'];
const DEF_KEYS = ['definition', 'meaning', 'description', 'back', 'answer', 'a', 'explanation', 'details', 'notes'];

function pickColumn(headers, candidates) {
  const lower = headers.map((h) => String(h).toLowerCase().trim());
  for (const c of candidates) {
    const idx = lower.indexOf(c);
    if (idx !== -1) return idx;
  }
  return -1;
}

export function csvToStudyText(raw) {
  const rows = parseCsv(raw);
  if (!rows.length) return '';
  const headers = rows[0];
  let termIdx = pickColumn(headers, TERM_KEYS);
  let defIdx = pickColumn(headers, DEF_KEYS);
  let body = rows.slice(1);

  // Headerless two-column file: treat every row as term,definition.
  if (termIdx === -1 && defIdx === -1 && headers.length === 2) {
    termIdx = 0;
    defIdx = 1;
    body = rows;
  }

  if (termIdx !== -1 && defIdx !== -1) {
    return body
      .filter((r) => r[termIdx] && r[defIdx])
      .map((r) => `${r[termIdx].replace(/[:\s]+$/, '')}: ${r[defIdx]}`)
      .join('\n\n');
  }
  // Generic table → one descriptive line per row.
  return body
    .map((r) => headers.map((h, i) => (r[i] ? `${h}: ${r[i]}` : '')).filter(Boolean).join('; ') + '.')
    .join('\n\n');
}

/* ------------------------------------------------------------------------ */
/* JSON                                                                     */
/* ------------------------------------------------------------------------ */

function findKey(obj, candidates) {
  const keys = Object.keys(obj);
  for (const c of candidates) {
    const k = keys.find((key) => key.toLowerCase() === c);
    if (k && typeof obj[k] !== 'object') return k;
  }
  return null;
}

export function jsonToStudyText(data) {
  const lines = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) {
      const allPairs = value.length && value.every((v) => v && typeof v === 'object' && !Array.isArray(v));
      if (allPairs) {
        value.forEach((item) => {
          const tk = findKey(item, TERM_KEYS);
          const dk = findKey(item, DEF_KEYS);
          if (tk && dk) lines.push(`${String(item[tk]).trim()}: ${String(item[dk]).trim()}`);
          else walk(item, path);
        });
      } else value.forEach((v) => walk(v, path));
      return;
    }
    if (value && typeof value === 'object') {
      Object.entries(value).forEach(([k, v]) => {
        if (v && typeof v === 'object') {
          lines.push(`\n## ${humanize(k)}`);
          walk(v, k);
        } else if (v !== null && v !== undefined && v !== '') {
          lines.push(`${humanize(k)}: ${v}`);
        }
      });
      return;
    }
    if (value !== null && value !== undefined && value !== '') lines.push(String(value));
  };
  walk(data, '');
  // Blank lines keep every "Term: definition" entry as its own block.
  return normalizeText(lines.join('\n\n'));
}

function humanize(key) {
  return String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^\w/, (c) => c.toUpperCase());
}
