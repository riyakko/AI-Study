import { useEffect, useRef, useState } from 'react';
import { Send, Loader2, Bot, User, Trash2, Sparkles, Cpu, Square, Copy, Check } from 'lucide-react';
import RichText from '../common/RichText.jsx';
import SourceReference from '../common/SourceReference.jsx';
import ConfirmModal from '../common/ConfirmModal.jsx';
import { QUICK_PROMPTS, getTutorReply } from '../../services/tutorService.js';
import { describeEngine } from '../../services/llmClient.js';
import { findSourceReference } from '../../services/sourceReferences.js';

/**
 * AI Study Tutor chat, grounded in the current study set.
 * Chat history is stored on the set (persisted); the offline tutor's drill
 * state (current question, score) lives in component state.
 */
export default function Tutor({ set, onAppendMessages, onClearChat, onNotify, engineVersion, draftRequest }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [tutorState, setTutorState] = useState({});
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const messages = set.chat;
  const engine = describeEngine();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, busy]);

  // Reset offline drill state when switching study sets or AI settings.
  useEffect(() => setTutorState({}), [set.id, engineVersion]);

  // Pre-fill prompt when handed off from a quiz question, recall item, or flashcard.
  useEffect(() => {
    if (!draftRequest?.text) return;
    setInput(draftRequest.text);
    const id = requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [draftRequest]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const copyReply = async (text, idx) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((curr) => (curr === idx ? null : curr)), 1800);
    } catch {
      onNotify?.('Could not access the clipboard.', 'error');
    }
  };

  const send = async (text) => {
    const content = text.trim();
    if (!content || busy) return;
    const userMsg = { role: 'user', content, at: new Date().toISOString() };
    onAppendMessages([userMsg]);
    setInput('');
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const reply = await getTutorReply({ set, history: messages, message: content, tutorState, signal: controller.signal });
      setTutorState(reply.tutorState || {});
      if (reply.notice) onNotify(reply.notice, 'warning');
      const sourceRef = findSourceReference(reply.content, {
        text: set.source.text,
        name: set.source.name,
        references: set.source.references,
      });
      onAppendMessages([{ role: 'assistant', content: reply.content, engine: reply.engine, sourceRef, at: new Date().toISOString() }]);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        onAppendMessages([{ role: 'assistant', content: `⚠️ ${err.message || 'Something went wrong.'}`, at: new Date().toISOString() }]);
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
      inputRef.current?.focus();
    }
  };

  return (
    <div className="card mx-auto flex h-[calc(100dvh-13rem)] min-h-[400px] max-w-3xl flex-col overflow-hidden sm:h-[calc(100vh-15rem)] sm:min-h-[480px]">
      <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-700 text-white">
            <Bot className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-stone-900">Study Tutor</p>
            <p className="flex items-center gap-1 text-xs text-stone-500">
              {engine.mode === 'ai' ? <Sparkles className="h-3 w-3" /> : <Cpu className="h-3 w-3" />}
              {engine.mode === 'ai' ? engine.label : 'Offline tutor · answers from your notes'}
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button className="btn-ghost btn-sm" onClick={() => setConfirmClear(true)}>
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-5 scrollbar-thin" aria-live="polite">
        {messages.length === 0 && (
          <div className="mx-auto max-w-md py-8 text-center">
            <p className="font-serif text-xl font-semibold text-stone-900">Ask anything about “{set.title}”.</p>
            <p className="mt-2 text-sm text-stone-500">
              Answers are grounded in your uploaded material. Try a quick prompt below to get started.
            </p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <span
              className={`mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                m.role === 'user' ? 'bg-stone-200 text-stone-600' : 'bg-ink-100 text-ink-700'
              }`}
            >
              {m.role === 'user' ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
            </span>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                m.role === 'user' ? 'rounded-tr-sm bg-ink-700 text-white' : 'rounded-tl-sm border border-stone-200 bg-stone-50 text-stone-800'
              }`}
            >
              {m.role === 'user' ? (
                <p className="whitespace-pre-wrap">{m.content}</p>
              ) : (
                <>
                  <RichText text={m.content} />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <SourceReference reference={m.sourceRef} />
                    <button
                      type="button"
                      onClick={() => copyReply(m.content, i)}
                      className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
                      title="Copy reply"
                    >
                      {copiedIdx === i ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copiedIdx === i ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex gap-3">
            <span className="mt-1 flex h-7 w-7 items-center justify-center rounded-full bg-ink-100 text-ink-700">
              <Bot className="h-3.5 w-3.5" />
            </span>
            <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm text-stone-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-stone-200 bg-white px-3 pb-3 pt-2">
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
          {QUICK_PROMPTS.map((p) => (
            <button key={p.id} className="chip shrink-0" disabled={busy} onClick={() => send(p.prompt)}>
              {p.label}
            </button>
          ))}
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <label htmlFor="tutor-input" className="sr-only">
            Message the tutor
          </label>
          <textarea
            id="tutor-input"
            ref={inputRef}
            rows={Math.min(5, Math.max(1, input.split('\n').length))}
            className="input max-h-36 min-h-[42px] resize-none"
            placeholder={tutorState.pending ? 'Type your answer…' : 'Ask about your notes…'}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          {busy ? (
            <button type="button" className="btn-secondary h-[42px] px-3" onClick={() => abortRef.current?.abort()} aria-label="Stop">
              <Square className="h-4 w-4" />
            </button>
          ) : (
            <button type="submit" className="btn-primary h-[42px] px-3" disabled={!input.trim()} aria-label="Send message">
              <Send className="h-4 w-4" />
            </button>
          )}
        </form>
      </div>
      <ConfirmModal
        open={confirmClear}
        title="Clear conversation?"
        message="Remove all messages in this tutor chat for the current study set?"
        confirmLabel="Clear chat"
        danger
        onConfirm={() => {
          onClearChat();
          setTutorState({});
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
