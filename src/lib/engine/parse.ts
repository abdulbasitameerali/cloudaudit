import { normalizeAzure, isAzureExport } from "./normalizers/azure";
import { normalizeGcp, isGcpExport } from "./normalizers/gcp";
import { parseTerraform } from "./normalizers/terraform";
import { computeScore, runRules } from "./index";
import type { Finding, NormalizedConfig, Provider } from "./types";

export class ConfigParseError extends Error {}

export async function normalizeConfig(filename: string, content: string): Promise<NormalizedConfig> {
  if (filename.toLowerCase().endsWith(".tf")) {
    try {
      return await parseTerraform(content, filename);
    } catch {
      throw new ConfigParseError("Could not parse Terraform file. Check the HCL syntax.");
    }
  }
  let doc: unknown;
  try {
    doc = JSON.parse(content);
  } catch {
    throw new ConfigParseError("File is not valid JSON.");
  }
  if (isAzureExport(doc)) return normalizeAzure(doc);
  if (isGcpExport(doc)) return normalizeGcp(doc);
  throw new ConfigParseError("Unrecognised JSON format. Upload a GCP Cloud Asset Inventory export or an Azure ARM template.");
}

export interface ScanResult {
  provider: Provider;
  resourceCount: number;
  findings: Finding[];
  score: number;
}

export async function scanConfig(filename: string, content: string): Promise<ScanResult> {
  const cfg = await normalizeConfig(filename, content);
  const findings = runRules(cfg.resources);
  return { provider: cfg.provider, resourceCount: cfg.resources.length, findings, score: computeScore(findings) };
}
