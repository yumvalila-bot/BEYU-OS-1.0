import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { noeliaKillSwitch } from "@/db/schema";
import { NOELIA_IDENTITY } from "@/lib/constants";

/**
 * The single definition of which human stops are in force, and what each one
 * blocks. Every execution path reads stops through this module so that no path
 * can apply a narrower or wider rule than another.
 */
export type StopFacts = {
  tenantIds: readonly string[];
  modelId?: string | null;
  providerId?: string | null;
  toolName?: string | null;
  capabilities?: readonly (string | null | undefined)[];
  task?: string | null;
  osId?: string | null;
};

export type ActiveStop = typeof noeliaKillSwitch.$inferSelect;

/** Enabled, unexpired stops that are platform-wide or owned by one of the target tenants. */
export async function loadActiveStops(tenantIds: readonly string[]): Promise<ActiveStop[]> {
  const ids = [...new Set(tenantIds.filter(Boolean))];
  return db.select().from(noeliaKillSwitch).where(and(
    eq(noeliaKillSwitch.enabled, true),
    or(isNull(noeliaKillSwitch.expiresAt), gt(noeliaKillSwitch.expiresAt, new Date())),
    ids.length
      ? or(isNull(noeliaKillSwitch.tenantId), inArray(noeliaKillSwitch.tenantId, ids))
      : isNull(noeliaKillSwitch.tenantId),
  ));
}

export function stopApplies(stop: Pick<ActiveStop, "targetType" | "targetRef">, facts: StopFacts): boolean {
  const ref = stop.targetRef;
  const is = (value: string | null | undefined) => Boolean(value) && (ref === value || ref === "*");
  switch (stop.targetType) {
    case "ALL": return true;
    case "AI_IDENTITY": return ref === NOELIA_IDENTITY || ref === "NOELIA" || ref === "*";
    case "TENANT": return facts.tenantIds.includes(ref);
    case "MODEL": return is(facts.modelId);
    case "PROVIDER": return is(facts.providerId);
    case "TOOL": return is(facts.toolName);
    case "CAPABILITY": return (facts.capabilities ?? []).some(is);
    case "TASK": return is(facts.task);
    case "OS": return is(facts.osId);
    default: return false;
  }
}
