-- ============================================================================
-- 0094_control_assessment_draft_workflow_correction.sql
--
-- BIEG-FMT — corrective migration. ADDITIVE in the expand-contract sense: the
-- one DROP CONSTRAINT removes-and-re-adds the SAME constraint name with a
-- CORRECTED rule (the classifier recognises drop-then-add replacement as
-- EXPAND).
--
-- WHAT 0090 GOT WRONG.
--   control_assessments_control_evidence_check required a CONTROL /
--   JOINT_CONTROL conclusion to carry completed reviewer + approver columns at
--   INSERT time. That makes the documented workflow impossible: an assessment
--   is RECORDED as a draft claim with its three-element evidence, then
--   REVIEWED and APPROVED by distinct principals. The strict check conflated
--   "records a conclusion" with "presents a decided conclusion" and blocked
--   every draft.
--
-- WHAT PROTECTS THE INVARIANT NOW (layered, none removed):
--   1. A CONTROL / JOINT_CONTROL conclusion still REQUIRES documented
--      evidence references for all three IFRS 10 elements (power, variable
--      returns, link) — this constraint keeps that rule at the database
--      boundary. A conclusion without element evidence cannot exist.
--   2. control_assessments_approval_check (unchanged, 0090) still requires a
--      completed review + approval whenever status = 'APPROVED'. A draft
--      claim can never present as decided.
--   3. The consolidation scope gate (consolidation.ts) only reads APPROVED
--      assessments; a DRAFT claim is never a control basis, and the
--      consolidation_scope_register_control_basis_check (unchanged) still
--      forbids FULL_LINE_BY_LINE without a referenced assessment.
--   4. No function anywhere accepts a percentage as control input.
--
-- BREAKPOINT DISCIPLINE: every statement is followed by exactly one
-- statement-breakpoint marker; the marker never appears inside a comment.
-- ============================================================================

ALTER TABLE "control_assessments" DROP CONSTRAINT "control_assessments_control_evidence_check";--> statement-breakpoint
ALTER TABLE "control_assessments" ADD CONSTRAINT "control_assessments_control_evidence_check" CHECK (("conclusion" <> 'CONTROL' AND "conclusion" <> 'JOINT_CONTROL') OR (
	"power_evidence_ref" IS NOT NULL AND "returns_evidence_ref" IS NOT NULL AND "link_evidence_ref" IS NOT NULL
));--> statement-breakpoint
