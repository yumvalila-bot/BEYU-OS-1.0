#!/usr/bin/env tsx
/**
 * CI gate (A3): NOELIA skill registry integrity.
 *
 * Runs `evaluateSkillRegistry()` against the LIVE tool registry and the real
 * filesystem, so a skill that cites evidence which no longer exists fails the
 * pipeline rather than ageing into fiction.
 *
 * DB-free by design: `createDefaultNoeliaToolRegistry()` only declares tools; it
 * opens no connection. No network, no credentials, no writes.
 *
 * Exit codes: 0 = no blocking findings, 1 = blocking findings.
 */

import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { createDefaultNoeliaToolRegistry } from "@/lib/noelia/default-tools";
import type { WorkforceCapabilityIndex } from "@/lib/noelia/cognitive/workforce";
import { evaluateSkillRegistry, renderGateReport } from "@/lib/noelia/cognitive/skill-registry-gate";

function liveIndex(): WorkforceCapabilityIndex {
  const registry = createDefaultNoeliaToolRegistry();
  const rows = registry.list() as unknown as { name: string; risk?: string }[];
  const riskByName = new Map(rows.map((row) => [row.name, row.risk ?? "LOW"] as const));
  return {
    registered: new Set(rows.map((row) => row.name)),
    riskOf: (capability) => (riskByName.get(capability) as "LOW" | "MEDIUM" | "HIGH" | undefined) ?? null,
  };
}

const root = process.cwd();

/**
 * A migration is cited as `drizzle/0086` (the ledger prefix) rather than the full
 * filename, so an extension-less pointer is resolved by prefix inside its own
 * directory. Everything else must exist exactly.
 */
function evidenceExists(pointer: string): boolean {
  if (existsSync(resolve(root, pointer))) return true;
  if (/\.[a-z0-9]+$/i.test(pointer)) return false;
  const directory = resolve(root, dirname(pointer));
  if (!existsSync(directory)) return false;
  const prefix = basename(pointer);
  try {
    return readdirSync(directory).some((entry) => entry.startsWith(prefix));
  } catch {
    return false;
  }
}

const result = evaluateSkillRegistry({
  index: liveIndex(),
  evidenceExists,
  rootLabel: "the repository root",
});

for (const line of renderGateReport(result)) {
  console.log(line);
}

process.exit(result.ok ? 0 : 1);
