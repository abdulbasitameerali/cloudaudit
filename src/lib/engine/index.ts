import { RULES } from "./rules";
import type { Finding, Resource, Severity } from "./types";

export * from "./types";

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 25,
  high: 15,
  medium: 8,
  low: 3,
};

export function runRules(resources: Resource[]): Finding[] {
  const out: Finding[] = [];
  for (const r of resources) for (const rule of RULES) {
    const f = rule(r);
    if (f) out.push(f);
  }
  return out;
}

/** 100 minus the weighted sum of findings, floored at 0. */
export function computeScore(findings: Finding[]): number {
  const penalty = findings.reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0);
  return Math.max(0, 100 - penalty);
}
