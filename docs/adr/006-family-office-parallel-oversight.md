# ADR 006 — Family Office as a Parallel, Group-Wide Family Oversight Capability

- **Status:** ACCEPTED — architectural topology and mandate intent only; legal and operational adoption pending
- **Decision date:** 2026-12-23
- **Decision owner:** BEYU Founder (user-ratified architectural direction)
- **Scope:** BEYU institutional topology, Family Office mandate boundary, Foundation relationship and BEYU OS design
- **Related:** ADR 001, ADR 002, ADR 005; `docs/architecture/BEYU_FAMILY_OFFICE_PARALLEL_OVERSIGHT.md`; `docs/architecture/foundation-os.md`

## Context

BEYU requires a durable institutional arrangement that separates family stewardship from commercial
management and preserves the independent nonprofit character of the Foundation. Existing repository
architecture correctly treats the Family Office as a shared capability inside BEYU OS and the
Foundation as a separate nonprofit sister organization. Existing Family Office services also require
written mandates and authority references; Foundation governance and related-party controls preserve
independent decision-making.

The canonical architecture needs to state explicitly that the Family Office's oversight perimeter
is group-wide and cross-cutting, rather than a management tier inserted between the Trust and the
Holding Company or beneath the Holding Company's reporting hierarchy.

## Decision

1. **BEYU Family Trust is the apex family ownership and stewardship institution.** Its legal powers,
   ownership rights and reserved matters arise only from the executed trust instruments, applicable
   law and legally effective transfers. The diagram does not itself create title or legal authority.
2. **BEYU Holding Company runs all commercial business matters.** Country Holding Companies and
   Sector Operating Companies remain in the corporate management chain beneath it, subject to actual
   legal ownership and corporate instruments.
3. **BEYU Family Office operates as a parallel, cross-cutting family stewardship and oversight
   capability under valid mandates.** It is inside BEYU OS as a shared capability, not a separate OS
   and not presumed to be a subsidiary or legal person. Its oversight perimeter includes family
   all family and business matters across the Holding Company, Country Holding Companies and Sector Operating Companies.
4. **The Family Office may initiate oversight or escalation at any point in the business structure.**
   This includes raising a concern, requesting information within mandate, initiating a review,
   coordinating an appropriately authorized investigation, requesting a corrective-action response,
   and escalating a matter to the competent trustee, shareholder, board, regulator or other authority.
   "Interject at any point" is a right to initiate and escalate a governed process, not an unrestricted
   power to command management or suspend a transaction.
5. **The Family Office also oversees BEYU Foundation**, including
   coordination of family philanthropy, monitoring of family and institutional commitments, receipt of agreed reports,
   raising concerns and escalation through lawful channels. This does not make the Foundation a
   subsidiary, commercial unit or Trust asset.
6. **BEYU Foundation remains an independent nonprofit sister organization**, outside the Holding
   Company chain, with its own governing body, charitable purposes and decisions, assets, accounts,
   records, officers and fiduciary duties. A Family Office request is not a Foundation instruction.
   Foundation grants, programmes, appointments, assets and confidential records remain under the
   Foundation's own lawful governance and disclosure rules.
7. The Family Office and Holding Company have distinct mandates, leadership, budgets, reporting and
   accountability. The Family Office does not replace the Holding Company's executive management,
   company boards, trustees, shareholder rights or statutory officers.
8. Family Office access is **not blanket access**. Every information request remains subject to a
   valid purpose, written mandate or other lawful basis, named permission, principal, classification,
   tenant/entity/country scope, data minimization and audit. Existing role grants must not be widened
   merely because the oversight perimeter is broad.
9. Every intervention must record its initiator, target institution/entity, mandate and authority
   reference, issue, evidence, conflicts, requested action, competent decision-maker, response,
   disposition, timestamps and audit references. A Family Office case or recommendation is not itself
   the underlying corporate, trustee or Foundation decision.
10. NOELIA/HIVE may monitor authorized information, identify anomalies, prepare analysis, alert and
    recommend escalation. It may not exercise trustee, shareholder, director, Foundation governor or
    executive powers, approve its own recommendations, or bypass human authorization.
11. The Family Office is not a separate OS; the Foundation is not a Sector OS. Do not create
    `FAMILY_OFFICE_OS` or `FOUNDATION_OS`. Reuse BEYU OS identity, organization, governance,
    authorization, audit, events, policy and data controls.
12. The independent BEYU Foundation is not part of the Holding Company subsidiary chain. Any
    shared services, funding, data sharing, branding, IP or related-party arrangement requires a
    separate written agreement, conflict review, appropriate independent Foundation approval and
    separate accounting.

## Authority and implementation boundary

This ADR records the user-ratified **architectural direction**. It does not execute or amend a Trust
Deed, Foundation constitution, company articles, shareholder agreement, board charter, delegation,
service agreement or regulator filing. The current institutional instruments in the repository are
drafts and must remain labelled as drafts until properly reviewed, approved and executed.

The following remain **not authorized by this ADR alone**:

- granting new Family Office permissions or blanket cross-tenant / cross-entity access;
- creating or changing database tables, migrations, RLS policies or runtime grants;
- creating intervention powers that bind a company, trustee or Foundation;
- changing Foundation appointment/removal rights, grant authority or charitable decision-making;
- moving assets, changing legal ownership, opening accounts or executing transactions;
- deploying or activating any production workflow.

Those steps require the appropriate legal instruments, named authority owners, approved data
classification and access matrix, conflict safeguards, implementation specification and separate
human approval.

## Consequences

- The Family Office's oversight perimeter is broad, but its legal and technical authority remains
  purpose-bound, mandate-bound and least-privilege.
- The Holding Company remains the only business-management chain.
- The Foundation's nonprofit independence is preserved while agreed family-interest oversight is
  possible.
- BEYU OS can support group-wide visibility, intervention intake, investigation coordination and
  escalation without duplicating institutional authority or creating a shadow board.
- Existing Family Office engines, task lifecycle, Foundation controls, RBAC/ABAC, RLS, audit and
  event infrastructure must be reused.

## Alternatives considered

- **Family Office as a corporate tier under the Holding Company:** rejected; it would subordinate
  family stewardship to commercial management and would not provide the requested parallel
  oversight perimeter.
- **Family Office as a separate OS or parent company:** rejected; duplicates identity, authorization,
  governance and data controls and contradicts ADR 002.
- **Family Office with unrestricted command authority:** rejected; conflicts with fiduciary duties,
  corporate governance, Foundation independence and existing mandate controls.
- **Family Office excluded from Foundation oversight:** rejected; family-interest oversight and
  philanthropic coordination are required, subject to the Foundation's independent governance.

## Security, compliance and rollback

- Preserve RBAC + ABAC + MFA, classification, tenant/entity/country scope, RLS and audit atomicity.
- Do not use a global role as a substitute for a named permission.
- Do not infer legal authority from family relationship, title, UI visibility or an AI output.
- Foundation access and related-party matters must follow the Foundation independence protocol.
- Rollback of any future software implementation must remove only the new oversight surface or
  configuration while preserving the existing Family Office, Foundation and corporate services.
  No legal instrument or asset transfer is reversed by a software rollback.
- The ADR itself may be superseded only by a recorded, human-approved architectural decision
  consistent with Constitution Art. 11 and applicable law.
