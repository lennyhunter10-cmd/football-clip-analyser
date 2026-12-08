import { useCallback, useEffect, useRef, useState } from 'react';
import type { CodingState } from './core/coding';
import type { Project } from './core/types';
import { newProject } from './core/template';

const KEY = 'fca.project.v1';

export interface AppState extends CodingState {
  selectedId: number | null;
}

function load(): Project {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Project;
      if (p && p.version === 1) return p;
    }
  } catch {
    /* ignore */
  }
  return newProject();
}

/** App state with undo/redo and autosave to the browser's local storage. */
export function useAppState() {
  const [state, setState] = useState<AppState>(() => ({ project: load(), open: [], selectedId: null }));
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);

  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(state.project)), 300);
    return () => clearTimeout(t);
  }, [state.project]);

  /** Change state and record an undo step when the project changed. */
  const update = useCallback((fn: (s: AppState) => AppState, undoable = true) => {
    setState((s) => {
      const next = fn(s);
      if (undoable && next.project !== s.project) {
        past.current.push(s.project);
        if (past.current.length > 200) past.current.shift();
        future.current = [];
      }
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    setState((s) => {
      const prev = past.current.pop();
      if (!prev) return s;
      future.current.push(s.project);
      return { ...s, project: prev, open: s.open.filter((o) => prev.instances.some((i) => i.id === o.instanceId)) };
    });
  }, []);

  const redo = useCallback(() => {
    setState((s) => {
      const next = future.current.pop();
      if (!next) return s;
      past.current.push(s.project);
      return { ...s, project: next };
    });
  }, []);

  return { state, update, undo, redo };
}
