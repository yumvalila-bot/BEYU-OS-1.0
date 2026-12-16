/**
 * BEYU OS constitutional bootstrap.
 * Idempotent: safe to re-run. Creates the canonical enterprise, its
 * constitution, policies, governance bodies and reference/master data.
 *
 * Run:  npx tsx src/db/seed.ts
 */
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { adminDb, adminPool } from "./admin";
import * as s from "./schema";
import { STANDARDS_CATALOGUE } from "@/lib/standards";
import { fixedId, ID_PREFIX } from "@/lib/ids";
import { hashPassword, sha256 } from "@/lib/crypto";
import { encryptSecret, generateRecoveryCodes, generateTotpSecret, hashRecoveryCode } from "@/lib/mfa";
import { PERMISSIONS, ROLES, HIGH_RISK_PERMISSIONS } from "@/lib/constants";
import { GLOBAL_AUTHORITY_ROLES } from "@/lib/authz";
import { runWaterfall } from "@/lib/waterfall";
import {
  TZ_JURISDICTION,
  TZ_DOMAINS,
  TZ_AUTHORITIES,
  TZ_REGIONS,
  TZ_LGAS,
  TZ_SERVICES,
  TZ_LEGAL_BASES,
  toNationalAuthorityRow,
  toRegionRow,
  toLgaRow,
  toLegalBasisRow,
  toServiceRow,
  toCapabilityRows,
} from "./federation-data";

const TODAY = new Date().toISOString().slice(0, 10);
const PRODUCTION_BOOTSTRAP = process.env.NODE_ENV === "production" || process.env.BEYU_ENV === "production";
const BOOTSTRAP_PASSWORD = process.env.BEYU_BOOTSTRAP_PASSWORD;

if (PRODUCTION_BOOTSTRAP && process.env.BEYU_ALLOW_PRODUCTION_SEED !== "I_UNDERSTAND_THIS_IS_A_ONE_TIME_GOVERNED_BOOTSTRAP") {
  throw new Error("Production seed refused: use the governed one-time bootstrap procedure.");
}
if (!BOOTSTRAP_PASSWORD) {
  throw new Error("BEYU_BOOTSTRAP_PASSWORD is required. No default credentials are permitted.");
}
if (BOOTSTRAP_PASSWORD.length < 14) {
  throw new Error("BEYU_BOOTSTRAP_PASSWORD must be at least 14 characters.");
}
const BOOTSTRAP_PASSWORD_VALUE = BOOTSTRAP_PASSWORD;

async function main() {
  /* ---------------- reference data ---------------- */
  // Healthcare standards, ISO, NABH, WHO and (migration 0106) digital health
  // interoperability catalogue. Mirrors drizzle/0087 and drizzle/0106 seeds;
  // the database migrations are authoritative — this re-seeds the 34 rows for
  // environments bootstrapped from an empty schema, idempotently.
  await adminDb
    .insert(s.standardsCatalogue)
    .values(
      STANDARDS_CATALOGUE.map((s_) => ({
        code: s_.code,
        sourceClass: s_.sourceClass,
        issuingOrganisation: s_.issuingOrganisation,
        officialTitle: s_.officialTitle,
        currentEdition: s_.currentEdition,
        amendmentReference: s_.amendmentReference,
        publicationDate: s_.publicationDate,
        transitionDeadline: s_.transitionDeadline,
        catalogueStatus: s_.catalogueStatus,
        certifiable: s_.certifiable,
        applicability: s_.applicability,
        verificationStatus: s_.verificationStatus,
        verifiedAt: s_.verifiedAt,
        verificationNotes: s_.verificationNotes,
        sourceUrl: s_.sourceUrl,
        sourceAccessDate: s_.sourceAccessDate,
      })),
    )
    .onConflictDoNothing();
  await adminDb
    .insert(s.countries)
    .values([
      { code: "TZ", name: "United Republic of Tanzania", region: "East Africa", currencyCode: "TZS", timezone: "Africa/Dar_es_Salaam", locale: "sw-TZ" },
      { code: "KE", name: "Republic of Kenya", region: "East Africa", currencyCode: "KES", timezone: "Africa/Nairobi", locale: "en-KE" },
      { code: "AE", name: "United Arab Emirates", region: "Middle East", currencyCode: "AED", timezone: "Asia/Dubai", locale: "en-AE" },
      { code: "GB", name: "United Kingdom", region: "Europe", currencyCode: "GBP", timezone: "Europe/London", locale: "en-GB" },
      { code: "MU", name: "Republic of Mauritius", region: "Indian Ocean", currencyCode: "MUR", timezone: "Indian/Mauritius", locale: "en-MU" },
    ])
    .onConflictDoNothing();

  const jur = (c: string, code: string, name: string, regulator: string, level = "NATIONAL") => ({
    id: fixedId(ID_PREFIX.jurisdiction, code),
    countryCode: c,
    level,
    code,
    name,
    regulator,
    legalSystem: c === "GB" ? "COMMON_LAW" : "MIXED",
    effectiveFrom: "2000-01-01",
  });
  await adminDb
    .insert(s.jurisdictions)
    .values([
      jur("TZ", "TZ-NAT", "Tanzania (Mainland)", "Tanzania Revenue Authority"),
      jur("KE", "KE-NAT", "Kenya", "Kenya Revenue Authority"),
      jur("AE", "AE-DIFC", "Dubai International Financial Centre", "DFSA", "REGULATOR"),
      jur("GB", "GB-NAT", "United Kingdom", "HMRC"),
      jur("MU", "MU-NAT", "Mauritius", "Financial Services Commission"),
    ])
    .onConflictDoNothing();

  /* ---------------- tenants ---------------- */
  const T = {
    group: fixedId(ID_PREFIX.tenant, "BEYU_GROUP"),
    tz: fixedId(ID_PREFIX.tenant, "BEYU_TZ"),
    health: fixedId(ID_PREFIX.tenant, "BEYU_HEALTH"),
    finance: fixedId(ID_PREFIX.tenant, "BEYU_FINTECH"),
    agri: fixedId(ID_PREFIX.tenant, "BEYU_AGRI"),
    foundation: fixedId(ID_PREFIX.tenant, "BEYU_FOUNDATION"),
    ujenzi: fixedId(ID_PREFIX.tenant, "BEYU_UJENZI"),
  };
  await adminDb
    .insert(s.tenants)
    .values([
      { id: T.group, code: "BEYU-GROUP", name: "BEYU Group (Enterprise)", type: "ENTERPRISE", parentTenantId: null, isolationTier: "DEDICATED", classification: "RESTRICTED" },
      { id: T.tz, code: "BEYU-TZ", name: "BEYU Tanzania Country Tenant", type: "COUNTRY", parentTenantId: T.group, countryCode: "TZ" },
      { id: T.health, code: "BEYU-HEALTH", name: "BEYU Health OS Tenant", type: "SECTOR", parentTenantId: T.tz, countryCode: "TZ" },
      { id: T.finance, code: "BEYU-FINTECH", name: "BEYU FinTech OS Tenant", type: "SECTOR", parentTenantId: T.tz, countryCode: "TZ" },
      { id: T.agri, code: "BEYU-AGRI", name: "BEYU Agriculture OS Tenant", type: "SECTOR", parentTenantId: T.tz, countryCode: "TZ" },
      // Separate nonprofit sister organization: a root legal-entity tenant,
      // never a subsidiary tenant and never a Sector OS.
      { id: T.foundation, code: "BEYU-FOUNDATION", name: "BEYU Foundation", type: "LEGAL_ENTITY", parentTenantId: null, countryCode: "TZ", classification: "CONFIDENTIAL" },
      { id: T.ujenzi, code: "BEYU-UJENZI", name: "BEYU Ujenzi OS Tenant", type: "SECTOR", parentTenantId: T.tz, countryCode: "TZ" },
    ])
    .onConflictDoNothing();

  /* ---------------- governed tenant domains ---------------- */
  /*
   * The ONE OS base domain that exists today: the Health OS base
   * `health.beyu.co.tz`, owned by the canonical Health OS tenant
   * (BEYU-HEALTH). It defines the tenant-subdomain NAMESPACE
   * (<tenant-slug>.health.beyu.co.tz) and carries NO tenant context itself.
   * The namespace STRING is current deployment/configuration state —
   * replaceable through future governed configuration, never a permanent
   * architectural identity and never an authorization input.
   *
   * Status ACTIVE means the application RECOGNISES the namespace.
   * verification_state DOCUMENTED + method PLATFORM_DEPLOYMENT_CONFIG records
   * honestly that the base is DNS/deployment-platform configuration performed by
   * a human operator — it is NOT a runtime-verified DNS fact. Creating the DNS
   * record, the wildcard certificate and the Vercel domain mapping is a
   * human-controlled platform step (docs/architecture/TENANT_DOMAIN_ARCHITECTURE.md).
   *
   * Identical id to migration 0063's guarded bootstrap insert, so a fresh
   * install and an existing database converge on one row.
   *
   * The table is checked first because the constitutional bootstrap is also used
   * against PREDECESSOR schemas (the migration-upgrade harness seeds a database
   * that only carries the migrations under test). A schema that predates 0063
   * simply has no tenant-domain registry to bootstrap — the seed must stay
   * idempotent and schema-resilient, exactly like every other step.
   */
  const tenantDomainsTable = await adminDb.execute<{ name: string | null }>(
    sql`select to_regclass('public.tenant_domains')::text as name`,
  );
  if (tenantDomainsTable.rows[0]?.name) {
    await adminDb
      .insert(s.tenantDomains)
      .values([
        {
        id: fixedId(ID_PREFIX.tenantDomain, "HEALTH_OS_BASE"),
        tenantId: T.health,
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
        },
        {
          /*
           * The Family Office SHARED CAPABILITY base. Family Office is implemented
           * ONCE inside BEYU OS and is never an operating system: the canonical
           * registry entry `SHARED_FAMILY_OFFICE` carries
           * `kind = SHARED_CAPABILITY` ("never a separate OS"), no
           * operating-system code exists for it, and no Sector OS route is added.
           * This row only
           * names the capability's governed NAMESPACE
           * (`<tenant>.familyoffice.beyu.co.tz`); it carries no tenant context and
           * grants nothing.
           *
           * The owner tenant is the enterprise tenant because the capability's
           * canonical authorityScope is ENTERPRISE_WIDE — the row records namespace
           * ownership, not a tenant binding, and the capability's data remains
           * governed by its own family:* permissions, tenant scope and RLS.
           *
           * Same honesty rule as the OS base: ACTIVE means the application
           * recognises the namespace; DOCUMENTED + PLATFORM_DEPLOYMENT_CONFIG means
           * the base is DNS/deployment-platform configuration performed by a human
           * operator, NOT a runtime-verified DNS fact.
           */
          id: fixedId(ID_PREFIX.tenantDomain, "FAMILY_OFFICE_CAPABILITY_BASE"),
          tenantId: T.group,
          os: "SHARED_FAMILY_OFFICE",
          hostname: "familyoffice.beyu.co.tz",
          domainType: "CAPABILITY_BASE" as const,
          status: "ACTIVE" as const,
          verificationState: "DOCUMENTED" as const,
          verificationMethod: "PLATFORM_DEPLOYMENT_CONFIG",
          verificationEvidence:
            "deployment-platform:DNS + Vercel domain configuration (human-controlled; docs/architecture/TENANT_DOMAIN_ARCHITECTURE.md)",
          registeredBy: "SEED/CONSTITUTIONAL_BOOTSTRAP",
          classification: "INTERNAL",
        },
      ])
      .onConflictDoNothing();
  }

  /* ---------------- corporate structure ---------------- */
  const E = {
    trust: fixedId(ID_PREFIX.legalEntity, "BEYU_FAMILY_TRUST"),
    holdings: fixedId(ID_PREFIX.legalEntity, "BEYU_HOLDINGS"),
    tzHold: fixedId(ID_PREFIX.legalEntity, "BEYU_TZ_HOLDING"),
    health: fixedId(ID_PREFIX.legalEntity, "BEYU_HEALTH_LTD"),
    fintech: fixedId(ID_PREFIX.legalEntity, "BEYU_FINTECH_LTD"),
    agri: fixedId(ID_PREFIX.legalEntity, "BEYU_AGRI_LTD"),
    mining: fixedId(ID_PREFIX.legalEntity, "BEYU_MINING_LTD"),
    foundation: fixedId(ID_PREFIX.legalEntity, "BEYU_FOUNDATION_ORG"),
    ujenzi: fixedId(ID_PREFIX.legalEntity, "BEYU_UJENZI_LTD"),
  };
  await adminDb
    .insert(s.legalEntities)
    .values([
      { id: E.trust, tenantId: T.group, code: "BEYU-FT", legalName: "BEYU Family Trust", entityType: "TRUST", countryCode: "MU", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "MU-NAT"), registrationNumber: "MU-TR-100241", incorporationDate: "2014-03-11", functionalCurrency: "USD", effectiveFrom: "2014-03-11", classification: "HIGHLY_RESTRICTED" },
      { id: E.holdings, tenantId: T.group, code: "BEYU-HLD", legalName: "BEYU Holdings Ltd", entityType: "HOLDING", parentEntityId: E.trust, countryCode: "AE", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "AE-DIFC"), registrationNumber: "DIFC-4471", incorporationDate: "2015-06-02", functionalCurrency: "USD", effectiveFrom: "2015-06-02", classification: "RESTRICTED" },
      { id: E.tzHold, tenantId: T.tz, code: "BEYU-TZH", legalName: "BEYU Tanzania Holding Company Ltd", entityType: "COUNTRY_HOLDING", parentEntityId: E.holdings, countryCode: "TZ", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "TZ-NAT"), registrationNumber: "TZ-138002211", taxIdentifier: "TIN-114-882-991", incorporationDate: "2016-01-20", functionalCurrency: "TZS", effectiveFrom: "2016-01-20" },
      { id: E.health, tenantId: T.health, code: "BEYU-HEA", legalName: "BEYU Health Ltd", entityType: "OPERATING_COMPANY", parentEntityId: E.tzHold, countryCode: "TZ", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "TZ-NAT"), registrationNumber: "TZ-142117744", taxIdentifier: "TIN-121-441-002", incorporationDate: "2017-04-05", functionalCurrency: "TZS", sectorCode: "HEALTH", effectiveFrom: "2017-04-05" },
      { id: E.fintech, tenantId: T.finance, code: "BEYU-FIN", legalName: "BEYU FinTech Ltd", entityType: "OPERATING_COMPANY", parentEntityId: E.tzHold, countryCode: "TZ", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "TZ-NAT"), registrationNumber: "TZ-155390021", incorporationDate: "2019-09-16", functionalCurrency: "TZS", sectorCode: "FINANCE", effectiveFrom: "2019-09-16" },
      { id: E.agri, tenantId: T.agri, code: "BEYU-AGR", legalName: "BEYU Agriculture Ltd", entityType: "OPERATING_COMPANY", parentEntityId: E.tzHold, countryCode: "TZ", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "TZ-NAT"), registrationNumber: "TZ-161220884", incorporationDate: "2020-02-11", functionalCurrency: "TZS", sectorCode: "AGRICULTURE", effectiveFrom: "2020-02-11" },
      { id: E.ujenzi, tenantId: T.ujenzi, code: "BEYU-UJZ", legalName: "BEYU Construction Ltd", entityType: "OPERATING_COMPANY", parentEntityId: E.tzHold, countryCode: "TZ", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "TZ-NAT"), registrationNumber: "TZ-172335501", incorporationDate: "2022-03-14", functionalCurrency: "TZS", sectorCode: "CONSTRUCTION", effectiveFrom: "2022-03-14" },
      { id: E.mining, tenantId: T.tz, code: "BEYU-MIN", legalName: "BEYU Mining Ltd", entityType: "SUBSIDIARY", parentEntityId: E.tzHold, countryCode: "TZ", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "TZ-NAT"), registrationNumber: "TZ-170998112", incorporationDate: "2021-07-30", functionalCurrency: "TZS", sectorCode: "MINING", effectiveFrom: "2021-07-30" },
      { id: E.foundation, tenantId: T.foundation, code: "BEYU-FDN", legalName: "BEYU Foundation", entityType: "FOUNDATION", countryCode: "TZ", jurisdictionId: fixedId(ID_PREFIX.jurisdiction, "TZ-NAT"), registrationNumber: "TZ-NGO-00891", incorporationDate: "2018-05-22", functionalCurrency: "TZS", effectiveFrom: "2018-05-22" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.ownershipRecords)
    .values([
      { id: fixedId(ID_PREFIX.ownership, "TRUST_HOLDINGS"), tenantId: T.group, ownedEntityId: E.holdings, ownerEntityId: E.trust, ownershipType: "DIRECT", economicPct: "100", votingPct: "100", effectiveFrom: "2015-06-02", provenance: "Share register + trust deed schedule 2", recordedBy: "SEED/CONSTITUTIONAL_BOOTSTRAP" },
      { id: fixedId(ID_PREFIX.ownership, "HOLDINGS_TZH"), tenantId: T.group, ownedEntityId: E.tzHold, ownerEntityId: E.holdings, ownershipType: "DIRECT", economicPct: "96", votingPct: "100", effectiveFrom: "2016-01-20", provenance: "BRELA filing 2016/0221", recordedBy: "SEED/CONSTITUTIONAL_BOOTSTRAP" },
      { id: fixedId(ID_PREFIX.ownership, "TZH_HEALTH"), tenantId: T.tz, ownedEntityId: E.health, ownerEntityId: E.tzHold, ownershipType: "DIRECT", economicPct: "85", votingPct: "85", effectiveFrom: "2017-04-05", provenance: "Share certificate H-001", recordedBy: "SEED/CONSTITUTIONAL_BOOTSTRAP" },
      { id: fixedId(ID_PREFIX.ownership, "TZH_FIN"), tenantId: T.tz, ownedEntityId: E.fintech, ownerEntityId: E.tzHold, ownershipType: "DIRECT", economicPct: "100", votingPct: "100", effectiveFrom: "2019-09-16", provenance: "Share certificate F-001", recordedBy: "SEED/CONSTITUTIONAL_BOOTSTRAP" },
      { id: fixedId(ID_PREFIX.ownership, "TZH_AGRI"), tenantId: T.tz, ownedEntityId: E.agri, ownerEntityId: E.tzHold, ownershipType: "DIRECT", economicPct: "70", votingPct: "70", effectiveFrom: "2020-02-11", provenance: "JV agreement clause 4.2", recordedBy: "SEED/CONSTITUTIONAL_BOOTSTRAP" },
      { id: fixedId(ID_PREFIX.ownership, "TZH_MIN"), tenantId: T.tz, ownedEntityId: E.mining, ownerEntityId: E.tzHold, ownershipType: "DIRECT", economicPct: "60", votingPct: "60", effectiveFrom: "2021-07-30", provenance: "Mining JV deed", recordedBy: "SEED/CONSTITUTIONAL_BOOTSTRAP" },
      { id: fixedId(ID_PREFIX.ownership, "TRUST_HEALTH_BEN"), tenantId: T.group, ownedEntityId: E.health, ownerEntityId: E.trust, ownershipType: "BENEFICIAL", economicPct: "81.6", votingPct: "0", effectiveFrom: "2017-04-05", provenance: "Look-through calculation 100% × 96% × 85%", recordedBy: "SEED/CONSTITUTIONAL_BOOTSTRAP" },
    ])
    .onConflictDoNothing();

  /* ---------------- identity: permissions, roles ---------------- */
  await adminDb
    .insert(s.permissions)
    .values(
      Object.entries(PERMISSIONS).map(([code, description]) => ({
        code,
        domain: code.split(":")[0],
        action: code.split(":")[1],
        description,
        highRisk: HIGH_RISK_PERMISSIONS.includes(code as never),
        requiresMfa: HIGH_RISK_PERMISSIONS.includes(code as never),
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.roles)
    .values(
      Object.entries(ROLES).map(([code, r]) => ({
        id: fixedId(ID_PREFIX.role, code),
        code,
        name: r.name,
        description: r.description,
        scopeLevel: r.scope,
        privileged: r.privileged,
        separationGroup: code === "AUDITOR" ? "ASSURANCE" : "OPERATIONS",
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.rolePermissions)
    .values(
      Object.entries(ROLES).flatMap(([code, r]) =>
        r.permissions.map((p) => ({
          id: fixedId(ID_PREFIX.rolePermission, `${code}_${p}`),
          roleId: fixedId(ID_PREFIX.role, code),
          permissionCode: p,
        })),
      ),
    )
    .onConflictDoNothing();

  /* ---------------- parties & users ---------------- */
  type Person = { key: string; name: string; given: string; family: string; email: string; role: string; tenant: string };
  const people: Person[] = [
    { key: "AMANI_BEYU", name: "Amani Beyu", given: "Amani", family: "Beyu", email: "ceo@beyu.os", role: "GROUP_CEO", tenant: T.group },
    { key: "NEEMA_BEYU", name: "Neema Beyu", given: "Neema", family: "Beyu", email: "family@beyu.os", role: "FAMILY_OFFICE_PRINCIPAL", tenant: T.group },
    { key: "DAUDI_MOSHI", name: "Daudi Moshi", given: "Daudi", family: "Moshi", email: "cfo@beyu.os", role: "GROUP_CFO", tenant: T.group },
    { key: "GRACE_KILELE", name: "Grace Kilele", given: "Grace", family: "Kilele", email: "governance@beyu.os", role: "CHIEF_GOVERNANCE_OFFICER", tenant: T.group },
    { key: "JOHN_MREMA", name: "John Mrema", given: "John", family: "Mrema", email: "risk@beyu.os", role: "CHIEF_RISK_COMPLIANCE", tenant: T.group },
    { key: "ASHA_NDULU", name: "Asha Ndulu", given: "Asha", family: "Ndulu", email: "hcm@beyu.os", role: "HCM_DIRECTOR", tenant: T.group },
    { key: "PETER_OKELLO", name: "Peter Okello", given: "Peter", family: "Okello", email: "auditor@beyu.os", role: "AUDITOR", tenant: T.group },
    { key: "SARA_LEMA", name: "Sara Lema", given: "Sara", family: "Lema", email: "health.ops@beyu.os", role: "SECTOR_OPERATOR", tenant: T.health },
    { key: "JOSEPH_MWALIMU", name: "Joseph Mwalimu", given: "Joseph", family: "Mwalimu", email: "agri.ops@beyu.os", role: "SECTOR_OPERATOR", tenant: T.agri },
    { key: "PLATFORM_ADMIN", name: "Platform Administrator", given: "Platform", family: "Admin", email: "admin@beyu.os", role: "PLATFORM_ADMIN", tenant: T.group },
    { key: "FATMA_JUMA", name: "Fatma Juma", given: "Fatma", family: "Juma", email: "foundation.director@beyu.os", role: "FOUNDATION_DIRECTOR", tenant: T.foundation },
    { key: "YUSUF_MAKAME", name: "Yusuf Makame", given: "Yusuf", family: "Makame", email: "foundation.ops@beyu.os", role: "FOUNDATION_OFFICER", tenant: T.foundation },
    { key: "JOSEPHINE_KIMARO", name: "Josephine Kimaro", given: "Josephine", family: "Kimaro", email: "ujenzi.ops@beyu.os", role: "SECTOR_OPERATOR", tenant: T.ujenzi },
  ];

  const pwHash = hashPassword(BOOTSTRAP_PASSWORD_VALUE);
  await adminDb
    .insert(s.parties)
    .values(
      people.map((p) => ({
        id: fixedId(ID_PREFIX.party, p.key),
        type: "PERSON" as const,
        displayName: p.name,
        givenName: p.given,
        familyName: p.family,
        email: p.email,
        countryCode: "TZ",
        nationality: "TZ",
        /*
         * Identity verification is NOT claimed. These people are fictional; no
         * identity document exists for any of them and nothing was checked
         * against NIDA or any other registry. The row previously asserted
         * `kycStatus: VERIFIED` with `kycMethod: NIDA_DOCUMENT_VERIFICATION`,
         * which the repository's own federation registry contradicts outright:
         * the seeded NIDA entry records integrationStatus CONTRACT_PENDING,
         * interfaceKind NONE_PUBLISHED and authModel UNVERIFIED. A claim that
         * could not have been performed is removed rather than softened.
         */
        kycStatus: "UNVERIFIED" as const,
        classification: "CONFIDENTIAL" as const,
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.parties)
    .values([
      { id: fixedId(ID_PREFIX.party, "NOELIA_AI"), type: "AI_AGENT", displayName: "Noelia AI", classification: "INTERNAL", kycStatus: "DOCUMENTED" },
      { id: fixedId(ID_PREFIX.party, "HIVE_RUNTIME"), type: "SERVICE_ACCOUNT", displayName: "HIVE AI Runtime", classification: "INTERNAL" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.users)
    .values(
      people.map((p) => {
        const totpSecret = generateTotpSecret();
        const recoveryCodes = generateRecoveryCodes();
        return {
          id: fixedId(ID_PREFIX.user, p.key),
          partyId: fixedId(ID_PREFIX.party, p.key),
          email: p.email,
          passwordHash: pwHash,
          passwordMustChange: true,
          mfaEnrolled: true,
          mfaMethod: "TOTP",
          mfaSecretEncrypted: encryptSecret(totpSecret),
          mfaRecoveryCodesHash: recoveryCodes.map(hashRecoveryCode),
          primaryTenantId: p.tenant,
        };
      }),
    )
    .onConflictDoNothing();

  const roleAssignmentRows = people.map((p) => ({
    id: fixedId(ID_PREFIX.roleAssignment, `${p.key}_${p.role}`),
    userId: fixedId(ID_PREFIX.user, p.key),
    roleId: fixedId(ID_PREFIX.role, p.role),
    tenantId: p.tenant,
    globalScope: p.tenant === T.group && GLOBAL_AUTHORITY_ROLES.has(p.role),
    effectiveFrom: "2024-01-01",
    grantedBy: "BOARD_RESOLUTION/BEYU-BRD-2024-001",
    justification: "Constitutional appointment recorded at bootstrap.",
  }));
  const roleAssignmentGlobalScopeColumn = await adminDb.execute<{ present: boolean }>(sql`
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'role_assignments'
        and column_name = 'global_scope'
    ) as present
  `);
  for (const assignment of roleAssignmentRows) {
    if (roleAssignmentGlobalScopeColumn.rows[0]?.present) {
      await adminDb.execute(sql`
        insert into role_assignments
          (id, user_id, role_id, tenant_id, global_scope, effective_from, granted_by, justification)
        values
          (${assignment.id}, ${assignment.userId}, ${assignment.roleId}, ${assignment.tenantId},
           ${assignment.globalScope}, ${assignment.effectiveFrom}, ${assignment.grantedBy}, ${assignment.justification})
        on conflict (id) do update set global_scope = excluded.global_scope
      `);
    } else {
      // Historical upgrade harnesses seed predecessor schemas before migration
      // 0075 introduced global_scope. Keep that bootstrap viable without
      // pretending the pre-0075 schema carried the new authority fact.
      await adminDb.execute(sql`
        insert into role_assignments
          (id, user_id, role_id, tenant_id, effective_from, granted_by, justification)
        values
          (${assignment.id}, ${assignment.userId}, ${assignment.roleId}, ${assignment.tenantId},
           ${assignment.effectiveFrom}, ${assignment.grantedBy}, ${assignment.justification})
        on conflict (id) do nothing
      `);
    }
  }

  // Idempotent remediation: unconditionally restore the canonical credential
  // state for the seed identities on every run. Beyond the original Kernel
  // Gate 1 MFA hardening backfill, this makes `npm run seed` a reliable
  // known-good reset — repairing any identity a test may have mutated (e.g. the
  // administrator-enrollment suite deliberately corrupts admin@beyu.os to an
  // "enrollable-only" state) so the shared demo/test logins always work again.
  for (const p of people) {
    const totpSecret = generateTotpSecret();
    const recoveryCodes = generateRecoveryCodes();
    await adminDb
      .update(s.users)
      .set({
        passwordHash: hashPassword(BOOTSTRAP_PASSWORD_VALUE),
        passwordAlgo: "scrypt",
        passwordMustChange: true,
        mfaEnrolled: true,
        mfaMethod: "TOTP",
        mfaSecretEncrypted: encryptSecret(totpSecret),
        mfaRecoveryCodesHash: recoveryCodes.map(hashRecoveryCode),
        mfaLastAcceptedStep: null,
        mfaFailedAttempts: 0,
        mfaLockedUntil: null,
        failedAttempts: 0,
        lockedUntil: null,
        status: "ACTIVE",
      })
      .where(eq(s.users.id, fixedId(ID_PREFIX.user, p.key)));
  }

  /* ---------------- secure first-administrator bootstrap ---------------- */
  //
  // The canonical PLATFORM_ADMIN identity + party + governed role grant above
  // are the AUTHORIZATION half of the initial administrator. Their
  // AUTHENTICATION (the owner's own password + own TOTP) is established through
  // the one-time enrollment ceremony, NOT here. We only prepare the durable
  // control record and point it at the canonical PLATFORM_ADMIN user.
  //
  // In dev/test the demo identities keep a usable shared-password login so the
  // regression suite can authenticate; the state is left AVAILABLE (not sealed)
  // so the enrollment flow itself is exercisable. In production the platform
  // admin is provisioned enrollable-only (see scripts/prepare-admin-bootstrap.ts):
  // no usable password/MFA is set until the owner completes enrollment.
  await adminDb
    .insert(s.adminBootstrapState)
    .values({
      id: "SINGLETON",
      status: "AVAILABLE",
      adminUserId: fixedId(ID_PREFIX.user, "PLATFORM_ADMIN"),
    })
    .onConflictDoNothing();

  /* ---------------- constitution ---------------- */
  const articles = [
    { no: 1, title: "Supremacy of the Constitution", domain: "GOVERNANCE", body: "This Constitution is the highest authority in the BEYU ecosystem. BEYU OS is the enterprise control plane. No module, Sector OS, integration or AI agent may exceed the authority granted to it here.", authority: "BEYU Family Trust as settlor authority, exercised through the Group Board." },
    { no: 2, title: "Single Source of Truth", domain: "DATA", body: "Each enterprise capability has exactly one authoritative source of truth recorded in the Source-of-Truth Registry. A Sector OS may extend but may never create a competing master for identity, workforce, organisation, ownership, governance, policy, audit or financial consequence.", authority: "Chief Systems Architect under Group Board delegation." },
    { no: 3, title: "Identity and Least Privilege", domain: "SECURITY", body: "Every human, legal entity, service, AI agent and device holds an immutable BEYU identity. Access is zero-trust, least-privilege and evaluated per request through RBAC, ABAC and policy. Emergency access is time-limited, logged and post-reviewed.", authority: "Security Architect; Chief Governance Officer for exceptions." },
    { no: 4, title: "Governance of Material Decisions", domain: "GOVERNANCE", body: "Every material decision must be traceable to who, what, when, why, under which authority, on which data, under which policy, with which approvals and with which consequences. Reserved matters require the competent governance body.", authority: "Group Board and Family Council within their charters." },
    { no: 5, title: "Financial Authority and Integrity", domain: "FINANCE", body: "Finance OS is authoritative for financial consequences. Financial history is immutable; corrections are made by controlled reversal or adjustment. Waterfall distributions execute only under an approved configuration.", authority: "Group CFO under board delegated authority." },
    { no: 6, title: "AI Authority and Human Accountability", domain: "AI", body: "Noelia is the single AI identity, executing on the HIVE runtime. AI may analyse, summarise, detect, predict and automate authorised low-risk workflows. AI may never bypass authorisation, fabricate authority, or take material decisions affecting legal rights, ownership, beneficiary entitlement, employment, healthcare, regulatory declarations or major capital.", authority: "AI Architect; Chief Governance Officer for AI risk acceptance." },
    { no: 7, title: "Jurisdictional Compliance", domain: "COMPLIANCE", body: "Rules are jurisdiction-aware. No national rule is generalised globally. Tanzanian tax, labour and health rules apply only to Tanzanian jurisdiction scope unless separately enacted.", authority: "Compliance Architect and country counsel." },
    { no: 8, title: "Auditability and Non-Repudiation", domain: "AUDIT", body: "All material actions are recorded in an append-only, hash-chained audit ledger. No component may alter or delete audit history. Enterprise events are immutable, versioned and authorised.", authority: "Internal Audit reporting to the Risk & Audit Committee." },
    { no: 9, title: "Tenant Isolation", domain: "SECURITY", body: "Every request resolves identity, tenant, entity, role, permission and data scope. Cross-tenant access requires explicit, recorded authorisation.", authority: "Security Architect." },
    { no: 10, title: "Emergency Powers and Continuity", domain: "CONTINUITY", body: "Emergency powers are time-bound, role-restricted, logged, notified and subject to post-event review. They may never permanently suspend constitutional controls. Continuity and disaster recovery objectives are mandatory and tested.", authority: "Group Board; Crisis Management Committee during activation." },
    { no: 11, title: "Change Control", domain: "ARCHITECTURE", body: "Canonical architecture changes require a proposal, impact, security and compliance analysis, migration and rollback plan, test plan, approval and an Architecture Decision Record.", authority: "Architecture Review Board." },
    { no: 12, title: "Lawful and Ethical Operation", domain: "ETHICS", body: "BEYU OS must not be used to conceal fraud, unlawfully hide beneficial ownership, manipulate records, circumvent sanctions, launder money, evade taxes illegally, fabricate compliance or abuse personal data.", authority: "Group Board; mandatory escalation to Chief Governance Officer." },
  ];
  await adminDb
    .insert(s.constitutionArticles)
    .values(
      articles.map((a) => ({
        id: fixedId(ID_PREFIX.article, `ART_${a.no}`),
        articleNo: a.no,
        title: a.title,
        domain: a.domain,
        body: a.body,
        authorityStatement: a.authority,
        effectiveFrom: "2024-01-01",
        amendmentProcedure: "Two-thirds majority of the Group Board plus Family Council consent; recorded as a resolution and an ADR.",
      })),
    )
    .onConflictDoNothing();

  /* ---------------- policies ---------------- */
  await adminDb
    .insert(s.policies)
    .values([
      {
        id: fixedId(ID_PREFIX.policy, "POL_CONST_AI"),
        code: "CONST-AI-001",
        title: "AI Authority Boundary",
        level: "CONSTITUTION",
        constitutionArticleId: fixedId(ID_PREFIX.article, "ART_6"),
        domain: "AI",
        effectiveFrom: "2024-01-01",
        ownerRole: "CHIEF_GOVERNANCE_OFFICER",
        body: "Noelia may never execute material decisions. AI-initiated changes to ownership, beneficiary entitlement, financial postings or policy are denied.",
        rules: [
          { id: "r1", effect: "DENY", action: "organization:ownership.manage", when: { aiInitiated: true }, message: "AI may not alter ownership records (Constitution Art. 6)." },
          { id: "r2", effect: "DENY", action: "family:beneficiary.manage", when: { aiInitiated: true }, message: "AI may not alter beneficiary entitlements (Constitution Art. 6)." },
          { id: "r3", effect: "DENY", action: "finance:ledger.post", when: { aiInitiated: true }, message: "AI may not post financial entries (Constitution Art. 5 & 6)." },
          { id: "r4", effect: "REQUIRE_HUMAN_REVIEW", action: "ai:noelia.query", when: { aiInitiated: true, classificationAtOrAbove: "HIGHLY_RESTRICTED" }, approverRole: "CHIEF_GOVERNANCE_OFFICER", message: "AI output over highly restricted data requires human review." },
        ],
        classification: "INTERNAL",
      },
      {
        id: fixedId(ID_PREFIX.policy, "POL_ENT_CAPITAL"),
        code: "ENT-FIN-002",
        title: "Capital Approval Authority",
        level: "ENTERPRISE",
        constitutionArticleId: fixedId(ID_PREFIX.article, "ART_5"),
        domain: "FINANCE",
        effectiveFrom: "2024-01-01",
        ownerRole: "GROUP_CFO",
        body: "Capital commitments above USD 250,000 require Investment Committee approval; above USD 1,000,000 require Group Board approval as a reserved matter.",
        rules: [
          { id: "r1", effect: "REQUIRE_APPROVAL", action: "finance:capital.manage", when: { amountAtOrAbove: 250000 }, approverRole: "INVESTMENT_COMMITTEE", message: "Investment Committee approval required above USD 250,000." },
          { id: "r2", effect: "REQUIRE_APPROVAL", action: "finance:capital.manage", when: { amountAtOrAbove: 1000000 }, approverRole: "GROUP_BOARD", message: "Group Board reserved matter above USD 1,000,000." },
        ],
      },
      {
        id: fixedId(ID_PREFIX.policy, "POL_ENT_WATERFALL"),
        code: "ENT-FIN-003",
        title: "Waterfall Commitment Control",
        level: "DOMAIN",
        domain: "FINANCE",
        effectiveFrom: "2024-01-01",
        ownerRole: "GROUP_CFO",
        body: "A waterfall run may only be committed against an ACTIVE configuration approved by resolution. Simulations are unrestricted for authorised finance roles.",
        rules: [
          { id: "r1", effect: "REQUIRE_APPROVAL", action: "finance:waterfall.commit", approverRole: "GROUP_BOARD", message: "Committing a distribution requires an approved board resolution." },
        ],
      },
      {
        id: fixedId(ID_PREFIX.policy, "POL_TAX_GOV"),
        code: "DOM-TAX-001",
        title: "Tax Governance Policy (Tanzania)",
        level: "SECTOR",
        domain: "TAX",
        jurisdictionCode: "TZ",
        effectiveFrom: "2024-01-01",
        ownerRole: "GROUP_CFO",
        body: "All Tanzanian tax positions must have a statutory basis, contemporaneous documentation and a filed position paper. Aggressive or uncertain positions require Tax Governance Committee approval and disclosure.",
        rules: [
          { id: "r1", effect: "REQUIRE_HUMAN_REVIEW", action: "finance:tax.assess", approverRole: "TAX_GOVERNANCE_COMMITTEE", message: "Every tax eligibility assessment requires qualified human review before reliance." },
        ],
      },
      {
        id: fixedId(ID_PREFIX.policy, "POL_PRIVACY"),
        code: "ENT-SEC-004",
        title: "Data Protection & Family Privacy",
        level: "ENTERPRISE",
        domain: "PRIVACY",
        effectiveFrom: "2024-01-01",
        ownerRole: "CHIEF_GOVERNANCE_OFFICER",
        body: "Family and beneficiary data is HIGHLY_RESTRICTED. Access requires explicit grant, purpose limitation and is fully audited. Personal data processing requires a recorded lawful basis.",
        rules: [
          { id: "r1", effect: "REQUIRE_APPROVAL", action: "family:member.manage", approverRole: "FAMILY_COUNCIL", message: "Lineage changes require Family Council authorisation." },
        ],
      },
    ])
    .onConflictDoNothing();

  /* ---------------- governance bodies ---------------- */
  const B = {
    board: fixedId(ID_PREFIX.body, "GROUP_BOARD"),
    audit: fixedId(ID_PREFIX.body, "RISK_AUDIT_COMMITTEE"),
    invest: fixedId(ID_PREFIX.body, "INVESTMENT_COMMITTEE"),
    family: fixedId(ID_PREFIX.body, "FAMILY_COUNCIL"),
    trustees: fixedId(ID_PREFIX.body, "TRUSTEE_BOARD"),
    tax: fixedId(ID_PREFIX.body, "TAX_GOVERNANCE_COMMITTEE"),
  };
  await adminDb
    .insert(s.governanceBodies)
    .values([
      { id: B.board, tenantId: T.group, code: "GROUP_BOARD", name: "BEYU Group Board", bodyType: "BOARD", legalEntityId: E.holdings, quorumMinimum: 4, majorityRule: "SIMPLE", reservedMatters: ["CAPITAL>1M", "OWNERSHIP_CHANGE", "NEW_SECTOR_OS", "POLICY_CONSTITUTION", "DISTRIBUTIONS"] },
      { id: B.audit, tenantId: T.group, code: "RISK_AUDIT_COMMITTEE", name: "Risk & Audit Committee", bodyType: "COMMITTEE", legalEntityId: E.holdings, quorumMinimum: 3, majorityRule: "SIMPLE", reservedMatters: ["RISK_ACCEPTANCE", "AUDIT_FINDING_CLOSURE"] },
      { id: B.invest, tenantId: T.group, code: "INVESTMENT_COMMITTEE", name: "Investment Committee", bodyType: "COMMITTEE", legalEntityId: E.holdings, quorumMinimum: 3, majorityRule: "SIMPLE", reservedMatters: ["CAPITAL>250K"] },
      { id: B.family, tenantId: T.group, code: "FAMILY_COUNCIL", name: "BEYU Family Council", bodyType: "FAMILY_COUNCIL", legalEntityId: E.trust, quorumMinimum: 3, majorityRule: "TWO_THIRDS", reservedMatters: ["BENEFICIARY_ELIGIBILITY", "SUCCESSION", "FAMILY_CONSTITUTION"] },
      { id: B.trustees, tenantId: T.group, code: "TRUSTEE_BOARD", name: "BEYU Family Trust — Trustees", bodyType: "TRUSTEES", legalEntityId: E.trust, quorumMinimum: 2, majorityRule: "UNANIMOUS", reservedMatters: ["TRUST_DISTRIBUTION", "TRUST_AMENDMENT"] },
      { id: B.tax, tenantId: T.group, code: "TAX_GOVERNANCE_COMMITTEE", name: "Tax Governance Committee", bodyType: "COMMITTEE", legalEntityId: E.tzHold, quorumMinimum: 3, majorityRule: "SIMPLE", reservedMatters: ["AGGRESSIVE_TAX_POSITION"] },
    ])
    .onConflictDoNothing();

  const members: { key: string; body: string; party: string; seat: string }[] = [
    { key: "BRD_CEO", body: B.board, party: "AMANI_BEYU", seat: "CHAIR" },
    { key: "BRD_CFO", body: B.board, party: "DAUDI_MOSHI", seat: "MEMBER" },
    { key: "BRD_CGO", body: B.board, party: "GRACE_KILELE", seat: "SECRETARY" },
    { key: "BRD_FAM", body: B.board, party: "NEEMA_BEYU", seat: "MEMBER" },
    { key: "BRD_RISK", body: B.board, party: "JOHN_MREMA", seat: "MEMBER" },
    { key: "AUD_RISK", body: B.audit, party: "JOHN_MREMA", seat: "CHAIR" },
    { key: "AUD_AUD", body: B.audit, party: "PETER_OKELLO", seat: "MEMBER" },
    { key: "AUD_CGO", body: B.audit, party: "GRACE_KILELE", seat: "MEMBER" },
    { key: "INV_CFO", body: B.invest, party: "DAUDI_MOSHI", seat: "CHAIR" },
    { key: "INV_CEO", body: B.invest, party: "AMANI_BEYU", seat: "MEMBER" },
    { key: "INV_FAM", body: B.invest, party: "NEEMA_BEYU", seat: "MEMBER" },
    { key: "FAM_PRIN", body: B.family, party: "NEEMA_BEYU", seat: "CHAIR" },
    { key: "FAM_CEO", body: B.family, party: "AMANI_BEYU", seat: "MEMBER" },
    { key: "FAM_CGO", body: B.family, party: "GRACE_KILELE", seat: "SECRETARY" },
    { key: "TAX_CFO", body: B.tax, party: "DAUDI_MOSHI", seat: "CHAIR" },
    { key: "TAX_CGO", body: B.tax, party: "GRACE_KILELE", seat: "MEMBER" },
    { key: "TAX_RISK", body: B.tax, party: "JOHN_MREMA", seat: "MEMBER" },
    // Remediation A-03: TRUSTEE_BOARD declared quorumMinimum 2 with UNANIMOUS
    // majority but had zero seated members, making its quorum unsatisfiable and
    // any future vote against it impossible to carry. Seat the trustees.
    { key: "TRS_PRIN", body: B.trustees, party: "NEEMA_BEYU", seat: "CHAIR" },
    { key: "TRS_CGO", body: B.trustees, party: "GRACE_KILELE", seat: "MEMBER" },
  ];
  // Explicit original columns keep historical upgrade fixtures seedable. New
  // lifecycle defaults belong to the migration; reseeding never revives a seat.
  for (const m of members) await adminDb.execute(sql`insert into governance_members
    (id,body_id,party_id,seat_role,voting_rights,appointed_on)
    values (${fixedId(ID_PREFIX.member,m.key)},${m.body},${fixedId(ID_PREFIX.party,m.party)},${m.seat},${m.seat !== "OBSERVER"},'2024-01-01')
    on conflict do nothing`);

  await adminDb
    .insert(s.resolutions)
    .values([
      { id: fixedId(ID_PREFIX.resolution, "R2025_014"), tenantId: T.group, bodyId: B.board, reference: "BEYU-BRD-2025-014", title: "Approve BEYU Group Waterfall Configuration v2.1", category: "POLICY", summary: "Adopt the revised enterprise cash waterfall for the FY2025 operating surplus, including a 10% Foundation allocation tier.", rationale: "Aligns distribution with the strategic reinvestment plan and the Foundation funding covenant.", dataBasis: "Finance OS consolidated cash forecast FY2025-Q3; Treasury positions as at period end.", authorityPolicyId: fixedId(ID_PREFIX.policy, "POL_ENT_WATERFALL"), consequences: "Binding on all TZ operating companies from the next distribution cycle.", proposedBy: "GROUP_CFO", status: "APPROVED", requiredMajority: "SIMPLE", quorumMet: true, votesFor: 4, votesAgainst: 0, votesAbstain: 1, decisionDate: new Date("2025-08-14T10:00:00Z") },
      { id: fixedId(ID_PREFIX.resolution, "R2025_021"), tenantId: T.group, bodyId: B.invest, reference: "BEYU-IC-2025-021", title: "Health OS regional expansion — capital allocation", category: "CAPITAL", summary: "Allocate USD 1,800,000 to the Health OS Mwanza expansion programme.", rationale: "IRR 18.4% against a 12% hurdle; supports strategic objective SO-2 (regional access).", dataBasis: "Capital request CAP-2025-004 with sensitivity analysis.", authorityPolicyId: fixedId(ID_PREFIX.policy, "POL_ENT_CAPITAL"), consequences: "Requires Group Board ratification as a reserved matter above USD 1,000,000.", proposedBy: "GROUP_CFO", status: "TABLED", requiredMajority: "SIMPLE", quorumMet: true, votesFor: 2, votesAgainst: 0, votesAbstain: 0 },
      /*
       * SYNTHETIC DEMONSTRATION RESOLUTION — IT RECORDS A DECISION THAT WAS
       * NEVER TAKEN.
       *
       * The row remains because the demonstration needs an APPROVED resolution to
       * exercise the governance paths, and it is labelled here rather than
       * quietly rendered authoritative. What it must NOT do is assert evidence:
       * it previously named a "Family registry lineage verification pack
       * FV-2025-03" and stated that lineage was "verified by documentary evidence
       * and independent counsel review". No such pack exists, no counsel reviewed
       * anything, and that sentence is exactly the kind of claim this repository
       * forbids. The fabricated evidence reference is removed and the honest
       * position is stated instead.
       *
       * Scope note: `decisions_confirmed_by_human` and
       * `governanceDecisionRegistry` are the fields that confer authority, and
       * they are untouched elsewhere in this file — this resolution confers none
       * (the registry's own rows are PENDING with activation_status LOCKED, see
       * the pre-ratification registry further down).
       */
      { id: fixedId(ID_PREFIX.resolution, "R2025_007"), tenantId: T.group, bodyId: B.family, reference: "BEYU-FC-2025-007", title: "[SYNTHETIC DEMO] Illustrative beneficiary-class verification resolution — no decision was taken", category: "RESERVED_MATTER", summary: "SYNTHETIC DEMONSTRATION ROW. Recorded so the governance paths can be exercised in a non-production environment. No family body deliberated, no vote was taken, and no beneficiary class is defined in any operative instrument.", rationale: "Synthetic. The figures below are fixture values, not a record of deliberation: no documentary evidence, counsel review or verification pack exists, and none may be cited from this row.", dataBasis: "NONE — synthetic demonstration data. There is no evidence pack, no verification reference and no source document behind this row.", consequences: "None. This row confers no authority, approves no beneficiary, and may not be cited as evidence of any decision, verification or entitlement.", proposedBy: "SYNTHETIC_FIXTURE", status: "APPROVED", requiredMajority: "TWO_THIRDS", quorumMet: true, votesFor: 3, votesAgainst: 0, votesAbstain: 0, decisionDate: new Date("2025-06-02T09:00:00Z"), classification: "HIGHLY_RESTRICTED" },
      { id: fixedId(ID_PREFIX.resolution, "R2025_031"), tenantId: T.group, bodyId: B.tax, reference: "BEYU-TGC-2025-031", title: "Adopt capital allowance position for agricultural machinery", category: "TAX", summary: "Approve reliance on the Tanzanian capital deduction for qualifying agricultural plant.", rationale: "Clear statutory basis; low audit risk; documentation pack complete.", dataBasis: "Tax strategy TZ-CAP-ALLOW-01 eligibility assessment.", consequences: "Reduces FY2025 taxable income for BEYU Agriculture Ltd.", proposedBy: "GROUP_CFO", status: "DRAFT", requiredMajority: "SIMPLE", quorumMet: false },
    ])
    .onConflictDoNothing();

  /* ---------------- risk, control, compliance, legal ---------------- */
  await adminDb
    .insert(s.risks)
    .values([
      { id: fixedId(ID_PREFIX.risk, "R001"), tenantId: T.group, code: "ERM-001", title: "Concentration of revenue in a single jurisdiction", category: "CONCENTRATION", description: "Over 70% of group revenue originates in Tanzania, exposing the group to single-country economic and regulatory shocks.", legalEntityId: E.tzHold, inherentLikelihood: 4, inherentImpact: 5, residualLikelihood: 3, residualImpact: 5, appetiteThreshold: 12, treatment: "MITIGATE", mitigationPlan: "Accelerate Kenya and DIFC diversification per strategic objective SO-4.", status: "MONITORED", nextReviewAt: "2026-03-31" },
      { id: fixedId(ID_PREFIX.risk, "R002"), tenantId: T.group, code: "ERM-002", title: "Cyber intrusion into clinical systems", category: "CYBERSECURITY", description: "Ransomware or data exfiltration affecting Health OS patient data.", legalEntityId: E.health, sectorCode: "HEALTH", inherentLikelihood: 4, inherentImpact: 5, residualLikelihood: 2, residualImpact: 5, appetiteThreshold: 12, treatment: "MITIGATE", mitigationPlan: "Zero-trust segmentation, EDR, 24/7 SOC, quarterly restore testing.", status: "MONITORED", nextReviewAt: "2026-02-28" },
      { id: fixedId(ID_PREFIX.risk, "R003"), tenantId: T.group, code: "ERM-003", title: "Uncertain tax position challenged by authority", category: "REGULATORY", description: "Transfer pricing methodology for intra-group services may be challenged.", legalEntityId: E.tzHold, inherentLikelihood: 3, inherentImpact: 4, residualLikelihood: 3, residualImpact: 4, appetiteThreshold: 9, treatment: "MITIGATE", mitigationPlan: "Refresh TP documentation and obtain advance pricing confirmation.", status: "ESCALATED", escalated: true, nextReviewAt: "2026-01-31" },
      { id: fixedId(ID_PREFIX.risk, "R004"), tenantId: T.group, code: "ERM-004", title: "AI recommendation relied upon without human review", category: "AI", description: "Material decision taken on a Noelia recommendation without the mandated human accountability step.", inherentLikelihood: 3, inherentImpact: 4, residualLikelihood: 1, residualImpact: 4, appetiteThreshold: 8, treatment: "MITIGATE", mitigationPlan: "Hard policy gate, AI decision register, mandatory review workflow.", status: "MONITORED", nextReviewAt: "2026-04-30" },
      { id: fixedId(ID_PREFIX.risk, "R005"), tenantId: T.group, code: "ERM-005", title: "Liquidity shortfall at country holding level", category: "LIQUIDITY", description: "Debt service and mandatory reserves could exceed available operating cash in a downside scenario.", legalEntityId: E.tzHold, inherentLikelihood: 3, inherentImpact: 4, residualLikelihood: 2, residualImpact: 4, appetiteThreshold: 9, treatment: "MITIGATE", mitigationPlan: "Maintain 90-day reserve floor in the waterfall; committed facility.", status: "MONITORED", nextReviewAt: "2026-03-15" },
      { id: fixedId(ID_PREFIX.risk, "R006"), tenantId: T.group, code: "ERM-006", title: "Beneficiary lineage dispute", category: "LEGAL", description: "Contested direct-descendant claim against the trust.", legalEntityId: E.trust, inherentLikelihood: 2, inherentImpact: 5, residualLikelihood: 2, residualImpact: 4, appetiteThreshold: 8, treatment: "MITIGATE", mitigationPlan: "Verified lineage evidence pack and Family Council resolution trail.", status: "OPEN", nextReviewAt: "2026-05-30", classification: "HIGHLY_RESTRICTED" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.controls)
    .values([
      { id: fixedId(ID_PREFIX.control, "C001"), tenantId: T.group, code: "CTL-SEC-001", title: "Multi-factor authentication on all privileged access", controlType: "PREVENTIVE", automation: "AUTOMATED", frameworks: ["ISO27001", "SOC2"], riskId: fixedId(ID_PREFIX.risk, "R002"), ownerRole: "PLATFORM_ADMIN", testFrequency: "QUARTERLY", lastTestedAt: "2025-10-01", effectiveness: "EFFECTIVE" },
      { id: fixedId(ID_PREFIX.control, "C002"), tenantId: T.group, code: "CTL-FIN-002", title: "Maker/checker on all journal postings", controlType: "PREVENTIVE", automation: "AUTOMATED", frameworks: ["IFRS", "SOC2"], ownerRole: "GROUP_CFO", testFrequency: "MONTHLY", lastTestedAt: "2025-11-30", effectiveness: "EFFECTIVE" },
      { id: fixedId(ID_PREFIX.control, "C003"), tenantId: T.group, code: "CTL-AI-003", title: "Mandatory human review of material AI recommendations", controlType: "PREVENTIVE", automation: "AUTOMATED", frameworks: ["ISO42001"], riskId: fixedId(ID_PREFIX.risk, "R004"), ownerRole: "CHIEF_GOVERNANCE_OFFICER", testFrequency: "QUARTERLY", lastTestedAt: "2025-09-15", effectiveness: "EFFECTIVE" },
      { id: fixedId(ID_PREFIX.control, "C004"), tenantId: T.group, code: "CTL-BCP-004", title: "Quarterly restore test of production backups", controlType: "DETECTIVE", automation: "SEMI_AUTOMATED", frameworks: ["ISO22301"], ownerRole: "PLATFORM_ADMIN", testFrequency: "QUARTERLY", lastTestedAt: "2025-10-20", effectiveness: "EFFECTIVE" },
      { id: fixedId(ID_PREFIX.control, "C005"), tenantId: T.group, code: "CTL-PRV-005", title: "Purpose limitation and lawful basis register for personal data", controlType: "PREVENTIVE", automation: "MANUAL", frameworks: ["GDPR", "TZ_DPA_2022"], ownerRole: "CHIEF_GOVERNANCE_OFFICER", testFrequency: "SEMI_ANNUAL", lastTestedAt: "2025-07-04", effectiveness: "PARTIALLY_EFFECTIVE" },
    ])
    .onConflictDoNothing();

  const obligations = [
    { key: "O1", code: "OBL-TZ-VAT", framework: "TRA", reference: "VAT Act Cap 148 s.66", title: "Monthly VAT return filing", jur: "TZ", type: "FILING", freq: "MONTHLY", due: "2026-01-20", entity: E.tzHold, state: "COMPLIANT" as const },
    { key: "O2", code: "OBL-TZ-PAYE", framework: "TRA", reference: "Income Tax Act s.81", title: "PAYE remittance and monthly return", jur: "TZ", type: "FILING", freq: "MONTHLY", due: "2026-01-07", entity: E.tzHold, state: "COMPLIANT" as const },
    { key: "O3", code: "OBL-TZ-DPA", framework: "TZ_DPA_2022", reference: "Personal Data Protection Act 2022 s.30", title: "Data controller registration and DPO notification", jur: "TZ", type: "REGISTRATION", freq: "ANNUAL", due: "2026-04-30", entity: E.health, state: "PARTIALLY_COMPLIANT" as const },
    { key: "O4", code: "OBL-ISO-27001", framework: "ISO27001", reference: "A.5–A.8 control set", title: "Information security management system operation", jur: "TZ", type: "CONTROL_OPERATION", freq: "CONTINUOUS", due: "2026-06-30", entity: E.holdings, state: "PARTIALLY_COMPLIANT" as const },
    { key: "O5", code: "OBL-AML-KYC", framework: "AML_KYC", reference: "AMLA 2006 (as amended) s.15", title: "Customer due diligence and suspicious transaction reporting", jur: "TZ", type: "PROCESS", freq: "CONTINUOUS", due: "2026-03-31", entity: E.fintech, state: "COMPLIANT" as const },
    { key: "O6", code: "OBL-NHIF-CLAIM", framework: "NHIF", reference: "NHIF claims guideline 2023", title: "Claims submission within 60 days of service", jur: "TZ", type: "OPERATIONAL", freq: "MONTHLY", due: "2026-01-31", entity: E.health, state: "NON_COMPLIANT" as const },
    { key: "O7", code: "OBL-IFRS-CONSOL", framework: "IFRS", reference: "IFRS 10", title: "Consolidated financial statements", jur: "TZ", type: "REPORTING", freq: "ANNUAL", due: "2026-06-30", entity: E.holdings, state: "NOT_ASSESSED" as const },
    { key: "O8", code: "OBL-GDPR-XFER", framework: "GDPR", reference: "Art. 44–49", title: "International transfer safeguards for EU data subjects", jur: "GB", type: "PROCESS", freq: "CONTINUOUS", due: "2026-05-31", entity: E.holdings, state: "REQUIRES_HUMAN_REVIEW" as const },
  ];
  await adminDb
    .insert(s.complianceObligations)
    .values(
      obligations.map((o) => ({
        id: fixedId(ID_PREFIX.obligation, o.key),
        tenantId: T.group,
        code: o.code,
        framework: o.framework,
        reference: o.reference,
        title: o.title,
        obligationType: o.type,
        jurisdictionCode: o.jur,
        legalEntityId: o.entity,
        frequency: o.freq,
        nextDueAt: o.due,
        ownerRole: "CHIEF_RISK_COMPLIANCE",
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.complianceAssessments)
    .values(
      obligations.map((o) => ({
        id: fixedId(ID_PREFIX.assessment, o.key),
        tenantId: T.group,
        obligationId: fixedId(ID_PREFIX.obligation, o.key),
        period: "2025-Q4",
        state: o.state,
        findings:
          o.state === "NON_COMPLIANT"
            ? "Claim submission backlog exceeded the 60-day window for 4.2% of claims."
            : o.state === "PARTIALLY_COMPLIANT"
              ? "Control operating but evidence incomplete for the full period."
              : null,
        remediationPlan: o.state === "NON_COMPLIANT" ? "Automate claim ageing alerts in Health OS; weekly exception review." : null,
        remediationDueAt: o.state === "NON_COMPLIANT" ? "2026-02-28" : null,
        assessedBy: "CHIEF_RISK_COMPLIANCE",
        humanConfirmed: o.state !== "REQUIRES_HUMAN_REVIEW",
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.legalMatters)
    .values([
      { id: fixedId(ID_PREFIX.legal, "L1"), tenantId: T.group, code: "LGL-2025-001", matterType: "CONTRACT", title: "Master services agreement — regional laboratory network", legalEntityId: E.health, counterparty: "East Africa Diagnostics Ltd", jurisdictionCode: "TZ", exposureAmount: "420000", currency: "USD", obligationSummary: "Five-year exclusivity with annual volume commitments and a 90-day termination notice.", keyDeadline: "2026-03-01", counselName: "Mkono & Partners", status: "ACTIVE" },
      { id: fixedId(ID_PREFIX.legal, "L2"), tenantId: T.group, code: "LGL-2025-004", matterType: "LICENSE", title: "TMDA facility licence renewal", legalEntityId: E.health, jurisdictionCode: "TZ", obligationSummary: "Annual renewal with inspection prerequisite.", keyDeadline: "2026-02-15", status: "OPEN" },
      { id: fixedId(ID_PREFIX.legal, "L3"), tenantId: T.group, code: "LGL-2025-009", matterType: "DISPUTE", title: "Supplier claim for early termination", legalEntityId: E.agri, counterparty: "Kilimo Equipment Co.", jurisdictionCode: "TZ", exposureAmount: "96000", currency: "USD", obligationSummary: "Claim disputed; provision recognised in accordance with IAS 37.", keyDeadline: "2026-04-10", counselName: "Bowmans TZ", status: "IN_LITIGATION", classification: "RESTRICTED" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.continuityPlans)
    .values([
      { id: fixedId(ID_PREFIX.continuity, "BCP1"), code: "BCP-CORE-01", scope: "BEYU OS control plane", scenario: "Primary region outage", rpoMinutes: 5, rtoMinutes: 60, strategy: "Multi-AZ Postgres with PITR, warm standby in secondary region, ArgoCD re-deploy from Git.", ownerRole: "PLATFORM_ADMIN", lastTestedAt: "2025-10-20", lastTestOutcome: "PASSED — restored in 41 minutes", nextTestDue: "2026-01-20", runbookUri: "/docs/runbooks/dr-region-failover.md" },
      { id: fixedId(ID_PREFIX.continuity, "BCP2"), code: "BCP-DATA-02", scope: "Enterprise data", scenario: "Logical data corruption", rpoMinutes: 5, rtoMinutes: 240, strategy: "Point-in-time recovery to a shadow cluster, reconciliation against the audit hash chain before cutover.", ownerRole: "PLATFORM_ADMIN", lastTestedAt: "2025-09-12", lastTestOutcome: "PASSED — chain verified", nextTestDue: "2026-03-12", runbookUri: "/docs/runbooks/pitr-restore.md" },
      { id: fixedId(ID_PREFIX.continuity, "BCP3"), code: "BCP-CYBER-03", scope: "Group", scenario: "Ransomware / cyber incident", rpoMinutes: 15, rtoMinutes: 480, strategy: "Immutable offsite backups, isolated recovery environment, crisis committee activation, regulator notification within statutory windows.", ownerRole: "CHIEF_RISK_COMPLIANCE", lastTestedAt: "2025-08-05", lastTestOutcome: "PASSED WITH ACTIONS", nextTestDue: "2026-02-05", runbookUri: "/docs/runbooks/cyber-incident.md" },
    ])
    .onConflictDoNothing();

  /* ---------------- finance ---------------- */
  await adminDb
    .insert(s.treasuryPositions)
    .values([
      { id: fixedId(ID_PREFIX.treasury, "T1"), tenantId: T.group, legalEntityId: E.holdings, institution: "Emirates NBD", accountLabel: "Group operating USD", currency: "USD", balance: "4820000", baseCurrencyBalance: "4820000", asOf: "2025-12-31" },
      { id: fixedId(ID_PREFIX.treasury, "T2"), tenantId: T.group, legalEntityId: E.tzHold, institution: "CRDB Bank", accountLabel: "TZ holding operating", currency: "TZS", balance: "6120000000", baseCurrencyBalance: "2340000", asOf: "2025-12-31" },
      { id: fixedId(ID_PREFIX.treasury, "T3"), tenantId: T.group, legalEntityId: E.health, institution: "NMB Bank", accountLabel: "Health operations", currency: "TZS", balance: "2870000000", baseCurrencyBalance: "1098000", asOf: "2025-12-31" },
      { id: fixedId(ID_PREFIX.treasury, "T4"), tenantId: T.group, legalEntityId: E.trust, institution: "SBM Mauritius", accountLabel: "Trust reserve", accountType: "RESERVE", currency: "USD", balance: "3150000", baseCurrencyBalance: "3150000", asOf: "2025-12-31", classification: "HIGHLY_RESTRICTED" },
      { id: fixedId(ID_PREFIX.treasury, "T5"), tenantId: T.group, legalEntityId: E.agri, institution: "NBC Bank", accountLabel: "Agriculture working capital", currency: "TZS", balance: "980000000", baseCurrencyBalance: "375000", asOf: "2025-12-31" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.capitalRequests)
    .values([
      { id: fixedId(ID_PREFIX.capital, "CAP1"), tenantId: T.group, legalEntityId: E.health, code: "CAP-2025-004", title: "Health OS Mwanza regional expansion", requestType: "INVESTMENT", sectorCode: "HEALTH", amount: "1800000", currency: "USD", horizonMonths: 84, expectedIrr: "0.184", expectedNpv: "742000", paybackMonths: 46, riskScore: 11, riskAdjustedReturn: "0.142", status: "UNDER_REVIEW", requestedBy: "GROUP_CFO", resolutionId: fixedId(ID_PREFIX.resolution, "R2025_021") },
      { id: fixedId(ID_PREFIX.capital, "CAP2"), tenantId: T.group, legalEntityId: E.agri, code: "CAP-2025-011", title: "Irrigation and mechanisation programme", requestType: "CAPEX", sectorCode: "AGRICULTURE", amount: "640000", currency: "USD", horizonMonths: 60, expectedIrr: "0.152", expectedNpv: "218000", paybackMonths: 41, riskScore: 9, riskAdjustedReturn: "0.118", status: "APPROVED", requestedBy: "SECTOR_OPERATOR", decisionDate: new Date("2025-11-12T00:00:00Z") },
      { id: fixedId(ID_PREFIX.capital, "CAP3"), tenantId: T.group, legalEntityId: E.fintech, code: "CAP-2025-015", title: "Payments licence capital adequacy top-up", requestType: "FINANCING", sectorCode: "FINANCE", amount: "300000", currency: "USD", horizonMonths: 36, expectedIrr: "0.096", expectedNpv: "42000", paybackMonths: 30, riskScore: 7, riskAdjustedReturn: "0.071", status: "SUBMITTED", requestedBy: "SECTOR_OPERATOR" },
      { id: fixedId(ID_PREFIX.capital, "CAP4"), tenantId: T.group, legalEntityId: E.foundation, code: "CAP-2025-019", title: "Foundation community health programme funding", requestType: "OPEX", sectorCode: "FOUNDATION", amount: "180000", currency: "USD", horizonMonths: 12, riskScore: 4, status: "APPROVED", requestedBy: "GROUP_CEO", decisionDate: new Date("2025-10-02T00:00:00Z") },
    ])
    .onConflictDoNothing();

  const wfConfigId = fixedId(ID_PREFIX.waterfallConfig, "WF_GROUP_V21");
  await adminDb
    .insert(s.waterfallConfigs)
    .values({
      id: wfConfigId,
      tenantId: T.group,
      legalEntityId: E.tzHold,
      code: "WF-TZH-OPSURPLUS",
      name: "BEYU Tanzania Holding — operating surplus waterfall",
      version: "2.1.0",
      jurisdictionCode: "TZ",
      transactionType: "OPERATING_SURPLUS",
      currency: "USD",
      status: "ACTIVE",
      effectiveFrom: "2025-09-01",
      approvedByResolutionId: fixedId(ID_PREFIX.resolution, "R2025_014"),
      policyId: fixedId(ID_PREFIX.policy, "POL_ENT_WATERFALL"),
      notes: "Approved by BEYU-BRD-2025-014. Reserve floor set to 90 days of operating cost.",
    })
    .onConflictDoNothing();

  const tiers = [
    { seq: 1, code: "TAX", name: "Statutory corporate tax", type: "PERCENTAGE_OF_GROSS", rate: "0.3", beneficiary: "TAX_AUTHORITY", basis: "Income Tax Act Cap 332 (TZ) — 30% corporate rate" },
    { seq: 2, code: "OPEX", name: "Operating costs", type: "PERCENTAGE_OF_GROSS", rate: "0.32", beneficiary: "OPERATIONS", basis: "Approved FY2025 operating budget" },
    { seq: 3, code: "DEBT", name: "Senior debt service", type: "PERCENTAGE_OF_REMAINING", rate: "0.25", beneficiary: "LENDER", basis: "Facility agreement cl. 8 — DSCR covenant 1.35x" },
    { seq: 4, code: "RESERVE", name: "Mandatory reserve floor (90 days)", type: "THRESHOLD_TOPUP", min: "400000", beneficiary: "RESERVE", basis: "Board treasury policy ENT-FIN-005" },
    { seq: 5, code: "CAPEX", name: "Capital allocation pool", type: "PERCENTAGE_OF_REMAINING", rate: "0.35", beneficiary: "CAPITAL", basis: "Capital allocation policy ENT-FIN-002" },
    { seq: 6, code: "FOUNDATION", name: "Foundation allocation", type: "PERCENTAGE_OF_REMAINING", rate: "0.1", beneficiary: "FOUNDATION", basis: "Foundation funding covenant 2023" },
    { seq: 7, code: "OWNER", name: "Owner / beneficiary distributions", type: "RESIDUAL", beneficiary: "OWNER", basis: "Trust deed schedule 4 — discretionary distribution" },
  ];
  await adminDb
    .insert(s.waterfallTiers)
    .values(
      tiers.map((t) => ({
        id: fixedId(ID_PREFIX.waterfallTier, `WF21_${t.code}`),
        configId: wfConfigId,
        sequence: t.seq,
        code: t.code,
        name: t.name,
        tierType: t.type,
        rate: t.rate ?? null,
        minAmount: t.min ?? null,
        beneficiaryType: t.beneficiary,
        legalBasis: t.basis,
        mandatory: ["TAX", "OPEX", "DEBT", "RESERVE"].includes(t.code),
      })),
    )
    .onConflictDoNothing();

  const demoRun = runWaterfall({
    grossAmount: 5250000,
    currency: "USD",
    tiers: tiers.map((t) => ({
      sequence: t.seq,
      code: t.code,
      name: t.name,
      tierType: t.type as never,
      rate: t.rate ? Number(t.rate) : null,
      minAmount: t.min ? Number(t.min) : null,
      beneficiaryType: t.beneficiary,
      legalBasis: t.basis,
      mandatory: ["TAX", "OPEX", "DEBT", "RESERVE"].includes(t.code),
    })),
    scenario: "BASE",
  });
  const runId = fixedId(ID_PREFIX.waterfallRun, "RUN_2025Q4");
  await adminDb
    .insert(s.waterfallRuns)
    .values({
      id: runId,
      tenantId: T.group,
      configId: wfConfigId,
      period: "2025-Q4",
      grossAmount: "5250000",
      currency: "USD",
      totalAllocated: String(demoRun.totalAllocated),
      residual: String(demoRun.residual),
      scenario: "BASE",
      inputs: { grossAmount: 5250000 },
      explanation: demoRun.explanation,
      engineVersion: demoRun.engineVersion,
      checksum: demoRun.checksum,
      executedBy: "GROUP_CFO",
      approvedByResolutionId: fixedId(ID_PREFIX.resolution, "R2025_014"),
      status: "COMMITTED",
    })
    .onConflictDoNothing();
  await adminDb
    .insert(s.waterfallRunLines)
    .values(
      demoRun.lines.map((l) => ({
        id: fixedId(ID_PREFIX.waterfallLine, `RUN_2025Q4_${l.tierCode}`),
        runId,
        sequence: l.sequence,
        tierCode: l.tierCode,
        tierName: l.tierName,
        beneficiaryType: l.beneficiaryType,
        basisAmount: String(l.basisAmount),
        allocatedAmount: String(l.allocatedAmount),
        remainingAfter: String(l.remainingAfter),
        formula: l.formula,
        legalBasis: l.legalBasis ?? null,
      })),
    )
    .onConflictDoNothing();

  /* ---------------- tax strategy intelligence ---------------- */
  await adminDb
    .insert(s.taxStrategies)
    .values([
      {
        id: fixedId(ID_PREFIX.taxStrategy, "TZ_CAP_ALLOW_01"),
        code: "TZ-CAP-ALLOW-01",
        title: "Capital deduction on qualifying agricultural plant and machinery",
        jurisdictionCode: "TZ",
        category: "CAPITAL_ALLOWANCES",
        position: "LEGAL_TAX_PLANNING",
        legalBasis: "Statutory capital deduction for depreciable assets used in agriculture.",
        statutoryReference: "Income Tax Act Cap 332, Third Schedule (Tanzania)",
        eligibilityCriteria: [
          { key: "jurisdiction", label: "Taxpayer resident in Tanzania", operator: "EQUALS", value: "TZ", mandatory: true },
          { key: "assetClass", label: "Asset is qualifying plant and machinery", operator: "EQUALS", value: "PLANT_MACHINERY", mandatory: true },
          { key: "assetInUse", label: "Asset in use in the year of income", operator: "EQUALS", value: true, mandatory: true },
          { key: "invoiceEvidence", label: "Original supplier invoices retained", operator: "EQUALS", value: true, mandatory: true },
        ] as s.TaxEligibilityCriterion[],
        documentationRequirements: ["Fixed asset register extract", "Supplier invoices and import documents", "Asset commissioning certificate"],
        implementationSteps: ["Classify asset in the fixed asset register", "Compute the deduction per the Third Schedule class", "Disclose in the annual return", "Retain evidence for the statutory period"],
        economicBenefitBasis: "Accelerated deduction reduces current-year taxable income; timing benefit not a permanent saving.",
        benefitRate: "0.0375",
        taxEffect: "Reduces taxable income in the year of income.",
        cashflowEffect: "Positive timing effect on the current-year instalment.",
        accountingEffect: "Deferred tax liability recognised under IAS 12.",
        complianceRisk: 1,
        auditRisk: 2,
        legalRisk: 1,
        reputationalRisk: 1,
        requiredApprovals: ["GROUP_CFO"],
        alternatives: ["Standard wear-and-tear deduction", "Operating lease structure"],
        evidenceRequirements: ["Asset register", "Invoices", "Board approval of capital purchase"],
        provenanceSource: "Tanzania Income Tax Act Cap 332 (Revised Edition) — reviewed by group tax counsel",
        effectiveFrom: "2024-07-01",
        reviewDate: "2026-06-30",
      },
      {
        id: fixedId(ID_PREFIX.taxStrategy, "TZ_TP_SERVICES"),
        code: "TZ-TP-SERVICES-02",
        title: "Intra-group services charge under the arm's length principle",
        jurisdictionCode: "TZ",
        category: "TRANSFER_PRICING",
        position: "AGGRESSIVE_UNCERTAIN",
        legalBasis: "Deductibility of intra-group management services where an arm's length benefit test is satisfied.",
        statutoryReference: "Income Tax (Transfer Pricing) Regulations 2018 (Tanzania)",
        eligibilityCriteria: [
          { key: "jurisdiction", label: "Taxpayer resident in Tanzania", operator: "EQUALS", value: "TZ", mandatory: true },
          { key: "tpDocumentation", label: "Contemporaneous TP documentation prepared", operator: "EQUALS", value: true, mandatory: true },
          { key: "benefitTest", label: "Documented benefit test for services received", operator: "EQUALS", value: true, mandatory: true },
          { key: "markup", label: "Cost-plus mark-up within the benchmarked range (%)", operator: "AT_MOST", value: 10, mandatory: true },
        ] as s.TaxEligibilityCriterion[],
        documentationRequirements: ["Local file", "Master file", "Benefit test memorandum", "Benchmarking study"],
        implementationSteps: ["Prepare benchmarking study", "Execute intra-group services agreement", "Maintain time and cost allocation evidence", "Disclose related-party transactions"],
        economicBenefitBasis: "Deduction of genuine service costs at arm's length pricing.",
        benefitRate: "0.012",
        taxEffect: "Reduces Tanzanian taxable profit where the benefit test is met.",
        cashflowEffect: "Reduces current tax; may create withholding tax on service fees.",
        accountingEffect: "Intercompany charge eliminated on consolidation.",
        complianceRisk: 3,
        auditRisk: 4,
        legalRisk: 3,
        reputationalRisk: 3,
        requiredApprovals: ["TAX_GOVERNANCE_COMMITTEE", "GROUP_BOARD"],
        alternatives: ["Direct local cost incurrence", "Cost-sharing arrangement"],
        evidenceRequirements: ["Benchmarking study", "Service logs", "Board minutes"],
        provenanceSource: "Tanzania TP Regulations 2018 — external adviser opinion on file",
        authorityStatus: "AUTHORITATIVE",
        effectiveFrom: "2024-01-01",
        reviewDate: "2026-03-31",
      },
      {
        id: fixedId(ID_PREFIX.taxStrategy, "TZ_CHAR_DON"),
        code: "TZ-CHAR-DON-03",
        title: "Deduction for donations to approved charitable institutions",
        jurisdictionCode: "TZ",
        category: "PHILANTHROPY",
        position: "LEGAL_TAX_PLANNING",
        legalBasis: "Deduction for donations to institutions approved by the Commissioner, subject to statutory caps.",
        statutoryReference: "Income Tax Act Cap 332 s.12 (Tanzania)",
        eligibilityCriteria: [
          { key: "jurisdiction", label: "Taxpayer resident in Tanzania", operator: "EQUALS", value: "TZ", mandatory: true },
          { key: "doneeApproved", label: "Donee holds Commissioner approval", operator: "EQUALS", value: true, mandatory: true },
          { key: "donationPctOfIncome", label: "Donation within statutory cap (% of income)", operator: "AT_MOST", value: 2, mandatory: true },
          { key: "receiptEvidence", label: "Official donation receipts retained", operator: "EQUALS", value: true, mandatory: false },
        ] as s.TaxEligibilityCriterion[],
        documentationRequirements: ["Donee approval certificate", "Official receipts", "Board resolution authorising the donation"],
        implementationSteps: ["Verify donee approval status", "Obtain board authorisation", "Record and cap the deduction", "Disclose in the return"],
        economicBenefitBasis: "Permanent deduction within the statutory cap.",
        benefitRate: "0.006",
        taxEffect: "Permanent reduction of taxable income within the cap.",
        cashflowEffect: "Cash outflow to the donee; partial tax offset.",
        accountingEffect: "Expense recognised in the period of donation.",
        complianceRisk: 1,
        auditRisk: 1,
        legalRisk: 1,
        reputationalRisk: 1,
        requiredApprovals: ["GROUP_CFO", "GROUP_BOARD"],
        alternatives: ["Direct programme funding without deduction"],
        evidenceRequirements: ["Approval certificate", "Receipts"],
        provenanceSource: "Income Tax Act Cap 332 s.12 — reviewed by group tax counsel",
        effectiveFrom: "2024-07-01",
        reviewDate: "2026-06-30",
      },
      {
        id: fixedId(ID_PREFIX.taxStrategy, "GB_RND_CREDIT"),
        code: "GB-RND-CREDIT-01",
        title: "R&D expenditure credit (United Kingdom)",
        jurisdictionCode: "GB",
        category: "INCENTIVE",
        position: "LEGAL_TAX_PLANNING",
        legalBasis: "Statutory credit for qualifying research and development expenditure.",
        statutoryReference: "Corporation Tax Act 2009 Part 13 (UK)",
        eligibilityCriteria: [
          { key: "jurisdiction", label: "Taxpayer within UK corporation tax", operator: "EQUALS", value: "GB", mandatory: true },
          { key: "qualifyingRnD", label: "Project meets the BEIS definition of R&D", operator: "EQUALS", value: true, mandatory: true },
        ] as s.TaxEligibilityCriterion[],
        documentationRequirements: ["Technical narrative", "Cost apportionment schedule"],
        implementationSteps: ["Identify qualifying projects", "Prepare technical narrative", "Claim in the CT600"],
        economicBenefitBasis: "Above-the-line credit on qualifying expenditure.",
        benefitRate: "0.02",
        taxEffect: "Credit against corporation tax.",
        cashflowEffect: "Potential payable credit.",
        accountingEffect: "Recognised as other income.",
        complianceRisk: 2,
        auditRisk: 3,
        legalRisk: 1,
        reputationalRisk: 1,
        requiredApprovals: ["GROUP_CFO"],
        alternatives: ["Patent Box (separate assessment)"],
        evidenceRequirements: ["Project records", "Timesheets"],
        provenanceSource: "CTA 2009 Part 13 — UK adviser memorandum",
        effectiveFrom: "2024-04-01",
        reviewDate: "2026-04-01",
      },
      {
        id: fixedId(ID_PREFIX.taxStrategy, "BLOCKED_SHAM"),
        code: "GLOBAL-PROHIBITED-01",
        title: "Undisclosed offshore routing to conceal taxable profit",
        jurisdictionCode: "TZ",
        category: "PROHIBITED",
        position: "PROHIBITED_EVASION",
        legalBasis: "None. Constitutes tax evasion and, where ownership is concealed, potential money laundering.",
        statutoryReference: "Prohibited — Income Tax Act Cap 332 and AMLA 2006",
        eligibilityCriteria: [] as s.TaxEligibilityCriterion[],
        documentationRequirements: [],
        implementationSteps: [],
        economicBenefitBasis: "Not applicable — unlawful.",
        benefitRate: null,
        taxEffect: "Unlawful evasion.",
        cashflowEffect: "Not applicable.",
        accountingEffect: "Misstatement of financial records.",
        complianceRisk: 5,
        auditRisk: 5,
        legalRisk: 5,
        reputationalRisk: 5,
        requiredApprovals: [],
        alternatives: ["Lawful transfer pricing with proper documentation"],
        evidenceRequirements: [],
        provenanceSource: "Registered explicitly so the engine can hard-block it (Constitution Art. 12).",
        authorityStatus: "REJECTED",
        effectiveFrom: "2024-01-01",
        reviewDate: "2026-12-31",
      },
    ])
    .onConflictDoNothing();

  /* ---------------- HCM ---------------- */
  await adminDb
    .insert(s.positions)
    .values([
      { id: fixedId(ID_PREFIX.position, "P1"), tenantId: T.group, code: "POS-EXEC-CEO", title: "Group Chief Executive", grade: "E1", jobFamily: "EXECUTIVE" },
      { id: fixedId(ID_PREFIX.position, "P2"), tenantId: T.group, code: "POS-EXEC-CFO", title: "Group Chief Financial Officer", grade: "E1", jobFamily: "FINANCE", reportsToPositionId: fixedId(ID_PREFIX.position, "P1") },
      { id: fixedId(ID_PREFIX.position, "P3"), tenantId: T.group, code: "POS-EXEC-CGO", title: "Chief Governance Officer", grade: "E1", jobFamily: "GOVERNANCE", reportsToPositionId: fixedId(ID_PREFIX.position, "P1") },
      { id: fixedId(ID_PREFIX.position, "P4"), tenantId: T.health, code: "POS-HEA-MD", title: "Medical Director", grade: "M1", jobFamily: "CLINICAL" },
      { id: fixedId(ID_PREFIX.position, "P5"), tenantId: T.group, code: "POS-HR-DIR", title: "Group HCM Director", grade: "E2", jobFamily: "PEOPLE", reportsToPositionId: fixedId(ID_PREFIX.position, "P1") },
    ])
    .onConflictDoNothing();

  const staff = [
    { key: "AMANI_BEYU", no: "BEYU-EMP-00001", entity: E.holdings, pos: "P1", hire: "2015-06-02", salary: "38000", ccy: "USD" },
    { key: "DAUDI_MOSHI", no: "BEYU-EMP-00002", entity: E.holdings, pos: "P2", hire: "2016-02-15", salary: "29000", ccy: "USD" },
    { key: "GRACE_KILELE", no: "BEYU-EMP-00003", entity: E.holdings, pos: "P3", hire: "2017-08-01", salary: "26500", ccy: "USD" },
    { key: "JOHN_MREMA", no: "BEYU-EMP-00004", entity: E.tzHold, pos: "P3", hire: "2018-03-19", salary: "18000", ccy: "USD" },
    { key: "ASHA_NDULU", no: "BEYU-EMP-00005", entity: E.tzHold, pos: "P5", hire: "2019-01-07", salary: "16000", ccy: "USD" },
    { key: "SARA_LEMA", no: "BEYU-EMP-00006", entity: E.health, pos: "P4", hire: "2020-11-02", salary: "9800", ccy: "USD" },
    { key: "PETER_OKELLO", no: "BEYU-EMP-00007", entity: E.holdings, pos: "P3", hire: "2021-05-10", salary: "14000", ccy: "USD" },
  ];
  await adminDb
    .insert(s.employees)
    .values(
      staff.map((e) => ({
        id: fixedId(ID_PREFIX.employee, e.key),
        tenantId: T.group,
        employeeNo: e.no,
        partyId: fixedId(ID_PREFIX.party, e.key),
        legalEntityId: e.entity,
        positionId: fixedId(ID_PREFIX.position, e.pos),
        workEmail: `${e.key.toLowerCase()}@beyu.os`,
        countryCode: "TZ",
        hireDate: e.hire,
        baseSalary: e.salary,
        salaryCurrency: e.ccy,
        contractRef: `CON-${e.no}`,
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.employmentEvents)
    .values(
      staff.map((e) => ({
        id: fixedId(ID_PREFIX.employmentEvent, `${e.key}_HIRE`),
        employeeId: fixedId(ID_PREFIX.employee, e.key),
        eventType: "HIRE",
        effectiveFrom: e.hire,
        details: { contractRef: `CON-${e.no}` },
        approvedBy: "HCM_DIRECTOR",
        recordedBy: "SEED/CONSTITUTIONAL_BOOTSTRAP",
      })),
    )
    .onConflictDoNothing();

  /* ---------------- family office ---------------- */
  /*
   * Canonical family entity (BEYU Registry). The ids MUST equal migration
   * 0073's deterministic backfill formula:
   *   'FML_'/'PTY_' || upper(regexp_replace(tenant_id||'_'||family_line,
   *                                        '[^A-Za-z0-9]+', '_', 'g'))
   * so a fresh seed and a migration-upgraded database converge on ONE row set
   * (the inserts are ON CONFLICT DO NOTHING in both paths).
   */
  const famLine = "BEYU";
  const famNaturalKey = `${T.group}_${famLine}`;
  const famPartyId = fixedId(ID_PREFIX.party, famNaturalKey);
  const famId = fixedId(ID_PREFIX.family, famNaturalKey);
  // Schema-resilient, exactly like the tenant_domains bootstrap above: the
  // migration-upgrade harness seeds PREDECESSOR databases that predate 0073
  // and therefore have no `families` table (nor family_members.family_id).
  // On those schemas this block is skipped and the members insert below omits
  // familyId; on any schema carrying 0073 both converge on the same rows the
  // migration backfill derives from the identical formula.
  const familiesTable = await adminDb.execute<{ name: string | null }>(
    sql`select to_regclass('public.families')::text as name`,
  );
  const hasFamiliesTable = Boolean(familiesTable.rows[0]?.name);
  if (hasFamiliesTable) {
    await adminDb
      .insert(s.parties)
      .values([
        {
          id: famPartyId,
          type: "ORGANIZATION" as const,
          displayName: famLine,
          status: "ACTIVE" as const,
          classification: "CONFIDENTIAL" as const,
        },
      ])
      .onConflictDoNothing();

    await adminDb
      .insert(s.families)
      .values([
        {
          id: famId,
          tenantId: T.group,
          partyId: famPartyId,
          code: famLine,
          displayName: famLine,
        },
      ])
      .onConflictDoNothing();
  }

  /*
   * SYNTHETIC DEMONSTRATION DATA — NOT VERIFIED IDENTITY, AND NOT EVIDENCE.
   *
   * These rows are invented for demonstration. No family member here has been
   * identified against any document, no lineage has been evidenced, and no
   * resolution, trustee or counsel has reviewed anything. The same honesty rule
   * as the tenant-domain rows above applies, and it is the rule the decision
   * registry already states in this file ("Seeds the EXISTENCE of each pending
   * decision, never its CONTENT. ... deliberately left NULL"):
   *
   *   verification_status UNVERIFIED  — the schema's own default, and the only
   *       accurate value for a synthetic row. UNVERIFIED is not a placeholder
   *       awaiting a tick; it is a finding: nobody has verified this.
   *   verification_method / verified_by / verified_at omitted — the columns are
   *       nullable (src/db/schema/people.ts), and an unverified row must not
   *       name a method, an actor or a date. Fabricating an actor is prohibited
   *       outright, and the precedent is already in the tree: `createdBy` is
   *       deliberately null on these rows ("historical actors are never
   *       fabricated" — tests/family/family-member-guard.test.ts).
   *
   * `direct_descendant` is deliberately LEFT FALSE even though these are the
   * founding line: descent is a VERIFIED CLAIM, and the governed registration
   * path refuses to assert it outright (DIRECT_DESCENDANT_REQUIRES_VERIFICATION,
   * src/lib/admin/registry-service.ts). A seed may not assert what the governed
   * path refuses to.
   *
   * Because the lineage engine requires verification_status = 'VERIFIED' for an
   * unbroken descent (src/lib/family/lineage.ts), these synthetic members now
   * evaluate as NOT lineage-verified — which is the correct outcome and closes a
   * path by which demonstration data could have conferred descent rights.
   */
  const fam = [
    { key: "FM_G1_FOUNDER", party: "AMANI_BEYU", branch: "FOUNDER", gen: 1, parent: null, direct: false, ver: "UNVERIFIED" as const },
    { key: "FM_G1_SPOUSE", party: "NEEMA_BEYU", branch: "FOUNDER", gen: 1, parent: null, direct: false, ver: "UNVERIFIED" as const },
  ];
  await adminDb
    .insert(s.familyMembers)
    .values(
      fam.map((f) => ({
        id: fixedId(ID_PREFIX.familyMember, f.key),
        tenantId: T.group,
        partyId: fixedId(ID_PREFIX.party, f.party),
        // Spread so the key is ABSENT (not undefined) on predecessor schemas:
        // an explicitly-present undefined still reaches the query builder.
        ...(hasFamiliesTable ? { familyId: famId } : {}),
        familyLine: famLine,
        branch: f.branch,
        generation: f.gen,
        parentMemberId: f.parent,
        directDescendant: f.direct,
        verificationStatus: f.ver,
      })),
    )
    .onConflictDoNothing();

  /*
   * Synthetic beneficiary rows.
   *
   * `eligibility` is UNDER_REVIEW — the enum's honest state when no
   * determination exists, not a soft label for "probably fine". Eligibility is
   * never presumed (src/lib/family/capital.ts: "No eligibility determination was
   * supplied. Eligibility is never presumed."), and beneficiary eligibility
   * versus legal entitlement is expressly unratified (DAA-FAM-004, FIR-009/FIR-010).
   *
   * `entitlementPct` is omitted (null). A percentage is a claimed share of trust
   * property: recording one would invent an entitlement, and which persons hold
   * what interest is a matter for the trustees and counsel, not for a seed.
   *
   * `verifiedBy` and `approvedByResolutionId` are omitted. Nobody verified these
   * and no resolution approved them; the resolution previously cited here is
   * itself synthetic and speaks to a different generation of beneficiaries
   * (see the R2025_007 row). `governance-provenance-integrity.test.ts` exists
   * because provenance must be real, and the schema's null is the accurate
   * representation of "no approving resolution".
   *
   * `eligibilityRationale` is NOT NULL, so it carries the honest statement
   * instead of the fabricated one it used to carry ("Named primary beneficiary
   * in the trust deed schedule 3") — a claim about an operative instrument that
   * does not exist in this repository.
   */
  await adminDb
    .insert(s.beneficiaries)
    .values([
      { id: fixedId(ID_PREFIX.beneficiary, "B1"), tenantId: T.group, familyMemberId: fixedId(ID_PREFIX.familyMember, "FM_G1_FOUNDER"), trustEntityId: E.trust, beneficiaryClass: "PRIMARY", eligibility: "UNDER_REVIEW", eligibilityRationale: "SYNTHETIC DEMONSTRATION ROW — no eligibility determination has been made and no beneficiary class is defined in any operative instrument in this repository. Recorded as UNDER_REVIEW so the row cannot be read as an entitlement.", conditions: [], effectiveFrom: "2014-03-11" },
      { id: fixedId(ID_PREFIX.beneficiary, "B2"), tenantId: T.group, familyMemberId: fixedId(ID_PREFIX.familyMember, "FM_G1_SPOUSE"), trustEntityId: E.trust, beneficiaryClass: "PRIMARY", eligibility: "UNDER_REVIEW", eligibilityRationale: "SYNTHETIC DEMONSTRATION ROW — no eligibility determination has been made and no beneficiary class is defined in any operative instrument in this repository. Recorded as UNDER_REVIEW so the row cannot be read as an entitlement.", conditions: [], effectiveFrom: "2014-03-11" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.familyVaultItems)
    .values([
      { id: fixedId(ID_PREFIX.vaultItem, "V1"), tenantId: T.group, vaultType: "TRUST", title: "BEYU Family Trust Deed (executed)", description: "Constitutional trust instrument with schedules 1–5.", custodianRole: "TRUSTEE_BOARD", successionInstruction: "Released to successor trustees upon appointment resolution." },
      { id: fixedId(ID_PREFIX.vaultItem, "V2"), tenantId: T.group, vaultType: "FAMILY", title: "BEYU Family Constitution v3", description: "Family values, governance, succession and conflict resolution.", custodianRole: "FAMILY_COUNCIL" },
      { id: fixedId(ID_PREFIX.vaultItem, "V3"), tenantId: T.group, vaultType: "EMERGENCY", title: "Emergency continuity instructions", description: "Sealed instructions for incapacity or succession events.", custodianRole: "FAMILY_COUNCIL", sealedUntil: "2030-01-01" },
      { id: fixedId(ID_PREFIX.vaultItem, "V4"), tenantId: T.group, vaultType: "LEGACY", title: "Founder legacy archive", description: "Historical records, correspondence and family history.", custodianRole: "FAMILY_OFFICE_PRINCIPAL" },
      { id: fixedId(ID_PREFIX.vaultItem, "V5"), tenantId: T.group, vaultType: "CREDENTIAL", title: "Registry of key custodians", description: "Index of credential custody assignments (no secrets stored).", custodianRole: "PLATFORM_ADMIN" },
    ])
    .onConflictDoNothing();

  /* ---------------- foundation ---------------- */
  await adminDb
    .insert(s.foundationPrograms)
    .values([
      { id: fixedId(ID_PREFIX.program, "PRG1"), tenantId: T.foundation, code: "FDN-HEALTH-01", name: "Community maternal health outreach", theme: "HEALTH", countryCode: "TZ", budget: "180000", currency: "USD", spendToDate: "121400", beneficiariesReached: 14820, impactMetric: "Antenatal visits completed", impactValue: "9640", fundingResolutionId: fixedId(ID_PREFIX.resolution, "R2025_014") },
      { id: fixedId(ID_PREFIX.program, "PRG2"), tenantId: T.foundation, code: "FDN-EDU-02", name: "STEM scholarship programme", theme: "EDUCATION", countryCode: "TZ", budget: "95000", currency: "USD", spendToDate: "64200", beneficiariesReached: 240, impactMetric: "Scholars retained to year 2", impactValue: "213" },
      { id: fixedId(ID_PREFIX.program, "PRG3"), tenantId: T.foundation, code: "FDN-AGRI-03", name: "Smallholder resilience initiative", theme: "AGRICULTURE", countryCode: "TZ", budget: "120000", currency: "USD", spendToDate: "38900", beneficiariesReached: 3100, impactMetric: "Yield increase (%)", impactValue: "18" },
    ])
    .onConflictDoNothing();

  /* ---------------- foundation OS registry & operations ---------------- */
  const JUR_TZ = fixedId(ID_PREFIX.jurisdiction, "TZ-NAT");
  await adminDb
    .insert(s.foundationTypes)
    .values(
      [
        ["PRIVATE", "Private foundation", "Funded and controlled by a single source; primarily grantmaking."],
        ["PUBLIC_BENEFIT", "Public-benefit foundation", "Serves a defined public benefit with broad accountability."],
        ["FAMILY", "Family foundation", "Funded by a family; family members participate in governance."],
        ["CORPORATE", "Corporate foundation", "Established and funded by a company; independence rules apply."],
        ["COMMUNITY", "Community foundation", "Place-based; pools funds from many donors."],
        ["OPERATING", "Operating foundation", "Runs its own programs rather than primarily grantmaking."],
        ["GRANTMAKING", "Grantmaking foundation", "Primarily awards grants to other organisations."],
      ].map(([code, name, description]) => ({
        id: fixedId(ID_PREFIX.foundationType, String(code)),
        tenantId: T.foundation,
        code: String(code),
        name: String(name),
        description: String(description),
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundations)
    .values([
      {
        id: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        tenantId: T.foundation,
        legalEntityId: E.foundation,
        code: "BEYU-FDN-01",
        legalName: "BEYU Foundation",
        operatingName: "BEYU Foundation",
        foundationTypeId: fixedId(ID_PREFIX.foundationType, "FAMILY"),
        legalVehicle: "FOUNDATION",
        registrationNumber: "TZ-NGO-00891",
        jurisdictionId: JUR_TZ,
        countryCode: "TZ",
        regulator: "NGO Registrar",
        taxAuthority: "Tanzania Revenue Authority",
        taxStatus: "UNDER_REVIEW",
        fiscalYearEnd: "12-31",
        baseCurrency: "TZS",
        mission: "Advance health, education and resilience for Tanzanian communities.",
        purpose: "Grantmaking and operating programs in health, education and agriculture.",
        foundingDate: "2018-05-22",
        registrationDate: "2018-05-22",
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationTaxRules)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationTaxRule, "TZ_NGO_TAX_001"),
        tenantId: T.foundation,
        code: "TZ-NGO-TAX-001",
        jurisdictionId: JUR_TZ,
        countryCode: "TZ",
        authority: "Tanzania Revenue Authority",
        source: "KN-TZ-ITA (group tax counsel review 2025-07); confirm current statute before reliance",
        ruleVersion: "1.0",
        effectiveFrom: "2024-07-01",
        applicability: "Charitable organisations seeking exemption treatment in Tanzania",
        ruleBody: { notes: "Seed reference only — professional verification required before any filing position." },
        verificationDate: "2026-06-30",
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationTaxProfiles)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationTaxProfile, "BEYU_FDN"),
        tenantId: T.foundation,
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        jurisdictionId: JUR_TZ,
        taxStatus: "UNDER_REVIEW",
        fiscalYearEnd: "12-31",
        assumptions: "Exemption claimed historically; current-year position under professional review.",
        nextReviewAt: "2026-12-31",
        professionalReviewRequired: true,
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationTaxAssessments)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationTaxAssessment, "BEYU_FDN_2026"),
        tenantId: T.foundation,
        code: "TAX-2026-001",
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        taxRuleId: fixedId(ID_PREFIX.foundationTaxRule, "TZ_NGO_TAX_001"),
        activity: "General charitable grantmaking and operating programs",
        taxStatus: "UNDER_REVIEW",
        assumptions: "Rule v1.0 applicability presumed; counsel confirmation outstanding.",
        risks: "Filing on an unconfirmed position risks penalties.",
        professionalReviewRequired: true,
        assessedBy: "SEED",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationObligations)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationObligation, "TZ_NGO_ANNUAL_RETURN"),
        tenantId: T.foundation,
        code: "TZ-NGO-ANNUAL-RETURN",
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        requirement: "File annual activity return with the NGO Registrar",
        authority: "NGO Registrar",
        regulator: "NGO Registrar",
        jurisdictionId: JUR_TZ,
        legalEntityId: E.foundation,
        trigger: "PERIOD",
        frequency: "ANNUAL",
        deadlineRule: { basis: "CALENDAR_DAYS", offset: 90 },
        effectiveFrom: "2024-01-01",
        ownerRole: "FOUNDATION_OFFICER",
        approverRole: "FOUNDATION_DIRECTOR",
        evidenceRequired: true,
        riskRating: "HIGH",
        status: "ACTIVE",
        source: "Internal compliance calendar — verify current filing guide with counsel",
        verificationDate: "2026-06-30",
        nextReviewAt: "2026-12-31",
      },
      {
        id: fixedId(ID_PREFIX.foundationObligation, "TZ_NGO_AUDITED_ACCOUNTS"),
        tenantId: T.foundation,
        code: "TZ-NGO-AUDITED-ACCOUNTS",
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        requirement: "Submit audited annual accounts",
        authority: "NGO Registrar",
        regulator: "NGO Registrar",
        jurisdictionId: JUR_TZ,
        legalEntityId: E.foundation,
        trigger: "FISCAL_YEAR",
        frequency: "ANNUAL",
        deadlineRule: { basis: "MONTHS", offset: 6 },
        effectiveFrom: "2024-01-01",
        ownerRole: "FOUNDATION_OFFICER",
        approverRole: "FOUNDATION_DIRECTOR",
        evidenceRequired: true,
        riskRating: "HIGH",
        status: "ACTIVE",
        source: "Internal compliance calendar — verify current filing guide with counsel",
        verificationDate: "2026-06-30",
        nextReviewAt: "2026-12-31",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationDeadlines)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationDeadline, "TZ_NGO_ANNUAL_RETURN_2026"),
        tenantId: T.foundation,
        obligationId: fixedId(ID_PREFIX.foundationObligation, "TZ_NGO_ANNUAL_RETURN"),
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        periodLabel: "FY2026",
        triggerDate: "2026-07-01",
        dueDate: "2026-09-29",
        reminderSchedule: [90, 60, 30, 14, 7, 3, 1, 0],
        status: "UPCOMING",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationComplianceTasks)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationComplianceTask, "TZ_NGO_ANNUAL_RETURN_2026"),
        tenantId: T.foundation,
        deadlineId: fixedId(ID_PREFIX.foundationDeadline, "TZ_NGO_ANNUAL_RETURN_2026"),
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        code: "TSK-TZ-NGO-ANNUAL-RETURN-FY2026",
        title: "File annual activity return with the NGO Registrar",
        ownerRole: "FOUNDATION_OFFICER",
        status: "OPEN",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.donors)
    .values([
      {
        id: fixedId(ID_PREFIX.donor, "SERENGETI_DEV"),
        tenantId: T.foundation,
        code: "DNR-001",
        displayName: "Serengeti Development Partners Ltd",
        donorType: "CORPORATE",
        countryCode: "TZ",
        dueDiligenceStatus: "CLEARED",
        dueDiligenceAt: new Date("2026-02-10T00:00:00Z"),
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.funds)
    .values([
      {
        id: fixedId(ID_PREFIX.fund, "GENERAL"),
        tenantId: T.foundation,
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        code: "FUND-GENERAL",
        name: "General operating fund",
        fundType: "UNRESTRICTED",
        purpose: "Unrestricted operating support",
        source: "Donations",
        currency: "USD",
        balance: "50000",
        committed: "0",
        status: "ACTIVE",
      },
      {
        id: fixedId(ID_PREFIX.fund, "STEM_RESTRICTED"),
        tenantId: T.foundation,
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        code: "FUND-STEM",
        name: "STEM scholarship restricted fund",
        fundType: "RESTRICTED",
        purpose: "STEM scholarships only",
        source: "Restricted donations",
        currency: "USD",
        balance: "0",
        committed: "0",
        reportingObligations: "Annual scholar-retention report to donors",
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.fundRestrictions)
    .values([
      {
        id: fixedId(ID_PREFIX.fundRestriction, "STEM_PURPOSE"),
        tenantId: T.foundation,
        fundId: fixedId(ID_PREFIX.fund, "STEM_RESTRICTED"),
        restrictionType: "PURPOSE",
        rule: "Disbursements must fund STEM scholarships under program FDN-EDU-02 only.",
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.donations)
    .values([
      {
        id: fixedId(ID_PREFIX.donation, "SERENGETI_2026_Q1"),
        tenantId: T.foundation,
        donorId: fixedId(ID_PREFIX.donor, "SERENGETI_DEV"),
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        fundId: fixedId(ID_PREFIX.fund, "GENERAL"),
        code: "DNT-2026-001",
        amount: "50000",
        currency: "USD",
        receivedAt: "2026-01-20",
        channel: "BANK_TRANSFER",
        status: "ALLOCATED",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.grantees)
    .values([
      {
        id: fixedId(ID_PREFIX.grantee, "ARUSHA_HEALTH_CBO"),
        tenantId: T.foundation,
        code: "GTE-001",
        displayName: "Arusha Community Health Initiative",
        granteeType: "ORGANIZATION",
        countryCode: "TZ",
        registrationRef: "CBO-AR-2019-044",
        dueDiligenceStatus: "CLEARED",
        sanctionsCheckedAt: new Date("2026-03-01T00:00:00Z"),
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.grants)
    .values([
      {
        id: fixedId(ID_PREFIX.grant, "ARUSHA_MATERNAL_2026"),
        tenantId: T.foundation,
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        fundId: fixedId(ID_PREFIX.fund, "GENERAL"),
        programId: fixedId(ID_PREFIX.program, "PRG1"),
        granteeId: fixedId(ID_PREFIX.grantee, "ARUSHA_HEALTH_CBO"),
        code: "GRT-2026-001",
        title: "Maternal outreach scale-up — Arusha",
        amount: "25000",
        currency: "USD",
        budget: { personnel: 12000, supplies: 8000, transport: 3000, monitoring: 2000 },
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        status: "OPPORTUNITY",
        riskRating: "MEDIUM",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationProjects)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationProject, "ARUSHA_OUTREACH"),
        tenantId: T.foundation,
        programId: fixedId(ID_PREFIX.program, "PRG1"),
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        code: "PRJ-2026-001",
        name: "Arusha mobile clinic circuit",
        objectives: "Deliver antenatal visits across 12 wards.",
        geography: "Arusha, Tanzania",
        budget: "25000",
        currency: "USD",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        status: "PLANNED",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationImpactMetrics)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationImpactMetric, "ANTENATAL_VISITS"),
        tenantId: T.foundation,
        programId: fixedId(ID_PREFIX.program, "PRG1"),
        code: "IMP-ANTENATAL",
        name: "Antenatal visits completed",
        level: "OUTPUT",
        unit: "VISITS",
        baseline: "0",
        target: "12000",
        geography: "Arusha, Tanzania",
        beneficiaryScope: "Expectant mothers in 12 wards",
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationImpactMeasurements)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationImpactMeasurement, "ANTENATAL_2026_Q2"),
        tenantId: T.foundation,
        metricId: fixedId(ID_PREFIX.foundationImpactMetric, "ANTENATAL_VISITS"),
        period: "2026-Q2",
        actual: "9640",
        recordedBy: "SEED",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.structureProposals)
    .values([
      {
        id: fixedId(ID_PREFIX.structureProposal, "BEYU_FDN_CURRENT"),
        tenantId: T.foundation,
        code: "STRUCT-CURRENT-001",
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        kind: "CURRENT",
        title: "BEYU Foundation current structure",
        graph: {
          nodes: [
            { id: "BEYU-FT", kind: "TRUST", label: "BEYU Family Trust", jurisdiction: "MU" },
            { id: "BEYU-HOLD", kind: "HOLDING", label: "BEYU Holdings Ltd", jurisdiction: "MU" },
            { id: "BEYU-FDN", kind: "FOUNDATION", label: "BEYU Foundation", jurisdiction: "TZ" },
          ],
          edges: [
            { from: "BEYU-FT", to: "BEYU-HOLD", relation: "OWNS" },
            { from: "BEYU-HOLD", to: "BEYU-FDN", relation: "FUNDS", detail: "Waterfall foundation allocation tier" },
          ],
        },
        rationale: "Baseline structure snapshot for simulation comparisons.",
        status: "APPROVED",
        proposedBy: "SEED",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.employees)
    .values([
      {
        id: fixedId(ID_PREFIX.employee, "FATMA_JUMA"),
        tenantId: T.foundation,
        employeeNo: "BEYU-EMP-00101",
        partyId: fixedId(ID_PREFIX.party, "FATMA_JUMA"),
        legalEntityId: E.foundation,
        positionId: fixedId(ID_PREFIX.position, "P3"),
        workEmail: "foundation.director@beyu.os",
        countryCode: "TZ",
        hireDate: "2021-02-01",
        status: "ACTIVE",
      },
      {
        id: fixedId(ID_PREFIX.employee, "YUSUF_MAKAME"),
        tenantId: T.foundation,
        employeeNo: "BEYU-EMP-00102",
        partyId: fixedId(ID_PREFIX.party, "YUSUF_MAKAME"),
        legalEntityId: E.foundation,
        positionId: fixedId(ID_PREFIX.position, "P4"),
        workEmail: "foundation.ops@beyu.os",
        countryCode: "TZ",
        hireDate: "2022-06-15",
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.foundationWorkforceAssignments)
    .values([
      {
        id: fixedId(ID_PREFIX.foundationAssignment, "FATMA_DIRECTOR"),
        tenantId: T.foundation,
        employeeId: fixedId(ID_PREFIX.employee, "FATMA_JUMA"),
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        assignmentType: "FOUNDATION",
        roleTitle: "Foundation Director",
        responsibilityScope: "Accountable executive for BEYU Foundation operations.",
        effectiveFrom: "2024-01-01",
        status: "ACTIVE",
      },
      {
        id: fixedId(ID_PREFIX.foundationAssignment, "YUSUF_COMPLIANCE"),
        tenantId: T.foundation,
        employeeId: fixedId(ID_PREFIX.employee, "YUSUF_MAKAME"),
        foundationId: fixedId(ID_PREFIX.foundation, "BEYU_FOUNDATION"),
        assignmentType: "COMPLIANCE",
        roleTitle: "Compliance Officer",
        responsibilityScope: "Owns the foundation filing calendar and evidence.",
        effectiveFrom: "2024-01-01",
        status: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.sectorMetrics)
    .values([
      { id: fixedId(ID_PREFIX.sectorMetric, "M1"), tenantId: T.group, sectorCode: "HEALTH", metricCode: "REVENUE_YTD_USD", period: "2025", value: "9640000", unit: "USD", sourceSystem: "BEYU_HEALTH_OS" },
      { id: fixedId(ID_PREFIX.sectorMetric, "M2"), tenantId: T.group, sectorCode: "FINANCE", metricCode: "REVENUE_YTD_USD", period: "2025", value: "12470000", unit: "USD", sourceSystem: "BEYU_FINANCE_OS" },
      { id: fixedId(ID_PREFIX.sectorMetric, "M3"), tenantId: T.group, sectorCode: "AGRICULTURE", metricCode: "REVENUE_YTD_USD", period: "2025", value: "6450000", unit: "USD", sourceSystem: "BEYU_AGRICULTURE_OS" },
      { id: fixedId(ID_PREFIX.sectorMetric, "M4"), tenantId: T.group, sectorCode: "HEALTH", metricCode: "PATIENT_ENCOUNTERS", period: "2025", value: "184220", unit: "COUNT", sourceSystem: "BEYU_HEALTH_OS" },
      { id: fixedId(ID_PREFIX.sectorMetric, "M5"), tenantId: T.group, sectorCode: "FINANCE", metricCode: "ACTIVE_WALLETS", period: "2025", value: "412000", unit: "COUNT", sourceSystem: "BEYU_FINANCE_OS" },
      { id: fixedId(ID_PREFIX.sectorMetric, "M6"), tenantId: T.group, sectorCode: "AGRICULTURE", metricCode: "HECTARES_UNDER_MANAGEMENT", period: "2025", value: "8400", unit: "HA", sourceSystem: "BEYU_AGRICULTURE_OS" },
    ])
    .onConflictDoNothing();

  /* ---------------- documents & knowledge ---------------- */
  await adminDb
    .insert(s.retentionPolicies)
    .values([
      { code: "RET-CORP-10Y", recordType: "CORPORATE_RECORD", jurisdictionCode: "TZ", retentionYears: 10, legalBasis: "Companies Act Cap 212" },
      { code: "RET-TAX-5Y", recordType: "TAX_RECORD", jurisdictionCode: "TZ", retentionYears: 5, legalBasis: "Tax Administration Act 2015 s.35" },
      { code: "RET-HR-7Y", recordType: "EMPLOYMENT_RECORD", jurisdictionCode: "TZ", retentionYears: 7, legalBasis: "Employment and Labour Relations Act 2004" },
      { code: "RET-TRUST-PERM", recordType: "TRUST_INSTRUMENT", jurisdictionCode: "MU", retentionYears: 99, legalBasis: "Trusts Act 2001 (Mauritius)" },
      { code: "RET-CLIN-10Y", recordType: "CLINICAL_RECORD", jurisdictionCode: "TZ", retentionYears: 10, legalBasis: "Health facility record-keeping guideline" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.documents)
    .values([
      { id: fixedId(ID_PREFIX.document, "D1"), tenantId: T.group, fileName: "beyu-family-trust-deed-v1.pdf", fileType: "application/pdf", category: "CONSTITUTIONAL", description: "Executed BEYU Family Trust deed with schedules.", version: "1.0.0", source: "EXTERNAL_COUNSEL", uploadedBy: "FAMILY_OFFICE_PRINCIPAL", effectiveDate: "2014-03-11", entityScope: "BEYU-FT", jurisdictionCode: "MU", classification: "HIGHLY_RESTRICTED", authorityStatus: "AUTHORITATIVE", checksum: sha256("trust-deed-v1"), storageUri: "vault://beyu/trust/deed-v1.pdf", retentionCode: "RET-TRUST-PERM", legalHold: true, approvedBy: "TRUSTEE_BOARD", approvedAt: new Date("2014-03-11T00:00:00Z") },
      { id: fixedId(ID_PREFIX.document, "D2"), tenantId: T.group, fileName: "waterfall-config-v2.1-approval.pdf", fileType: "application/pdf", category: "GOVERNANCE", description: "Board approval pack for waterfall configuration v2.1.", version: "2.1.0", source: "GOVERNANCE_ENGINE", uploadedBy: "CHIEF_GOVERNANCE_OFFICER", effectiveDate: "2025-09-01", entityScope: "BEYU-TZH", jurisdictionCode: "TZ", classification: "RESTRICTED", authorityStatus: "AUTHORITATIVE", checksum: sha256("wf-2.1"), storageUri: "s3://beyu-docs/governance/wf-2.1.pdf", retentionCode: "RET-CORP-10Y", approvedBy: "GROUP_BOARD", approvedAt: new Date("2025-08-14T10:00:00Z") },
      { id: fixedId(ID_PREFIX.document, "D3"), tenantId: T.group, fileName: "tz-transfer-pricing-local-file-2025.pdf", fileType: "application/pdf", category: "TAX", description: "Contemporaneous transfer pricing local file for FY2025.", version: "1.0.0", source: "EXTERNAL_ADVISER", uploadedBy: "GROUP_CFO", effectiveDate: "2025-12-01", entityScope: "BEYU-TZH", jurisdictionCode: "TZ", classification: "RESTRICTED", authorityStatus: "UNDER_REVIEW", checksum: sha256("tp-local-2025"), storageUri: "s3://beyu-docs/tax/tp-2025.pdf", retentionCode: "RET-TAX-5Y" },
      { id: fixedId(ID_PREFIX.document, "D4"), tenantId: T.group, fileName: "beyu-logo-primary.png", fileType: "image/png", category: "BRAND", description: "Canonical BEYU brand mark — authoritative logo asset.", version: "3.0.0", source: "BRAND_OFFICE", uploadedBy: "PLATFORM_ADMIN", effectiveDate: "2024-01-01", classification: "PUBLIC", authorityStatus: "AUTHORITATIVE", checksum: sha256("beyu-logo-v3"), storageUri: "s3://beyu-brand/logo-primary.png", retentionCode: "RET-CORP-10Y" },
      { id: fixedId(ID_PREFIX.document, "D5"), tenantId: T.group, fileName: "isms-statement-of-applicability-v2.xlsx", fileType: "application/vnd.ms-excel", category: "COMPLIANCE", description: "ISO 27001 statement of applicability (self-assessed, not certified).", version: "2.0.0", source: "SECURITY_OFFICE", uploadedBy: "CHIEF_RISK_COMPLIANCE", effectiveDate: "2025-06-01", classification: "CONFIDENTIAL", authorityStatus: "AUTHORITATIVE", checksum: sha256("soa-v2"), storageUri: "s3://beyu-docs/security/soa-v2.xlsx", retentionCode: "RET-CORP-10Y" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.knowledgeSources)
    .values([
      { id: fixedId(ID_PREFIX.knowledge, "K1"), code: "KN-TZ-ITA", title: "Tanzania Income Tax Act Cap 332 — key provisions", domain: "TAX", ownerRole: "GROUP_CFO", jurisdictionCode: "TZ", provenance: "Statute, reviewed by group tax counsel 2025-07", effectiveFrom: "2024-07-01", reviewDate: "2026-06-30", content: "Corporate income tax rate 30%. Capital deductions per the Third Schedule. Donations to approved institutions deductible subject to statutory caps. Transfer pricing governed by the 2018 Regulations requiring contemporaneous documentation.", keywords: ["tax", "tanzania", "deduction", "capital", "transfer pricing"] },
      { id: fixedId(ID_PREFIX.knowledge, "K2"), code: "KN-GOV-WATERFALL", title: "Enterprise distribution waterfall doctrine", domain: "FINANCE", ownerRole: "GROUP_CFO", provenance: "Board-approved treasury policy ENT-FIN-005", effectiveFrom: "2025-09-01", reviewDate: "2026-09-01", content: "Cash is applied in strict tier order: statutory taxes, operating costs, debt service, mandatory reserves, capital allocation, foundation allocation and finally owner or beneficiary distributions. Any deviation requires a board resolution.", keywords: ["waterfall", "distribution", "reserve", "capital", "cash"] },
      { id: fixedId(ID_PREFIX.knowledge, "K3"), code: "KN-AI-GOV", title: "Noelia AI operating boundaries", domain: "AI", ownerRole: "CHIEF_GOVERNANCE_OFFICER", provenance: "Constitution Article 6 and policy CONST-AI-001", effectiveFrom: "2024-01-01", reviewDate: "2026-01-01", content: "Noelia is the single AI identity of the BEYU ecosystem operating on the HIVE runtime. Noelia inherits the requesting user's authority and can never exceed it, never posts financial entries, never alters ownership or beneficiary entitlement, and flags material outputs for human review.", keywords: ["noelia", "hive", "governance", "review", "authority"] },
      { id: fixedId(ID_PREFIX.knowledge, "K4"), code: "KN-SEC-CLASS", title: "Security classification handling standard", domain: "SECURITY", ownerRole: "PLATFORM_ADMIN", provenance: "Security architecture standard SEC-STD-002", effectiveFrom: "2024-01-01", reviewDate: "2026-03-31", content: "PUBLIC, INTERNAL, CONFIDENTIAL, RESTRICTED and HIGHLY_RESTRICTED. Highly restricted data requires named grants, MFA, full audit and encryption with dedicated keys. Family, beneficiary and clinical data default to the highest tiers.", keywords: ["classification", "security", "restricted", "encryption", "access"] },
      { id: fixedId(ID_PREFIX.knowledge, "K5"), code: "KN-HCM-SOT", title: "HCM single source of truth rule", domain: "WORKFORCE", ownerRole: "HCM_DIRECTOR", provenance: "Constitution Article 2", effectiveFrom: "2024-01-01", reviewDate: "2026-06-30", content: "One employee master identifier exists for the entire ecosystem. Sector OSs consume governed HCM data and may not create independent employee masters. Finance OS consumes authorised workforce outputs and remains authoritative for financial consequences.", keywords: ["employee", "workforce", "master", "hcm", "truth"] },
    ])
    .onConflictDoNothing();

  /* ---------------- registries ---------------- */
  await adminDb
    .insert(s.osRegistry)
    .values([
      { id: fixedId(ID_PREFIX.osRegistry, "BEYU_OS"), code: "BEYU_OS", name: "BEYU OS", kind: "CONTROL_PLANE", purpose: "Global enterprise control plane governing the entire BEYU ecosystem.", ownerRole: "GROUP_CEO", authorityScope: "ENTERPRISE_WIDE", dataAuthority: ["IDENTITY", "ORGANIZATION", "OWNERSHIP", "GOVERNANCE", "POLICY", "AUDIT", "RISK", "COMPLIANCE", "CAPITAL", "DOCUMENTS", "AI_IDENTITY"], dependencies: [], apis: ["/api/v1/*"], events: ["*"], complianceFrameworks: ["ISO27001", "SOC2", "GDPR"], classification: "RESTRICTED" },
      { id: fixedId(ID_PREFIX.osRegistry, "HCM"), code: "SHARED_HCM", name: "Human Capital Management", kind: "SHARED_CAPABILITY", purpose: "Single source of truth for the workforce lifecycle.", ownerRole: "HCM_DIRECTOR", authorityScope: "ENTERPRISE_WIDE", dataAuthority: ["EMPLOYEE_MASTER", "POSITION", "EMPLOYMENT_EVENT"], dependencies: ["BEYU_OS"], apis: ["/api/v1/hcm/employees"], events: ["EMPLOYEE_CREATED", "EMPLOYMENT_CHANGED"], complianceFrameworks: ["TZ_LABOUR", "GDPR"] },
      { id: fixedId(ID_PREFIX.osRegistry, "FAMILY_OFFICE"), code: "SHARED_FAMILY_OFFICE", name: "Family Office", kind: "SHARED_CAPABILITY", purpose: "Family governance, lineage, beneficiaries, vaults and succession — a first-class BEYU OS capability, never a separate OS.", ownerRole: "FAMILY_OFFICE_PRINCIPAL", authorityScope: "ENTERPRISE_WIDE", dataAuthority: ["FAMILY_REGISTRY", "BENEFICIARY", "FAMILY_VAULT"], dependencies: ["BEYU_OS", "SHARED_GOVERNANCE"], apis: ["/api/v1/family/*"], events: ["BENEFICIARY_VERIFIED", "FAMILY_RESOLUTION_APPROVED"], complianceFrameworks: ["MU_TRUSTS_ACT", "AML_KYC"], classification: "HIGHLY_RESTRICTED" },
      { id: fixedId(ID_PREFIX.osRegistry, "SEARCH"), code: "SHARED_SEARCH", name: "Shared Search", kind: "SHARED_CAPABILITY", purpose: "One governed cross-OS full-text search over records the principal can already read. A shared BEYU OS capability — never a Search OS: it owns no data, adds no index of its own beyond the FTS columns on existing tables, grants no new capability, and every result is a live governed read through /api/v1/search.", ownerRole: "PLATFORM_ADMIN", authorityScope: "ENTERPRISE_WIDE", dataAuthority: [], dependencies: ["BEYU_OS"], apis: ["/api/v1/search"], events: [], complianceFrameworks: [] },
      { id: fixedId(ID_PREFIX.osRegistry, "FINANCE_OS"), code: "FINANCE_OS", name: "BEYU Finance OS", kind: "SECTOR_OS", purpose: "Authoritative domain for financial consequences, treasury, capital, waterfall and tax strategy intelligence.", ownerRole: "GROUP_CFO", authorityScope: "FINANCIAL_CONSEQUENCE", dataAuthority: ["LEDGER", "TREASURY", "CAPITAL", "WATERFALL", "TAX_POSITION"], dependencies: ["BEYU_OS", "SHARED_HCM"], apis: ["/api/v1/finance/*"], events: ["PAYMENT_POSTED", "WATERFALL_EXECUTED", "TAX_STRATEGY_APPROVED"], complianceFrameworks: ["IFRS", "TRA", "AML_KYC"] },
      { id: fixedId(ID_PREFIX.osRegistry, "HEALTH_OS"), code: "HEALTH_OS", name: "BEYU Health OS", kind: "SECTOR_OS", purpose: "Healthcare operations: EHR, clinical workflows, pharmacy, laboratory, claims and clinical AI.", ownerRole: "SECTOR_OPERATOR", authorityScope: "CLINICAL_OPERATIONS", dataAuthority: ["PATIENT_RECORD", "ENCOUNTER", "CLINICAL_ORDER"], dependencies: ["BEYU_OS", "SHARED_HCM", "FINANCE_OS"], apis: ["/api/v1/health/*"], events: ["ENCOUNTER_CREATED", "CLAIM_SUBMITTED"], complianceFrameworks: ["FHIR", "DICOM", "ICD11", "MTUHA", "DHIS2", "NHIF", "TMDA"], classification: "RESTRICTED" },
      { id: fixedId(ID_PREFIX.osRegistry, "AGRI_OS"), code: "AGRICULTURE_OS", name: "BEYU Agriculture OS", kind: "SECTOR_OS", purpose: "Agricultural operations: land, crop cycles, inputs, yield and supply chain.", ownerRole: "SECTOR_OPERATOR", authorityScope: "AGRICULTURAL_OPERATIONS", dataAuthority: ["FARM_BLOCK", "CROP_CYCLE", "HARVEST"], dependencies: ["BEYU_OS", "FINANCE_OS", "SHARED_HCM"], apis: ["/api/v1/agriculture/*"], events: ["HARVEST_RECORDED"], complianceFrameworks: ["TZ_AGRI"], lifecycle: "ACTIVE" },
      { id: fixedId(ID_PREFIX.osRegistry, "FOUNDATION_OPERATIONS"), code: "SHARED_FOUNDATION_OPERATIONS", name: "Foundation Operations", kind: "SHARED_CAPABILITY", purpose: "Governed nonprofit operations capability serving the separate BEYU Foundation sister organization; never a subsidiary or Sector OS.", ownerRole: "FOUNDATION_DIRECTOR", authorityScope: "NONPROFIT_OPERATIONS", dataAuthority: ["FOUNDATION", "FORMATION_CASE", "STRUCTURE", "FOUNDATION_TAX", "FOUNDATION_COMPLIANCE", "DONOR", "FUND", "GRANT", "PROGRAMME", "PROJECT", "BENEFICIARY", "PROCUREMENT", "FOUNDATION_ASSET", "FOUNDATION_INVESTMENT", "SAFEGUARDING", "IMPACT_MEASURE", "FOUNDATION_ASSIGNMENT"], dependencies: ["BEYU_OS", "FINANCE_OS", "SHARED_HCM", "HIVE_RUNTIME"], apis: ["/api/v1/foundation/*"], events: ["FOUNDATION_REGISTERED", "GRANT_APPROVED", "GRANT_DISBURSED", "DEADLINE_MISSED", "ESCALATION_RAISED", "PROGRAMME_FUNDED"], complianceFrameworks: ["TZ_NGO_ACT"], lifecycle: "ACTIVE" },
      { id: fixedId(ID_PREFIX.osRegistry, "HIVE"), code: "HIVE_RUNTIME", name: "HIVE AI Runtime", kind: "AI_RUNTIME", purpose: "Runtime intelligence: model routing, RAG, tool calling, evaluation and monitoring under BEYU OS governance.", ownerRole: "CHIEF_GOVERNANCE_OFFICER", authorityScope: "AI_EXECUTION", dataAuthority: ["AI_DECISION_RECORD", "PROMPT_VERSION", "MODEL_VERSION"], dependencies: ["BEYU_OS"], apis: ["/api/v1/ai/noelia"], events: ["AI_DECISION_RECORDED", "AI_DECISION_REVIEWED"], complianceFrameworks: ["ISO42001"] },
      { id: fixedId(ID_PREFIX.osRegistry, "MINING_GOVERNANCE"), code: "SHARED_MINING_GOVERNANCE", name: "Mining Governance (proposed)", kind: "SHARED_CAPABILITY", purpose: "Draft regulated-activity governance capability for the existing mining legal entity; explicitly not a Sector OS.", ownerRole: "GROUP_CEO", authorityScope: "MINING_GOVERNANCE", dataAuthority: [], dependencies: ["BEYU_OS", "FINANCE_OS"], apis: [], events: [], complianceFrameworks: ["TZ_MINING_ACT"], lifecycle: "DRAFT" },
      { id: fixedId(ID_PREFIX.osRegistry, "UJENZI_OS"), code: "UJENZI_OS", name: "BEYU Ujenzi OS", kind: "SECTOR_OS", purpose: "Construction operations: projects, sites, phases, milestones, governed BOQ versions, cost control (estimate/budget/committed/actual/forecast), procurement, materials, equipment, site diaries, quality, HSE, variations, claims, payment certificates and handover. Finance OS remains the only journal writer; CAP_POSTING LOCKED.", ownerRole: "SECTOR_OPERATOR", authorityScope: "CONSTRUCTION_OPERATIONS", dataAuthority: ["CONSTRUCTION_PROJECT", "PROJECT_SITE", "BOQ", "COST_RECORD", "PURCHASE_ORDER", "CONSTRUCTION_NCR", "HSE_INCIDENT", "VARIATION", "CONSTRUCTION_CLAIM", "PAYMENT_CERTIFICATE", "PUNCH_ITEM"], dependencies: ["BEYU_OS", "FINANCE_OS", "SHARED_HCM"], apis: ["/api/v1/ujenzi/*"], events: ["PROJECT_CREATED", "PROJECT_HANDED_OVER", "BOQ_APPROVED", "PURCHASE_ORDER_APPROVED", "MATERIAL_RECEIVED", "NCR_CREATED", "NCR_CLOSED", "HSE_INCIDENT_RECORDED", "VARIATION_REQUESTED", "VARIATION_APPROVED", "CLAIM_SUBMITTED", "PAYMENT_CERTIFIED"], complianceFrameworks: ["TZ_OSHA", "TZ_CONTRACT_ACT"], lifecycle: "ACTIVE" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.sourceOfTruth)
    .values(
      [
        ["Identity", "BEYU_OS", "identity.users / identity.parties", ["ALL"]],
        ["Employees", "SHARED_HCM", "people.employees", ["FINANCE_OS", "HEALTH_OS", "AGRICULTURE_OS", "SHARED_FOUNDATION_OPERATIONS", "UJENZI_OS"]],
        ["Organizations", "BEYU_OS", "core.org_units", ["ALL"]],
        ["Legal Entities", "BEYU_OS", "core.legal_entities", ["ALL"]],
        ["Ownership", "BEYU_OS", "core.ownership_records", ["FINANCE_OS"]],
        ["Governance", "BEYU_OS", "governance.resolutions", ["ALL"]],
        ["Policies", "BEYU_OS", "governance.policies", ["ALL"]],
        ["Risk", "BEYU_OS", "assurance.risks", ["ALL"]],
        ["Compliance", "BEYU_OS", "assurance.compliance_obligations", ["ALL"]],
        ["Financial consequences", "FINANCE_OS", "finance.journal_entries", ["ALL"]],
        ["Tax positions", "FINANCE_OS", "finance.tax_strategies", ["ALL"]],
        ["Healthcare operations", "HEALTH_OS", "health.encounters", ["BEYU_OS"]],
        ["Agricultural operations", "AGRICULTURE_OS", "agriculture.crop_cycles", ["BEYU_OS"]],
        ["Foundation operations", "SHARED_FOUNDATION_OPERATIONS", "foundation.* (registry, formation, tax, compliance, donors, funds, grants, programs, impact)", ["BEYU_OS"]],
        ["Construction operations", "UJENZI_OS", "ujenzi_projects, ujenzi_boqs, ujenzi_cost_records, ujenzi_ncrs, ujenzi_payment_certificates", ["BEYU_OS"]],
        ["Family governance", "SHARED_FAMILY_OFFICE", "people.family_members / beneficiaries", ["BEYU_OS"]],
        ["AI identity", "BEYU_OS", "Noelia (single AI identity)", ["ALL"]],
        ["AI runtime", "HIVE_RUNTIME", "platform.ai_decisions", ["ALL"]],
        ["Audit", "BEYU_OS", "platform.audit_log", ["ALL"]],
        ["Documents", "BEYU_OS", "platform.documents", ["ALL"]],
      ].map(([capability, os, store, consumers]) => ({
        id: fixedId(ID_PREFIX.sot, String(capability)),
        capability: String(capability),
        authoritativeOs: String(os),
        authoritativeStore: String(store),
        consumers: consumers as string[],
        duplicationAllowed: false,
        notes: "Sector extensions permitted; competing masters prohibited (Constitution Art. 2).",
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.integrations)
    .values([
      { id: fixedId(ID_PREFIX.integration, "I1"), tenantId: T.group, code: "INT-TRA-EFD", name: "Tanzania Revenue Authority e-filing", provider: "TRA", category: "TAX_AUTHORITY", protocol: "REST", standard: "OPENAPI", authType: "MTLS", secretRef: "vault://beyu/integrations/tra", ownerRole: "GROUP_CFO", slaUptimePct: "99.10" },
      { id: fixedId(ID_PREFIX.integration, "I2"), tenantId: T.group, code: "INT-NHIF-CLAIMS", name: "NHIF claims gateway", provider: "NHIF", category: "REGULATOR", protocol: "REST", standard: "OPENAPI", authType: "OAUTH2", secretRef: "vault://beyu/integrations/nhif", ownerRole: "SECTOR_OPERATOR", slaUptimePct: "98.40" },
      { id: fixedId(ID_PREFIX.integration, "I3"), tenantId: T.group, code: "INT-CRDB-ISO20022", name: "CRDB corporate banking", provider: "CRDB", category: "BANK", protocol: "SFTP", standard: "ISO20022", authType: "MTLS", secretRef: "vault://beyu/integrations/crdb", ownerRole: "GROUP_CFO", slaUptimePct: "99.80" },
      { id: fixedId(ID_PREFIX.integration, "I4"), tenantId: T.group, code: "INT-DHIS2", name: "DHIS2 national health reporting", provider: "MoH", category: "HEALTH", protocol: "REST", standard: "DHIS2", authType: "OAUTH2", secretRef: "vault://beyu/integrations/dhis2", ownerRole: "SECTOR_OPERATOR", slaUptimePct: "97.60" },
      { id: fixedId(ID_PREFIX.integration, "I5"), tenantId: T.group, code: "INT-OIDC-IDP", name: "Enterprise identity provider", provider: "Okta", category: "IDP", protocol: "REST", standard: "OIDC", authType: "OIDC", secretRef: "vault://beyu/integrations/idp", ownerRole: "PLATFORM_ADMIN", slaUptimePct: "99.95" },
      { id: fixedId(ID_PREFIX.integration, "I6"), tenantId: T.group, code: "INT-FHIR-LAB", name: "Reference laboratory FHIR exchange", provider: "EA Diagnostics", category: "HEALTH", protocol: "REST", standard: "FHIR", authType: "OAUTH2", secretRef: "vault://beyu/integrations/lab", ownerRole: "SECTOR_OPERATOR", slaUptimePct: "98.90" },
    ])
    .onConflictDoNothing();

  /* ---------------- Government Integration Fabric registry ---------------- */
  // ONE canonical registry (government_agencies). Statuses record the HONEST
  // current external reality — verified official contracts vs pending ones —
  // and are runtime-immutable (0036): only this governed admin path writes them.
  //   TRA_VFD / NHIF / DHIS2: official interface verified (docs recorded);
  //     credentials are external prerequisites → EXTERNAL_BLOCKED with reason.
  //   NIDA:  no public contract; requires signed agreement → CONTRACT_PENDING.
  //   BRELA/TMDA/NSSF/WCF/OSHA/PSSSF: portal only, no published API → CONTRACT_PENDING.
  //   MOCK_GOV_SANDBOX: pipeline-proving mock, capped at SANDBOX_READY.
  await adminDb
    .insert(s.governmentAgencies)
    .values([
      { code: "TRA_VFD", name: "Tanzania Revenue Authority — Virtual Fiscal Device (EFDMS)", countryCode: "TZ", category: "TAX_AUTHORITY", consumers: ["FINANCE_OS", "AGRICULTURE_OS"], integrationStatus: "EXTERNAL_BLOCKED", interfaceKind: "HTTP_XML", officialDocsUrl: "https://www.tra.go.tz/index.php/e-fiscal-devices-efd", authModel: "SIGNED_XML", credentialRefs: ["BEYU_TRA_VFD_BASE_URL", "BEYU_TRA_VFD_TIN", "BEYU_TRA_VFD_CERT_KEY", "BEYU_TRA_VFD_CERT_SERIAL", "BEYU_TRA_VFD_PRIVATE_KEY_REF"], blockedReason: "TRA VFD onboarding required: TRA issues the certificate, certkey and TIN binding to the taxpayer entity. No credentials issued to BEYU yet." },
      { code: "NHIF", name: "National Health Insurance Fund — facility integration", countryCode: "TZ", category: "HEALTH_INSURER", consumers: ["HEALTH_OS"], integrationStatus: "EXTERNAL_BLOCKED", interfaceKind: "REST_JSON", officialDocsUrl: "https://www.nhif.or.tz", authModel: "BASIC_THEN_TOKEN", credentialRefs: ["BEYU_NHIF_BASE_URL", "BEYU_NHIF_FACILITY_CODE", "BEYU_NHIF_USERNAME_REF", "BEYU_NHIF_PASSWORD_REF"], blockedReason: "NHIF issues per-facility credentials during facility onboarding. No facility credentials issued to BEYU yet." },
      { code: "NIDA", name: "National Identification Authority — NIN verification", countryCode: "TZ", category: "IDENTITY_AUTHORITY", consumers: ["BEYU_OS", "HEALTH_OS", "HCM"], integrationStatus: "CONTRACT_PENDING", interfaceKind: "NONE_PUBLISHED", officialDocsUrl: "https://www.nida.go.tz", authModel: "UNVERIFIED", credentialRefs: ["BEYU_NIDA_GOVESB_URL", "BEYU_NIDA_CLIENT_CERT_REF", "BEYU_NIDA_AGREEMENT_REF"] },
      { code: "BRELA", name: "Business Registrations and Licensing Agency — company verification", countryCode: "TZ", category: "COMPANY_REGISTRY", consumers: ["BEYU_OS", "FINANCE_OS"], integrationStatus: "CONTRACT_PENDING", interfaceKind: "PORTAL_ONLY", officialDocsUrl: "https://ors.brela.go.tz", authModel: "UNVERIFIED", credentialRefs: [] },
      { code: "DHIS2", name: "DHIS2 national health reporting (aggregate)", countryCode: "TZ", category: "HEALTH_REPORTING", consumers: ["HEALTH_OS"], integrationStatus: "EXTERNAL_BLOCKED", interfaceKind: "REST_JSON", officialDocsUrl: "https://docs.dhis2.org", authModel: "PAT", credentialRefs: ["BEYU_DHIS2_BASE_URL", "BEYU_DHIS2_USERNAME_REF", "BEYU_DHIS2_PAT_REF", "BEYU_DHIS2_ORG_UNIT"], blockedReason: "DHIS2 Web API contract is public; authorization onto the national instance (URL, credentials, orgUnit/dataSet assignment) is issued by the Ministry of Health. Not issued to BEYU yet." },
      { code: "TMDA", name: "Tanzania Medicines and Medical Devices Authority", countryCode: "TZ", category: "REGULATOR", consumers: ["HEALTH_OS"], integrationStatus: "CONTRACT_PENDING", interfaceKind: "PORTAL_ONLY", officialDocsUrl: "https://www.tmda.go.tz", authModel: "UNVERIFIED", credentialRefs: [] },
      { code: "NSSF", name: "National Social Security Fund", countryCode: "TZ", category: "SOCIAL_SECURITY", consumers: ["HCM", "FINANCE_OS"], integrationStatus: "CONTRACT_PENDING", interfaceKind: "PORTAL_ONLY", officialDocsUrl: "https://www.nssf.go.tz", authModel: "UNVERIFIED", credentialRefs: [] },
      { code: "WCF", name: "Workers Compensation Fund", countryCode: "TZ", category: "SOCIAL_SECURITY", consumers: ["HCM", "HEALTH_OS"], integrationStatus: "CONTRACT_PENDING", interfaceKind: "PORTAL_ONLY", officialDocsUrl: "https://www.wcf.go.tz", authModel: "UNVERIFIED", credentialRefs: [] },
      { code: "OSHA", name: "Occupational Safety and Health Authority", countryCode: "TZ", category: "SAFETY_AUTHORITY", consumers: ["HCM"], integrationStatus: "CONTRACT_PENDING", interfaceKind: "PORTAL_ONLY", officialDocsUrl: "https://www.osha.go.tz", authModel: "UNVERIFIED", credentialRefs: [] },
      { code: "PSSSF", name: "Public Service Social Security Fund", countryCode: "TZ", category: "SOCIAL_SECURITY", consumers: ["HCM"], integrationStatus: "CONTRACT_PENDING", interfaceKind: "PORTAL_ONLY", officialDocsUrl: "https://www.psssf.go.tz", authModel: "UNVERIFIED", credentialRefs: [] },
      { code: "MOCK_GOV_SANDBOX", name: "BEYU Government Sandbox (mock — pipeline verification only)", countryCode: "TZ", category: "OTHER_MDA", consumers: ["TESTS"], integrationStatus: "SANDBOX_READY", interfaceKind: "REST_JSON", authModel: "NONE", credentialRefs: [], sandboxEvidence: "tests/government — gateway pipeline suite (policy, idempotency, fail-closed states, RLS, audit) runs against this adapter in CI." },
    ])
    .onConflictDoNothing();

  /* ---------------- Federation & Trust (0071) — shared capability, TZ profile ----------------
   * ONE shared capability; Tanzania is the first JURISDICTION PROFILE. Data lives in
   * src/db/federation-data (never in federation-core source). Every row is seeded
   * FAIL-CLOSED: REGISTERED/CLASSIFIED lifecycle, verification REGISTERED, api
   * UNVERIFIED, cost UNKNOWN_COST, GovESB UNKNOWN, reconciliation PENDING. No
   * connectors, credentials, agreements, LIVE/FREE_CONFIRMED claims or evidence
   * are created here — production states are migration- and engine-gated and
   * require recorded human approval. Cross-plane links (legacyAgencyCode) reuse
   * the existing 0036 registry; nothing is duplicated.
   */
  await adminDb
    .insert(s.federationJurisdictions)
    .values([
      {
        code: TZ_JURISDICTION.code,
        name: TZ_JURISDICTION.name,
        kind: TZ_JURISDICTION.kind,
        status: TZ_JURISDICTION.status,
        countryCode: TZ_JURISDICTION.countryCode,
        governmentStructure: TZ_JURISDICTION.governmentStructure,
        authorityDirectorySource: TZ_JURISDICTION.authorityDirectorySource,
        legalFrameworkReferences: [...TZ_JURISDICTION.legalFrameworkReferences],
        dataProtectionFramework: TZ_JURISDICTION.dataProtectionFramework,
        identityFramework: TZ_JURISDICTION.identityFramework,
        integrationRegime: { ...TZ_JURISDICTION.integrationRegime, requirements: [...TZ_JURISDICTION.integrationRegime.requirements] },
        networkRequirements: [...TZ_JURISDICTION.networkRequirements],
        trustServices: [...TZ_JURISDICTION.trustServices],
        dataResidency: { ...TZ_JURISDICTION.dataResidency },
        crossBorderInterfaces: [...TZ_JURISDICTION.crossBorderInterfaces],
        profileVersion: TZ_JURISDICTION.profileVersion,
        notes: TZ_JURISDICTION.notes,
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.federationDomains)
    .values(
      TZ_DOMAINS.map((d) => ({
        jurisdictionCode: "TZ",
        code: d.code,
        displayName: d.displayName,
        parentCode: d.parentCode ?? null,
      })),
    )
    .onConflictDoNothing();

  await adminDb
    .insert(s.federationLegalBases)
    .values(TZ_LEGAL_BASES.map(toLegalBasisRow))
    .onConflictDoNothing();

  const fedAuthorityRows = [
    ...TZ_AUTHORITIES.map(toNationalAuthorityRow),
    ...TZ_REGIONS.map(toRegionRow),
    ...TZ_LGAS.map(toLgaRow),
  ];
  await adminDb
    .insert(s.federationAuthorities)
    .values(fedAuthorityRows)
    .onConflictDoNothing();

  const fedAuthorityIdByCode = new Map(fedAuthorityRows.map((r) => [r.code, r.id] as const));
  const fedServiceRows = TZ_SERVICES.flatMap((svc) => {
    const authorityId = fedAuthorityIdByCode.get(svc.authorityCode);
    if (!authorityId) {
      console.warn(`federation seed: skipping service ${svc.code} — unknown authority ${svc.authorityCode}`);
      return [];
    }
    return [toServiceRow(svc, authorityId)];
  });
  await adminDb
    .insert(s.federationServices)
    .values(fedServiceRows)
    .onConflictDoNothing();

  await adminDb
    .insert(s.federationCapabilities)
    .values(toCapabilityRows())
    .onConflictDoNothing();

  await adminDb
    .insert(s.metricDefinitions)
    .values([
      { code: "KPI-LIQUIDITY-USD", name: "Consolidated liquidity", definition: "Sum of treasury balances translated to USD at period-end rates.", domain: "FINANCE", sourceOfTruth: "FINANCE_OS/treasury_positions", ownerRole: "GROUP_CFO", calculation: "Σ base_currency_balance where as_of = period end", period: "MONTHLY", unit: "USD" },
      { code: "KPI-CAPITAL-PIPELINE", name: "Capital pipeline value", definition: "Total value of capital requests not yet rejected.", domain: "FINANCE", sourceOfTruth: "FINANCE_OS/capital_requests", ownerRole: "GROUP_CFO", calculation: "Σ amount where status ≠ REJECTED", period: "MONTHLY", unit: "USD" },
      { code: "KPI-RISK-BREACH", name: "Risks above appetite", definition: "Count of risks whose residual score exceeds the approved appetite threshold.", domain: "RISK", sourceOfTruth: "BEYU_OS/risks", ownerRole: "CHIEF_RISK_COMPLIANCE", calculation: "count(residual_likelihood × residual_impact > appetite_threshold)", period: "MONTHLY", unit: "COUNT" },
      { code: "KPI-COMPLIANCE-RATE", name: "Compliance rate", definition: "Share of assessed obligations in a COMPLIANT state.", domain: "COMPLIANCE", sourceOfTruth: "BEYU_OS/compliance_assessments", ownerRole: "CHIEF_RISK_COMPLIANCE", calculation: "compliant ÷ assessed", period: "QUARTERLY", unit: "PERCENT" },
      { code: "KPI-HEADCOUNT", name: "Active headcount", definition: "Active employees in the single HCM master.", domain: "WORKFORCE", sourceOfTruth: "SHARED_HCM/employees", ownerRole: "HCM_DIRECTOR", calculation: "count(status = ACTIVE)", period: "MONTHLY", unit: "COUNT" },
      { code: "KPI-AI-REVIEW", name: "AI decisions pending human review", definition: "Material AI outputs awaiting the mandated human accountability step.", domain: "AI", sourceOfTruth: "HIVE_RUNTIME/ai_decisions", ownerRole: "CHIEF_GOVERNANCE_OFFICER", calculation: "count(human_review_required AND reviewed_by IS NULL)", period: "DAILY", unit: "COUNT" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.dataAssets)
    .values([
      { id: fixedId(ID_PREFIX.dataAsset, "DA1"), code: "DA-IDENTITY", name: "Identity master", domain: "IDENTITY", systemOfRecord: "BEYU_OS", ownerRole: "PLATFORM_ADMIN", stewardRole: "CHIEF_GOVERNANCE_OFFICER", classification: "CONFIDENTIAL", containsPersonalData: true, lawfulBasis: "CONTRACT", retentionCode: "RET-CORP-10Y", lineageDownstream: ["DA-EMPLOYEE", "DA-FAMILY"], qualityRules: ["email unique", "party linked", "no orphan session"] },
      { id: fixedId(ID_PREFIX.dataAsset, "DA2"), code: "DA-EMPLOYEE", name: "Employee master", domain: "WORKFORCE", systemOfRecord: "SHARED_HCM", ownerRole: "HCM_DIRECTOR", stewardRole: "HCM_DIRECTOR", classification: "RESTRICTED", containsPersonalData: true, lawfulBasis: "CONTRACT", retentionCode: "RET-HR-7Y", lineageUpstream: ["DA-IDENTITY"], qualityRules: ["one employee per party", "employee_no unique"] },
      { id: fixedId(ID_PREFIX.dataAsset, "DA3"), code: "DA-OWNERSHIP", name: "Ownership registry", domain: "ORGANIZATION", systemOfRecord: "BEYU_OS", ownerRole: "CHIEF_GOVERNANCE_OFFICER", stewardRole: "GROUP_CFO", classification: "RESTRICTED", retentionCode: "RET-CORP-10Y", qualityRules: ["economic ≤ 100 per entity per period", "provenance mandatory"] },
      { id: fixedId(ID_PREFIX.dataAsset, "DA4"), code: "DA-FAMILY", name: "Family & beneficiary registry", domain: "FAMILY_OFFICE", systemOfRecord: "SHARED_FAMILY_OFFICE", ownerRole: "FAMILY_OFFICE_PRINCIPAL", stewardRole: "CHIEF_GOVERNANCE_OFFICER", classification: "HIGHLY_RESTRICTED", containsPersonalData: true, lawfulBasis: "LEGITIMATE_INTEREST_TRUST_ADMIN", retentionCode: "RET-TRUST-PERM", lineageUpstream: ["DA-IDENTITY"], qualityRules: ["lineage verified before eligibility", "entitlement ≤ 100"] },
      { id: fixedId(ID_PREFIX.dataAsset, "DA5"), code: "DA-AUDIT", name: "Enterprise audit ledger", domain: "AUDIT", systemOfRecord: "BEYU_OS", ownerRole: "AUDITOR", stewardRole: "CHIEF_GOVERNANCE_OFFICER", classification: "RESTRICTED", retentionCode: "RET-CORP-10Y", qualityRules: ["append only", "hash chain intact"] },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.architectureDecisions)
    .values([
      { id: fixedId(ID_PREFIX.adr, "ADR1"), adrNumber: 1, title: "BEYU OS is the single enterprise control plane", status: "ACCEPTED", context: "Multiple sector initiatives risked creating competing control planes for identity, governance and audit.", decision: "All enterprise-wide capabilities are implemented once in BEYU OS and consumed by Sector OSs through governed APIs, events and policies.", consequences: "Sector OSs are lighter and must integrate; enterprise capabilities gain a single hardening path.", alternatives: "Federated per-sector platforms (rejected: duplication, divergent truth, audit gaps).", securityAnalysis: "One identity, one authorization model, one audit ledger reduces attack surface and blind spots.", complianceAnalysis: "Single evidence trail for ISO/SOC/GDPR-aligned controls.", rollbackPlan: "None required; boundary reasserted through the OS registry.", decidedBy: "Architecture Review Board", decidedOn: "2024-01-15" },
      { id: fixedId(ID_PREFIX.adr, "ADR2"), adrNumber: 2, title: "Family Office is a first-class BEYU OS capability, not a separate OS", status: "ACCEPTED", context: "A standalone Family Office OS was proposed.", decision: "Family Office remains inside BEYU OS with the highest classification tier and dedicated governance bodies.", consequences: "Family data inherits enterprise identity, audit and policy; no duplicate masters.", alternatives: "Separate OS (rejected: duplicate identity and governance, weaker audit).", securityAnalysis: "HIGHLY_RESTRICTED classification with named grants and MFA.", complianceAnalysis: "Trust law and privacy obligations centrally evidenced.", rollbackPlan: "Not applicable.", decidedBy: "Group Board", decidedOn: "2024-02-08" },
      { id: fixedId(ID_PREFIX.adr, "ADR3"), adrNumber: 3, title: "Tax Strategy Intelligence lives inside Finance OS", status: "ACCEPTED", context: "Proposal for a dedicated Tax OS.", decision: "Tax intelligence, calculation, compliance and governance workflows are Finance OS capabilities with jurisdiction-scoped knowledge.", consequences: "Prevents OS proliferation and keeps financial consequence authority unified.", alternatives: "Separate Tax OS (rejected).", securityAnalysis: "Tax positions inherit finance controls and maker/checker.", complianceAnalysis: "Jurisdiction gating prevents cross-border misapplication of national rules.", rollbackPlan: "Not applicable.", decidedBy: "Architecture Review Board", decidedOn: "2024-04-22" },
      { id: fixedId(ID_PREFIX.adr, "ADR4"), adrNumber: 4, title: "Hash-chained append-only audit ledger", status: "ACCEPTED", context: "Audit integrity must be demonstrable to regulators and auditors.", decision: "Audit and event records are append-only and hash-chained; verification is exposed as a system self-test.", consequences: "Mutations become detectable; storage grows monotonically and is partitioned over time.", alternatives: "Standard mutable audit table (rejected: not tamper-evident).", securityAnalysis: "Provides non-repudiation and detection of retro-active tampering.", complianceAnalysis: "Supports ISO 27001 A.8.15 and SOC 2 CC7 evidence expectations.", rollbackPlan: "Chain can be re-anchored with a documented genesis event.", decidedBy: "Architecture Review Board", decidedOn: "2024-06-30" },
      { id: fixedId(ID_PREFIX.adr, "ADR5"), adrNumber: 5, title: "Life insurance is governed inside the Family Office as Protection & Insurance — never an Insurance OS", status: "ACCEPTED", context: "Family-office life-insurance protection, succession liquidity and claims needed a first-class record set. A standalone Insurance OS was considered and refused: it would duplicate identity, governance, documents, audit and Finance, and fragment the family wealth picture the Family Office exists to consolidate.", decision: "A governed Protection & Insurance capability inside BEYU OS → Family Office (schema family-office-protection.ts, engine family/office/protection-insurance, API /api/v1/family-office/protection/*): policies with the five ownership roles recorded separately, insurance beneficiary designations DISTINCT from the trust register, premium obligations, reviews, a claims ledger with a monotonic proceeds machine, and deterministic explainable protection-gap assessments. Death benefits are contingent protection and can never be summed into wealth or liquidity; only recorded-received proceeds enter liquidity. Finance OS stays the sole accounting authority (CAP_POSTING not referenced by the domain); HCM stays canonical for employee identity; Risk stays canonical for risk; documents, events and audit are consumed, never duplicated.", consequences: "One more additive Family Office domain on the shared kernel; cross-currency aggregates are refused; legal/tax outcomes are recorded as cited professional review, never derived.", alternatives: "Insurance OS (rejected: OS proliferation and duplicate masters); modeling insurance inside Finance (rejected: contingent protection is not accounting); reusing the trust beneficiary register for designations (rejected: distinct legal relationships must not share entitlement).", securityAnalysis: "RBAC/ABAC on five new permissions with beneficiary.manage at MFA step-up; RLS tenant isolation on all nine tables via the canonical policy with a self-verifying migration; no AI tool path to any protection write permission.", complianceAnalysis: "No jurisdiction-specific legal or tax conclusions encoded; professional advice is recorded as cited evidence; audit and event trails cover every sensitive change.", rollbackPlan: "Additive-only: remove the domain's routes/UI and retire the nine tables through a governed deprecation migration; no existing table, route, permission or data was altered.", decidedBy: "Architecture Review Board", decidedOn: "2026-09-11" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.regulatoryChanges)
    .values([
      { id: fixedId(ID_PREFIX.regulatoryChange, "RC1"), jurisdictionCode: "TZ", reference: "Finance Act 2025", title: "Adjustment to withholding tax on service fees", changeType: "AMENDMENT", summary: "Detected amendment affecting withholding on cross-border service fees. Requires governance assessment before any policy change.", publishedOn: "2025-07-01", effectiveFrom: "2025-07-01", impactedDomains: ["TAX", "FINANCE"], assessmentStatus: "UNDER_ASSESSMENT", ownerRole: "GROUP_CFO" },
      { id: fixedId(ID_PREFIX.regulatoryChange, "RC2"), jurisdictionCode: "TZ", reference: "Personal Data Protection (Collection and Processing) Regulations", title: "Controller registration renewal requirements", changeType: "NEW_REGULATION", summary: "New registration renewal cycle and DPO notification duties.", publishedOn: "2025-03-14", effectiveFrom: "2025-09-01", impactedDomains: ["PRIVACY", "COMPLIANCE"], assessmentStatus: "DETECTED", ownerRole: "CHIEF_GOVERNANCE_OFFICER" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.featureFlags)
    .values([
      { key: "noelia.tax_assessment", description: "Enable Noelia-assisted tax eligibility pre-screening (human review always required).", scope: "ENTERPRISE", enabled: true, ownerRole: "CHIEF_GOVERNANCE_OFFICER", updatedBy: "SEED" },
      { key: "waterfall.scenario_modelling", description: "Enable multi-scenario waterfall modelling in the control centre.", scope: "ENTERPRISE", enabled: true, ownerRole: "GROUP_CFO", updatedBy: "SEED" },
      { key: "sector.mining_os", description: "Expose the proposed Mining capability surface (registered, not built).", scope: "ENTERPRISE", enabled: false, ownerRole: "GROUP_CEO", updatedBy: "SEED" },
      { key: "security.step_up_mfa", description: "Require step-up authentication for high-risk permissions.", scope: "ENTERPRISE", enabled: true, ownerRole: "PLATFORM_ADMIN", updatedBy: "SEED" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.strategicObjectives)
    .values([
      { id: fixedId(ID_PREFIX.objective, "SO1"), tenantId: T.group, code: "SO-1", horizon: "2026", title: "Grow consolidated revenue to USD 40m", description: "Scale the three operating sectors while protecting margin discipline.", ownerRole: "GROUP_CEO", targetValue: "40000000", currentValue: "28560000", unit: "USD", status: "ON_TRACK" },
      { id: fixedId(ID_PREFIX.objective, "SO2"), tenantId: T.group, code: "SO-2", horizon: "2026", title: "Extend Health OS access to three additional regions", description: "Regional expansion of clinical capacity and telemedicine coverage.", ownerRole: "SECTOR_OPERATOR", targetValue: "3", currentValue: "1", unit: "REGIONS", status: "AT_RISK" },
      { id: fixedId(ID_PREFIX.objective, "SO3"), tenantId: T.group, code: "SO-3", horizon: "2026", title: "Zero critical audit findings", description: "Maintain a clean assurance record across all frameworks in scope.", ownerRole: "CHIEF_RISK_COMPLIANCE", targetValue: "0", currentValue: "1", unit: "FINDINGS", status: "AT_RISK" },
      { id: fixedId(ID_PREFIX.objective, "SO4"), tenantId: T.group, code: "SO-4", horizon: "2027", title: "Reduce single-jurisdiction revenue concentration below 60%", description: "Diversify into Kenya and DIFC-based advisory revenue.", ownerRole: "GROUP_CEO", targetValue: "60", currentValue: "71", unit: "PERCENT", status: "ON_TRACK" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.workflows)
    .values([
      {
        id: fixedId(ID_PREFIX.workflow, "WF_CAPITAL"),
        code: "WF-CAPITAL-APPROVAL",
        name: "Capital request approval",
        domain: "FINANCE",
        definition: [
          { step: 1, name: "Finance review", type: "APPROVAL", role: "GROUP_CFO", slaHours: 48, escalateToRole: "GROUP_CEO" },
          { step: 2, name: "Risk assessment", type: "TASK", role: "CHIEF_RISK_COMPLIANCE", slaHours: 72 },
          { step: 3, name: "Investment Committee decision", type: "APPROVAL", role: "INVESTMENT_COMMITTEE", slaHours: 168, escalateToRole: "GROUP_BOARD" },
          { step: 4, name: "Board ratification (reserved matter)", type: "APPROVAL", role: "GROUP_BOARD", slaHours: 336 },
        ],
        policyId: fixedId(ID_PREFIX.policy, "POL_ENT_CAPITAL"),
      },
      {
        id: fixedId(ID_PREFIX.workflow, "WF_TAX"),
        code: "WF-TAX-GOVERNANCE",
        name: "Tax position governance",
        domain: "TAX",
        definition: [
          { step: 1, name: "Eligibility assessment", type: "TASK", role: "GROUP_CFO", slaHours: 72 },
          { step: 2, name: "Qualified human review", type: "HUMAN_REVIEW", role: "TAX_GOVERNANCE_COMMITTEE", slaHours: 120 },
          { step: 3, name: "Documentation evidence lodged", type: "TASK", role: "GROUP_CFO", slaHours: 168 },
          { step: 4, name: "Committee approval", type: "APPROVAL", role: "TAX_GOVERNANCE_COMMITTEE", slaHours: 240 },
        ],
        policyId: fixedId(ID_PREFIX.policy, "POL_TAX_GOV"),
      },
      {
        id: fixedId(ID_PREFIX.workflow, "WF_AI_REVIEW"),
        code: "WF-AI-DECISION-REVIEW",
        name: "AI decision human review",
        domain: "AI",
        definition: [
          { step: 1, name: "Reviewer triage", type: "HUMAN_REVIEW", role: "CHIEF_GOVERNANCE_OFFICER", slaHours: 24, escalateToRole: "GROUP_CEO" },
          { step: 2, name: "Disposition recorded", type: "TASK", role: "CHIEF_GOVERNANCE_OFFICER", slaHours: 48 },
        ],
        policyId: fixedId(ID_PREFIX.policy, "POL_CONST_AI"),
      },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.tasks)
    .values([
      { id: fixedId(ID_PREFIX.task, "TSK1"), tenantId: T.group, title: "Close NHIF claim ageing exception", description: "Remediate the 60-day claim submission breach identified in the 2025-Q4 assessment.", assigneeUserId: fixedId(ID_PREFIX.user, "JOHN_MREMA"), assigneeRole: "CHIEF_RISK_COMPLIANCE", priority: "HIGH", dueAt: new Date("2026-02-28T00:00:00Z"), status: "IN_PROGRESS" },
      { id: fixedId(ID_PREFIX.task, "TSK2"), tenantId: T.group, title: "Ratify Health OS expansion (reserved matter)", description: "Board ratification required above USD 1,000,000.", assigneeUserId: fixedId(ID_PREFIX.user, "GRACE_KILELE"), assigneeRole: "CHIEF_GOVERNANCE_OFFICER", priority: "HIGH", dueAt: new Date("2026-01-31T00:00:00Z"), status: "OPEN" },
      { id: fixedId(ID_PREFIX.task, "TSK3"), tenantId: T.group, title: "Refresh transfer pricing documentation", description: "Address escalated risk ERM-003 before the filing deadline.", assigneeUserId: fixedId(ID_PREFIX.user, "DAUDI_MOSHI"), assigneeRole: "GROUP_CFO", priority: "HIGH", dueAt: new Date("2026-03-31T00:00:00Z"), status: "OPEN" },
      { id: fixedId(ID_PREFIX.task, "TSK4"), tenantId: T.group, title: "Quarterly DR restore test", description: "Execute BCP-DATA-02 restore test and verify the audit hash chain.", assigneeUserId: fixedId(ID_PREFIX.user, "PLATFORM_ADMIN"), assigneeRole: "PLATFORM_ADMIN", priority: "NORMAL", dueAt: new Date("2026-03-12T00:00:00Z"), status: "OPEN" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.notifications)
    .values([
      { id: fixedId(ID_PREFIX.notification, "N1"), tenantId: T.group, role: "GROUP_BOARD", channel: "IN_APP", urgency: "HIGH", subject: "Reserved matter awaiting ratification", body: "Capital request CAP-2025-004 (USD 1.8m) requires Group Board ratification.", linkHref: "/os/capital", classification: "RESTRICTED" },
      { id: fixedId(ID_PREFIX.notification, "N2"), tenantId: T.group, role: "CHIEF_RISK_COMPLIANCE", channel: "IN_APP", urgency: "HIGH", subject: "Risk above appetite", body: "ERM-003 residual score exceeds the approved appetite threshold.", linkHref: "/os/risk" },
      { id: fixedId(ID_PREFIX.notification, "N3"), tenantId: T.group, role: "CHIEF_GOVERNANCE_OFFICER", channel: "IN_APP", urgency: "NORMAL", subject: "Regulatory change detected", body: "Finance Act 2025 withholding amendment requires governance assessment.", linkHref: "/os/compliance" },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.anomalySignals)
    .values([
      { id: fixedId(ID_PREFIX.anomaly, "AN1"), tenantId: T.group, detector: "payments.duplicate_v2", signalType: "DUPLICATE_PAYMENT", subjectType: "PAYMENT_BATCH", subjectId: "PB-2025-11-004", severity: "HIGH", confidence: "0.9120", evidence: { matchedFields: ["supplier", "amount", "invoiceRef"], amount: 48200, currency: "USD", occurrences: 2 }, assignedRole: "GROUP_CFO" },
      { id: fixedId(ID_PREFIX.anomaly, "AN2"), tenantId: T.group, detector: "identity.privilege_drift", signalType: "UNUSUAL_GRANT", subjectType: "ROLE_ASSIGNMENT", subjectId: "RAS-SAMPLE-9931", severity: "MEDIUM", confidence: "0.7400", evidence: { grantedOutsideChangeWindow: true, privileged: true }, assignedRole: "PLATFORM_ADMIN" },
      { id: fixedId(ID_PREFIX.anomaly, "AN3"), tenantId: T.group, detector: "procurement.conflict_of_interest", signalType: "CONFLICT_OF_INTEREST", subjectType: "SUPPLIER", subjectId: "SUP-2211", severity: "MEDIUM", confidence: "0.6800", evidence: { sharedDirector: true, source: "ownership_registry" }, assignedRole: "CHIEF_GOVERNANCE_OFFICER" },
    ])
    .onConflictDoNothing();


  /**
   * Phase 6C — pre-ratification decision and capability registry.
   *
   * Seeds the EXISTENCE of each pending decision, never its CONTENT. Every policy-dependent
   * column (approving body, decision maker, resolution, provenance, approval date, effective
   * dates, scope, conditions, evidence) is deliberately left NULL, and every row is PENDING with
   * activation_status LOCKED. No accounting value is expressed anywhere below.
   *
   * onConflictDoNothing so a real ratification recorded later is never overwritten by a re-seed.
   */
  await adminDb
    .insert(s.governanceDecisionRegistry)
    .values([
      { decisionId: "P1", title: "Recognition basis", description: "What event triggers accounting recognition of a capital transaction?", requiredAuthority: "Group CFO", dependencies: [], acceptanceCriteria: "A posting derived from the ratified basis produces the ratified recognition event, evidenced by the named artefact." },
      { decisionId: "P2", title: "Measurement", description: "How is the recognised amount measured, including materiality and rounding?", requiredAuthority: "Group CFO + tax specialist (VAT)", dependencies: ["P1"], acceptanceCriteria: "Carrying value equals the ratified measurement basis; rounding and materiality are applied by the service." },
      { decisionId: "P3", title: "VAT treatment", description: "Is VAT recoverable, and are amounts VAT-inclusive or exclusive?", requiredAuthority: "Group CFO + tax specialist", dependencies: ["P1"], acceptanceCriteria: "VAT is treated per the ratified position; a test proves the alternative treatment is rejected." },
      { decisionId: "P4", title: "FX / IAS 21", description: "What is the reporting currency and the named FX rate source with its rate-date convention?", requiredAuthority: "Group CFO + IAS 21 specialist", dependencies: [], acceptanceCriteria: "A single-functional-currency posting uses fx_rate = 1; cross-currency resolves from the ratified source, never treasury balances." },
      { decisionId: "P5", title: "Fiscal year and periods", description: "What is the fiscal year-end, the period frequency, and who may open a period?", requiredAuthority: "Group CFO; Group Board for the fiscal-year convention", dependencies: [], acceptanceCriteria: "Generated periods match the ratified year-end and frequency with no gaps or overlaps." },
      { decisionId: "P6", title: "Chart of accounts", description: "What is the CoA scope model, numbering scheme and owner?", requiredAuthority: "Group CFO + Architecture Review Board (Art. 11)", dependencies: [], acceptanceCriteria: "Account codes conform to the ratified scheme; a test proves an out-of-scheme code is rejected." },
      { decisionId: "P7", title: "Period linkage", description: "Must every journal entry carry a period, and which period statuses are postable?", requiredAuthority: "Group CFO", dependencies: ["P5"], acceptanceCriteria: "Posting is permitted only into a period whose status the ratification declares postable." },
      { decisionId: "P8", title: "Opening balances", description: "Are opening balances required, and what evidence supports them?", requiredAuthority: "Group CFO + external auditor", dependencies: ["P1", "P6"], acceptanceCriteria: "Opening balances match the ratified evidence and reconcile to it exactly." },
      { decisionId: "P9", title: "Posting controls", description: "What is the maker/checker model, and may the CFO self-approve?", requiredAuthority: "Group CFO; Group Board if authority moves", dependencies: [], acceptanceCriteria: "The ratified separation is enforced by the service; a test proves prohibited self-approval fails." },
      { decisionId: "P10", title: "Capital accounting", description: "How is a capital request translated into accounting entries?", requiredAuthority: "Group CFO under ENT-FIN-002", dependencies: ["P1", "P2", "P6", "P7", "P9"], acceptanceCriteria: "A capital posting is balanced, linked to its governance provenance, with full before/after evidence." },
      { decisionId: "P11", title: "Intercompany / related party", description: "How are intercompany and related-party transactions identified and treated?", requiredAuthority: "Group CFO + Group Board", dependencies: ["P1", "P6"], acceptanceCriteria: "Intercompany entries are identified and eliminated per the ratified rule." },
      { decisionId: "C1", title: "Policy provenance", description: "Must every ACTIVE policy carry provenance to an approving resolution?", requiredAuthority: "Group Board / Chief Governance Officer", dependencies: [], acceptanceCriteria: "Policy provenance is enforced exactly as ratified, without deactivating existing controls." },
      { decisionId: "C2", title: "Resolution lifecycle", description: "May a capital request reference a resolution that is not APPROVED?", requiredAuthority: "Group Board / Group CFO", dependencies: [], acceptanceCriteria: "Referencing behaviour matches the ratified rule; authorising on a non-APPROVED resolution remains impossible." },
      { decisionId: "C3", title: "Policy lifecycle", description: "Which policy status transitions are legal?", requiredAuthority: "Group Board / Chief Governance Officer", dependencies: [], acceptanceCriteria: "Only ratified transitions succeed; all others are refused." },
      { decisionId: "C4", title: "Resolution mutability", description: "May an APPROVED resolution be amended, and under what procedure?", requiredAuthority: "Group Board / Chief Governance Officer", dependencies: [], acceptanceCriteria: "Amendment follows the ratified procedure and is fully audited." },
      { decisionId: "C5", title: "Ratification and execution authority", description: "How are RATIFIED and EXECUTION-ELIGIBLE represented and conferred?", requiredAuthority: "Group Board", dependencies: ["C1"], acceptanceCriteria: "The ratified representation distinguishes ratified from execution-eligible, and the gate enforces it." },
    ])
    .onConflictDoNothing();

  /**
   * Phase 7C — FP&A capabilities.
   *
   * READ / ANALYSE / SIMULATE / REPORT declare no required decisions: they consume existing
   * authoritative data and write no financial truth, so gating them would be security theatre
   * while blocking legitimate management analysis. Anything that would turn a plan into an
   * authorised baseline declares its blocking decisions and stays LOCKED.
   */
  await adminDb
    .insert(s.governanceCapabilityRegistry)
    .values([
      { capabilityCode: "CAP_SPEC_FPNA_READ", name: "FP&A — read actuals", description: "Reads the canonical ledger and treasury. Creates no second source of truth.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FPNA_ANALYSE", name: "FP&A — variance and analysis", description: "Computes variances and KPIs from supplied inputs. Writes no financial truth.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FPNA_SIMULATE", name: "FP&A — scenario simulation", description: "Compares scenarios. Hypothetical only; mutates nothing.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FPNA_REPORT", name: "FP&A — management reporting", description: "Generates management reports classified FACT/FORECAST/ASSUMPTION/SCENARIO/RECOMMENDATION.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FPNA_COMMIT_BUDGET", name: "FP&A — commit budget baseline", description: "Commits a plan as an authorised budget. LOCKED.", requiredDecisions: ["P1", "P5", "P6"], executionPermission: null },
    ])
    .onConflictDoNothing();

  /**
   * Phase 7H — Forecasting, Scenario & Cross-Specialist capabilities.
   *
   * The analytical capabilities declare no required decisions: they perform arithmetic over
   * observations the caller already holds, write nothing, and create no binding instruction.
   * A projection is an opinion about the future, and opinions do not need ratification — acting
   * on them does.
   *
   * The three capabilities that would convert a projection into a commitment stay LOCKED.
   * Committing a forecast as an authorised plan, executing against it, and allocating capital on
   * its strength are all governance or execution acts. This is the exact seam where a forecast
   * would otherwise become a financial instruction without anyone deciding that it should.
   */
  await adminDb
    .insert(s.governanceCapabilityRegistry)
    .values([
      { capabilityCode: "CAP_SPEC_FORECAST_ASSESS", name: "Forecast — input quality assessment", description: "Assesses whether supplied history can support a projection. Read-only.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FORECAST_PROJECT", name: "Forecast — series projection", description: "Projects observed history forward by arithmetic transformation. Writes nothing.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FORECAST_SCENARIO", name: "Forecast — scenario modelling", description: "Applies explicitly attributed assumptions. Output is SCENARIO, never fact.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FORECAST_SENSITIVITY", name: "Forecast — sensitivity analysis", description: "Shifts assumptions independently to show dependence. Hypothetical only.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FORECAST_STRESS", name: "Forecast — stress testing", description: "Applies an attributed downside scenario. Not a prediction.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FORECAST_COMPARE", name: "Forecast — scenario comparison", description: "Compares scenarios side by side without nominating a preferred one.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FORECAST_REPORT", name: "Forecast — reporting and cross-specialist composition", description: "Composes specialist sources with separate provenance; surfaces DATA_CONFLICT.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FORECAST_EXECUTE", name: "Forecast — execute against a forecast", description: "Acts on a projection. LOCKED: a forecast is an opinion and may never drive execution.", requiredDecisions: ["P1", "P5", "P6", "P9"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_FORECAST_ALLOCATE", name: "Forecast — allocate capital on a forecast", description: "Commits capital on projected figures. LOCKED: allocation is execution.", requiredDecisions: ["P1", "P2", "P5", "P6"], executionPermission: null },
    ])
    .onConflictDoNothing();

  /**
   * Phase 7G — Audit Intelligence capabilities.
   *
   * The analytical capabilities declare no required decisions: they read the append-only audit and
   * event ledgers and write nothing. Restricting audit visibility pending ratification would be
   * precisely backwards — the ability to inspect what the system did is what makes the rest of the
   * governance model verifiable.
   *
   * The three capabilities that would let an audit finding change the world stay LOCKED.
   * Remediation, freezing an account and enforcement are all actions taken AGAINST a person or a
   * balance on the strength of an observation. An analytical layer that detects a pattern must
   * never be the thing that acts on it.
   */
  await adminDb
    .insert(s.governanceCapabilityRegistry)
    .values([
      { capabilityCode: "CAP_SPEC_AUDIT_SEARCH", name: "Audit — record search", description: "Searches the append-only audit ledger within a stated window. Read-only.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_AUDIT_ASSESS", name: "Audit — activity and evidence assessment", description: "Actor activity, failed actions, privileged actions and evidence-chain linkage.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_AUDIT_ANALYZE", name: "Audit — correlation and governance analysis", description: "Correlates audit records with enterprise events and analyses governance activity.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_AUDIT_REPORT", name: "Audit — reporting", description: "Consolidated audit report with observations, basis and explicit unsupported analyses.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_AUDIT_REMEDIATE", name: "Audit — remediate a finding", description: "Acts to correct an audited condition. LOCKED: remediation changes real state on the strength of an observation.", requiredDecisions: ["P2", "P6"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_AUDIT_FREEZE", name: "Audit — freeze an account or position", description: "Suspends an actor, account or position. LOCKED: freezing acts against a person or a balance.", requiredDecisions: ["P1", "P2", "P6"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_AUDIT_ENFORCE", name: "Audit — enforce an audit finding", description: "Executes a consequence of an audit finding. LOCKED: enforcement is execution, never analysis.", requiredDecisions: ["P1", "P2", "P6", "P9"], executionPermission: null },
    ])
    .onConflictDoNothing();

  /**
   * Phase 7F — Treasury Intelligence capabilities.
   *
   * The analytical capabilities declare no required decisions: they read canonical treasury data,
   * write nothing, and move no money. Withholding cash visibility pending ratification would make
   * the group less safe, not more — knowing where the cash sits is a prerequisite for governing it.
   *
   * Everything that could move, commit or constrain money stays LOCKED. Setting a treasury limit
   * is a governance instrument (it decides what exposure is acceptable); settlement, transfer and
   * approval are execution and belong strictly below the authority boundary.
   */
  await adminDb
    .insert(s.governanceCapabilityRegistry)
    .values([
      { capabilityCode: "CAP_SPEC_TREASURY_ASSESS", name: "Treasury — position and cash assessment", description: "Reads positions and reports cash by currency. Read-only.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TREASURY_ANALYZE", name: "Treasury — exposure and liquidity analysis", description: "Concentration, currency, counterparty and liquidity analysis over observed balances.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TREASURY_REPORT", name: "Treasury — reporting", description: "Reports treasury posture with basis, provenance and data-quality findings.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TREASURY_SIMULATE", name: "Treasury — scenario simulation", description: "Recomputes exposure under hypothetical adjustments. Mutates nothing.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TREASURY_SET_LIMIT", name: "Treasury — set treasury limit", description: "Establishes binding treasury limits or minimum liquidity. LOCKED: a limit is a governance instrument, not an analytical output.", requiredDecisions: ["P2", "P6"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TREASURY_ENFORCE_BREACH", name: "Treasury — enforce limit breach", description: "Acts on a breach (blocking or unwinding a position). LOCKED: enforcement is execution.", requiredDecisions: ["P1", "P2", "P6", "P9"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TREASURY_SETTLE", name: "Treasury — settle", description: "Settles a treasury transaction. LOCKED: settlement moves money and requires ratified accounting authority.", requiredDecisions: ["P1", "P5", "P6", "P9"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TREASURY_TRANSFER", name: "Treasury — transfer funds", description: "Moves funds between accounts or entities. LOCKED: intercompany movement requires ratified authority.", requiredDecisions: ["P1", "P5", "P6", "P9"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TREASURY_APPROVE", name: "Treasury — approve treasury action", description: "Approves a treasury instruction. LOCKED: approval is a governance act.", requiredDecisions: ["P1", "P6"], executionPermission: null },
    ])
    .onConflictDoNothing();

  /**
   * Phase 7E — Compliance & Obligation Intelligence capabilities.
   *
   * The analytical capabilities declare no required decisions: they read governed compliance
   * registers and write nothing. Suppressing compliance visibility pending ratification would
   * make the organisation less safe, not more — an unassessed obligation is a fact management
   * needs today.
   *
   * The three capabilities that would let an analytical finding change the world stay LOCKED.
   * Asserting a compliance state, accepting evidence as satisfying an obligation, and acting on a
   * breach are all governance acts: they determine legal exposure, and no analytical module may
   * perform them on its own authority.
   */
  await adminDb
    .insert(s.governanceCapabilityRegistry)
    .values([
      { capabilityCode: "CAP_SPEC_COMPLIANCE_ASSESS", name: "Compliance — obligation assessment", description: "Reads obligations, assessments, evidence and controls to report compliance posture. Read-only.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_COMPLIANCE_MONITOR", name: "Compliance — deadline and exception monitoring", description: "Monitors recorded due dates and surfaces exceptions. Advisory only.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_COMPLIANCE_REPORT", name: "Compliance — reporting", description: "Reports posture with basis, provenance and data-quality findings.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_COMPLIANCE_ASSERT_STATE", name: "Compliance — assert compliance state", description: "Writes an authoritative compliance determination. LOCKED: asserting compliance is a governance act with legal consequence.", requiredDecisions: ["P2", "P6"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_COMPLIANCE_ACCEPT_EVIDENCE", name: "Compliance — accept evidence as satisfying an obligation", description: "Declares evidence sufficient. LOCKED: sufficiency of evidence is a professional judgement, not a computation.", requiredDecisions: ["P2", "P6"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_COMPLIANCE_ENFORCE", name: "Compliance — enforce a breach", description: "Acts on a compliance breach (filing, payment, suspension, remediation execution). LOCKED: enforcement is execution.", requiredDecisions: ["P1", "P2", "P6", "P9"], executionPermission: null },
    ])
    .onConflictDoNothing();

  /**
   * Phase 7D — Financial Risk Intelligence capabilities.
   *
   * The read-only measures declare no required decisions: they compute derived facts from data
   * that already exists under governance and write nothing. Blocking risk visibility would make
   * the organisation less safe, not more.
   *
   * The two capabilities that would give a risk number *force* — setting an appetite/limit, and
   * acting on a breach — stay LOCKED. A limit is a governance instrument: whoever sets the
   * threshold decides what counts as an acceptable loss, and BEYU has ratified no such authority.
   */
  await adminDb
    .insert(s.governanceCapabilityRegistry)
    .values([
      { capabilityCode: "CAP_SPEC_RISK_ASSESS", name: "Risk — exposure assessment", description: "Measures concentration, liquidity, counterparty, currency and capital exposure from observed data. Read-only.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_RISK_SIMULATE", name: "Risk — scenario simulation", description: "Recomputes exposure under hypothetical adjustments. Hypothetical only; mutates nothing.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_RISK_REPORT", name: "Risk — risk reporting", description: "Reports measures with basis, provenance and unresolved policy dependencies.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_RISK_SET_APPETITE", name: "Risk — set risk appetite / limits", description: "Establishes binding risk thresholds. LOCKED: a limit is a governance instrument, not an analytical output.", requiredDecisions: ["P2", "P6"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_RISK_ENFORCE_BREACH", name: "Risk — enforce limit breach", description: "Acts on a breach (blocking, unwinding or settling a position). LOCKED: enforcement is execution.", requiredDecisions: ["P1", "P2", "P6", "P9"], executionPermission: null },
    ])
    .onConflictDoNothing();

  /**
   * Phase 7B — specialist capabilities.
   *
   * Read-only analytical capabilities declare no required decisions: they write no financial
   * truth, so gating them would be security theatre. Anything that could convert an opinion into
   * execution declares its blocking decisions and stays LOCKED.
   */
  await adminDb
    .insert(s.governanceCapabilityRegistry)
    .values([
      { capabilityCode: "CAP_SPEC_FORECAST", name: "Forecasting Intelligence — projection", description: "Projects observed history forward. Read-only; writes no financial truth.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_AUDIT_SCAN", name: "Audit Intelligence — scan", description: "Analyses immutable audit/event history for findings. Read-only.", requiredDecisions: [], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TAX_ASSESS", name: "Tax Intelligence — assessment", description: "Selects candidate tax treatments with evidence requirements. Computes no liability.", requiredDecisions: ["P3"], executionPermission: null },
      { capabilityCode: "CAP_SPEC_TAX_EXECUTE", name: "Tax Intelligence — execution", description: "Applies a ratified tax treatment to a posting. LOCKED.", requiredDecisions: ["P1", "P3", "P6", "P9"], executionPermission: "finance:tax.post" },
      { capabilityCode: "CAP_SPEC_FORECAST_COMMIT", name: "Forecasting — commit to budget", description: "Commits a forecast as an authorised budget baseline. LOCKED.", requiredDecisions: ["P1", "P5", "P6"], executionPermission: null },
    ])
    .onConflictDoNothing();

  await adminDb
    .insert(s.governanceCapabilityRegistry)
    .values([
      { capabilityCode: "CAP_RECOGNITION", name: "Recognition engine", description: "Applies the ratified recognition basis to a transaction.", requiredDecisions: ["P1"], executionPermission: null },
      { capabilityCode: "CAP_MEASUREMENT", name: "Measurement rules", description: "Applies the ratified measurement, materiality and rounding rules.", requiredDecisions: ["P2"], executionPermission: null },
      { capabilityCode: "CAP_VAT", name: "VAT treatment", description: "Applies the ratified VAT position.", requiredDecisions: ["P3"], executionPermission: null },
      { capabilityCode: "CAP_FX", name: "FX conversion", description: "Applies the ratified reporting currency and rate source.", requiredDecisions: ["P4"], executionPermission: null },
      { capabilityCode: "CAP_FISCAL_PERIOD", name: "Fiscal period management", description: "Creates and manages financial periods.", requiredDecisions: ["P5"], executionPermission: "finance:period.manage" },
      { capabilityCode: "CAP_CHART_OF_ACCOUNTS", name: "Chart of accounts", description: "Creates and manages ledger accounts.", requiredDecisions: ["P6"], executionPermission: "finance:coa.manage" },
      { capabilityCode: "CAP_PERIOD_LINKAGE", name: "Journal period linkage", description: "Enforces period linkage and postable statuses.", requiredDecisions: ["P5", "P7"], executionPermission: null },
      { capabilityCode: "CAP_OPENING_BALANCES", name: "Opening balances", description: "Posts ratified opening balances.", requiredDecisions: ["P1", "P6", "P8"], executionPermission: "finance:openingbalance.post" },
      { capabilityCode: "CAP_POSTING", name: "Journal posting", description: "Posts balanced journal entries to the ledger.", requiredDecisions: ["P1", "P6", "P7", "P9"], executionPermission: "finance:ledger.post" },
      { capabilityCode: "CAP_MAKER_CHECKER", name: "Maker/checker", description: "Enforces the ratified approval separation.", requiredDecisions: ["P9"], executionPermission: "finance:ledger.approve" },
      { capabilityCode: "CAP_CAPITAL_ACCOUNTING", name: "Capital accounting", description: "Translates a capital request into accounting entries.", requiredDecisions: ["P1", "P2", "P6", "P7", "P9", "P10"], executionPermission: "capital:execute" },
      { capabilityCode: "CAP_INTERCOMPANY", name: "Intercompany treatment", description: "Identifies and eliminates intercompany transactions.", requiredDecisions: ["P1", "P6", "P11"], executionPermission: null },
      { capabilityCode: "CAP_TREASURY_SETTLEMENT", name: "Treasury settlement", description: "Moves money in response to a ratified instruction.", requiredDecisions: ["P1", "P9", "P10"], executionPermission: "treasury:settle" },
      { capabilityCode: "CAP_REVERSAL", name: "Reversal mechanism", description: "Reverses a posted entry under the ratified correction rule.", requiredDecisions: ["P1", "P9"], executionPermission: null },
    ])
    .onConflictDoNothing();

  console.log(`BEYU OS bootstrap complete (${TODAY}). Bootstrap credentials were not printed.`);
  await adminPool.end();
}

main().catch(async (err) => {
  console.error("Seed failed:", err);
  await adminPool.end();
  process.exit(1);
});
