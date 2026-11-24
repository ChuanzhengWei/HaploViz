import { useCallback, useReducer } from "react";

export type HistoryState<T> = { present: T; past: T[]; future: T[] };
type Action<T> = { type: "reset" | "commit" | "transient"; value: T }
  | { type: "from"; previous: T; value: T } | { type: "undo" | "redo" };

// Pure reducer: StrictMode may evaluate it twice without duplicating history.
export function historyReducer<T>(state: HistoryState<T>, action: Action<T>): HistoryState<T> {
  switch (action.type) {
    case "reset": return { present: action.value, past: [], future: [] };
    case "transient": return { ...state, present: action.value };
    case "commit": return { present: action.value, past: [...state.past, state.present].slice(-100), future: [] };
    case "from": return { present: action.value, past: [...state.past, action.previous].slice(-100), future: [] };
    case "undo": return state.past.length ? { present: state.past[state.past.length - 1], past: state.past.slice(0, -1), future: [state.present, ...state.future] } : state;
    case "redo": return state.future.length ? { present: state.future[0], past: [...state.past, state.present], future: state.future.slice(1) } : state;
  }
}
export function useHistory<T>(initial: T) {
  const [state, dispatch] = useReducer(historyReducer<T>, { present: initial, past: [], future: [] });
  return {
    present: state.present,
    reset: useCallback((value: T) => dispatch({ type: "reset", value }), []),
    commit: useCallback((value: T) => dispatch({ type: "commit", value }), []),
    commitFrom: useCallback((previous: T, value: T) => dispatch({ type: "from", previous, value }), []),
    updateTransient: useCallback((value: T) => dispatch({ type: "transient", value }), []),
    undo: useCallback(() => dispatch({ type: "undo" }), []),
    redo: useCallback(() => dispatch({ type: "redo" }), []),
    canUndo: state.past.length > 0, canRedo: state.future.length > 0,
  };
}
