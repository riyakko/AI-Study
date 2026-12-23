import { useMemo, useRef, useState } from 'react';
import {
  UploadCloud,
  ClipboardPaste,
  FlaskConical,
  Sparkles,
  Loader2,
  X,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Cpu,
  CheckCircle2,
  Camera,
} from 'lucide-react';
import Dropzone from './Dropzone.jsx';
import NoteScanner from './NoteScanner.jsx';
import SourceStats from './SourceStats.jsx';
import { parseFile } from '../../services/fileParser.js';
import { computeStats } from '../../services/textStats.js';
import { generateReviewer, DEFAULT_COUNTS } from '../../services/reviewerGenerator.js';
import { createStudySet, importStudySet } from '../../services/storage.js';
import { buildSourceReferences } from '../../services/sourceReferences.js';
import { describeEngine, isGeminiAvailable } from '../../services/llmClient.js';
import { SAMPLE_SETS } from '../../data/sampleSets.js';

const TABS = [
  { id: 'upload', label: 'Upload files', icon: UploadCloud },
  { id: 'scan', label: 'Scan notes', icon: Camera },
  { id: 'paste', label: 'Paste notes', icon: ClipboardPaste },
  { id: 'sample', label: 'Try a sample', icon: FlaskConical },
];

const MIN_WORDS = 40;

/**
 * Ingestion screen: collect source text (files / paste / sample), show stats
 * and a preview, then generate the reviewer.
 */
export default function NewSetView({ onCreated, onImported, onNotify, engineVersion }) {
  const [tab, setTab] = useState('upload');
  const [draft, setDraft] = useState(null); // { text, name, type, pages }
  const [pasteText, setPasteText] = useState('');
  const [title, setTitle] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseLabel, setParseLabel] = useState('');
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState('');
  const [counts, setCounts] = useState(DEFAULT_COUNTS);
  const [useAi, setUseAi] = useState(true);
  const [showFull, setShowFull] = useState(false);
  const abortRef = useRef(null);

  // engineVersion changes when settings are saved, so recompute the label.
  const engine = useMemo(() => describeEngine(), [engineVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeText = tab === 'paste' ? pasteText : draft?.text || '';
  const stats = useMemo(() => (activeText ? computeStats(activeText) : null), [activeText]);
  const enoughText = stats && stats.words >= MIN_WORDS;

  /* ---------------------------- file handling ---------------------------- */
  const handleFiles = async (files) => {
    setError('');
    setParsing(true);
    const texts = [];
    const references = [];
    const titles = [];
    let frontMatter = '';
    let pages = 0;
    try {
      for (const [i, file] of files.entries()) {
        const isImg = file.type?.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
        setParseLabel(
          `${isImg ? 'Scanning' : 'Reading'} ${file.name}${files.length > 1 ? ` (${i + 1}/${files.length})` : ''}…`,
        );
        const result = await parseFile(file, ({ page, total }) =>
          setParseLabel(`Extracting text from ${file.name} — page ${page} of ${total}`),
        );
        if (result.kind === 'studyset') {
          // An exported study set was dropped here: import it directly.
          onImported(importStudySet(result.data));
          return;
        }
        if (result.text.trim()) {
          const prefix = files.length > 1 ? `# ${file.name}\n\n` : '';
          texts.push(`${prefix}${result.text}`);
          references.push(...(result.references || buildSourceReferences(result.text, file.name)));
        }
        pages += result.pages || 0;
        titles.push(...(result.meta?.titles || []));
        frontMatter += `${result.frontMatter || ''}\n`;
      }
      if (!texts.length) throw new Error('No readable text was found in the selected file(s).');
      const name = files.length === 1 ? files[0].name : `${files.length} files`;
      const type = files.length === 1 ? files[0].name.split('.').pop().toLowerCase() : 'mixed';
      setDraft({ text: texts.join('\n\n'), name, type, pages: pages || undefined, references, meta: { titles, frontMatter } });
      setTitle(''); // let the generator auto-detect a title from the first heading
      setShowFull(false);
    } catch (err) {
      setError(err.message || 'Could not read that file.');
    } finally {
      setParsing(false);
      setParseLabel('');
    }
  };

  const loadSample = (sample) => {
    const name = `Sample · ${sample.subject}`;
    setDraft({ text: sample.text, name, type: 'sample', references: buildSourceReferences(sample.text, name) });
    setTitle(sample.title);
    setError('');
    setShowFull(false);
  };

  const clearDraft = () => {
    setDraft(null);
    setTitle('');
    setError('');
  };

  /* ----------------------------- generation ------------------------------ */
  const handleGenerate = async () => {
    if (!enoughText) return;
    const source =
      tab === 'paste'
        ? { text: pasteText, name: 'Pasted notes', type: 'text', references: buildSourceReferences(pasteText, 'Pasted notes') }
        : { text: draft.text, name: draft.name, type: draft.type, pages: draft.pages, references: draft.references, meta: draft.meta };
    setGenerating(true);
    setError('');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { reviewer, meta, courseMeta } = await generateReviewer(source.text, {
        counts,
        preferAi: useAi,
        signal: controller.signal,
        onStatus: setStatus,
        source: { name: source.name, meta: source.meta, references: source.references },
      });
      if (title.trim()) reviewer.title = title.trim();
      const set = createStudySet({ source: { ...source, stats: computeStats(source.text) }, reviewer, meta, courseMeta });
      if (meta.notice) onNotify(meta.notice, 'warning');
      onCreated(set);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err.message || 'Something went wrong while generating.');
    } finally {
      setGenerating(false);
      setStatus('');
      abortRef.current = null;
    }
  };

  const hasSource = tab === 'paste' ? pasteText.trim().length > 0 : Boolean(draft);
  const previewText = activeText.length > 1800 && !showFull ? `${activeText.slice(0, 1800)}…` : activeText;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="mb-8 max-w-2xl">
        <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-ink-200/80 bg-ink-50/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-700 dark:border-ink-800 dark:bg-ink-950/70 dark:text-ink-300">
          <Sparkles className="h-3 w-3" /> New study set
        </span>
        <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
          Turn your notes into a complete study kit.
        </h1>
        <p className="mt-3 leading-relaxed text-stone-600 dark:text-stone-400">
          Upload lecture slides (PPTX), documents (DOCX, PDF), photos of notes (JPG, PNG), or scan pages with your
          camera. Parallax builds a study guide, 3D flashcards, topic-by-topic practice with mastery tracking, and a
          grounded tutor—while automatically filtering out title pages, course codes, and admin slides.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Source column */}
        <section className="card p-4 sm:p-5">
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 sm:flex" role="tablist">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={`tab justify-center px-2.5 text-xs sm:flex-1 sm:px-3 sm:text-sm ${tab === id ? 'tab-active' : ''}`}
                onClick={() => {
                  setTab(id);
                  setError('');
                }}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </button>
            ))}
          </div>

          {tab === 'upload' && !draft && <Dropzone onFiles={handleFiles} busy={parsing} progressLabel={parseLabel} />}

          {tab === 'scan' && !draft && <NoteScanner onExtract={handleFiles} busy={parsing} progressLabel={parseLabel} />}

          {tab === 'paste' && (
            <div>
              <label htmlFor="paste" className="sr-only">
                Paste notes or lecture text
              </label>
              <textarea
                id="paste"
                className="input min-h-[280px] resize-y font-mono text-[13px] leading-relaxed"
                placeholder={'Paste lecture notes, a transcript or textbook section…\n\nTip: headings (# Topic) and "Term: definition" lines produce the best glossary.'}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
            </div>
          )}

          {tab === 'sample' && !draft && (
            <div className="grid gap-3 sm:grid-cols-3">
              {SAMPLE_SETS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => loadSample(s)}
                  className="group rounded-xl border border-stone-200/90 bg-white p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-ink-300 hover:shadow-card-hover dark:border-stone-800 dark:bg-stone-900 dark:hover:border-ink-700"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-600 dark:text-ink-300">{s.subject}</span>
                  <span className="mt-1 block font-serif text-base font-semibold leading-snug text-stone-900 group-hover:text-ink-800 dark:text-stone-100 dark:group-hover:text-ink-200">
                    {s.title}
                  </span>
                  <span className="mt-1.5 block text-xs leading-relaxed text-stone-500 dark:text-stone-400">{s.blurb}</span>
                </button>
              ))}
            </div>
          )}

          {/* Loaded source preview (upload or sample) */}
          {tab !== 'paste' && draft && (
            <div>
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-stone-800">{draft.name}</p>
                  <p className="text-xs text-stone-500">Source preview</p>
                </div>
                <button className="btn-ghost btn-sm" onClick={clearDraft}>
                  <X className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
              <pre className="max-h-[360px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-stone-200 bg-stone-50 p-4 font-mono text-[12.5px] leading-relaxed text-stone-700 scrollbar-thin">
                {previewText}
              </pre>
              {activeText.length > 1800 && (
                <button className="btn-ghost btn-sm mt-2" onClick={() => setShowFull((v) => !v)}>
                  {showFull ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {showFull ? 'Show less' : 'Show full text'}
                </button>
              )}
            </div>
          )}

          {stats && (
            <div className="mt-4">
              <SourceStats stats={stats} pages={tab !== 'paste' ? draft?.pages : undefined} />
            </div>
          )}

          {error && (
            <div className="mt-4 flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}
        </section>

        {/* Options column */}
        <aside className="card h-fit p-5">
          <h2 className="text-lg font-semibold">Generate reviewer</h2>

          <div className="mt-4 space-y-4">
            <div>
              <label className="label" htmlFor="title">
                Title
              </label>
              <input
                id="title"
                className="input"
                placeholder="Auto-detected from your notes"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                ['flashcards', 'Cards', 5, 40],
                ['quiz', 'Quiz', 3, 25],
                ['cloze', 'Recall', 3, 25],
              ].map(([key, label, min, max]) => (
                <div key={key}>
                  <label className="label" htmlFor={`count-${key}`}>
                    {label}
                  </label>
                  <input
                    id={`count-${key}`}
                    type="number"
                    min={min}
                    max={max}
                    className="input px-2 tabular-nums"
                    value={counts[key]}
                    onChange={(e) =>
                      setCounts((c) => ({ ...c, [key]: Math.max(min, Math.min(max, Number(e.target.value) || min)) }))
                    }
                  />
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600 dark:border-stone-800 dark:bg-stone-900/70 dark:text-stone-400">
              <div className="flex items-center gap-2 font-medium text-stone-800 dark:text-stone-200">
                {engine.mode === 'ai' ? <Sparkles className="h-3.5 w-3.5 text-emerald-600" /> : <Cpu className="h-3.5 w-3.5" />}
                {engine.label}
              </div>
              {engine.mode === 'ai' ? (
                <label className="mt-2 flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-stone-300"
                    checked={useAi}
                    onChange={(e) => setUseAi(e.target.checked)}
                  />
                  Use Gemini AI for this set (falls back to Local AI on error)
                </label>
              ) : (
                <p className="mt-1">
                  {isGeminiAvailable()
                    ? 'Using offline Local AI. Switch to Gemini AI anytime in Study Engine settings.'
                    : 'Runs instantly offline in your browser with Local AI.'}
                </p>
              )}
            </div>

            <button className="btn-primary w-full py-2.5" disabled={!enoughText || generating || parsing} onClick={handleGenerate}>
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {generating ? 'Generating…' : 'Generate reviewer'}
            </button>
            {generating && (
              <div className="rounded-xl border border-stone-200 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-stone-900/80" aria-live="polite">
                {(() => {
                  const step = /topic/i.test(status) ? 2 : /generat/i.test(status) ? 1 : 0;
                  const steps = ['Analyzing notes & structure', 'Building study kit', 'Writing topic quizzes'];
                  return (
                    <ol className="space-y-1.5 text-xs">
                      {steps.map((label, i) => {
                        const done = i < step;
                        const active = i === step;
                        return (
                          <li
                            key={label}
                            className={`flex items-center gap-2 ${
                              done
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : active
                                  ? 'font-medium text-stone-900 dark:text-stone-100'
                                  : 'text-stone-400 dark:text-stone-500'
                            }`}
                          >
                            {done ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            ) : active ? (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-ink-600 dark:text-ink-300" />
                            ) : (
                              <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-current opacity-40" />
                            )}
                            <span className="truncate">{active && status ? status : label}</span>
                          </li>
                        );
                      })}
                    </ol>
                  );
                })()}
                <div className="mt-2.5 flex justify-end border-t border-stone-200/70 pt-2 dark:border-stone-800">
                  <button type="button" className="text-xs font-medium text-stone-500 underline hover:text-stone-800 dark:hover:text-stone-200" onClick={() => abortRef.current?.abort()}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {hasSource && !enoughText && (
              <p className="text-xs text-amber-700">Add a bit more text — at least {MIN_WORDS} words gives useful results.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
