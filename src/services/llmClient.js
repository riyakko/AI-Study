/**
 * Thin, provider-agnostic LLM client.
 *
 * Config precedence: in-app Settings (localStorage) → VITE_* env vars → defaults.
 * Supports Anthropic's Messages API and any OpenAI-compatible
 * /chat/completions endpoint (OpenAI, OpenRouter, Groq, LM Studio, Ollama…).
 */

const SETTINGS_KEY = 'ai-reviewer:settings:v1';

const env = import.meta.env;

export const PROVIDERS = {
  anthropic: { label: 'Anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-4-5' },
  openai: { label: 'OpenAI-compatible', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  gemini: { label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com', model: 'gemini-2.5-flash' },
};

/** Settings saved from the in-app Settings dialog (may be empty). */
export function loadSavedSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable — settings just won't persist */
  }
}

export function clearSavedSettings() {
  try {
    localStorage.removeItem(SETTINGS_KEY);
  } catch {
    /* ignore */
  }
}

/** Resolve an LLM configuration from optional overrides, saved settings, env vars, and defaults. */
export function resolveLlmConfig(overrides = null) {
  const saved = overrides ?? loadSavedSettings();
  const provider = (saved.provider || env.VITE_LLM_PROVIDER || 'anthropic').toLowerCase();
  const defaults = PROVIDERS[provider] || PROVIDERS.openai;
  const apiKey = (saved.apiKey || env.VITE_LLM_API_KEY || '').trim();
  const customBase = (saved.baseUrl || env.VITE_LLM_BASE_URL || '').trim();
  return {
    provider: PROVIDERS[provider] ? provider : 'openai',
    apiKey,
    model: (saved.model || env.VITE_LLM_MODEL || defaults.model).trim(),
    baseUrl: (customBase || defaults.baseUrl).replace(/\/+$/, ''),
    hasCustomBase: Boolean(customBase),
    maxChars: Number(saved.maxChars || env.VITE_LLM_MAX_CHARS) || 60000,
    // Users can force local mode even when a key exists.
    disabled: Boolean(saved.disabled),
  };
}

/** Resolve the effective LLM configuration. */
export function getLlmConfig() {
  return resolveLlmConfig();
}

/**
 * The AI path is enabled when we have a key, or a custom base URL
 * (e.g. a server-side proxy that injects the key, or a local model server).
 */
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
 * Send a chat completion request.
 * @param {{system?:string, messages:{role:'user'|'assistant', content:string}[], maxTokens?:number, temperature?:number, json?:boolean, signal?:AbortSignal, config?:object}} req
 *   `json: true` asks Gemini / OpenAI for a JSON-only response (other providers rely on the prompt).
 * @returns {Promise<string>} assistant text
 */
export async function chatComplete({ system, messages, maxTokens = 4096, temperature = 0.3, json = false, signal, config: configOverride }) {
  const config = configOverride || getLlmConfig();
  if (!isLlmConfigured(config)) throw new LlmError('No LLM configured.');

  const timeout = AbortSignal.timeout ? AbortSignal.timeout(120000) : undefined;
  const combinedSignal = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout;

  let res;
  try {
    res =
      config.provider === 'gemini'
        ? await fetch(`${config.baseUrl}/v1beta/models/${encodeURIComponent(config.model)}:generateContent`, {
            method: 'POST',
            signal: combinedSignal,
            headers: {
              'content-type': 'application/json',
              ...(config.apiKey ? { 'x-goog-api-key': config.apiKey } : {}),
            },
            body: JSON.stringify({
              ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
              contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
              generationConfig: {
                temperature,
                maxOutputTokens: maxTokens,
                ...(json ? { responseMimeType: 'application/json' } : {}),
              },
            }),
          })
        : config.provider === 'anthropic'
        ? await fetch(`${config.baseUrl}/v1/messages`, {
            method: 'POST',
            signal: combinedSignal,
            headers: {
              'content-type': 'application/json',
              'anthropic-version': '2023-06-01',
              // Required for direct browser → Anthropic calls.
              'anthropic-dangerous-direct-browser-access': 'true',
              ...(config.apiKey ? { 'x-api-key': config.apiKey } : {}),
            },
            body: JSON.stringify({
              model: config.model,
              max_tokens: maxTokens,
              temperature,
              ...(system ? { system } : {}),
              messages,
            }),
          })
        : await fetch(`${config.baseUrl}/chat/completions`, {
            method: 'POST',
            signal: combinedSignal,
            headers: {
              'content-type': 'application/json',
              ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
            },
            body: JSON.stringify({
              model: config.model,
              max_tokens: maxTokens,
              temperature,
              ...(json && config.baseUrl.includes('api.openai.com') ? { response_format: { type: 'json_object' } } : {}),
              messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages],
            }),
          });
  } catch (err) {
    if (signal?.aborted) {
      const abortErr = new Error('The AI request was cancelled.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (err?.name === 'AbortError' || err?.name === 'TimeoutError') throw new LlmError('The AI request timed out.');
    throw new LlmError('Could not reach the AI service (network or CORS error).');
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
      res.status === 400 && config.provider === 'gemini'
        ? 'Check your Gemini API key and model name.'
        : res.status === 401 || res.status === 403
        ? 'Check your API key.'
        : res.status === 429
          ? 'Rate limited — try again shortly.'
          : res.status === 404
            ? 'Check the model name and base URL.'
            : '';
    throw new LlmError(`AI request failed (${res.status}). ${detail || hint}`.trim(), res.status);
  }

  const data = await res.json();
  let text;
  if (config.provider === 'gemini') {
    const candidate = data.candidates?.[0];
    text = (candidate?.content?.parts || []).map((p) => p.text || '').join('');
    if (!text && data.promptFeedback?.blockReason) throw new LlmError(`Gemini blocked the request (${data.promptFeedback.blockReason}).`);
    if (!text && candidate?.finishReason === 'MAX_TOKENS') throw new LlmError('Gemini ran out of output tokens — try a shorter source or a faster model.');
  } else if (config.provider === 'anthropic') {
    text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  } else {
    text = data.choices?.[0]?.message?.content || '';
  }
  if (!text) throw new LlmError('The AI returned an empty response.');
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
    // Common model slip: trailing commas.
    try {
      return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      throw new LlmError('The AI returned malformed JSON.');
    }
  }
}

/** Send a tiny ping to verify the provider, key, model, and base URL. */
export async function testLlmConnection(draftSettings = null, { signal } = {}) {
  const config = resolveLlmConfig(draftSettings ? { ...draftSettings, disabled: false } : null);
  if (!config.apiKey && !config.hasCustomBase) {
    throw new LlmError('Add an API key or custom Base URL before testing.');
  }
  const started = Date.now();
  await chatComplete({
    messages: [{ role: 'user', content: 'Reply with OK.' }],
    maxTokens: 16,
    temperature: 0,
    signal,
    config,
  });
  return { ok: true, model: config.model, provider: PROVIDERS[config.provider]?.label || config.provider, ms: Date.now() - started };
}

/** Short label for the header badge. */
export function describeEngine(config = getLlmConfig()) {
  if (!isLlmConfigured(config)) return { mode: 'local', label: 'Local extractor' };
  return { mode: 'ai', label: `${PROVIDERS[config.provider]?.label || 'AI'} · ${config.model}` };
}
