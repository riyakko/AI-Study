import { useEffect, useRef, useState } from 'react';
import { Cpu, Sparkles, PlugZap, Loader2, CheckCircle2, AlertCircle, Check } from 'lucide-react';
import Modal from './Modal.jsx';
import {
  getLlmConfig,
  isGeminiAvailable,
  saveSettings,
  testLlmConnection,
} from '../../services/llmClient.js';

/**
 * Study engine selector: lets users switch between the built-in offline Local AI
 * and the app's configured Gemini API—no user API key entry required.
 */
export default function SettingsModal({ open, onClose, onSaved }) {
  const [engine, setEngine] = useState('local');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const testAbortRef = useRef(null);

  const geminiReady = isGeminiAvailable();
  const config = getLlmConfig();

  useEffect(() => {
    if (!open) {
      testAbortRef.current?.abort();
      return;
    }
    setEngine(getLlmConfig().engine);
    setTestResult(null);
    setTesting(false);
  }, [open]);

  const handleTest = async () => {
    testAbortRef.current?.abort();
    const controller = new AbortController();
    testAbortRef.current = controller;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testLlmConnection({ signal: controller.signal });
      setTestResult({ ok: true, text: `Connected to ${res.provider} (${res.model}) in ${res.ms} ms.` });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setTestResult({ ok: false, text: err.message || 'Connection test failed.' });
      }
    } finally {
      setTesting(false);
      testAbortRef.current = null;
    }
  };

  const handleSave = () => {
    saveSettings({ engine: engine === 'gemini' && geminiReady ? 'gemini' : 'local' });
    onSaved?.();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Study engine"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={handleSave}>
            Save
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-stone-600 dark:text-stone-300">
          Choose how Parallax generates study guides, flashcards, quizzes, and tutor responses.
        </p>

        <div className="space-y-3" role="radiogroup" aria-label="Study engine">
          {/* Local AI option */}
          <button
            type="button"
            role="radio"
            aria-checked={engine === 'local'}
            onClick={() => setEngine('local')}
            className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition-all ${
              engine === 'local'
                ? 'border-ink-500 bg-ink-50/70 ring-1 ring-ink-400 dark:border-ink-400 dark:bg-ink-950/70 dark:ring-ink-500'
                : 'border-stone-200 bg-white hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-700'
            }`}
          >
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200">
              <Cpu className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-stone-900 dark:text-stone-100">Local AI (Offline)</span>
                {engine === 'local' && (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ink-600 text-white dark:bg-ink-500">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
                Runs instantly in your browser with zero network calls. Great for fast offline study kits and private notes.
              </p>
            </div>
          </button>

          {/* Gemini AI option */}
          <button
            type="button"
            role="radio"
            aria-checked={engine === 'gemini'}
            disabled={!geminiReady}
            onClick={() => geminiReady && setEngine('gemini')}
            className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
              engine === 'gemini'
                ? 'border-emerald-500 bg-emerald-50/60 ring-1 ring-emerald-400 dark:border-emerald-500 dark:bg-emerald-950/50 dark:ring-emerald-600'
                : 'border-stone-200 bg-white hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-stone-700'
            }`}
          >
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-stone-900 dark:text-stone-100">Gemini AI</span>
                  <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                    {config.model}
                  </span>
                </div>
                {engine === 'gemini' && (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
                {geminiReady
                  ? 'Uses Google Gemini for deeper scenario questions, richer summaries, and open-ended tutoring. Falls back to Local AI on network errors.'
                  : 'Not configured on this deployment yet. Add VITE_LLM_API_KEY (or a proxy VITE_LLM_BASE_URL) in .env.local to enable Gemini.'}
              </p>
            </div>
          </button>
        </div>

        {geminiReady && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-stone-500 dark:text-stone-400">Verify Gemini API connectivity</span>
            <button type="button" className="btn-secondary btn-sm" onClick={handleTest} disabled={testing}>
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
              {testing ? 'Testing…' : 'Test connection'}
            </button>
          </div>
        )}

        {testResult && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
              testResult.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200'
                : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-200'
            }`}
            role="status"
          >
            {testResult.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
            <p>{testResult.text}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
