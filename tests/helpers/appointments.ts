import { eq, sql } from "drizzle-orm";
import { db } from "../../src/db";
import { governanceBodies, governanceMembers, governanceAppointments, governanceCharters, users, parties, roleAssignments, resolutions, resolutionVotes } from "../../src/db/schema";
import { executionPrincipal } from "./governance-execution";
import { withTenantDatabaseContext } from "../../src/lib/tenant-scope";
import { decideResolutionClosure } from "../../src/lib/governance-vote-service";
import { createBodyCharter, commandBodyCharter } from "../../src/lib/governance/charter-service";
import { charterFixtureRules, concludedCharterBallot } from "./charters";
import type { Principal } from "../../src/lib/authz";
export async function asAppointmentActor<T>(p: Principal, fn: () => Promise<T>) { return db.transaction(async (tx) => { await tx.execute(sql`set local role beyu_runtime`); return withTenantDatabaseContext(p, fn); }); }
export async function appointmentFixture(prefix: string) {
 // A previous run that crashed (or whose afterAll lost a foreign-key race) leaves
 // `GOV_<prefix>` behind. Without this purge the next run dies on
 // `duplicate key value violates unique constraint "governance_bodies_pkey"` in
 // beforeAll and then throws again in afterAll, so ONE leak made the suite
 // permanently un-runnable rather than transiently dirty.
 await cleanupAppointments(prefix);
 const chair = await executionPrincipal(), secretary = await executionPrincipal("USR_GRACE_KILELE");
 const [body] = await db.select().from(governanceBodies).where(eq(governanceBodies.id, "GOV_GROUP_BOARD"));
 const bodyId = `GOV_${prefix}`;
 await db.insert(governanceBodies).values({ ...body, id: bodyId, code: bodyId });
 for (const m of await db.select().from(governanceMembers).where(eq(governanceMembers.bodyId, body.id))) await db.insert(governanceMembers).values({ ...m, id: `${prefix}_${m.id}`, bodyId });
 const [u] = await db.select().from(users).where(eq(users.id, chair.userId));
 const [party] = await db.select().from(parties).where(eq(parties.id, u.partyId!));
 await db.insert(parties).values({ ...party, id: `PTY_${prefix}`, displayName: "Disposable appointment nominee" });
 await db.insert(users).values({ ...u, id: `USR_${prefix}`, partyId: `PTY_${prefix}`, email: `${prefix.toLowerCase()}@beyu.os` });
 for (const grant of await db.select().from(roleAssignments).where(eq(roleAssignments.userId, u.id))) await db.insert(roleAssignments).values({ ...grant, id: `${prefix}_${grant.id}`, userId: `USR_${prefix}` });
 const context = { traceId: "APPOINTMENT_CHARTER_FIXTURE" };
 const charter = await asAppointmentActor(chair, () => createBodyCharter(chair, bodyId, { documentId: "DOC_D4", purpose: "Adopt governed terms before this body's appointment authority is exercised", rules: charterFixtureRules }, context));
 await asAppointmentActor(chair, () => commandBodyCharter(chair, bodyId, charter.id, { command: "SUBMIT", expectedRevision: 1, note: "Review scoped appointment composition" }, context));
 const cr = await concludedCharterBallot(charter.id);
 await asAppointmentActor(chair, () => decideResolutionClosure(chair, { resolutionId: cr }, context));
 await asAppointmentActor(secretary, () => commandBodyCharter(secretary, bodyId, charter.id, { command: "ADOPT", expectedRevision: 2, note: "Independently adopt bounded membership terms", resolutionId: cr }, context));
 return { bodyId, chair, secretary, candidate: await executionPrincipal(`USR_${prefix}`) };
}
export const appointmentInput = (userId: string, extra = {}) => ({ nomineeUserId: userId, documentId: "DOC_D4", seatRole: "MEMBER", votingRights: true, appointedOn: new Date().toISOString().slice(0,10), retiredOn: "2030-12-31", rationale: "Review the candidate's eligibility, competence and documented term", ...extra });
export async function appointmentBallot(id: string, chair: Principal, decide = true) {
 const [a] = await db.select().from(governanceAppointments).where(eq(governanceAppointments.id, id));
 const [body] = await db.select().from(governanceBodies).where(eq(governanceBodies.id, a.authorityBodyId ?? a.bodyId));
 const resolutionId = `RES_${id}`;
 await db.insert(resolutions).values({ id: resolutionId, reference: resolutionId, tenantId: body.tenantId, bodyId: body.id, title: "Appoint the identified nominee", category: "APPOINTMENT", summary: "Fixture", rationale: "Fixture", dataBasis: "Fixture", consequences: "No RBAC grant", proposedBy: chair.userId, status: "TABLED", requiredMajority: body.majorityRule, classification: a.classification, linkedObjectType: "GOVERNANCE_APPOINTMENT", linkedObjectId: id, votingOpensAt: new Date(0), votingClosesAt: new Date(1) });
 for (const m of await db.select().from(governanceMembers).where(eq(governanceMembers.bodyId, body.id))) await db.insert(resolutionVotes).values({ id: `${resolutionId}_${m.id}`, resolutionId, memberId: m.id, vote: m.partyId === a.partyId ? "RECUSED" : "FOR" });
 if (decide) await asAppointmentActor(chair, () => decideResolutionClosure(chair, { resolutionId }, { traceId: "APPOINTMENT_FIXTURE" }));
 return resolutionId;
}
/**
 * Current-schema body references for the disposable appointment fixture.
 *
 * Keep this manifest exact: governance tables do not share a universal
 * `parent_body_id` / `authority_body_id` shape. Probing imaginary columns made
 * cleanup emit PostgreSQL errors that were silently caught, obscuring genuine
 * cleanup failures and flooding the root regression's database evidence.
 */
export const GOVERNANCE_FIXTURE_BODY_REFERENCES = {
  governance_evaluations: ["body_id"],
  governance_legal_holds: ["body_id"],
  governance_escalations: ["body_id"],
  governance_calendar_events: ["body_id"],
  governance_meetings: ["body_id"],
  governance_membership_changes: ["body_id", "authority_body_id"],
  governance_body_changes: ["body_id", "authority_body_id"],
  governance_body_activations: ["body_id", "authority_body_id"],
  governance_body_establishments: ["body_id", "parent_body_id"],
} as const;

export async function cleanupAppointments(prefix: string) {
 const bodyId = `GOV_${prefix}`, uid = `USR_${prefix}`;
 // Delete leaves first, then work up the foreign-key graph. The remaining
 // `safe` calls are compatibility cleanup for predecessor-schema fixtures;
 // known current-schema body references below are intentionally not swallowed.
 const safe = async (fn: () => Promise<unknown>) => { try { await fn(); } catch { /* absent object or FK */ } };
 const raw = (q: string) => db.execute(sql.raw(q));
 const bodies = `('${bodyId}')`;
 // Children of the fixture's body that are not covered by drizzle deletes.
 for (const [table, columns] of Object.entries(GOVERNANCE_FIXTURE_BODY_REFERENCES)) {
  for (const column of columns) await raw(`delete from ${table} where ${column} in ${bodies}`);
 }
 await raw(`delete from governance_charter_terms where id in (select id from governance_charters where body_id in ${bodies})`);
 await safe(() => db.delete(governanceAppointments).where(eq(governanceAppointments.bodyId, bodyId)));
 // A charter decision belongs to its authority body, not necessarily the
 // disposable child body. Remove that linked decision atomically with the
 // charter so it cannot leak into later HTTP fixture assertions.
 await raw(`
  with removed_charters as (
    delete from governance_charters
    where body_id in ${bodies} or authority_body_id in ${bodies}
    returning resolution_id
  ),
  removed_votes as (
    delete from resolution_votes
    where resolution_id in (select resolution_id from removed_charters where resolution_id is not null)
  )
  delete from resolutions
  where id in (select resolution_id from removed_charters where resolution_id is not null)
 `);
 await raw(`delete from resolution_votes where resolution_id in (select id from resolutions where body_id in ${bodies})`);
 await raw(`delete from resolutions where body_id in ${bodies}`);
 await safe(() => db.delete(governanceMembers).where(eq(governanceMembers.bodyId, bodyId)));
 await raw(`delete from governance_bodies where id in ${bodies}`);
 await safe(() => db.execute(sql`delete from notifications where user_id=${uid}`));
 await safe(() => db.execute(sql`delete from sessions where user_id=${uid}`));
 await safe(() => db.delete(roleAssignments).where(eq(roleAssignments.userId, uid)));
 await safe(() => db.delete(users).where(eq(users.id, uid)));
 await safe(() => db.delete(parties).where(eq(parties.id, `PTY_${prefix}`)));
}
