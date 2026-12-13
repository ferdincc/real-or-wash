import type { RealityTier } from "./reality";

/**
 * Visual encoding for reality tiers. Status colors (good / warning / critical)
 * never carry meaning alone: every use pairs them with an icon, a label and,
 * in charts, a distinct marker shape (red/green fails color-vision checks).
 */
export const TIER_STYLE: Record<
  RealityTier,
  { color: string; icon: string; label: string; short: string; shape: "circle" | "diamond" | "cross" | "ring"; text: string; ring: string }
> = {
  ORGANIC: { color: "#0aac23", icon: "●", label: "Looks organic", short: "Organic", shape: "circle", text: "text-emerald-300", ring: "ring-emerald-500/40 bg-emerald-500/10" },
  MIXED: { color: "#fbb315", icon: "◆", label: "Mixed signals", short: "Mixed", shape: "diamond", text: "text-amber-300", ring: "ring-amber-500/40 bg-amber-500/10" },
  WASH: { color: "#dc3c3d", icon: "✕", label: "Wash-trading signals", short: "Wash signals", shape: "cross", text: "text-rose-300", ring: "ring-rose-500/40 bg-rose-500/10" },
  UNKNOWN: { color: "#71717a", icon: "○", label: "Not enough data", short: "No data", shape: "ring", text: "text-zinc-400", ring: "ring-zinc-600/50 bg-zinc-700/20" },
};

export const TIER_ORDER: RealityTier[] = ["ORGANIC", "MIXED", "WASH", "UNKNOWN"];
