-- 0097 — Investment & Distribution Waterfall: participant foreign keys
--
-- Alignment migration surfaced by the schema-drift gate (DECLARED_NOT_IN_DB):
-- `src/db/schema/investment-waterfall.ts` declares referential integrity from
-- investment_clawbacks.participant_id and investment_escrow_holds.participant_id
-- to private_fund_participants.id, but migration 0096 created the columns
-- without the constraints. Additive only: adds the two foreign keys and
-- touches nothing else. Constraint-only migration — no schema-module change,
-- therefore intentionally without a drizzle snapshot (same pattern as 0079,
-- 0082, 0084-0088, 0094).

ALTER TABLE "investment_clawbacks"
  ADD CONSTRAINT "investment_clawbacks_participant_fk"
  FOREIGN KEY ("participant_id") REFERENCES "private_fund_participants"("id");--> statement-breakpoint

ALTER TABLE "investment_escrow_holds"
  ADD CONSTRAINT "investment_escrow_holds_participant_fk"
  FOREIGN KEY ("participant_id") REFERENCES "private_fund_participants"("id");
