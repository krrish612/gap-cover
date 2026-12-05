'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Status } from '@/config/abi';
import { useGapData } from '@/hooks/useGapData';
import { filterCommands, type Command } from '@/lib/commands';
import { strikeLabel } from '@/lib/format';

export const OPEN_MENU_EVENT = 'gap:open-menu';

const PAGES: Command[] = [
  { id: 'home', label: 'Markets', hint: 'G then M', href: '/markets' },
  { id: 'protect', label: 'Protect my loan', hint: 'G then P', href: '/protect' },
  { id: 'settled', label: 'Settled weekends', hint: 'G then S', href: '/settled' },
];
const GO_KEYS: Record<string, string> = { m: '/markets', p: '/protect', s: '/settled' };
const SWIPE_CLOSE_PX = 90;

/** Moves to a page with a cross-fade where the browser supports it. */
export function useGo() {
  const router = useRouter();
  return useCallback(
    // `fade` is for link clicks only; a shortcut or the menu moves instantly.
    (href: string, fade = false) => {
      const start = (document as Document & { startViewTransition?: (update: () => void) => unknown }).startViewTransition;
      if (fade && start && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        start.call(document, () => router.push(href));
      } else {
        router.push(href);
      }
    },
    [router],
  );
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)));
}

export function CommandMenu() {
  const go = useGo();
  const gap = useGapData();
  const dialog = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const pushed = useRef(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const commands = useMemo<Command[]>(() => {
    const markets: Command[] = [];
    for (const w of gap.data?.weekends ?? []) {
      if (w.status !== Status.Open) continue;
      for (const m of w.markets) {
        markets.push({ id: `m${m.marketId}`, label: `${w.symbol}: ${strikeLabel(m.strikeBps)}`, href: `/market/${m.marketId}` });
      }
    }
    return [...PAGES, ...markets];
  }, [gap.data]);
  const results = useMemo(() => filterCommands(commands, query), [commands, query]);

  const show = useCallback(() => {
    if (dialog.current?.open) return;
    setQuery('');
    setActive(0);
    dialog.current?.showModal();
    // The back gesture closes the menu instead of leaving the page.
    history.pushState({ menu: true }, '');
    pushed.current = true;
    setOpen(true);
  }, []);

  const hide = useCallback(() => {
    dialog.current?.close();
    setOpen(false);
    if (pushed.current) {
      pushed.current = false;
      history.back();
    }
  }, []);

  useEffect(() => {
    let goUntil = 0;
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (dialog.current?.open) hide();
        else show();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target) || dialog.current?.open) return;
      const key = event.key.toLowerCase();
      const target = GO_KEYS[key];
      if (Date.now() < goUntil && target) {
        goUntil = 0;
        go(target);
      } else if (key === 'g') {
        goUntil = Date.now() + 1_200;
      } else if (key === '/') {
        event.preventDefault();
        show();
      }
    };
    const onPop = () => {
      if (pushed.current) {
        pushed.current = false;
        dialog.current?.close();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onPop);
    window.addEventListener(OPEN_MENU_EVENT, show);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener(OPEN_MENU_EVENT, show);
    };
  }, [go, hide, show]);

  const choose = (command: Command | undefined) => {
    if (!command) return;
    hide();
    // Let the history step from closing settle before the page changes.
    setTimeout(() => go(command.href), 0);
  };

  const onInputKey = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[active]);
    }
  };

  // Swipe the grab handle down to close. The sheet follows the finger and, if released early,
  // eases back from wherever it is, so a new touch can interrupt it at any moment.
  const drag = useRef<{ startY: number } | null>(null);
  const onDown = (event: React.PointerEvent) => {
    drag.current = { startY: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (sheet.current) sheet.current.style.transition = 'none';
  };
  const onMove = (event: React.PointerEvent) => {
    if (!drag.current || !sheet.current) return;
    const dy = Math.max(0, event.clientY - drag.current.startY);
    sheet.current.style.transform = `translateY(${dy}px)`;
  };
  const onUp = (event: React.PointerEvent) => {
    if (!drag.current || !sheet.current) return;
    const dy = event.clientY - drag.current.startY;
    drag.current = null;
    sheet.current.style.transition = '';
    sheet.current.style.transform = '';
    if (dy > SWIPE_CLOSE_PX) hide();
  };

  const current = results[active];
  return (
    <dialog
      ref={dialog}
      className="cmd-dialog"
      aria-label="Command menu"
      onCancel={(event) => {
        event.preventDefault();
        hide();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) hide();
      }}
    >
      <div ref={sheet} className="cmd-sheet">
        <div className="cmd-grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} aria-hidden="true" />
        {open ? (
          <>
            <div className="border-b border-line p-3">
              <label htmlFor="cmd-input" className="sr-only">
                Search pages and markets
              </label>
              <input
                id="cmd-input"
                autoFocus
                name="command"
                autoComplete="off"
                spellCheck={false}
                role="combobox"
                aria-expanded="true"
                aria-controls="cmd-list"
                aria-activedescendant={current ? `cmd-${current.id}` : undefined}
                className="field"
                placeholder="Search pages and markets…"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                onKeyDown={onInputKey}
              />
            </div>
            <ul id="cmd-list" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
              {results.length === 0 ? <li className="hint px-3 py-4">Nothing matches “{query}”.</li> : null}
              {results.map((command, index) => (
                <li
                  key={command.id}
                  id={`cmd-${command.id}`}
                  role="option"
                  aria-selected={index === active}
                  className="cmd-option flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-sm px-3"
                  onPointerEnter={() => setActive(index)}
                  onClick={() => choose(command)}
                >
                  <span className="font-semibold">{command.label}</span>
                  {command.hint ? <span className="kbd">{command.hint}</span> : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </dialog>
  );
}
