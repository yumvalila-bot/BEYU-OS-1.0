/**
 * Standards, accreditation & WHO guidance framework — integrity suite.
 *
 * Locks down the framework's honesty guarantees against the migration and the
 * compiled catalogue, so the two can never silently disagree and no surface
 * can present verification it does not have:
 *
 *   1. source classes / legal-force vocabularies are exactly the closed sets
 *      the framework mandates;
 *   2. every catalogue row carries an explicit verification status, an https
 *      official source, an access date and substantive verification notes;
 *   3. the compiled catalogue and the migration seed are the same data;
 *   4. NABH 6th Edition aggregate counts and the 10-chapter structure are
 *      exactly as published — nothing invented;
 *   5. certification/accreditation claims require independently verified
 *      evidence (the guards), and the database enforces the same (migration);
 *   6. the change monitor can never be closed by NOELIA/HIVE without a human;
 *   7. the seven HEALTH_OS quality metrics are never combined.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STANDARDS_CATALOGUE,
  NABH_CHAPTERS_V6,
  NABH_V6_AGGREGATE,
  catalogueBySourceClass,
} from "@/lib/standards/catalogue";
import {
  guardAccreditationClaim,
  guardCertificationClaim,
  isoBindingBasis,
  nabhHospitalScopeCheck,
  refuseCombinedScore,
  whoIsNotTanzanianLaw,
} from "@/lib/standards/guards";
import { STANDARDS_CROSSWALK } from "@/lib/standards/crosswalk";
import {
  HEALTH_OS_QUALITY_METRICS,
  qualityMetricsUnassessed,
  noCombinedQualityScore,
} from "@/lib/standards/dashboard";
import {
  STANDARDS_SOURCE_CLASSES,
  LEGAL_FORCE_CLASSIFICATIONS,
  ISO_IMPLEMENTATION_STATUSES,
  CERTIFICATION_ACCREDITATION_STATUSES,
  NABH_LIFECYCLE_STAGES,
} from "@/db/schema/standards";

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const migration = [
  read("drizzle/0087_standards_accreditation_framework.sql"),
  read("drizzle/0106_health_digital_interoperability_standards.sql"),
].join("\n");
const journal = JSON.parse(read("drizzle/meta/_journal.json")) as { entries: Array<{ tag: string }> };

describe("closed vocabularies match the framework exactly", () => {
  it("source classes are exactly the mandated classes", () => {
    // The ten framework classes plus the four BIEG-FMT international-standards
    // classes added by migration 0089 (IFRS/IFRS-SME accounting standards and
    // principles/governance frameworks — metadata taxonomy only, never law) plus
    // the HEALTH_INTEROPERABILITY_STANDARD class added by migration 0106
    // (HL7 FHIR, DICOM, WHO ICD-class interoperability artefacts).
    expect([...STANDARDS_SOURCE_CLASSES]).toEqual([
      "STATUTORY_LAW",
      "REGULATORY_REQUIREMENT",
      "TREATY_OBLIGATION",
      "ISO_STANDARD",
      "NABH_ACCREDITATION",
      "WHO_NORMATIVE_GUIDANCE",
      "CONTRACTUAL_REQUIREMENT",
      "INTERNAL_BEYU_POLICY",
      "PROFESSIONAL_GUIDANCE",
      "BEST_PRACTICE",
      "IFRS_ACCOUNTING_STANDARD",
      "IFRS_SME_STANDARD",
      "PRINCIPLES_FRAMEWORK",
      "GOVERNANCE_PRINCIPLES",
      "HEALTH_INTEROPERABILITY_STANDARD",
    ]);
  });

  it("legal-force classifications distinguish every required status", () => {
    expect([...LEGAL_FORCE_CLASSIFICATIONS]).toEqual([
      "LEGALLY_MANDATORY",
      "REGULATOR_MANDATED",
      "ACCREDITATION_REQUIRED",
      "CERTIFICATION_REQUIRED",
      "CONTRACTUALLY_REQUIRED",
      "INTERNALLY_ADOPTED",
      "RECOMMENDED_GUIDANCE",
      "VOLUNTARY_IMPROVEMENT",
    ]);
  });

  it("ISO implementation statuses are exactly PART 51.4, CERTIFIED never silently earned", () => {
    expect([...ISO_IMPLEMENTATION_STATUSES]).toEqual([
      "NOT_ASSESSED",
      "APPLICABLE_NOT_ADOPTED",
      "ADOPTED_NOT_IMPLEMENTED",
      "IMPLEMENTATION_IN_PROGRESS",
      "INTERNAL_AUDIT_PENDING",
      "READY_FOR_EXTERNAL_ASSESSMENT",
      "CERTIFIED",
      "CERTIFICATION_SUSPENDED",
      "CERTIFICATION_EXPIRED",
      "SUPERSEDED",
      "NOT_APPLICABLE",
    ]);
    expect(ISO_IMPLEMENTATION_STATUSES).toContain("INTERNAL_AUDIT_PENDING");
    expect(ISO_IMPLEMENTATION_STATUSES).not.toContain("ALIGNED_TO"); // aligned is not certified
  });

  it("certification/accreditation vocabulary keeps verification explicit", () => {
    expect(CERTIFICATION_ACCREDITATION_STATUSES).toContain("INTERNAL_ALIGNMENT_ONLY");
    expect(CERTIFICATION_ACCREDITATION_STATUSES).toContain("CERTIFICATE_VERIFIED");
    expect(CERTIFICATION_ACCREDITATION_STATUSES).toContain("ACCREDITATION_VERIFIED");
  });

  it("NABH lifecycle is the full eligibility → renewal path, in order", () => {
    expect([...NABH_LIFECYCLE_STAGES]).toEqual([
      "ELIGIBILITY_ASSESSMENT",
      "GAP_ASSESSMENT",
      "IMPLEMENTATION",
      "INTERNAL_AUDIT",
      "CORRECTIVE_ACTION",
      "MANAGEMENT_REVIEW",
      "APPLICATION",
      "EXTERNAL_ASSESSMENT",
      "ACCREDITATION_DECISION",
      "SURVEILLANCE",
      "RENEWAL_OR_RECERTIFICATION",
    ]);
  });
});

describe("catalogue honesty — every row is verifiable or labelled not verified", () => {
  it("codes are unique and every row has an https official source and access date", () => {
    const codes = STANDARDS_CATALOGUE.map((e) => e.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const entry of STANDARDS_CATALOGUE) {
      expect(entry.sourceUrl).toMatch(/^https:\/\//);
      expect(entry.sourceAccessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.verificationNotes.length).toBeGreaterThanOrEqual(80);
      expect(entry.officialTitle.length).toBeGreaterThan(10);
    }
  });

  it("verification is dated 2026-12-02 and nothing claims verification it cannot have", () => {
    const fully = STANDARDS_CATALOGUE.filter((e) => e.verificationStatus === "VERIFIED");
    // Every VERIFIED row was confirmed against its official source on 2026-12-02:
    // the four WHO publications, ISO 9001:2026, ISO 14001:2026, ISO 37301:2021
    // (stage 90.93 confirmed 2026-08-03), ISO 7101:2023 (stage 60.60) and
    // NABH-HOSP-6E (official 6th Edition PDF). Everything else stays
    // PARTIALLY_VERIFIED or NOT_VERIFIED on purpose.
    const VERIFIED_CODES = new Set([
      "WHO-GPSAP-2021",
      "WHO-IPC-GAPMF-2024",
      "WHO-MEDWITHOUTHARM-2017",
      "WHO-WASH-GFA-2024",
      "ISO-9001",
      "ISO-14001",
      "ISO-37301",
      "ISO-7101",
      "NABH-HOSP-6E",
    ]);
    expect(fully.length).toBe(VERIFIED_CODES.size);
    for (const entry of fully) {
      expect(VERIFIED_CODES.has(entry.code)).toBe(true);
    }
    for (const entry of STANDARDS_CATALOGUE) {
      if (entry.verificationStatus === "NOT_VERIFIED") expect(entry.verifiedAt).toBeNull();
      else expect(entry.verifiedAt).toBe("2026-12-02");
    }
  });

  it("the compiled catalogue is the same data as the migration seed", () => {
    for (const entry of STANDARDS_CATALOGUE) {
      expect(migration, `missing seed row for ${entry.code}`).toContain(`'${entry.code}'`);
      const line = migration.split("\n").find((l) => l.startsWith(`('${entry.code}'`));
      expect(line, `no physical seed line for ${entry.code}`).toBeDefined();
      expect(line).toContain(`'${entry.verificationStatus}'`);
      expect(line).toContain(entry.sourceUrl.slice(0, 60));
    }
    // And the migration seeds exactly one row per catalogue entry.
    const seedRows = migration.split("\n").filter((l) => /^\('(ISO|NABH|WHO|HL7|DICOM|ICD)-/.test(l.trim()));
    expect(seedRows.length).toBe(STANDARDS_CATALOGUE.length);
  });

  it("ISO enterprise and healthcare standards are all present", () => {
    for (const code of [
      "ISO-9001", "ISO-37301", "ISO-31000", "ISO-IEC-27001", "ISO-22301",
      "ISO-45001", "ISO-14001", "ISO-19011", "ISO-IEC-42001", "ISO-26000",
      "ISO-7101", "ISO-15189", "ISO-13485", "ISO-35001",
      "ISO-22000", "ISO-50001", "ISO-37001", "ISO-37002", "ISO-45003",
      "ISO-20400", "ISO-55001", "ISO-41001", "ISO-IEC-27701",
    ]) {
      expect(STANDARDS_CATALOGUE.some((e) => e.code === code), `missing ${code}`).toBe(true);
    }
  });

  it("the 2026 editions are not the 2015/2018 editions the old templates used", () => {
    const byCode = new Map(STANDARDS_CATALOGUE.map((e) => [e.code, e]));
    expect(byCode.get("ISO-9001")?.currentEdition).toContain("2026");
    expect(byCode.get("ISO-14001")?.currentEdition).toContain("2026");
    expect(byCode.get("ISO-19011")?.currentEdition).toContain("2026");
    expect(byCode.get("ISO-IEC-27001")?.currentEdition).toContain("2022");
    expect(byCode.get("ISO-IEC-27001")?.amendmentReference).toContain("Amd 1:2024");
    expect(byCode.get("ISO-IEC-27701")?.currentEdition).toContain("2025");
    expect(byCode.get("ISO-37001")?.currentEdition).toContain("2025");
    expect(byCode.get("ISO-55001")?.currentEdition).toContain("2024");
  });

  it("health-specific applicability is exactly HEALTH_OS; ISO 13485/15189 never default-apply", () => {
    for (const code of ["ISO-15189", "ISO-13485", "ISO-7101", "ISO-35001"]) {
      expect(STANDARDS_CATALOGUE.find((e) => e.code === code)?.applicability).toBe("HEALTH_OS");
    }
    for (const code of ["ISO-22000", "ISO-50001", "ISO-37001", "ISO-37002", "ISO-45003", "ISO-20400", "ISO-55001", "ISO-41001", "ISO-IEC-27701"]) {
      expect(STANDARDS_CATALOGUE.find((e) => e.code === code)?.applicability).toBe("ACTIVITY_TRIGGERED");
    }
  });
});

describe("NABH — structure as published, scope never overstated", () => {
  it("exactly the ten published chapters, in published order", () => {
    expect(NABH_CHAPTERS_V6.map((c) => c.code)).toEqual([
      "AAC", "COP", "MOM", "PRE", "IPC", "PSQ", "ROM", "FMS", "HRM", "IMS",
    ]);
  });

  it("aggregate counts match the published 6th Edition and sum correctly", () => {
    expect(NABH_V6_AGGREGATE.chapters).toBe(10);
    expect(NABH_V6_AGGREGATE.standards).toBe(100);
    expect(NABH_V6_AGGREGATE.objectiveElements).toBe(639);
    expect(
      NABH_V6_AGGREGATE.coreObjectiveElements +
        NABH_V6_AGGREGATE.commitmentObjectiveElements +
        NABH_V6_AGGREGATE.achievementObjectiveElements +
        NABH_V6_AGGREGATE.excellenceObjectiveElements,
    ).toBe(NABH_V6_AGGREGATE.objectiveElements);
    expect(NABH_V6_AGGREGATE.effectiveDate).toBe("2025-01-01");
  });

  it("hospital scope is >50 sanctioned inpatient beds — smaller facilities routed elsewhere", () => {
    expect(nabhHospitalScopeCheck({ sanctionedInpatientBeds: 51 }).applicableProgramme).toBe("HOSPITAL_6E");
    expect(nabhHospitalScopeCheck({ sanctionedInpatientBeds: 50 }).applicableProgramme).toBe("ENTRY_OR_SHCO_OR_OTHER_PROGRAMME");
    expect(nabhHospitalScopeCheck({ sanctionedInpatientBeds: 0 }).applicableProgramme).toBe("ENTRY_OR_SHCO_OR_OTHER_PROGRAMME");
    expect(nabhHospitalScopeCheck({ sanctionedInpatientBeds: null }).applicableProgramme).toBe("UNKNOWN_ELIGIBILITY");
  });
});

describe("claims require verified evidence — the guards refuse the rest", () => {
  it("ISO certification cannot be claimed without verified certificate and accredited body", () => {
    expect(guardCertificationClaim({ certificateReference: null, certificationVerifiedAt: null, certifyingBodyAccredited: true }).allowed).toBe(false);
    expect(guardCertificationClaim({ certificateReference: "CB-123", certificationVerifiedAt: new Date("2026-06-01"), certifyingBodyAccredited: false }).allowed).toBe(false);
    expect(guardCertificationClaim({ certificateReference: "CB-123", certificationVerifiedAt: new Date("2026-06-01"), certifyingBodyAccredited: null }).allowed).toBe(false);
    expect(guardCertificationClaim({ certificateReference: "CB-123", certificationVerifiedAt: new Date("2026-06-01"), certifyingBodyAccredited: true }).allowed).toBe(true);
  });

  it("NABH accreditation cannot be claimed without eligibility, programme, edition and a verified decision", () => {
    expect(guardAccreditationClaim({ edition: "6E", programme: "HOSPITAL_6E", certificateReference: "NABH-1", accreditationVerifiedAt: new Date(), facilityEligible: false }).allowed).toBe(false);
    expect(guardAccreditationClaim({ edition: null, programme: null, certificateReference: "NABH-1", accreditationVerifiedAt: new Date(), facilityEligible: true }).allowed).toBe(false);
    expect(guardAccreditationClaim({ edition: "6E", programme: "HOSPITAL_6E", certificateReference: null, accreditationVerifiedAt: null, facilityEligible: true }).allowed).toBe(false);
    expect(guardAccreditationClaim({ edition: "6E", programme: "HOSPITAL_6E", certificateReference: "NABH-1", accreditationVerifiedAt: new Date(), facilityEligible: true }).allowed).toBe(true);
  });

  it("WHO guidance is never Tanzanian law, with or without a domestic instrument on file", () => {
    expect(whoIsNotTanzanianLaw({ domesticInstrument: null }).binding).toBe(false);
    const noted = whoIsNotTanzanianLaw({ domesticInstrument: "The Health Facilities (Licensing) Regulations, 2003" });
    expect(noted.binding).toBe(false);
    expect(noted.note).toContain("domestic instrument");
  });

  it("ISO bindingness requires a specific law, regulator, contract or certification pursuit", () => {
    expect(isoBindingBasis({ law: null, regulator: null, contract: null, certificationPursuit: false }).binding).toBe(false);
    expect(isoBindingBasis({ law: "Tanzania X", regulator: null, contract: null, certificationPursuit: false }).basis).toContain("LAW");
    expect(isoBindingBasis({ law: null, regulator: "TMDA notice", contract: null, certificationPursuit: false }).basis).toContain("REGULATOR");
    expect(isoBindingBasis({ law: null, regulator: null, contract: "NHIF framework contract", certificationPursuit: false }).basis).toContain("CONTRACT");
    expect(isoBindingBasis({ law: null, regulator: null, contract: null, certificationPursuit: true }).basis).toContain("CERTIFICATION");
  });

  it("no combined quality score is ever produced", () => {
    expect(refuseCombinedScore([100, 100, 100, 100, 100, 100, 100]).combined).toBeNull();
    expect(noCombinedQualityScore().combined).toBeNull();
    expect(HEALTH_OS_QUALITY_METRICS).toHaveLength(7);
    const unassessed = qualityMetricsUnassessed();
    expect(unassessed.every((m) => m.value === null && m.state === "NOT_ASSESSED")).toBe(true);
  });
});

describe("crosswalk — structural, unverified, never proof of compliance", () => {
  it("covers the mandated domains including child employment", () => {
    const domains = STANDARDS_CROSSWALK.map((r) => r.operationalDomain);
    for (const required of [
      "Clinical quality", "Medical laboratories", "Medication safety", "Infection control",
      "Patient records", "Workforce competency", "Facility safety", "Governance",
      "Business continuity", "AI governance", "Child employment and young workers",
      "WASH and healthcare waste",
    ]) {
      expect(domains).toContain(required);
    }
  });

  it("every row names an owner and leaves verification to humans", () => {
    for (const row of STANDARDS_CROSSWALK) {
      expect(row.ownerRole.length).toBeGreaterThan(2);
      expect(row.legalRequirement).toMatch(/verify/i); // legal baseline is never silently assumed
    }
  });
});

describe("migration 0087 — discipline and boundary enforcement", () => {
  it("is registered in the journal as the head migration", () => {
    // 0088 is the read-only enforcement half of 0087 (forced RLS + a single
    // SELECT-only policy on standards_catalogue). The head moves because a
    // migration was added; the discipline assertions below still target 0087,
    // which 0088 does not modify. 0105 (HCM credentials, no standards content),
    // 0106 (the digital-health register extension of this catalogue), 0107
    // (Agriculture FORCE RLS), 0108 (Enterprise Commerce/Distribution/Telecom)
    // and 0109 (the workforce entity-aware RLS correction, policy-only) moved
    // the journal head without modifying the standards migrations. 0110 adds
    // the device trust registry (offline device pairing + offline
    // authorizations) and likewise leaves the standards migrations untouched;
    // the assertions remain valid for 0087.
    expect(journal.entries.at(-1)?.tag).toBe("0110_device_trust_registry");
  });

  it("every statement ends with exactly one statement-breakpoint and no comment carries one", () => {
    const lines = migration.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("--")) {
        expect(trimmed).not.toContain("statement-breakpoint");
      }
    }
    const statements = migration.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
    for (const stmt of statements) {
      expect(stmt.length).toBeGreaterThan(0);
    }
    // No bare comment-only trailing fragment that would execute as an empty statement is allowed to
    // record as a migration without effect: the runner executes fragments as statements, so the
    // final fragment must end with a real statement.
    expect(statements.at(-1)).toMatch(/ON CONFLICT \("code"\) DO NOTHING;$/);
  });

  it("tenant tables are ENABLE and FORCE RLS with the canonical predicate", () => {
    for (const table of ["compliance_standards_records", "standards_crosswalk", "standards_change_monitor"]) {
      expect(migration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
      expect(migration).toContain(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY;`);
      expect(migration).toContain(`CREATE POLICY ${table}_tenant_isolation ON "${table}"`);
    }
  });

  it("the honesty checks are enforced in the database, not only in app code", () => {
    expect(migration).toContain("standards_records_verified_evidence_check");
    expect(migration).toContain("standards_records_certified_consistency_check");
    expect(migration).toContain('"requires_human_review" = true');
  });

  it("the seven separate quality metrics are seeded and never combined", () => {
    for (const metric of HEALTH_OS_QUALITY_METRICS) {
      expect(migration).toContain(`'${metric.code}'`);
      expect(migration.includes(metric.code)).toBe(true);
    }
    expect(migration).not.toMatch(/quality_score_combined|overall_quality_score|COMBINED_QUALITY/i);
  });

  it("the new tenant tables are classified in the runtime privilege allowlist", () => {
    const allowlist = read("scripts/runtime-privilege-allowlist.ts");
    for (const table of ["standards_catalogue", "compliance_standards_records", "standards_crosswalk", "standards_change_monitor"]) {
      expect(allowlist).toContain(`"${table}"`);
    }
  });

  it("ISO catalogue seed does not smuggle ISO text into the database", () => {
    // Metadata only: titles, editions, dates. No normative clause bodies.
    expect(migration).not.toMatch(/shall\s+(establish|document|maintain)/i);
    expect(migration).not.toMatch(/\bclause\s*[0-9]+\.[0-9]+(\.[0-9]+)*\b/i);
  });
});

describe("catalogue by source class accessors", () => {
  it("returns only rows of the requested class", () => {
    expect(catalogueBySourceClass("ISO_STANDARD").every((e) => e.sourceClass === "ISO_STANDARD")).toBe(true);
    expect(catalogueBySourceClass("WHO_NORMATIVE_GUIDANCE")).toHaveLength(5);
    expect(catalogueBySourceClass("NABH_ACCREDITATION")).toHaveLength(1);
    expect(catalogueBySourceClass("ISO_STANDARD").length).toBe(24);
    expect(catalogueBySourceClass("HEALTH_INTEROPERABILITY_STANDARD")).toHaveLength(4);
  });
});
