import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Solana Intelligence AI",
  description: "Solana onchain market intelligence powered by the CoinGecko API.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="flex min-h-full flex-col bg-zinc-950 text-zinc-200">
        <header className="border-b border-zinc-800 bg-zinc-950/80 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
            <div className="flex items-center gap-6">
              <Link href="/scout" className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-md bg-gradient-to-br from-violet-500 to-emerald-400" aria-hidden />
                <span className="font-semibold text-zinc-50">Solana Intelligence AI</span>
              </Link>
              <nav className="flex items-center gap-4 text-sm">
                <Link href="/scout" className="text-zinc-300 hover:text-white">New-pool scout</Link>
                <Link href="/market" className="text-zinc-300 hover:text-white">Market overview</Link>
              </nav>
            </div>
            <span className="hidden text-xs text-zinc-500 sm:inline">Network: Solana</span>
          </div>
        </header>
        {children}
        <footer className="border-t border-zinc-800 py-4 text-center text-xs text-zinc-500">
          Data provided by{" "}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="text-zinc-300 hover:underline">
            CoinGecko
          </a>
          . Informational only, not financial advice. No price predictions.
        </footer>
      </body>
    </html>
  );
}
