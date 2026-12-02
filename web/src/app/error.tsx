'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="card p-6" role="alert">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2">This page could not be shown. Try again.</p>
      <button type="button" className="btn mt-4" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
