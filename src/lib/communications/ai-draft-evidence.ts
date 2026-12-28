/** Finds the server's own evidence that a message came from a NOELIA draft. */
import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiDecisions } from "@/db/schema";
import { draftBodyDigest, type AiDraftRef } from "./ai-draft-policy";

export async function findAiDrafts(tenantId: string, body: string, draftId?: unknown): Promise<AiDraftRef[]> {
  const byBody = sql`${aiDecisions.output}->>'bodyDigest' = ${draftBodyDigest(body)}`;
  return db
    .select({ id: aiDecisions.id, userId: aiDecisions.userId, model: aiDecisions.model })
    .from(aiDecisions)
    .where(and(
      eq(aiDecisions.tenantId, tenantId),
      eq(aiDecisions.requestType, "COMMUNICATION_DRAFT"),
      typeof draftId === "string" ? or(eq(aiDecisions.id, draftId), byBody) : byBody,
    ));
}
