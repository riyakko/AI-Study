import { useRef, useState } from 'react';
import { UploadCloud, Loader2 } from 'lucide-react';
import { ACCEPT_ATTR, FILE_TYPE_LABEL } from '../../services/fileParser.js';

/** Drag-and-drop + click-to-browse file target. Accepts multiple files. */
export default function Dropzone({ onFiles, busy, progressLabel }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  const handleDrop = (e) => {
    e.preventDefault();
    depth.current = 0;
    setDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length) onFiles(files);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Upload study files"
      aria-busy={busy}
      onClick={() => !busy && inputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !busy) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        depth.current -= 1;
        if (depth.current <= 0) setDragging(false);
      }}
      onDrop={handleDrop}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
        dragging ? 'border-ink-400 bg-ink-50' : 'border-stone-300 bg-stone-50/60 hover:border-ink-300 hover:bg-white'
      } ${busy ? 'pointer-events-none opacity-80' : ''}`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length) onFiles(files);
          e.target.value = '';
        }}
      />
      {busy ? (
        <>
          <Loader2 className="mb-3 h-8 w-8 animate-spin text-ink-600" />
          <p className="text-sm font-medium text-stone-700">{progressLabel || 'Reading file…'}</p>
        </>
      ) : (
        <>
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-ink-600 shadow-sm ring-1 ring-stone-200">
            <UploadCloud className="h-6 w-6" />
          </span>
          <p className="text-sm font-medium text-stone-800">
            Drop files here or <span className="text-ink-700 underline underline-offset-2">browse</span>
          </p>
          <p className="mt-1 text-xs text-stone-500">{FILE_TYPE_LABEL} · up to 25 MB · multiple files are combined</p>
        </>
      )}
    </div>
  );
}
