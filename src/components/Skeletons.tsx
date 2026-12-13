export function CardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/60 p-4" aria-busy="true">
      <div className="h-3 w-24 rounded bg-zinc-800" />
      <div className="mt-3 h-7 w-32 rounded bg-zinc-800" />
      <div className="mt-2 h-3 w-16 rounded bg-zinc-800" />
    </div>
  );
}

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/60 p-4" aria-busy="true">
      <div className="mb-4 h-4 w-40 rounded bg-zinc-800" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="mb-3 flex gap-4">
          <div className="h-4 flex-[3] rounded bg-zinc-800" />
          <div className="h-4 flex-1 rounded bg-zinc-800" />
          <div className="h-4 flex-1 rounded bg-zinc-800" />
          <div className="hidden h-4 flex-1 rounded bg-zinc-800 sm:block" />
          <div className="hidden h-4 flex-1 rounded bg-zinc-800 md:block" />
        </div>
      ))}
    </div>
  );
}
