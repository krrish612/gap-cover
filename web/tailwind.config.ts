import type { Config } from 'tailwindcss';

/** Colors come from CSS variables; color-mix lets `bg-yes/15` style opacity still work. */
const tone = (name: string) => `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: tone('bg'),
        surface: tone('surface'),
        elevated: tone('elevated'),
        ink: tone('ink'),
        muted: tone('muted'),
        line: tone('line'),
        brand: tone('brand'),
        'brand-ink': tone('brand-ink'),
        yes: tone('yes'),
        no: tone('no'),
        warn: tone('warn'),
      },
      fontFamily: {
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
