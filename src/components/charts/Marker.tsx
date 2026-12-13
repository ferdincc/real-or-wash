import type { RealityTier } from "@/lib/scout/reality";
import { TIER_STYLE } from "@/lib/scout/tiers";

/** A tier marker: shape + color, so tiers stay distinct without color. */
export function Marker({ tier, x, y, r = 5 }: { tier: RealityTier; x: number; y: number; r?: number }) {
  const { color, shape } = TIER_STYLE[tier];
  const ring = { stroke: "#09090b", strokeWidth: 2, paintOrder: "stroke" as const };
  switch (shape) {
    case "circle":
      return <circle cx={x} cy={y} r={r} fill={color} {...ring} />;
    case "diamond":
      return <path d={`M${x} ${y - r * 1.25}L${x + r * 1.25} ${y}L${x} ${y + r * 1.25}L${x - r * 1.25} ${y}Z`} fill={color} {...ring} />;
    case "cross": {
      const d = r * 0.95;
      return (
        <g>
          <path d={`M${x - d} ${y - d}L${x + d} ${y + d}M${x + d} ${y - d}L${x - d} ${y + d}`} stroke="#09090b" strokeWidth={5} strokeLinecap="round" />
          <path d={`M${x - d} ${y - d}L${x + d} ${y + d}M${x + d} ${y - d}L${x - d} ${y + d}`} stroke={color} strokeWidth={2.5} strokeLinecap="round" />
        </g>
      );
    }
    case "ring":
      return <circle cx={x} cy={y} r={r - 1} fill="none" stroke={color} strokeWidth={2} />;
  }
}

/** Legend swatch: the same marker in a tiny SVG. */
export function MarkerSwatch({ tier }: { tier: RealityTier }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden className="shrink-0">
      <Marker tier={tier} x={7} y={7} r={4.5} />
    </svg>
  );
}
