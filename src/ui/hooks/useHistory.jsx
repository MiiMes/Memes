import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { createHistoryEntry, readHistory, removeHistory, saveHistory } from "../services/history.js";

const HistoryContext = createContext(null);

function loadHistoryState() {
  try {
    return { entries: readHistory(), error: "" };
  } catch (cause) {
    return {
      entries: [],
      error: `History could not be loaded. ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }
}

export function HistoryProvider({ children }) {
  const [historyState, setHistoryState] = useState(loadHistoryState);
  const entriesRef = useRef(historyState.entries);

  const recordHistory = useCallback((value) => {
    try {
      const nextEntries = saveHistory([
        createHistoryEntry(value),
        ...entriesRef.current,
      ]);
      entriesRef.current = nextEntries;
      setHistoryState({ entries: nextEntries, error: "" });
      return true;
    } catch (cause) {
      setHistoryState((current) => ({
        ...current,
        error: `History could not be saved. ${cause instanceof Error ? cause.message : String(cause)}`,
      }));
      return false;
    }
  }, []);

  const clearHistory = useCallback(() => {
    try {
      removeHistory();
      entriesRef.current = [];
      setHistoryState({ entries: [], error: "" });
      return true;
    } catch (cause) {
      setHistoryState((current) => ({
        ...current,
        error: `History could not be cleared. ${cause instanceof Error ? cause.message : String(cause)}`,
      }));
      return false;
    }
  }, []);

  const value = useMemo(() => ({
    entries: historyState.entries,
    error: historyState.error,
    recordHistory,
    clearHistory,
  }), [clearHistory, historyState, recordHistory]);

  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
}

export function useHistory() {
  const history = useContext(HistoryContext);
  if (!history) throw new Error("useHistory must be used within a HistoryProvider.");
  return history;
}
