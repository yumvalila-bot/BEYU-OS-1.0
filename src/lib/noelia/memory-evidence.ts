/**
 * What a saved workflow keeps, and shows, about memory steps.
 *
 * A step record outlives the access that produced it, so a memory read saves
 * record ids and labels but never memory text. Pure functions, no database.
 */
import type { NoeliaToolOutput } from "./types";

const isMemoryTool = (toolName: string): boolean => toolName.startsWith("memory.");

export function persistedStepEvidence(
  toolName: string,
  output: NoeliaToolOutput | null,
): { output: Record<string, unknown> | null; observations: Record<string, unknown> | null } {
  if (!output) return { output: null, observations: null };
  if (toolName !== "memory.read") {
    return { output: output.metadata ?? {}, observations: { findings: output.findings ?? [] } };
  }
  const records = (output.metadata?.records ?? []) as Array<{ id: string; memoryClass: string; classification: string }>;
  return {
    output: { records: records.map(({ id, memoryClass, classification }) => ({ id, memoryClass, classification })) },
    observations: { findings: (output.findings ?? []).map(({ label, status }) => ({ label, status })) },
  };
}

/** Step rows hold no input; inputs live in the plan (see redactMemoryPlan). */
export function redactMemoryStep<T extends { toolName: string; output?: unknown; observations?: unknown }>(step: T): T {
  if (!isMemoryTool(step.toolName)) return step;
  return { ...step, output: null, observations: null };
}

export function redactMemoryPlan<T extends { toolName: string; input: Record<string, unknown> }>(plan: T[]): T[] {
  return plan.map((step) => (isMemoryTool(step.toolName) ? { ...step, input: {} } : step));
}
