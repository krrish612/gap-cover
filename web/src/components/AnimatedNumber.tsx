'use client';

import { useRef } from 'react';
import { gsap, reducedMotion, useGSAP } from '@/lib/motion';

/**
 * A number that rolls to its new value. React renders the first text once and never again, so GSAP
 * owns the text node after that and the roll never fights a re-render.
 */
export function AnimatedNumber({
  value,
  format,
  className,
  duration = 0.4,
}: {
  value: number;
  format: (value: number) => string;
  className?: string;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const first = useRef(format(value));
  const shown = useRef(value);
  const fmt = useRef(format);
  fmt.current = format;

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      if (reducedMotion()) {
        shown.current = value;
        el.textContent = fmt.current(value);
        return;
      }
      const o = { v: shown.current };
      gsap.to(o, {
        v: value,
        duration,
        ease: 'power3.out',
        overwrite: true,
        onUpdate: () => {
          shown.current = o.v;
          el.textContent = fmt.current(o.v);
        },
      });
    },
    { dependencies: [value, duration], scope: ref },
  );

  return (
    <span ref={ref} className={className}>
      {first.current}
    </span>
  );
}
