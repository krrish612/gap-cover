'use client';

import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

// One registration point. GSAP code only ever runs inside useGSAP, so nothing here touches the server render.
gsap.registerPlugin(useGSAP, ScrollTrigger);

export { gsap, ScrollTrigger, useGSAP };

/** The strong ease-out curve (emil-design-eng) in GSAP's vocabulary. */
export const EASE_OUT = 'power4.out';

export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
