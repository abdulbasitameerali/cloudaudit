import { cn } from "./ui/utils";

export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type SeverityName = (typeof SEVERITIES)[number];

export const SEVERITY_COLOR: Record<SeverityName, string> = {
  critical: "var(--critical)",
  high: "var(--high)",
  medium: "var(--medium)",
  low: "var(--low)",
};

const STYLES: Record<SeverityName, string> = {
  critical: "bg-critical/15 text-critical ring-critical/30",
  high: "bg-high/15 text-high ring-high/30",
  medium: "bg-medium/15 text-medium ring-medium/30",
  low: "bg-low/15 text-low ring-low/30",
};

export function SeverityBadge({ severity, className }: { severity: SeverityName; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1", STYLES[severity], className)}>
      <span className="size-1.5 rounded-full bg-current" />
      {severity}
    </span>
  );
}

export function scoreColor(score: number | null) {
  if (score === null) return "text-muted-foreground";
  return score >= 80 ? "text-good" : score >= 50 ? "text-medium" : "text-critical";
}

export function scoreStroke(score: number | null) {
  if (score === null) return "var(--muted-foreground)";
  return score >= 80 ? "var(--good)" : score >= 50 ? "var(--medium)" : "var(--critical)";
}

export function scoreLabel(score: number | null) {
  if (score === null) return "No data";
  return score >= 80 ? "Good" : score >= 50 ? "Needs attention" : "At risk";
}
