/**
 * BEYU OS — The PART-54 crosswalk, as data.
 *
 * Links operational domains to their legal baseline, ISO mapping, NABH
 * mapping, WHO mapping and owner. Every row is MAPPING_UNVERIFIED by default:
 * the example rows from the framework are STRUCTURAL — each precise clause,
 * objective element and WHO recommendation must be verified against the
 * official sources (and by Legal/Quality) before a BEYU control claims full
 * traceability. Do NOT read any row as evidence of compliance.
 */

export interface CrosswalkRow {
  readonly operationalDomain: string;
  readonly legalRequirement: string;
  readonly isoMapping: string;
  readonly nabhMapping: string;
  readonly whoMapping: string;
  readonly ownerRole: string;
}

export const STANDARDS_CROSSWALK: readonly CrosswalkRow[] = [
  { operationalDomain: "Clinical quality", legalRequirement: "Tanzania health laws and facility licensing requirements (verify current instruments)", isoMapping: "ISO 7101; ISO 9001", nabhMapping: "COP; PSQ", whoMapping: "Global Patient Safety Action Plan 2021–2030", ownerRole: "HEALTH_OS_QUALITY_LEAD" },
  { operationalDomain: "Medical laboratories", legalRequirement: "Applicable national laboratory rules (verify current instruments)", isoMapping: "ISO 15189:2022", nabhMapping: "Relevant NABH programme laboratory requirements (programme-dependent)", whoMapping: "WHO laboratory guidance", ownerRole: "LAB_QUALITY_MANAGER" },
  { operationalDomain: "Medication safety", legalRequirement: "Applicable medicines legislation (e.g. Tanzania Medicines and Medical Devices Authority framework — verify)", isoMapping: "Quality and risk controls of ISO 7101/ISO 9001; ISO 45001 for handling exposure", nabhMapping: "MOM", whoMapping: "Medication Without Harm", ownerRole: "CHIEF_PHARMACIST" },
  { operationalDomain: "Infection control", legalRequirement: "Applicable public health and occupational safety law (verify)", isoMapping: "ISO 7101; ISO 45001 where relevant; ISO 35001 for biorisk laboratories", nabhMapping: "IPC", whoMapping: "WHO IPC Global Action Plan and Monitoring Framework 2024–2030", ownerRole: "IPC_LEAD" },
  { operationalDomain: "Patient records", legalRequirement: "Data protection and confidentiality law (Tanzania PDPA 2022 — verify current instruments)", isoMapping: "ISO/IEC 27001:2022; ISO/IEC 27701:2025 where privacy-management scope applies", nabhMapping: "IMS", whoMapping: "WHO digital health guidance", ownerRole: "CHIEF_INFORMATION_SECURITY_OFFICER" },
  { operationalDomain: "Workforce competency", legalRequirement: "Employment law and professional registration law (verify current instruments)", isoMapping: "ISO 9001; ISO 45001; ISO 7101 (healthcare workforce)", nabhMapping: "HRM", whoMapping: "WHO health workforce guidance", ownerRole: "HCM_DIRECTOR" },
  { operationalDomain: "Facility safety", legalRequirement: "Building, fire, occupational and environmental law (verify)", isoMapping: "ISO 45001; ISO 14001:2026", nabhMapping: "FMS", whoMapping: "WHO/UNICEF WASH, waste and electricity framework 2024–2030", ownerRole: "HSE_LEAD" },
  { operationalDomain: "Governance", legalRequirement: "Company, health and other applicable laws (verify)", isoMapping: "ISO 37301:2021; ISO 31000:2018", nabhMapping: "ROM", whoMapping: "WHO quality governance guidance", ownerRole: "COMPANY_SECRETARY" },
  { operationalDomain: "Business continuity", legalRequirement: "Applicable operational and licence requirements (verify)", isoMapping: "ISO 22301:2019", nabhMapping: "FMS and relevant operational controls", whoMapping: "WHO emergency preparedness guidance", ownerRole: "BUSINESS_CONTINUITY_MANAGER" },
  { operationalDomain: "AI governance", legalRequirement: "Applicable data protection and AI-related laws (verify — Tanzania has no AI-specific statute at review date; confirm)", isoMapping: "ISO/IEC 42001:2023; ISO/IEC 27001:2022", nabhMapping: "IMS where relevant", whoMapping: "WHO digital health guidance", ownerRole: "HEAD_OF_AI_GOVERNANCE" },
  { operationalDomain: "Child employment and young workers", legalRequirement: "Tanzania employment/child-labour law and ratified ILO instruments (verify — statutory child-protection floor prevails over every standard here)", isoMapping: "ISO 37301; ISO 45001; ISO 9001 (controlled recruitment); ISO 7101 (healthcare workforce)", nabhMapping: "HRM", whoMapping: "WHO health workforce guidance (safe, competent, adequately supported personnel)", ownerRole: "HCM_DIRECTOR" },
  { operationalDomain: "WASH and healthcare waste", legalRequirement: "Tanzania public health, environmental and waste law (verify)", isoMapping: "ISO 14001:2026; ISO 45001; ISO 55001 for asset/utility management where applicable", nabhMapping: "FMS; IPC (waste elements)", whoMapping: "WHO/UNICEF Global Framework for Action 2024–2030", ownerRole: "HSE_LEAD" },
  { operationalDomain: "Health interoperability and data exchange", legalRequirement: "Tanzania PDPA 2022 (controller registration, lawful basis, transfer controls); MoH/national digital health instruments; NHIF/DHIS2 reporting obligations (verify current instruments)", isoMapping: "ISO/IEC 27799:2016 (health security management, pending confirmation); ISO/IEC 27001:2022 controls", nabhMapping: "IMS", whoMapping: "WHO global strategy on digital health 2020–2025; ICD-11 for coding; FHIR/DICOM references in national architecture (verify adoption status)", ownerRole: "CHIEF_INFORMATION_OFFICER" },
] as const;
