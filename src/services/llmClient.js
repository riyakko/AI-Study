/**
 * Thin LLM client supporting two modes:
 *   1. Local AI (built-in deterministic offline extractor)
 *   2. Google Gemini API (configured via VITE_LLM_* env vars / proxy)
 *
 * Users choose between Local AI and Gemini AI in Settings; API keys are never
 * entered or stored in browser localStorage.
 */

const SETTINGS_KEY = 'ai-reviewer:settings:v1';

export const GEMINI_DEFAULTS = {
  label: 'Gemini AI',
  baseUrl: 'https://generativelanguage.googleapis.com',
  model: 'gemini-3.5-flash-lite',
};

/** Saved user engine preference: { engine: 'local' | 'gemini' }. */
export function loadSavedSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
    if (raw.engine === 'local' || raw.engine === 'gemini') return { engine: raw.engine };
    // Migrate legacy { disabled: true } flag cleanly.
    if (raw.disabled === true) return { engine: 'local' };
    return {};
  } catch {
    return {};
  }
}

export function saveSettings({ engine }) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ engine: engine === 'gemini' ? 'gemini' : 'local' }));
  } catch {
    /* storage unavailable — preference just won't persist */
  }
}

export function clearSavedSettings() {
  try {
    localStorage.removeItem(SETTINGS_KEY);
  } catch {
    /* ignore */
  }
}

/** True when the app environment has a Gemini API key or proxy URL configured. */
export function isGeminiAvailable() {
  const apiKey = (import.meta.env?.VITE_LLM_API_KEY || '').trim();
  const customBase = (import.meta.env?.VITE_LLM_BASE_URL || '').trim();
  return Boolean(apiKey || customBase);
}

/** Resolve the effective Gemini configuration from environment variables + user engine choice. */
export function resolveLlmConfig(overrides = null) {
  const saved = overrides ?? loadSavedSettings();
  const apiKey = (import.meta.env?.VITE_LLM_API_KEY || '').trim();
  const customBase = (import.meta.env?.VITE_LLM_BASE_URL || '').trim();
  const available = Boolean(apiKey || customBase);
  const preferred = saved.engine || (available ? 'gemini' : 'local');
  return {
    provider: 'gemini',
    apiKey,
    model: (import.meta.env?.VITE_LLM_MODEL || GEMINI_DEFAULTS.model).trim(),
    baseUrl: (customBase || GEMINI_DEFAULTS.baseUrl).replace(/\/+$/, ''),
    hasCustomBase: Boolean(customBase),
    maxChars: Number(import.meta.env?.VITE_LLM_MAX_CHARS) || 60000,
    available,
    engine: preferred === 'gemini' && available ? 'gemini' : 'local',
    disabled: preferred !== 'gemini' || !available,
  };
}

/** Resolve the effective LLM configuration. */
export function getLlmConfig() {
  return resolveLlmConfig();
}

/** True when Gemini AI is both configured in the environment and selected by the user. */
export function isLlmConfigured(config = getLlmConfig()) {
  return !config.disabled && Boolean(config.apiKey || config.hasCustomBase);
}

export class LlmError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'LlmError';
    this.status = status;
  }
}

/**
 * Send a Gemini generateContent request.
 * @param {{system?:string, messages:{role:'user'|'assistant', content:string}[], maxTokens?:number, temperature?:number, json?:boolean, signal?:AbortSignal, config?:object}} req
 * @returns {Promise<string>} assistant text
 */
export async function chatComplete({ system, messages, maxTokens = 4096, temperature = 0.3, json = false, signal, config: configOverride }) {
  const config = configOverride || getLlmConfig();
  if (!isLlmConfigured(config)) throw new LlmError('Gemini AI is not enabled.');

  const timeout = AbortSignal.timeout ? AbortSignal.timeout(120000) : undefined;
  const combinedSignal = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout;

  let res;
  try {
    res = await fetch(`${config.baseUrl}/v1beta/models/${encodeURIComponent(config.model)}:generateContent`, {
      method: 'POST',
      signal: combinedSignal,
      headers: {
        'content-type': 'application/json',
        ...(config.apiKey ? { 'x-goog-api-key': config.apiKey } : {}),
      },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
          ...(json ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    });
  } catch (err) {
    if (signal?.aborted) {
      const abortErr = new Error('The AI request was cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') throw new LlmError('The Gemini request timed out.');
    throw new LlmError('Could not reach the Gemini API (network or CORS error).');
  }

  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body?.error?.message || body?.message || '';
    } catch {
      /* non-JSON error body */
    }
    const hint =
      res.status === 400
        ? 'Check the configured Gemini API key and model name.'
        : res.status === 401 || res.status === 403
          ? 'Check the configured Gemini API key.'
          : res.status === 429
            ? 'Rate limited — try again shortly.'
            : res.status === 404
              ? 'Check the Gemini model name and base URL.'
              : '';
    throw new LlmError(`Gemini request failed (${res.status}). ${detail || hint}`.trim(), res.status);
  }

  const data = await res.json();
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts || []).map((p) => p.text || '').join('');
  if (!text && data.promptFeedback?.blockReason) {
    throw new LlmError(`Gemini blocked the request (${data.promptFeedback.blockReason}).`);
  }
  if (!text && candidate?.finishReason === 'MAX_TOKENS') {
    throw new LlmError('Gemini ran out of output tokens — try a shorter source or a faster model.');
  }
  if (!text) throw new LlmError('Gemini returned an empty response.');
  return text;
}

/**
 * Extract and parse the first JSON object from model output
 * (tolerates ```json fences and leading/trailing prose).
 */
export function parseJsonFromModel(text = '') {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) throw new LlmError('The AI response did not contain JSON.');
  const slice = candidate.slice(start, end + 1);
  try {
    return JSON.parse(slice);
  } catch {
    try {
      return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      throw new LlmError('The AI returned malformed JSON.');
    }
  }
}

/**
 * Extract structured study text from an image (handwritten notes, textbook pages,
 * slides, whiteboards) using Gemini Vision.
 * @param {{base64:string, mimeType:string, name?:string, signal?:AbortSignal}} args
 * @returns {Promise<string>}
 */
export async function extractTextFromImage({ base64, mimeType = 'image/jpeg', name = 'image', signal }) {
  const config = resolveLlmConfig({ engine: 'gemini' });
  if (!config.available) {
    throw new LlmError('Image and camera note scanning requires Gemini AI to be configured.');
  }

  const timeout = AbortSignal.timeout ? AbortSignal.timeout(120000) : undefined;
  const combinedSignal = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout;

  const prompt = [
    'Transcribe all readable study notes, headings, bullet points, definitions, formulas, and tables from this image into clean Markdown.',
    'Rules:',
    '- Preserve the original meaning and facts faithfully; do not invent information.',
    '- Use # / ## for headings, - for bullets, and "Term: definition" when definitions appear.',
    '- Ignore camera borders, desk background, or irrelevant page numbers/watermarks.',
    '- Output ONLY the transcribed study text with no extra commentary.',
  ].join('\n');

  let res;
  try {
    res = await fetch(`${config.baseUrl}/v1beta/models/${encodeURIComponent(config.model)}:generateContent`, {
      method: 'POST',
      signal: combinedSignal,
      headers: {
        'content-type': 'application/json',
        ...(config.apiKey ? { 'x-goog-api-key': config.apiKey } : {}),
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              { inlineData: { mimeType, data: base64 } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 4096,
        },
      }),
    });
  } catch (err) {
    if (signal?.aborted) {
      const abortErr = new Error('Image scanning was cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') throw new LlmError('Image scanning timed out.');
    throw new LlmError('Could not reach Gemini Vision to scan the image (network or CORS error).');
  }

  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body?.error?.message || body?.message || '';
    } catch {
      /* non-JSON error body */
    }
    throw new LlmError(`Could not scan “${name}” (${res.status}). ${detail}`.trim(), res.status);
  }

  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) throw new LlmError(`No readable study text was found in “${name}”.`);
  return text;
}

/** Send a tiny ping to verify the configured Gemini API connection. */
export async function testLlmConnection({ signal } = {}) {
  const config = resolveLlmConfig({ engine: 'gemini' });
  if (!config.available) {
    throw new LlmError('Gemini API is not configured in .env.local.');
  }
  const started = Date.now();
  await chatComplete({
    messages: [{ role: 'user', content: 'Reply with OK.' }],
    maxTokens: 16,
    temperature: 0,
    signal,
    config,
  });
  return { ok: true, model: config.model, provider: GEMINI_DEFAULTS.label, ms: Date.now() - started };
}

/** Short label for the header badge. */
export function describeEngine(config = getLlmConfig()) {
  if (!isLlmConfigured(config)) return { mode: 'local', label: 'Local AI' };
  return { mode: 'ai', label: `Gemini · ${config.model}` };
}
