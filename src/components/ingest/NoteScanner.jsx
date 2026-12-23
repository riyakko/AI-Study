import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, ImagePlus, Trash2, Sparkles, Loader2, RefreshCw, AlertCircle } from 'lucide-react';
import { isGeminiAvailable } from '../../services/llmClient.js';

const MAX_CAPTURE_EDGE = 1600;

/**
 * Multi-page note scanner: live camera capture (rear camera preferred on mobile)
 * plus a native photo/gallery picker fallback, feeding captured pages into OCR.
 */
export default function NoteScanner({ onExtract, busy, progressLabel }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');
  const [pages, setPages] = useState([]); // [{ id, file, url }]

  const geminiReady = isGeminiAvailable();

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (mode = facingMode) => {
      setCameraError('');
      stopCamera();
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera is unavailable in this browser. Use “Take photo / Pick JPG or PNG” below instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        streamRef.current = stream;
        setCameraActive(true);
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play?.().catch(() => {});
          }
        });
      } catch (err) {
        setCameraError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access or use “Take photo / Pick JPG or PNG” below.'
            : 'Could not start the camera. Use “Take photo / Pick JPG or PNG” below instead.',
        );
      }
    },
    [facingMode, stopCamera],
  );

  useEffect(() => {
    return () => {
      stopCamera();
      pages.forEach((p) => URL.revokeObjectURL(p.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const scale = Math.min(1, MAX_CAPTURE_EDGE / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const pageNum = pages.length + 1;
        const file = new File([blob], `Scanned page ${pageNum}.jpg`, { type: 'image/jpeg' });
        setPages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, file, url: URL.createObjectURL(blob) }]);
      },
      'image/jpeg',
      0.88,
    );
  };

  const addPhotoFiles = (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (!files.length) return;
    setPages((prev) => [
      ...prev,
      ...files.map((file) => ({ id: `${Date.now()}-${Math.random()}`, file, url: URL.createObjectURL(file) })),
    ]);
  };

  const removePage = (id) => {
    setPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleExtract = () => {
    if (!pages.length || busy) return;
    stopCamera();
    onExtract(pages.map((p) => p.file));
  };

  const flipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) startCamera(next);
  };

  return (
    <div className="space-y-4">
      {!geminiReady && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Note scanning uses Gemini Vision OCR. Configure <code className="font-mono">VITE_LLM_API_KEY</code> to enable
            scanning photos and handwritten notes.
          </p>
        </div>
      )}

      {/* Camera preview or start prompt */}
      {cameraActive ? (
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-950 dark:border-stone-800">
          <div className="relative aspect-[3/4] max-h-[420px] w-full overflow-hidden bg-black sm:aspect-[4/3] sm:max-h-[380px]">
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
            <div className="pointer-events-none absolute inset-4 rounded-xl border border-white/30" aria-hidden="true" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-900 px-4 py-3">
            <button type="button" className="btn-secondary btn-sm" onClick={flipCamera} title="Switch camera">
              <RefreshCw className="h-3.5 w-3.5" /> Flip
            </button>
            <button type="button" className="btn-primary" onClick={captureFrame} disabled={busy}>
              <Camera className="h-4 w-4" /> Capture page
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={stopCamera}>
              <CameraOff className="h-3.5 w-3.5" /> Stop
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-stone-300 bg-stone-50/60 px-6 py-10 text-center dark:border-stone-700 dark:bg-stone-900/50">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-ink-600 shadow-sm ring-1 ring-stone-200 dark:bg-stone-800 dark:text-ink-300 dark:ring-stone-700">
            <Camera className="h-6 w-6" />
          </span>
          <p className="text-sm font-semibold text-stone-800 dark:text-stone-100">Scan handwritten notes or textbook pages</p>
          <p className="mt-1 max-w-sm text-xs text-stone-500 dark:text-stone-400">
            Capture one or more pages with your camera, or pick existing JPG / PNG photos. Parallax transcribes them into clean study notes.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-primary btn-sm" onClick={() => startCamera()} disabled={busy}>
              <Camera className="h-4 w-4" /> Open camera
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
            >
              <ImagePlus className="h-4 w-4" /> Take photo / Pick JPG or PNG
            </button>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => {
          addPhotoFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {cameraError && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-200">
          {cameraError}
        </p>
      )}

      {/* Captured pages strip */}
      {pages.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-stone-900/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
              Scanned pages ({pages.length})
            </p>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
            >
              <ImagePlus className="h-3.5 w-3.5" /> Add more photos
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {pages.map((p, idx) => (
              <div key={p.id} className="group relative overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900">
                <img src={p.url} alt={`Scanned page ${idx + 1}`} className="aspect-[3/4] w-full object-cover" />
                <span className="absolute bottom-1.5 left-1.5 rounded-md bg-stone-950/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  Page {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removePage(p.id)}
                  disabled={busy}
                  aria-label={`Remove page ${idx + 1}`}
                  className="absolute right-1.5 top-1.5 rounded-md bg-stone-950/75 p-1 text-white opacity-90 transition hover:bg-rose-600"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="btn-primary w-full"
            onClick={handleExtract}
            disabled={busy || !geminiReady}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {busy ? progressLabel || 'Scanning notes…' : `Extract text from ${pages.length} page${pages.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
    </div>
  );
}
