"use client";

import { Clock, X } from "lucide-react";
import { useRef, useState } from "react";
import { Status } from "@/config/abi";
import { useChainNow } from "@/hooks/useDeployment";
import { useGapData, type WeekendInfo } from "@/hooks/useGapData";
import { FORCE_VOID_AFTER_DAYS, VOID_AFTER_DAYS } from "@/lib/time";
import { Countdown } from "./ui";

const DAY = 86_400;

/** "Sat, 6 Dec, 07:00 UTC" in the visitor's own time zone. */
function when(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

/** "Sat 20:29", for the table. The full date and zone are in the steps below. */
function short(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function WindowRow({ weekend, now }: { weekend: WeekendInfo; now: number }) {
  const close = Number(weekend.closeTime);
  const left = now === 0 ? Infinity : close - now;
  return (
    <tr className="border-t border-line align-top">
      <th scope="row" className="num py-3 pr-4 text-left font-semibold">
        {weekend.symbol}
      </th>
      <td className="py-3 pr-4 text-sm text-muted">
        {short(Number(weekend.refUpdatedAt))}
      </td>
      <td className="py-3 pr-4 text-sm">{short(close)}</td>
      <td className="num py-3 text-right text-sm font-semibold">
        {left <= 0 ? (
          "Closed"
        ) : (
          <Countdown closeTime={weekend.closeTime} now={now} />
        )}
      </td>
    </tr>
  );
}

/**
 * The "Closes in" chip on /markets. It opens a pop-up that lays out the whole window: when Friday's price was
 * published, when trading closes for each stock, and what happens after the close.
 */
export function MarketWindow() {
  const { data } = useGapData();
  const now = useChainNow();
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(false);

  const live = (data?.weekends ?? [])
    .filter(
      (w) =>
        w.status === Status.Open && (now === 0 || now < Number(w.closeTime)),
    )
    .sort((a, b) => Number(a.closeTime - b.closeTime));
  const next = live[0] ?? null;
  const first = next ? Number(next.closeTime) : 0;

  const show = () => {
    setShown(true);
    dialog.current?.showModal();
  };
  const hide = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-haspopup="dialog"
        className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm transition-colors duration-150 hover:bg-elevated active:scale-[0.98]"
      >
        <Clock size={16} className="text-muted" aria-hidden="true" />
        {next ? (
          <>
            <span className="text-muted">Closes in</span>
            <span className="num font-semibold">
              <Countdown closeTime={next.closeTime} now={now} />
            </span>
          </>
        ) : (
          <span className="text-muted">Market window</span>
        )}
      </button>

      <dialog
        ref={dialog}
        className="cmd-dialog"
        aria-labelledby="window-title"
        onClose={() => setShown(false)}
        onClick={(event) => {
          if (event.target === dialog.current) hide();
        }}
      >
        <div className="cmd-sheet sm:max-h-[85dvh]">
          <div className="cmd-grab" aria-hidden="true" />
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2 id="window-title" className="text-xl">
                Market window
              </h2>
              <p className="mt-1 text-sm text-muted">
                Shown in your own time zone.
              </p>
            </div>
            <button
              type="button"
              onClick={hide}
              aria-label="Close market window"
              className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-elevated hover:text-ink"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          {shown && (
            <div className="space-y-6 overflow-y-auto px-5 py-5">
              <p className="text-sm leading-relaxed text-muted">
                Trading on a weekend opens when Friday&apos;s price is published
                and closes 40 hours later. After that the oracle is silent, and
                the first price it publishes decides the result.
              </p>

              {live.length > 0 ? (
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-xs text-muted">
                      <th scope="col" className="pb-2 pr-4 font-medium">
                        Stock
                      </th>
                      <th scope="col" className="pb-2 pr-4 font-medium">
                        Friday price
                      </th>
                      <th scope="col" className="pb-2 pr-4 font-medium">
                        Trading closes
                      </th>
                      <th scope="col" className="pb-2 text-right font-medium">
                        Left
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {live.map((w) => (
                      <WindowRow key={w.id} weekend={w} now={now} />
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="rounded-md bg-elevated px-4 py-3 text-sm">
                  No weekend is open for trading right now. The next one opens
                  after Friday&apos;s close.
                </p>
              )}

              {next && (
                <ol className="space-y-4 border-t border-line pt-5 text-sm leading-relaxed">
                  <li className="grid grid-cols-[24px_minmax(0,1fr)] gap-3">
                    <span className="num text-faint">1</span>
                    <span>
                      <span className="font-semibold">
                        Until {when(first)}:
                      </span>{" "}
                      <span className="text-muted">
                        buy, sell and mint YES and NO tokens.
                      </span>
                    </span>
                  </li>
                  <li className="grid grid-cols-[24px_minmax(0,1fr)] gap-3">
                    <span className="num text-faint">2</span>
                    <span>
                      <span className="font-semibold">After the close:</span>{" "}
                      <span className="text-muted">
                        anyone can settle with the first oracle round at or
                        after the close. Winning tokens pay 1 pUSDG.
                      </span>
                    </span>
                  </li>
                  <li className="grid grid-cols-[24px_minmax(0,1fr)] gap-3">
                    <span className="num text-faint">3</span>
                    <span>
                      <span className="font-semibold">
                        If nobody can settle:
                      </span>{" "}
                      <span className="text-muted">
                        anyone can void it after {VOID_AFTER_DAYS} days (
                        {when(first + VOID_AFTER_DAYS * DAY)}) if the feed was
                        quiet, and after {FORCE_VOID_AFTER_DAYS} days (
                        {when(first + FORCE_VOID_AFTER_DAYS * DAY)}) regardless.
                        A void pays 0.50 pUSDG per token.
                      </span>
                    </span>
                  </li>
                </ol>
              )}
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
