import { describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "../../src/db";
import { governanceCharters, resolutions, resolutionVotes } from "../../src/db/schema";
import { appointmentFixture, cleanupAppointments, GOVERNANCE_FIXTURE_BODY_REFERENCES } from "../helpers/appointments";

describe("appointment fixture cleanup schema contract", () => {
  it("uses only governance body-reference columns present in the canonical PostgreSQL schema", async () => {
    for (const [table, columns] of Object.entries(GOVERNANCE_FIXTURE_BODY_REFERENCES)) {
      for (const column of columns) {
        const result = await db.execute<{ present: boolean }>(sql`
          select exists(
            select 1
            from information_schema.columns
            where table_schema = 'public'
              and table_name = ${table}
              and column_name = ${column}
          ) as present
        `);
        expect(result.rows[0]?.present, `${table}.${column}`).toBe(true);
      }
    }
  });

  it("removes the authority-body charter decision and its ballots with the disposable appointment body", async () => {
    const prefix = "CLEANUP_LINKED_CHARTER";
    try {
      const fixture = await appointmentFixture(prefix);
      const [charter] = await db
        .select()
        .from(governanceCharters)
        .where(eq(governanceCharters.bodyId, fixture.bodyId));
      expect(charter?.resolutionId).toBeTruthy();

      const resolutionId = charter!.resolutionId!;
      await cleanupAppointments(prefix);

      expect(await db.select().from(governanceCharters).where(eq(governanceCharters.bodyId, fixture.bodyId))).toHaveLength(0);
      expect(await db.select().from(resolutions).where(eq(resolutions.id, resolutionId))).toHaveLength(0);
      expect(await db.select().from(resolutionVotes).where(eq(resolutionVotes.resolutionId, resolutionId))).toHaveLength(0);
    } finally {
      await cleanupAppointments(prefix);
    }
  });
});
