import type { ApiError } from "@/lib/coingecko/client";

const HINTS: Partial<Record<ApiError["code"], string>> = {
  MISSING_API_KEY: "Create .env.local from .env.example, add COINGECKO_API_KEY, then restart the dev server.",
  UNAUTHORIZED: "Make sure you are using a Pro/Analyst key from the hackathon builder kit.",
  RATE_LIMITED: "Data refreshes automatically once the limit resets.",
};

export function ErrorState({ error, title = "Could not load data" }: { error: ApiError; title?: string }) {
  const hint = HINTS[error.code];
  return (
    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm">
      <p className="font-medium text-rose-300">{title}</p>
      <p className="mt-1 text-zinc-300">{error.message}</p>
      {hint && <p className="mt-1 text-zinc-400">{hint}</p>}
      <p className="mt-2 font-mono text-xs text-zinc-500">
        {error.code}
        {error.status ? ` · HTTP ${error.status}` : ""}
        {error.retryAfterSeconds ? ` · retry in ${error.retryAfterSeconds}s` : ""}
      </p>
    </div>
  );
}
