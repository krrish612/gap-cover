# Product

Inferred from the written brief, not from an interview. Assumptions are marked.

## What it is
Gap Cover is a play-money prediction market on how far a stock opens on Monday from its Friday price. Users trade YES and NO tokens on strike levels (for example "Opens 5% or more lower") and can buy cover against a loan liquidation. It runs on test networks only. Nothing has real value.

## Users
Traders and people curious about weekend gap risk, working at a desk, mostly in the evening around a Friday close (assumption). They read numbers fast and want to place a trade in two or three clicks.

## Mode
Operate. Scanability and consistency beat expression. The brand lives in the details.

## Look (from the brief)
Monochrome dark Arbitrum protocol: Morpho for restraint, Hyperliquid for density, Linear for craft. A terminal, not a form. Neutral charcoal surfaces and ink text; cobalt is the one bright colour, and emerald and rose appear only as YES and NO.

- Surfaces: canvas `#080A0F`, elevated trading surfaces `#10131B`, hover `#161B26`. Borders `rgba(255,255,255,0.08)`, `0.16` on hover.
- Text: `#F4F6FA` primary, `#8E98A8` secondary, `#5A6475` muted.
- Accent: cobalt `#3B82F6` (hover `#2563EB`) is the one bright colour: the primary action (Get Started, Buy Cover) and the strike line in the landing stage. Connect, nav and focus rings are neutral.
- Meaning: emerald `#10B981` for YES, upside and safe; rose `#F43F5E` for NO, downside and liquidation; each with a 12% tint for badges and fills. Amber `#F59E0B` only for the testnet strip.
- The testnet strip ("Testnet Prototype · Play pUSDG only · Not real money") sits on top of every route with a thin amber top rule.
- The `/` hero is a flat, interactive SVG stage (Friday close, blackout, Monday open, strike). No WebGL, no glow, no gradient, no pills, no tiny all-caps labels. Fonts: Space Grotesk headings, Instrument Sans text, JetBrains Mono figures; never Inter.
- Tickers are monogram badges with an asset-coloured ring (NVDA green, AAPL silver, SPY blue). Icons are `lucide-react`.
- `/markets` is an above-the-fold terminal: a ~90px header (title, live countdown, mint or connect), a single 44px collapsible quickstart strip, and the open-markets matrix with strike odds bars and live depth ("240 for sale" or "Post first offer"). No hero, no big step cards.
- Every number on screen comes from chain state. The local preview is filled by `script/SeedLocalPreview.s.sol`, never by fake UI values.

## Flow
`/` explains the product in five parts: a hero with the interactive Friday, blackout and Monday stage; what Gap Cover is, with the measured weekends; what it does; a FAQ; and a close. Its one main action, **Get Started**, goes to `/markets`, the live terminal. From there a strike opens `/market/[id]`, a loan opens `/protect`, and finished weekends are on `/settled`. The header's Connect button is deliberately quieter than Get Started.

## Rules that must hold
- The play-money and testnet warning is visible on every page.
- Every price, percentage, strike, countdown, balance and fee uses tabular figures.
- Tap targets are at least 44px. Keyboard focus is always visible.
- Contract logic, wagmi and viem hooks are not part of the redesign.
