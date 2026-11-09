import { scoreColor, scoreLabel, scoreStroke } from "./SeverityBadge";
import { cn } from "./ui/utils";

/** Circular 0–100 gauge. Pure SVG so it works in server and client components. */
export function ScoreGauge({ score, size = 180, className }: { score: number | null; size?: number; className?: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  return (
    <div className={cn("relative grid place-items-center", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--muted)" strokeWidth="9" />
        <circle
          cx="60" cy="60" r={r} fill="none" stroke={scoreStroke(score)} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${pct * c} ${c}`} style={{ transition: "stroke-dasharray 0.8s ease" }}
        />
      </svg>
      <div className="text-center">
        <div className={cn("font-bold tabular-nums", scoreColor(score))} style={{ fontSize: size * 0.26, lineHeight: 1 }}>{score ?? "—"}</div>
        <div className="mt-1 text-xs text-muted-foreground">{scoreLabel(score)}</div>
      </div>
    </div>
  );
}
