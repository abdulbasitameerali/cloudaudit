const STYLES = {
  critical: "bg-red-100 text-red-800 ring-red-300",
  high: "bg-orange-100 text-orange-800 ring-orange-300",
  medium: "bg-yellow-100 text-yellow-800 ring-yellow-300",
  low: "bg-sky-100 text-sky-800 ring-sky-300",
} as const;

export type SeverityName = keyof typeof STYLES;

export function SeverityBadge({ severity }: { severity: SeverityName }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold uppercase ring-1 ${STYLES[severity]}`}>
      {severity}
    </span>
  );
}

export function scoreColor(score: number | null) {
  if (score === null) return "text-slate-400";
  return score >= 80 ? "text-green-600" : score >= 50 ? "text-yellow-600" : "text-red-600";
}
