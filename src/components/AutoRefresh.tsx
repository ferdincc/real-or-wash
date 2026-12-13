"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/**
 * Re-renders server components on an interval (server data is cached for 60s,
 * so this never exceeds one CoinGecko call per endpoint per minute).
 */
export function AutoRefresh({ intervalSeconds = 60 }: { intervalSeconds?: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, intervalSeconds * 1000);
    return () => clearInterval(id);
  }, [enabled, intervalSeconds, router]);

  return (
    <div className="flex items-center gap-2 text-xs text-zinc-400">
      <label className="flex cursor-pointer items-center gap-1.5">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="accent-violet-500"
        />
        Auto-refresh {intervalSeconds}s
      </label>
      <button
        type="button"
        onClick={() => startTransition(() => router.refresh())}
        disabled={isPending}
        className="rounded-md border border-zinc-700 px-2.5 py-1 text-zinc-200 hover:border-violet-500 hover:text-white disabled:opacity-50"
      >
        {isPending ? "Refreshing…" : "Refresh"}
      </button>
    </div>
  );
}
