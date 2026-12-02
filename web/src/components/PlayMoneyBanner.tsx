/** Shown on every page. Nothing here is worth anything. */
export function PlayMoneyBanner() {
  return (
    <div role="note" aria-label="Play money notice" className="bg-warn text-ink">
      <p className="mx-auto max-w-5xl px-4 py-2 text-sm font-semibold sm:px-6">
        Play money. Testnet only. The tokens here are for practice and are worth nothing.
      </p>
    </div>
  );
}
