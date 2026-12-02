'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { createUndoQueue } from '@/lib/undo-queue';

interface Toast {
  id: number;
  message: string;
  undoKey?: string;
}

interface ToastApi {
  /** Shows a message that goes away by itself. */
  notify: (message: string) => void;
  /**
   * Holds `run` for `ms`, showing an Undo button meanwhile. Asking again with the same key while
   * it waits does nothing. Returns false when it was ignored.
   */
  later: (key: string, message: string, run: () => void, ms?: number) => boolean;
  /** True while an action with this key waits, so a list can hide the row at once. */
  pending: (key: string) => boolean;
}

const ToastContext = createContext<ToastApi | null>(null);
const UNDO_MS = 6_000;

export function useToasts(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToasts needs ToastProvider above it.');
  return api;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
  const queue = useRef(createUndoQueue());
  const next = useRef(1);

  const drop = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (toast: Omit<Toast, 'id'>, ms: number) => {
      const id = next.current++;
      setToasts((all) => [...all.slice(-2), { ...toast, id }]);
      setTimeout(() => drop(id), ms);
      return id;
    },
    [drop],
  );

  const api = useMemo<ToastApi>(
    () => ({
      notify: (message) => void show({ message }, 4_000),
      later: (key, message, run, ms = UNDO_MS) => {
        const accepted = queue.current.schedule(
          key,
          () => {
            setWaiting((s) => new Set([...s].filter((k) => k !== key)));
            run();
          },
          ms,
        );
        if (!accepted) return false;
        setWaiting((s) => new Set(s).add(key));
        show({ message, undoKey: key }, ms);
        return true;
      },
      pending: (key) => waiting.has(key),
    }),
    [show, waiting],
  );

  const undo = (toast: Toast) => {
    if (toast.undoKey && queue.current.undo(toast.undoKey)) {
      const key = toast.undoKey;
      setWaiting((s) => new Set([...s].filter((k) => k !== key)));
    }
    drop(toast.id);
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="false">
        <ul className="toast-list">
          {toasts.map((toast) => (
            <li key={toast.id} className="toast">
              <span>{toast.message}</span>
              {toast.undoKey ? (
                <button type="button" className="toast-action" onClick={() => undo(toast)}>
                  Undo
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </ToastContext.Provider>
  );
}
