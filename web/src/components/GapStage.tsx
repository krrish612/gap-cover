"use client";

import { useId, useRef, useState } from "react";
import { gsap, useGSAP, reducedMotion } from "@/lib/motion";
import { SYMBOLS, statsFor } from "@/lib/historical-gaps";

// Chart geometry. One percent of price is 12 units, so a 10% drop stays inside the frame.
const W = 640;
const H = 272;
const BASE_Y = 96;
const PER_PCT = 12;
const X_FRI = 40;
const X_BAND_L = 176;
const X_BAND_R = 440;
const X_MON = 600;

const OPENS = [
  { id: "calm", label: "Calm open", gap: 0.5 },
  { id: "shock", label: "Gap shock", gap: -8 },
] as const;
const STRIKES = [-2, -5, -10] as const;

// The blackout is measured, never assumed: the silent hours of every weekend in the dataset.
const PAUSES = SYMBOLS.map((s) => statsFor(s));
const PAUSE_MIN = Math.round(Math.min(...PAUSES.map((p) => p.minPauseHours)));
const PAUSE_MAX = Math.round(Math.max(...PAUSES.map((p) => p.maxPauseHours)));

const yFor = (pct: number) => BASE_Y - pct * PER_PCT;
const signed = (n: number, digits = 1) =>
  `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;

/** The hero stage: Friday's close, the blackout, Monday's open, and the strike that decides who is paid. */
export function GapStage() {
  const [open, setOpen] = useState<(typeof OPENS)[number]["id"]>("shock");
  const [strike, setStrike] = useState<(typeof STRIKES)[number]>(-5);
  const root = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const line = useRef<SVGGElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const live = useRef({ gap: 0, strike: -5 });
  const titleId = useId();

  const gap = OPENS.find((o) => o.id === open)?.gap ?? 0;
  const hit = gap <= strike;

  const draw = () => {
    const { gap: g, strike: s } = live.current;
    const yMon = yFor(g);
    path.current?.setAttribute(
      "d",
      `M${X_FRI} ${BASE_Y} H${X_BAND_L} M${X_BAND_R} ${yMon} H${X_MON}`,
    );
    dot.current?.setAttribute("cy", String(yMon));
    line.current?.setAttribute("transform", `translate(0 ${yFor(s)})`);
    if (tag.current) {
      tag.current.style.top = `${(yFor(s) / H) * 100}%`;
      tag.current.textContent = `${signed(s, 0)} strike`;
    }
  };

  // One entrance: Monday's open drops to the chosen gap. Later changes tween the same values.
  useGSAP(
    () => {
      const fast = reducedMotion();
      live.current.gap = fast ? gap : 0;
      live.current.strike = strike;
      draw();
      if (fast) return;
      gsap.to(live.current, {
        gap,
        duration: 1.1,
        ease: "power3.out",
        delay: 0.4,
        onUpdate: draw,
      });
    },
    { scope: root },
  );

  const move = (nextGap: number, nextStrike: number) => {
    if (reducedMotion()) {
      live.current.gap = nextGap;
      live.current.strike = nextStrike;
      draw();
      return;
    }
    gsap.to(live.current, {
      gap: nextGap,
      strike: nextStrike,
      duration: 0.5,
      ease: "power3.out",
      overwrite: true,
      onUpdate: draw,
    });
  };

  return (
    <div
      ref={root}
      className="w-full rounded-lg border border-line-strong bg-surface p-4 sm:p-6"
    >
      <div
        className="grid text-xs font-semibold text-muted sm:text-sm"
        style={{
          gridTemplateColumns: `${(X_BAND_L / W) * 100}% ${((X_BAND_R - X_BAND_L) / W) * 100}% 1fr`,
        }}
      >
        <span className="pl-[6%]">Friday close</span>
        <span className="text-center">{`Blackout, ${PAUSE_MIN} to ${PAUSE_MAX} h`}</span>
        <span className="pr-[6%] text-right">Monday open</span>
      </div>
      <div className="relative mt-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-labelledby={titleId}
          className="block h-auto w-full"
        >
          <title id={titleId}>
            {`Friday close, then an oracle blackout, then Monday opens ${signed(gap)}. The ${signed(strike, 0)} strike ${hit ? "is reached, so YES pays" : "is not reached, so NO pays"}.`}
          </title>

          {/* The blackout: no price is published here, so the line stops and the ground is hatched. */}
          <defs>
            <pattern
              id={`${titleId}-hatch`}
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="8"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="2"
              />
            </pattern>
          </defs>
          <rect
            x={X_BAND_L}
            y="0"
            width={X_BAND_R - X_BAND_L}
            height="248"
            fill={`url(#${titleId}-hatch)`}
          />
          <line
            x1={X_BAND_L}
            y1="0"
            x2={X_BAND_L}
            y2="248"
            stroke="rgba(255,255,255,0.16)"
          />
          <line
            x1={X_BAND_R}
            y1="0"
            x2={X_BAND_R}
            y2="248"
            stroke="rgba(255,255,255,0.16)"
          />

          {/* Friday's close, held as a reference line across the whole frame. */}
          <line
            x1={X_FRI}
            y1={BASE_Y}
            x2={X_MON}
            y2={BASE_Y}
            stroke="rgba(255,255,255,0.16)"
            strokeDasharray="2 6"
          />

          {/* The strike: the one bright line. */}
          <g ref={line}>
            <line
              x1={X_FRI}
              y1="0"
              x2={X_MON}
              y2="0"
              stroke="var(--brand)"
              strokeWidth="2"
            />
          </g>

          {/* The price: held through Friday, silent through the blackout, then Monday's first print. */}
          <path
            ref={path}
            d={`M${X_FRI} ${BASE_Y} H${X_BAND_L} M${X_BAND_R} ${BASE_Y} H${X_MON}`}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="3"
            strokeLinecap="square"
          />
          <circle ref={dot} cx={X_BAND_R} cy={BASE_Y} r="5" fill="var(--ink)" />
        </svg>
        <span
          ref={tag}
          className="num absolute -translate-y-full pb-1 text-xs font-semibold text-brand sm:text-sm"
          style={{ right: `${((W - X_BAND_R + 8) / W) * 100}%` }}
          aria-hidden="true"
        />
      </div>

      <p
        aria-live="polite"
        className="mt-4 min-h-[48px] text-[15px] leading-relaxed text-ink"
      >
        Monday opens <span className="num font-semibold">{signed(gap)}</span>{" "}
        from Friday. The{" "}
        <span className="num font-semibold">{signed(strike, 0)}</span> strike{" "}
        {hit ? "is reached: " : "is not reached: "}
        <span
          className={
            hit ? "font-semibold text-yes-ink" : "font-semibold text-no-ink"
          }
        >
          {hit ? "YES" : "NO"} pays 1 pUSDG per token.
        </span>
      </p>

      <div className="mt-4 grid gap-4">
        <div>
          <p id={`${titleId}-open`} className="mb-2 text-sm text-muted">
            Monday opens
          </p>
          <div
            role="radiogroup"
            aria-labelledby={`${titleId}-open`}
            className="seg"
          >
            {OPENS.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={open === o.id}
                className="seg-tab"
                onClick={() => {
                  setOpen(o.id);
                  move(o.gap, strike);
                }}
              >
                {o.label} <span className="num">{signed(o.gap)}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p id={`${titleId}-strike`} className="mb-2 text-sm text-muted">
            Cover strike
          </p>
          <div
            role="radiogroup"
            aria-labelledby={`${titleId}-strike`}
            className="seg"
          >
            {STRIKES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={strike === s}
                className="seg-tab num"
                onClick={() => {
                  setStrike(s);
                  move(gap, s);
                }}
              >
                {signed(s, 0)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
