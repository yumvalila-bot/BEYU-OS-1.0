/** P0 remediation — drafting goes through the governed tool path. */
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { noeliaKillSwitch } from "@/db/schema";
import { findAiDrafts } from "@/lib/communications/ai-draft-evidence";
import { createDefaultNoeliaToolRegistry } from "@/lib/noelia/default-tools";
import { requestedNoeliaTarget, resolveNoeliaAuthorizedScope } from "@/lib/noelia/scope-service";
import { withTenantDatabaseContext } from "@/lib/tenant-scope";
import { seededPrincipal } from "../noelia/db-fixtures";

const MARK = `draftprobe${Date.now()}`;
const STOP_ID = `KSW_${MARK}`;

async function invokeDraft() {
  const admin = await seededPrincipal("admin@beyu.os");
  return withTenantDatabaseContext(admin, async () => createDefaultNoeliaToolRegistry().invoke(
    "communications.message.draft",
    { principal: admin, traceId: `TRACE_${MARK}`, target: requestedNoeliaTarget(admin), scope: await resolveNoeliaAuthorizedScope(admin), approval: null },
    { channel: "EMAIL", messageType: "TEXT", context: { subject: MARK } },
  ));
}

// Draft evidence rows are append-only by database trigger, so they stay.
afterAll(async () => {
  await db.delete(noeliaKillSwitch).where(eq(noeliaKillSwitch.id, STOP_ID));
});

describe("governed drafting", () => {
  it("records evidence that later identifies the drafted body", async () => {
    const result = await invokeDraft();
    expect(result.allowed).toBe(true);
    if (!result.allowed) return;
    const draft = (result.output.metadata as { draft: { draftId: string; draft: string; requiresHumanApproval: boolean } }).draft;
    expect(draft.requiresHumanApproval).toBe(true);
    const admin = await seededPrincipal("admin@beyu.os");
    const found = await withTenantDatabaseContext(admin, () => findAiDrafts(admin.tenantId, draft.draft));
    expect(found.map((row) => row.id)).toContain(draft.draftId);
  });

  it("is refused while a human stop covers the tool", async () => {
    await db.insert(noeliaKillSwitch).values({
      id: STOP_ID, targetType: "TOOL", targetRef: "communications.message.draft",
      reason: "drafting governance test", activatedBy: "USR_TEST", tenantId: null,
    });
    const result = await invokeDraft();
    expect(result.allowed).toBe(false);
    if (!result.allowed) expect(result.decision.code).toBe("EXECUTION_STOPPED");
    await db.delete(noeliaKillSwitch).where(eq(noeliaKillSwitch.id, STOP_ID));
  });
});
