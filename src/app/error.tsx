"use client";

export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-16 text-center">
      <h1 className="text-lg font-semibold text-zinc-100">Something went wrong</h1>
      <p className="mt-2 text-sm text-zinc-400">An unexpected error occurred while rendering this page.</p>
      {error.digest && <p className="mt-1 font-mono text-xs text-zinc-600">ref {error.digest}</p>}
      <button
        type="button"
        onClick={() => retry()}
        className="mt-6 rounded-md bg-violet-600 px-4 py-2 text-sm text-white hover:bg-violet-500"
      >
        Try again
      </button>
    </main>
  );
}
