import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import Header from './components/layout/Header.jsx';
import Sidebar from './components/layout/Sidebar.jsx';
import NewSetView from './components/ingest/NewSetView.jsx';
import Workspace from './components/workspace/Workspace.jsx';
import SettingsModal from './components/common/SettingsModal.jsx';
import ShortcutsModal from './components/common/ShortcutsModal.jsx';
import CommandPalette from './components/common/CommandPalette.jsx';
import PrintableSummary from './components/common/PrintableSummary.jsx';
import Toast from './components/common/Toast.jsx';
import ErrorBoundary from './components/common/ErrorBoundary.jsx';
import { useStudyLibrary } from './hooks/useStudyLibrary.js';
import { usePomodoro } from './hooks/usePomodoro.js';
import { describeEngine } from './services/llmClient.js';
import { importStudySet, isStudySetExport } from './services/storage.js';

/**
 * App shell: header, study-set library, and either the ingestion screen or
 * the workspace for the active set.
 */
export default function App() {
  const lib = useStudyLibrary();
  const { activeSet } = lib;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [modeRequest, setModeRequest] = useState(null);
  const [focusMode, setFocusMode] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('ai-reviewer:dark-mode') === 'true';
    } catch {
      return false;
    }
  });
  const [engineVersion, setEngineVersion] = useState(0); // bumps when AI settings change
  const [toast, setToast] = useState(null);

  const engine = useMemo(() => describeEngine(), [engineVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const notify = useCallback((message, tone = 'info') => setToast({ message, tone, id: Date.now() }), []);
  const dismissToast = useCallback(() => setToast(null), []);

  // Leave Focus mode if there is no active set.
  useEffect(() => {
    if (!activeSet && focusMode) setFocusMode(false);
  }, [activeSet, focusMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('ai-reviewer:dark-mode', String(darkMode));
    } catch {
      // Theme still works for this session when storage is unavailable.
    }
  }, [darkMode]);

  // Global keyboard shortcuts: Ctrl/Cmd+K opens command palette; `?` opens shortcuts modal; `Esc` exits Focus mode.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      if (e.key === '?' && !editing) {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }
      if (e.key === 'Escape' && focusMode) {
        // Let open dialogs close first before exiting Focus mode.
        if (document.querySelector('[role="dialog"]')) return;
        e.preventDefault();
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusMode]);

  const handleImported = useCallback(
    (set) => {
      lib.addSet(set);
      notify(`Imported “${set.title}”.`, 'success');
    },
    [lib, notify],
  );

  const importFromFile = async (file) => {
    try {
      const data = JSON.parse(await file.text());
      if (!isStudySetExport(data)) throw new Error('That file is not a Parallax study-set export.');
      handleImported(importStudySet(data));
    } catch (err) {
      notify(err instanceof SyntaxError ? 'That file is not valid JSON.' : err.message, 'error');
    }
  };

  // Pomodoro focus minutes are credited to whichever set is open.
  const handleFocusComplete = useCallback(
    (minutes) => {
      if (!activeSet) return;
      lib.updateProgress(activeSet.id, (p) => ({
        ...p,
        focusMinutes: (p.focusMinutes || 0) + minutes,
        pomodoros: (p.pomodoros || 0) + 1,
      }));
    },
    [activeSet, lib],
  );

  const pomodoro = usePomodoro({
    onFocusComplete: handleFocusComplete,
    onNotify: useCallback((m) => notify(m, 'info'), [notify]),
  });

  const inFocus = Boolean(focusMode && activeSet);

  return (
    <>
      <div className="flex min-h-screen flex-col print:hidden">
        <Header
          hidden={inFocus}
          engine={engine}
          pomodoro={pomodoro}
          onNew={() => lib.selectSet(null)}
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleSidebar={() => setSidebarOpen((o) => !o)}
          hasActiveSet={Boolean(activeSet)}
          focusMode={inFocus}
          onToggleFocus={() => setFocusMode((f) => !f)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((enabled) => !enabled)}
        />

        {!inFocus && lib.storageIssue && (
          <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1">{lib.storageIssue}</p>
            <button onClick={lib.dismissStorageIssue} aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex flex-1">
          {!inFocus && (
            <Sidebar
              sets={lib.sets}
              activeId={activeSet?.id}
              onSelect={lib.selectSet}
              onRename={(id, title) => {
                lib.renameSet(id, title);
                notify('Study set renamed.', 'success');
              }}
              onDuplicate={(id) => {
                const copy = lib.duplicateSet(id);
                if (copy) notify(`Duplicated “${copy.title}”.`, 'success');
              }}
              onResetProgress={(id) => {
                lib.resetProgress(id);
                notify('Progress reset.', 'success');
              }}
              onDelete={(id) => {
                lib.deleteSet(id);
                notify('Study set deleted.', 'success');
              }}
              onImportFile={importFromFile}
              open={sidebarOpen}
              onClose={() => setSidebarOpen(false)}
            />
          )}
          <main className="min-w-0 flex-1">
            {activeSet ? (
              <ErrorBoundary resetKey={activeSet.id} onReset={() => lib.selectSet(null)}>
                <Workspace
                  key={activeSet.id}
                  set={activeSet}
                  lib={lib}
                  onNotify={notify}
                  engineVersion={engineVersion}
                  focusMode={inFocus}
                  onExitFocus={() => setFocusMode(false)}
                  onOpenShortcuts={() => setShortcutsOpen(true)}
                  pomodoro={pomodoro}
                  modeRequest={modeRequest}
                />
              </ErrorBoundary>
            ) : (
              <NewSetView
                onCreated={(set) => {
                  lib.addSet(set);
                  notify(`Created “${set.title}” — ${set.reviewer.flashcards.length} cards, ${set.reviewer.quiz.length} questions.`, 'success');
                }}
                onImported={handleImported}
                onNotify={notify}
                engineVersion={engineVersion}
              />
            )}
          </main>
        </div>
      </div>

      <PrintableSummary set={activeSet} />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={() => {
          setEngineVersion((v) => v + 1);
          notify('AI settings saved.', 'success');
        }}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        sets={lib.sets}
        activeSet={activeSet}
        darkMode={darkMode}
        focusMode={inFocus}
        pomodoro={pomodoro}
        onSelectSet={lib.selectSet}
        onSwitchMode={(mode) => setModeRequest({ mode, nonce: Date.now() })}
        onNew={() => lib.selectSet(null)}
        onToggleDarkMode={() => setDarkMode((enabled) => !enabled)}
        onToggleFocus={() => setFocusMode((f) => !f)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <Toast toast={toast} onDismiss={dismissToast} />
    </>
  );
}
