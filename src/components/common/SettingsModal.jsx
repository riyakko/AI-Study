import { useEffect, useRef, useState } from 'react';
import { KeyRound, ShieldAlert, PlugZap, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import Modal from './Modal.jsx';
import {
  PROVIDERS,
  getLlmConfig,
  loadSavedSettings,
  saveSettings,
  clearSavedSettings,
  testLlmConnection,
} from '../../services/llmClient.js';

/**
 * In-app AI settings. Values saved here override VITE_* env vars and are kept
 * in this browser's localStorage only.
 */
export default function SettingsModal({ open, onClose, onSaved }) {
  const [form, setForm] = useState({ provider: 'anthropic', model: '', baseUrl: '', apiKey: '', disabled: false });
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null); // { ok: boolean, text: string } | null
  const testAbortRef = useRef(null);

  useEffect(() => {
    if (!open) {
      testAbortRef.current?.abort();
      return;
    }
    const saved = loadSavedSettings();
    const effective = getLlmConfig();
    setForm({
      provider: saved.provider || effective.provider,
      model: saved.model || '',
      baseUrl: saved.baseUrl || '',
      apiKey: saved.apiKey || '',
      disabled: Boolean(saved.disabled),
    });
    setTestResult(null);
    setTesting(false);
  }, [open]);

  const envHasKey = Boolean(import.meta.env.VITE_LLM_API_KEY);
  const defaults = PROVIDERS[form.provider] || PROVIDERS.openai;
  const set = (key) => (e) => {
    setTestResult(null);
    setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  };

  const handleTest = async () => {
    testAbortRef.current?.abort();
    const controller = new AbortController();
    testAbortRef.current = controller;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testLlmConnection(form, { signal: controller.signal });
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
    const cleaned = Object.fromEntries(
      Object.entries(form).filter(([, v]) => (typeof v === 'string' ? v.trim() !== '' : v)),
    );
    saveSettings(cleaned);
    onSaved?.();
    onClose();
  };

  const handleReset = () => {
    clearSavedSettings();
    onSaved?.();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="AI settings"
      footer={
        <>
          <button className="btn-ghost mr-auto" onClick={handleReset}>
            Reset to defaults
          </button>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={handleSave}>
            Save
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-stone-600 dark:text-stone-300">
          Connect an LLM for richer reviewers and an open-ended tutor. Without one, Parallax uses its built-in local
          extractor — everything still works offline.
        </p>

        <div>
          <label className="label" htmlFor="provider">
            Provider
          </label>
          <select id="provider" className="input" value={form.provider} onChange={set('provider')}>
            {Object.entries(PROVIDERS).map(([id, p]) => (
              <option key={id} value={id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="model">
              Model
            </label>
            <input id="model" className="input" placeholder={defaults.model} value={form.model} onChange={set('model')} />
          </div>
          <div>
            <label className="label" htmlFor="baseUrl">
              Base URL (optional)
            </label>
            <input id="baseUrl" className="input" placeholder={defaults.baseUrl} value={form.baseUrl} onChange={set('baseUrl')} />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="apiKey">
            API key
          </label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              id="apiKey"
              type="password"
              autoComplete="off"
              className="input pl-9"
              placeholder={envHasKey ? 'Using key from .env (leave blank to keep)' : form.provider === 'gemini' ? 'AIza…  (from Google AI Studio)' : 'sk-…'}
              value={form.apiKey}
              onChange={set('apiKey')}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm text-stone-700 dark:text-stone-200">
            <input type="checkbox" className="h-4 w-4 rounded border-stone-300 text-ink-700" checked={form.disabled} onChange={set('disabled')} />
            Always use the local extractor (ignore any API key)
          </label>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={handleTest}
            disabled={testing || (!form.apiKey.trim() && !form.baseUrl.trim() && !envHasKey)}
          >
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
            {testing ? 'Testing…' : 'Test connection'}
          </button>
        </div>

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

        <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <p>
            Keys entered here are stored in this browser’s localStorage and sent directly from your browser. Fine for
            personal use — for a shared deployment, set a Base URL pointing to your own proxy that adds the key
            server-side.
          </p>
        </div>
      </div>
    </Modal>
  );
}
