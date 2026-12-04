/**
 * BEYU OS — canonical HEALTH_OS production registry facts.
 *
 * These are the exact, deterministic records the application seed and the
 * governed namespace bootstrap must converge to. They are shared by the
 * bootstrap and its independent verifier so the writer can never certify a
 * row against a private, drifting copy of the expected values.
 *
 * A registry row is recognition, not authorization. The Health mount still
 * runs the canonical session, namespace and identity-link gates.
 */
import { fixedId, ID_PREFIX } from "@/lib/ids";
import { CANONICAL_BOOTSTRAP_TENANT } from "@/lib/bootstrap/foundation";

export const HEALTH_OS_REGISTRY = {
  id: fixedId(ID_PREFIX.osRegistry, "HEALTH_OS"),
  code: "HEALTH_OS",
  name: "BEYU Health OS",
  kind: "SECTOR_OS",
  purpose:
    "Healthcare operations: EHR, clinical workflows, pharmacy, laboratory, claims and clinical AI.",
  ownerRole: "SECTOR_OPERATOR",
  authorityScope: "CLINICAL_OPERATIONS",
  dataAuthority: ["PATIENT_RECORD", "ENCOUNTER", "CLINICAL_ORDER"],
  dependencies: ["BEYU_OS", "SHARED_HCM", "FINANCE_OS"],
  apis: ["/api/v1/health/*"],
  events: ["ENCOUNTER_CREATED", "CLAIM_SUBMITTED"],
  complianceFrameworks: ["FHIR", "DICOM", "ICD11", "MTUHA", "DHIS2", "NHIF", "TMDA"],
  classification: "RESTRICTED",
  lifecycle: "ACTIVE",
} as const;

export const CANONICAL_TZ_TENANT = {
  id: fixedId(ID_PREFIX.tenant, "BEYU_TZ"),
  code: "BEYU-TZ",
  name: "BEYU Tanzania Country Tenant",
  type: "COUNTRY",
  parentTenantId: CANONICAL_BOOTSTRAP_TENANT.id,
  countryCode: "TZ",
} as const;

export const CANONICAL_HEALTH_TENANT = {
  id: fixedId(ID_PREFIX.tenant, "BEYU_HEALTH"),
  code: "BEYU-HEALTH",
  name: "BEYU Health OS Tenant",
  type: "SECTOR",
  parentTenantId: CANONICAL_TZ_TENANT.id,
  countryCode: "TZ",
} as const;

export const HEALTH_OS_BASE_DOMAIN = {
  id: fixedId(ID_PREFIX.tenantDomain, "HEALTH_OS_BASE"),
  tenantId: CANONICAL_HEALTH_TENANT.id,
  os: "HEALTH_OS",
  hostname: "health.beyu.co.tz",
  domainType: "OS_BASE",
  status: "ACTIVE",
  verificationState: "DOCUMENTED",
  verificationMethod: "PLATFORM_DEPLOYMENT_CONFIG",
  verificationEvidence:
    "deployment-platform:DNS + Vercel domain configuration (human-controlled; docs/architecture/TENANT_DOMAIN_ARCHITECTURE.md)",
  registeredBy: "SEED/CONSTITUTIONAL_BOOTSTRAP",
  classification: "INTERNAL",
} as const;

/** Health migration source directory relative to the repository root. */
export const HEALTH_MIGRATIONS_DIR = "sectors/health/backend/database/migrations";
