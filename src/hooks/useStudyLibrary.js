import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadLibrary, saveLibrary, emptyProgress } from '../services/storage.js';
import {
  clearAllSourceTexts,
  deleteSourceText,
  isIndexedDbAvailable,
  isSourcePersistedInIdb,
  loadSourceText,
  saveSourceText,
} from '../services/sourceStore.js';
import { uid } from '../services/textUtils.js';

/**
 * Central store for all study sets, persisted to localStorage.
 * Saves are debounced so rapid interactions (flipping cards) don't thrash storage.
 */
export function useStudyLibrary() {
  const [library, setLibrary] = useState(() => loadLibrary());
  const [storageIssue, setStorageIssue] = useState(null);
  const firstRun = useRef(true);

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return undefined;
    }
    const timer = setTimeout(() => {
      const result = saveLibrary(library);
      if (!result.ok) setStorageIssue(result.error);
      else if (result.trimmed) {
        setStorageIssue('Storage was nearly full, so source text of your oldest sets was removed. Decks and progress were kept.');
        setLibrary(result.library);
      } else setStorageIssue(null);
    }, 250);
    return () => clearTimeout(timer);
  }, [library]);

  // Flush immediately when the tab is hidden/closed so a quick refresh never loses progress.
  const latest = useRef(library);
  latest.current = library;
  useEffect(() => {
    const flush = () => saveLibrary(latest.current);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Hydrate offloaded source texts from IndexedDB and migrate inline texts to IndexedDB.
  useEffect(() => {
    if (!isIndexedDbAvailable()) return undefined;
    let cancelled = false;
    (async () => {
      const initial = latest.current.sets;
      const toHydrate = initial.filter((s) => s.source?.storedInIdb && !s.source?.text);
      const toMigrate = initial.filter((s) => s.source?.text && !isSourcePersistedInIdb(s.id));

      if (toHydrate.length) {
        const loaded = await Promise.all(toHydrate.map(async (s) => [s.id, await loadSourceText(s.id)]));
        const byId = new Map(loaded.filter(([, text]) => typeof text === 'string' && text.length > 0));
        if (!cancelled && byId.size) {
          setLibrary((lib) => ({
            ...lib,
            sets: lib.sets.map((s) => (byId.has(s.id) && !s.source?.text ? { ...s, source: { ...s.source, text: byId.get(s.id) } } : s)),
          }));
        }
      }

      if (toMigrate.length) {
        const results = await Promise.all(toMigrate.map((s) => saveSourceText(s.id, s.source.text)));
        if (!cancelled && results.some(Boolean)) {
          saveLibrary(latest.current);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeSet = useMemo(
    () => library.sets.find((s) => s.id === library.activeId) || null,
    [library.sets, library.activeId],
  );

  const addSet = useCallback((set) => {
    setLibrary((lib) => ({ sets: [set, ...lib.sets], activeId: set.id }));
    if (set.source?.text && isIndexedDbAvailable()) {
      saveSourceText(set.id, set.source.text).then((ok) => {
        if (ok) saveLibrary(latest.current);
      });
    }
  }, []);

  const selectSet = useCallback((id) => {
    setLibrary((lib) => ({
      ...lib,
      activeId: id,
      sets: id
        ? lib.sets.map((s) => (s.id === id ? { ...s, lastStudiedAt: new Date().toISOString() } : s))
        : lib.sets,
    }));
  }, []);

  /** Apply an immutable update to one set: updater(set) => newSet. */
  const updateSet = useCallback((id, updater) => {
    setLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) => (s.id === id ? { ...updater(s), updatedAt: new Date().toISOString() } : s)),
    }));
  }, []);

  /** Convenience: update only the progress object of a set. */
  const updateProgress = useCallback(
    (id, updater) => updateSet(id, (s) => ({ ...s, progress: updater(s.progress), lastStudiedAt: new Date().toISOString() })),
    [updateSet],
  );

  const resetProgress = useCallback(
    (id) => updateSet(id, (s) => ({ ...s, progress: emptyProgress(), chat: [] })),
    [updateSet],
  );

  const renameSet = useCallback(
    (id, title) => {
      const clean = title.trim();
      if (!clean) return;
      updateSet(id, (s) => ({ ...s, title: clean, reviewer: { ...s.reviewer, title: clean } }));
    },
    [updateSet],
  );

  const duplicateSet = useCallback((id) => {
    const orig = latest.current.sets.find((s) => s.id === id);
    if (!orig) return null;
    const now = new Date().toISOString();
    const copyTitle = `${orig.title} (Copy)`;
    const created = {
      ...orig,
      id: uid('set'),
      title: copyTitle,
      createdAt: now,
      updatedAt: now,
      lastStudiedAt: now,
      source: { ...orig.source, storedInIdb: false },
      reviewer: { ...orig.reviewer, title: copyTitle },
      meta: { ...orig.meta },
      progress: emptyProgress(),
      chat: [],
    };
    setLibrary((lib) => ({ sets: [created, ...lib.sets], activeId: created.id }));
    if (created.source?.text && isIndexedDbAvailable()) {
      saveSourceText(created.id, created.source.text).then((ok) => {
        if (ok) saveLibrary(latest.current);
      });
    }
    return created;
  }, []);

  const deleteSet = useCallback((id) => {
    setLibrary((lib) => ({
      sets: lib.sets.filter((s) => s.id !== id),
      activeId: lib.activeId === id ? null : lib.activeId,
    }));
    deleteSourceText(id);
  }, []);

  const clearAll = useCallback(() => {
    setLibrary({ sets: [], activeId: null });
    clearAllSourceTexts();
  }, []);

  return {
    sets: library.sets,
    activeSet,
    storageIssue,
    dismissStorageIssue: () => setStorageIssue(null),
    addSet,
    selectSet,
    updateSet,
    updateProgress,
    resetProgress,
    renameSet,
    duplicateSet,
    deleteSet,
    clearAll,
  };
}
