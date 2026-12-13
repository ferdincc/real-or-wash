"use client";

import { useState } from "react";

/** Shows the scout brief and copies it to the clipboard. */
export function CopyBrief({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-100">Daily brief</h2>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="rounded-md border border-zinc-700 px-2.5 py-1 text-xs text-zinc-200 hover:border-violet-500 hover:text-white"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="mt-1 text-xs text-zinc-500">Built only from this run&apos;s data. Paste into Telegram, Discord or X.</p>
      <pre className="mt-3 max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
        {text}
      </pre>
    </div>
  );
}
