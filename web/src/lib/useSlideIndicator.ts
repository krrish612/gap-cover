'use client';

import { useRef, type RefObject } from 'react';
import { gsap, reducedMotion, useGSAP } from './motion';

const ACTIVE = '[aria-selected="true"], [aria-current="page"], [aria-checked="true"]';

/**
 * Slides one indicator element under whichever child of `container` is active. The indicator
 * is absolutely placed; this only sets its `x` and `width`, so a resize re-measures instantly
 * and a change of `active` glides. `data-ready` on the container lets CSS retire the static
 * fallback highlight once the indicator has taken over.
 */
export function useSlideIndicator<C extends HTMLElement>(active: string | null, inset = 0): {
  container: RefObject<C>;
  indicator: RefObject<HTMLElement>;
} {
  const container = useRef<C>(null);
  const indicator = useRef<HTMLElement>(null);
  const placed = useRef(false);

  useGSAP(
    (_ctx, contextSafe) => {
      const box = container.current;
      const bar = indicator.current;
      if (!box || !bar) return;

      const measure = () => {
        const el = box.querySelector<HTMLElement>(ACTIVE);
        return el ? { x: el.offsetLeft + inset, width: Math.max(0, el.offsetWidth - inset * 2) } : null;
      };

      const to = measure();
      if (!to) {
        gsap.to(bar, { autoAlpha: 0, duration: 0.15, overwrite: 'auto' });
        return;
      }
      if (!placed.current || reducedMotion()) {
        gsap.set(bar, { ...to, autoAlpha: 1 });
        placed.current = true;
      } else {
        gsap.to(bar, { ...to, autoAlpha: 1, duration: 0.28, ease: 'power3.out', overwrite: 'auto' });
      }
      box.setAttribute('data-ready', '');

      const reflow = contextSafe?.(() => {
        const now = measure();
        if (now) gsap.set(bar, now);
      });
      if (!reflow) return;
      const ro = new ResizeObserver(reflow);
      ro.observe(box);
      return () => ro.disconnect();
    },
    { dependencies: [active, inset], scope: container },
  );

  return { container, indicator };
}
