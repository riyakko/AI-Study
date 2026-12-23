import { useEffect, useState } from 'react';
import { KeyRound, ShieldAlert } from 'lucide-react';
import Modal from './Modal.jsx';
import { PROVIDERS, getLlmConfig, loadSavedSettings, saveSettings, clearSavedSettings } from '../../services/llmClient.js';

/**
 * In-app AI settings. Values saved here override VITE_* env vars and are kept
 * in this browser's localStorage only.
 */
export default function SettingsModal({ open, onClose, onSaved }) {
  const [form, setForm] = useState({ provider: 'anthropic', model: '', baseUrl: '', apiKey: '', disabled: false });

  useEffect(() => {
    if (!open) return;
    const saved = loadSavedSettings();
    const effective = getLlmConfig();
    setForm({
      provider: saved.provider || effective.provider,
      model: saved.model || '',
      baseUrl: saved.baseUrl || '',
      apiKey: saved.apiKey || '',
      disabled: Boolean(saved.disabled),
    });
  }, [open]);

  const envHasKey = Boolean(import.meta.env.VITE_LLM_API_KEY);
  const defaults = PROVIDERS[form.provider] || PROVIDERS.openai;
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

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

        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" className="h-4 w-4 rounded border-stone-300 text-ink-700" checked={form.disabled} onChange={set('disabled')} />
          Always use the local extractor (ignore any API key)
        </label>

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
