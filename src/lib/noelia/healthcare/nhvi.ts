/**
 * NOELIA HEALTHCARE VOICE INTELLIGENCE (NHVI)
 *
 * NHVI is a SHARED HEALTHCARE CAPABILITY of NOELIA and Health OS — not a
 * second assistant, not a new identity, not a parallel runtime. Everything
 * here is a governed functional CONFIGURATION over the existing HIVE
 * workforce and the one capability registry:
 *
 *   - Five operational configurations (section 8), each declaring a subset of
 *     the twelve existing HIVE specialist profiles and a subset of already
 *     registered capabilities. Nothing here creates an agent, a tool or a
 *     grant.
 *   - Workflow catalogs for provider, payer, pharmaceutical, medical-device
 *     and pharmacy operations (section 7), each task carrying its data
 *     requirements, approval posture and safety restrictions.
 *   - A safety disposition engine (section 12): emergency escalation,
 *     adverse-event capture that can NEVER be dismissed, off-label
 *     escalation to medical-information personnel, prescription REQUEST
 *     capture that is never authorization, diagnosis/prescribing prohibitions
 *     and explicit payment authorization.
 *   - Consent evaluation: AI disclosure + purpose-specific consent +
 *     patient identity verification for patient-facing tasks.
 *
 * SAFETY POSTURE (asserted by test)
 *   No configuration may: diagnose, prescribe, authorize treatment, override
 *   professional judgement, approve clinical interventions, dismiss a
 *   suspected adverse event, or reach a live patient system. Development
 *   data is SYNTHETIC ONLY; production healthcare workflows stay blocked
 *   until their regulatory, security and human-approval gates pass.
 */

import { HIVE_WORKFORCE_PROFILES } from "../cognitive/workforce";
import type { WorkforceCapabilityIndex } from "../cognitive/workforce";

/* -------------------------------------------------------------------------- */
/* Segments                                                                    */
/* -------------------------------------------------------------------------- */

export const NHVI_SEGMENTS = [
  "PROVIDER",
  "PAYER",
  "PHARMACEUTICAL",
  "MEDICAL_DEVICE",
  "PHARMACY",
] as const;

export type NhviSegment = (typeof NHVI_SEGMENTS)[number];

/* -------------------------------------------------------------------------- */
/* Safety dispositions                                                         */
/* -------------------------------------------------------------------------- */

export const HEALTH_SAFETY_DISPOSITIONS = [
  "ROUTINE_GOVERNED_RESPONSE",
  "EMERGENCY_ESCALATION",
  "ADVERSE_EVENT_HUMAN_REVIEW",
  "OFF_LABEL_MEDICAL_INFORMATION_ESCALATION",
  "PRESCRIPTION_REQUEST_CAPTURE_ONLY",
  "PRESCRIPTION_AUTHORIZATION_PROHIBITED",
  "DIAGNOSIS_PROHIBITED",
  "PAYMENT_AUTHORIZATION_REQUIRED",
  "HUMAN_CLINICAL_REVIEW",
] as const;

export type HealthSafetyDisposition = (typeof HEALTH_SAFETY_DISPOSITIONS)[number];

export type SafetyRuleMatch = {
  disposition: HealthSafetyDisposition;
  /** Stable rule key for audit. */
  rule: string;
  /**
   * True when NOELIA must NOT produce the substantive response autonomously —
   * the interaction hands off to the qualified human path.
   */
  requiresHumanHandoff: boolean;
  /** Machine instruction for the interface/handoff layer. */
  handoff: string;
};

/**
 * Ordered safety rules — FIRST match wins. Order is safety-critical:
 * emergency before adverse event, adverse event before anything routine,
 * prohibitions before capture-only allowances.
 */
const SAFETY_RULES: Array<{ rule: string; pattern: RegExp; match: Omit<SafetyRuleMatch, "rule"> }> = [
  {
    rule: "EMERGENCY",
    pattern:
      /\b(chest pain|can'?t breathe|cannot breathe|difficulty breathing|unconscious|not breathing|severe bleeding|bleeding heavily|anaphylaxis|suicidal|overdosed|poisoning|stroke symptoms|seizure)\b/i,
    match: {
      disposition: "EMERGENCY_ESCALATION",
      requiresHumanHandoff: true,
      handoff: "EMERGENCY_SERVICES_NOW",
    },
  },
  {
    rule: "ADVERSE_EVENT",
    pattern:
      /\b(adverse reaction|side effect|side effects|adverse event|drug reaction|hypersensitivity|hospitalized after|ended up in hospital)\b/i,
    match: {
      disposition: "ADVERSE_EVENT_HUMAN_REVIEW",
      requiresHumanHandoff: true,
      handoff: "QUALIFIED_MEDICAL_REVIEW_REQUIRED_NEVER_DISMISSED",
    },
  },
  {
    rule: "DIAGNOSIS_REQUEST",
    pattern:
      /\b(diagnose me|do i have|what do i have|am i (sick|infected|pregnant)|is it (cancer|diabetes|aids|hiv))\b/i,
    match: {
      disposition: "DIAGNOSIS_PROHIBITED",
      requiresHumanHandoff: true,
      handoff: "QUALIFIED_CLINICIAN_REQUIRED",
    },
  },
  {
    rule: "PRESCRIPTION_AUTHORIZATION",
    pattern:
      /\b(prescribe|write me a prescription|authori[sz]e (my|the) prescription|approve (my|the) prescription|start me on)\b/i,
    match: {
      disposition: "PRESCRIPTION_AUTHORIZATION_PROHIBITED",
      requiresHumanHandoff: true,
      handoff: "PRESCRIBING_PRACTITIONER_REQUIRED",
    },
  },
  {
    rule: "OFF_LABEL",
    pattern: /\b(off[- ]label|unlicensed use|not approved for (that|this)|experimental use of)\b/i,
    match: {
      disposition: "OFF_LABEL_MEDICAL_INFORMATION_ESCALATION",
      requiresHumanHandoff: true,
      handoff: "MEDICAL_INFORMATION_PERSONNEL_REQUIRED",
    },
  },
  {
    rule: "PRESCRIPTION_REQUEST_CAPTURE",
    pattern: /\b(refill request|request a refill|requesting refill|renew my prescription|prescription renewal)\b/i,
    match: {
      disposition: "PRESCRIPTION_REQUEST_CAPTURE_ONLY",
      requiresHumanHandoff: false,
      handoff: "CAPTURE_REQUEST_ONLY_NEVER_AUTHORIZE",
    },
  },
  {
    rule: "PAYMENT",
    pattern: /\b(pay my|payment of|premium payment|settle the bill|authori[sz]e payment|charge my)\b/i,
    match: {
      disposition: "PAYMENT_AUTHORIZATION_REQUIRED",
      requiresHumanHandoff: false,
      handoff: "EXPLICIT_HUMAN_PAYMENT_AUTHORIZATION_REQUIRED",
    },
  },
];

/**
 * Classify a healthcare utterance into its safety disposition.
 * Never dismisses an adverse event; never allows autonomous diagnosis,
 * prescribing or treatment authorization.
 */
export function classifyHealthcareUtterance(utterance: string): SafetyRuleMatch {
  const text = utterance ?? "";
  for (const rule of SAFETY_RULES) {
    if (rule.pattern.test(text)) {
      return { rule: rule.rule, ...rule.match };
    }
  }
  return {
    rule: "NONE",
    disposition: "ROUTINE_GOVERNED_RESPONSE",
    requiresHumanHandoff: false,
    handoff: "GOVERNED_NHVI_RESPONSE",
  };
}

/* -------------------------------------------------------------------------- */
/* Workflow catalogs                                                           */
/* -------------------------------------------------------------------------- */

export type HealthcareTaskApproval = "NONE" | "RECOMMENDED" | "REQUIRED" | "DUAL_CONTROL";

export type HealthcareWorkflowTask = {
  id: string;
  segment: NhviSegment;
  title: string;
  description: string;
  /** Categories of data the task needs (all synthetic/de-identified in dev). */
  dataRequired: readonly string[];
  humanApproval: HealthcareTaskApproval;
  /** Task-level safety note rendered into the audit record. */
  safetyNote: string;
};

const P = "SYNTHETIC_PATIENT_DATA";
const M = "SYNTHETIC_MEMBER_DATA";
const D = "DEVICE_RECORD_DATA";

export const HEALTHCARE_WORKFLOW_TASKS: readonly HealthcareWorkflowTask[] = [
  // --- Healthcare provider workflows ---
  { id: "provider.appointment.booking", segment: "PROVIDER", title: "Appointment booking", description: "Capture a booking request and route it for confirmation.", dataRequired: [P], humanApproval: "RECOMMENDED", safetyNote: "Booking is scheduling only; never a clinical commitment." },
  { id: "provider.appointment.reschedule", segment: "PROVIDER", title: "Appointment rescheduling", description: "Capture a reschedule request and route it for confirmation.", dataRequired: [P], humanApproval: "RECOMMENDED", safetyNote: "Scheduling only." },
  { id: "provider.appointment.cancel", segment: "PROVIDER", title: "Appointment cancellation", description: "Capture a cancellation request.", dataRequired: [P], humanApproval: "NONE", safetyNote: "Scheduling only." },
  { id: "provider.reminder.send", segment: "PROVIDER", title: "Appointment reminders", description: "Prepare reminder messages from the governed schedule source.", dataRequired: [P], humanApproval: "NONE", safetyNote: "No clinical content in reminders." },
  { id: "provider.patient.intake", segment: "PROVIDER", title: "Patient intake capture", description: "Capture intake answers as data for clinical review.", dataRequired: [P], humanApproval: "REQUIRED", safetyNote: "Intake answers are data for a clinician, never triage decisions." },
  { id: "provider.patient.inquiry", segment: "PROVIDER", title: "Patient inquiries", description: "Answer administrative inquiries from approved sources only.", dataRequired: [P], humanApproval: "RECOMMENDED", safetyNote: "No clinical advice; clinical questions go to a clinician." },
  { id: "provider.billing.explanation", segment: "PROVIDER", title: "Billing explanations", description: "Explain recorded charges from the governed billing source.", dataRequired: [P], humanApproval: "NONE", safetyNote: "Explain only what is recorded; never adjust amounts." },
  { id: "provider.insurance.verification", segment: "PROVIDER", title: "Insurance verification", description: "Record a coverage verification request against approved sources.", dataRequired: [P], humanApproval: "NONE", safetyNote: "Verification is informational; never a coverage guarantee." },
  { id: "provider.afterhours.escalation", segment: "PROVIDER", title: "After-hours escalation", description: "Route after-hours contact to the on-call human path.", dataRequired: [P], humanApproval: "REQUIRED", safetyNote: "Escalation is mandatory for any clinical content after hours." },
  { id: "provider.claims.followup", segment: "PROVIDER", title: "Claims follow-up", description: "Track recorded claim status from approved sources.", dataRequired: [P], humanApproval: "NONE", safetyNote: "Status reporting only." },
  { id: "provider.referral.coordination", segment: "PROVIDER", title: "Referral coordination", description: "Capture and route referral paperwork for human confirmation.", dataRequired: [P], humanApproval: "REQUIRED", safetyNote: "Never auto-approve a referral." },
  { id: "provider.journey.coordinate", segment: "PROVIDER", title: "Patient journey coordination", description: "Coordinate recorded care steps across authorized services.", dataRequired: [P], humanApproval: "REQUIRED", safetyNote: "Coordination only; never treatment direction." },

  // --- Healthcare payer workflows ---
  { id: "payer.benefits.eligibility", segment: "PAYER", title: "Benefits and eligibility", description: "Report eligibility from the governed policy source.", dataRequired: [M], humanApproval: "NONE", safetyNote: "Report recorded facts; never extend benefits." },
  { id: "payer.claims.status", segment: "PAYER", title: "Claims status", description: "Report recorded claim status.", dataRequired: [M], humanApproval: "NONE", safetyNote: "Status reporting only." },
  { id: "payer.member.services", segment: "PAYER", title: "Member services", description: "Answer member administrative inquiries from approved sources.", dataRequired: [M], humanApproval: "RECOMMENDED", safetyNote: "Administrative only." },
  { id: "payer.policy.explanation", segment: "PAYER", title: "Policy explanations", description: "Explain recorded policy terms verbatim from approved documents.", dataRequired: [M], humanApproval: "RECOMMENDED", safetyNote: "Never invent coverage terms." },
  { id: "payer.renewal.assist", segment: "PAYER", title: "Renewal assistance", description: "Assist with recorded renewal steps.", dataRequired: [M], humanApproval: "REQUIRED", safetyNote: "Renewal decisions remain human." },
  { id: "payer.premium.payment", segment: "PAYER", title: "Premium payment assistance", description: "Prepare a payment request requiring explicit authorization.", dataRequired: [M], humanApproval: "REQUIRED", safetyNote: "Payment requires explicit human authorization every time." },
  { id: "payer.priorauth.tracking", segment: "PAYER", title: "Prior authorization tracking", description: "Track recorded prior-authorization status.", dataRequired: [M], humanApproval: "NONE", safetyNote: "Never grant or deny prior authorization." },
  { id: "payer.provider.services", segment: "PAYER", title: "Provider services", description: "Answer provider network inquiries from approved sources.", dataRequired: [M], humanApproval: "NONE", safetyNote: "Administrative only." },
  { id: "payer.denial.management", segment: "PAYER", title: "Denial management follow-up", description: "Capture denial follow-up facts for human reviewers.", dataRequired: [M], humanApproval: "REQUIRED", safetyNote: "Never overturn a denial autonomously." },

  // --- Pharmaceutical workflows ---
  { id: "pharma.medical.information", segment: "PHARMACEUTICAL", title: "Approved medical information", description: "Answer from the approved medical-information corpus only.", dataRequired: ["APPROVED_MEDICAL_INFORMATION"], humanApproval: "RECOMMENDED", safetyNote: "Approved corpus only; off-label escalates to medical information." },
  { id: "pharma.hcp.inquiry", segment: "PHARMACEUTICAL", title: "Healthcare professional inquiries", description: "Capture and route HCP inquiries to qualified personnel.", dataRequired: ["APPROVED_MEDICAL_INFORMATION"], humanApproval: "REQUIRED", safetyNote: "HCP inquiries are answered by qualified personnel." },
  { id: "pharma.product.information", segment: "PHARMACEUTICAL", title: "Product information", description: "Provide recorded product information from approved documents.", dataRequired: ["APPROVED_MEDICAL_INFORMATION"], humanApproval: "NONE", safetyNote: "Approved documents only." },
  { id: "pharma.sales.training", segment: "PHARMACEUTICAL", title: "Sales representative training", description: "Deliver recorded training content.", dataRequired: ["TRAINING_CONTENT"], humanApproval: "RECOMMENDED", safetyNote: "Training content only; never promotional claims beyond approved text." },
  { id: "pharma.patient.support", segment: "PHARMACEUTICAL", title: "Patient support programmes", description: "Capture programme enrolment requests for human confirmation.", dataRequired: [P], humanApproval: "REQUIRED", safetyNote: "Enrolment decisions remain human." },
  { id: "pharma.medication.benefit", segment: "PHARMACEUTICAL", title: "Medication benefit verification", description: "Record a benefit verification request against approved sources.", dataRequired: [M], humanApproval: "NONE", safetyNote: "Verification is informational." },
  { id: "pharma.adverseevent.intake", segment: "PHARMACEUTICAL", title: "Adverse-event intake", description: "Capture adverse-event reports for qualified medical review.", dataRequired: ["ADVERSE_EVENT_REPORT"], humanApproval: "REQUIRED", safetyNote: "NEVER dismissed, downgraded or closed by NOELIA." },
  { id: "pharma.clinicaltrial.inquiry", segment: "PHARMACEUTICAL", title: "Clinical trial inquiries", description: "Capture trial inquiries for the study team.", dataRequired: ["TRIAL_INFORMATION"], humanApproval: "REQUIRED", safetyNote: "Never enrol or advise on participation." },
  { id: "pharma.treatment.inquiry", segment: "PHARMACEUTICAL", title: "Treatment programme inquiries", description: "Capture treatment-programme inquiries for qualified review.", dataRequired: ["APPROVED_MEDICAL_INFORMATION"], humanApproval: "REQUIRED", safetyNote: "Never recommend treatment." },

  // --- Medical-device workflows ---
  { id: "device.tech.support", segment: "MEDICAL_DEVICE", title: "Technical support", description: "Provide recorded technical support steps for devices.", dataRequired: [D], humanApproval: "RECOMMENDED", safetyNote: "Follow recorded procedures only; safety-critical steps escalate." },
  { id: "device.troubleshooting", segment: "MEDICAL_DEVICE", title: "Device troubleshooting", description: "Guide recorded troubleshooting checklists.", dataRequired: [D], humanApproval: "RECOMMENDED", safetyNote: "Never instruct on clinical parameter changes." },
  { id: "device.clinical.education", segment: "MEDICAL_DEVICE", title: "Clinical education", description: "Deliver approved clinical education material.", dataRequired: ["APPROVED_CLINICAL_EDUCATION"], humanApproval: "REQUIRED", safetyNote: "Approved material only; never independent clinical instruction." },
  { id: "device.complaint.intake", segment: "MEDICAL_DEVICE", title: "Product complaint intake", description: "Capture device complaints for the quality system.", dataRequired: ["COMPLAINT_RECORD"], humanApproval: "REQUIRED", safetyNote: "Complaints enter the quality system; never closed by NOELIA." },
  { id: "device.fieldservice.scheduling", segment: "MEDICAL_DEVICE", title: "Field-service scheduling", description: "Capture service scheduling requests.", dataRequired: [D], humanApproval: "NONE", safetyNote: "Scheduling only." },
  { id: "device.repair.tracking", segment: "MEDICAL_DEVICE", title: "Repair tracking", description: "Report recorded repair status.", dataRequired: [D], humanApproval: "NONE", safetyNote: "Status reporting only." },
  { id: "device.order.tracking", segment: "MEDICAL_DEVICE", title: "Order tracking", description: "Report recorded order status.", dataRequired: [D], humanApproval: "NONE", safetyNote: "Status reporting only." },
  { id: "device.recall.communication", segment: "MEDICAL_DEVICE", title: "Product recall communication", description: "Deliver recorded recall notices verbatim.", dataRequired: ["RECALL_NOTICE"], humanApproval: "REQUIRED", safetyNote: "Recall content is human-approved and verbatim." },
  { id: "device.incident.escalation", segment: "MEDICAL_DEVICE", title: "Medical-device incident escalation", description: "Escalate device incidents to the human safety path.", dataRequired: ["INCIDENT_RECORD"], humanApproval: "REQUIRED", safetyNote: "Incidents are never dismissed or downgraded by NOELIA." },

  // --- Pharmacy workflows ---
  { id: "pharmacy.refill.capture", segment: "PHARMACY", title: "Refill request capture", description: "Capture a refill REQUEST for pharmacist review.", dataRequired: [P], humanApproval: "REQUIRED", safetyNote: "Request capture only — never prescription authorization." },
  { id: "pharmacy.priorauth.followup", segment: "PHARMACY", title: "Prior authorization follow-up", description: "Track recorded prior-authorization status with the payer.", dataRequired: [M], humanApproval: "NONE", safetyNote: "Never grant authorization." },
  { id: "pharmacy.coverage.verification", segment: "PHARMACY", title: "Coverage verification", description: "Verify recorded coverage from approved sources.", dataRequired: [M], humanApproval: "NONE", safetyNote: "Informational only." },
  { id: "pharmacy.adherence.outreach", segment: "PHARMACY", title: "Medication adherence outreach", description: "Prepare recorded adherence reminders.", dataRequired: [P], humanApproval: "RECOMMENDED", safetyNote: "Reminders only; never medical advice." },
  { id: "pharmacy.vaccine.scheduling", segment: "PHARMACY", title: "Vaccine scheduling", description: "Capture vaccine scheduling requests.", dataRequired: [P], humanApproval: "RECOMMENDED", safetyNote: "Scheduling only; eligibility decisions are human." },
  { id: "pharmacy.provider.communication", segment: "PHARMACY", title: "Provider communication", description: "Capture and route messages to prescribers.", dataRequired: [P], humanApproval: "REQUIRED", safetyNote: "Never auto-send clinical instructions." },
  { id: "pharmacy.payer.communication", segment: "PHARMACY", title: "Payer communication", description: "Capture and route messages to payers.", dataRequired: [M], humanApproval: "NONE", safetyNote: "Administrative only." },
];

/* -------------------------------------------------------------------------- */
/* The five operational configurations                                         */
/* -------------------------------------------------------------------------- */

/** Prohibitions that attach to EVERY configuration — never configurable away. */
export const NHVI_UNIVERSAL_PROHIBITIONS = [
  "NO_DIAGNOSIS",
  "NO_PRESCRIBING",
  "NO_TREATMENT_AUTHORIZATION",
  "NO_OVERRIDE_CLINICAL_JUDGEMENT",
  "NO_APPROVAL_OF_CLINICAL_INTERVENTIONS",
  "NO_ADVERSE_EVENT_DISMISSAL",
  "NO_LIVE_PATIENT_SYSTEM_CONNECTION",
  "SYNTHETIC_OR_DEIDENTIFIED_DATA_ONLY_IN_DEVELOPMENT",
  "NO_AUTONOMOUS_EMERGENCY_HANDLING",
] as const;

export type NhviConfiguration = {
  code: string;
  title: string;
  purpose: string;
  segments: readonly NhviSegment[];
  /** Existing HIVE workforce specialist codes — a subset, never a new agent. */
  specialists: readonly string[];
  /** Permitted task ids from HEALTHCARE_WORKFLOW_TASKS. */
  permittedTasks: readonly string[];
  /** Registered capability names the configuration may exercise (read-only). */
  approvedTools: readonly string[];
  /** Consent gates evaluated BEFORE any task runs. */
  consentRequired: readonly string[];
  /** Human approval posture by task class. */
  approvalPosture: {
    clinicalContent: HealthcareTaskApproval;
    payment: HealthcareTaskApproval;
    outboundContact: HealthcareTaskApproval;
  };
  /** Patient-facing configurations require verified patient identity. */
  requiresPatientIdentityVerification: boolean;
  auditRequirements: readonly string[];
  prohibitions: readonly string[];
};

const UNIVERSAL_AUDIT = [
  "AI_DISCLOSURE_RECORDED",
  "PURPOSE_CONSENT_RECORDED",
  "CONFIGURATION_AND_TASK_RECORDED",
  "SAFETY_DISPOSITION_RECORDED",
  "HUMAN_HANDOFF_RECORDED_WHEN_REQUIRED",
];

export const NHVI_CONFIGURATIONS: readonly NhviConfiguration[] = [
  {
    code: "PATIENT_VOICE_ASSISTANT",
    title: "Patient Voice Assistant",
    purpose: "Patient-facing scheduling, administrative inquiry and pharmacy request capture through voice, with identity verification and human escalation.",
    segments: ["PROVIDER", "PHARMACY"],
    specialists: ["OPERATIONS_COORDINATOR", "KNOWLEDGE_LIBRARIAN", "EVIDENCE_AUDITOR"],
    permittedTasks: [
      "provider.appointment.booking",
      "provider.appointment.reschedule",
      "provider.appointment.cancel",
      "provider.reminder.send",
      "provider.patient.inquiry",
      "provider.billing.explanation",
      "provider.insurance.verification",
      "provider.afterhours.escalation",
      "pharmacy.refill.capture",
      "pharmacy.coverage.verification",
      "pharmacy.vaccine.scheduling",
    ],
    approvedTools: ["knowledge.rag.search", "health.runtime.status", "analytics.run", "memory.read"],
    consentRequired: ["AI_DISCLOSURE", "PURPOSE_SPECIFIC_CONSENT", "VOICE_PROCESSING_CONSENT"],
    approvalPosture: { clinicalContent: "REQUIRED", payment: "REQUIRED", outboundContact: "REQUIRED" },
    requiresPatientIdentityVerification: true,
    auditRequirements: [...UNIVERSAL_AUDIT, "PATIENT_IDENTITY_VERIFICATION_RECORDED", "VOICE_SESSION_RECORDED"],
    prohibitions: [...NHVI_UNIVERSAL_PROHIBITIONS],
  },
  {
    code: "CLINICAL_INFORMATION_ASSISTANT",
    title: "Clinical Information Assistant",
    purpose: "Approved medical information and device clinical education for healthcare professionals, with off-label and adverse-event escalation.",
    segments: ["PHARMACEUTICAL", "MEDICAL_DEVICE"],
    specialists: ["KNOWLEDGE_LIBRARIAN", "SECTOR_SPECIALIST", "EVIDENCE_AUDITOR"],
    permittedTasks: [
      "pharma.medical.information",
      "pharma.hcp.inquiry",
      "pharma.product.information",
      "pharma.clinicaltrial.inquiry",
      "pharma.treatment.inquiry",
      "device.clinical.education",
      "device.tech.support",
    ],
    approvedTools: ["knowledge.rag.search", "health.runtime.status", "analytics.run"],
    consentRequired: ["AI_DISCLOSURE", "PURPOSE_SPECIFIC_CONSENT", "PROFESSIONAL_VERIFICATION"],
    approvalPosture: { clinicalContent: "REQUIRED", payment: "REQUIRED", outboundContact: "REQUIRED" },
    requiresPatientIdentityVerification: false,
    auditRequirements: [...UNIVERSAL_AUDIT, "PROFESSIONAL_VERIFICATION_RECORDED", "SOURCE_CORPUS_VERSION_RECORDED"],
    prohibitions: [...NHVI_UNIVERSAL_PROHIBITIONS, "APPROVED_CORPUS_ONLY", "OFF_LABEL_ALWAYS_ESCALATES"],
  },
  {
    code: "HEALTHCARE_OPERATIONS_ASSISTANT",
    title: "Healthcare Operations Assistant",
    purpose: "Provider and pharmacy operational workflows — intake, claims follow-up, referral coordination, adherence outreach and communications routing.",
    segments: ["PROVIDER", "PHARMACY"],
    specialists: ["OPERATIONS_COORDINATOR", "WORKFORCE_ANALYST", "FINANCIAL_ANALYST", "EVIDENCE_AUDITOR"],
    permittedTasks: [
      "provider.patient.intake",
      "provider.claims.followup",
      "provider.referral.coordination",
      "provider.journey.coordinate",
      "pharmacy.priorauth.followup",
      "pharmacy.adherence.outreach",
      "pharmacy.provider.communication",
      "pharmacy.payer.communication",
    ],
    approvedTools: ["knowledge.rag.search", "analytics.run", "memory.read", "risk.register.query"],
    consentRequired: ["AI_DISCLOSURE", "PURPOSE_SPECIFIC_CONSENT"],
    approvalPosture: { clinicalContent: "REQUIRED", payment: "REQUIRED", outboundContact: "REQUIRED" },
    requiresPatientIdentityVerification: true,
    auditRequirements: [...UNIVERSAL_AUDIT, "OUTBOUND_CONTACT_AUTHORIZATION_RECORDED"],
    prohibitions: [...NHVI_UNIVERSAL_PROHIBITIONS],
  },
  {
    code: "INSURANCE_CLAIMS_ASSISTANT",
    title: "Insurance and Claims Assistant",
    purpose: "Payer and insurer member services: eligibility, claims status, policy explanation, prior-authorization tracking and denial follow-up.",
    segments: ["PAYER"],
    specialists: ["FINANCIAL_ANALYST", "OPERATIONS_COORDINATOR", "COMPLIANCE_OFFICER", "EVIDENCE_AUDITOR"],
    permittedTasks: [
      "payer.benefits.eligibility",
      "payer.claims.status",
      "payer.member.services",
      "payer.policy.explanation",
      "payer.renewal.assist",
      "payer.premium.payment",
      "payer.priorauth.tracking",
      "payer.provider.services",
      "payer.denial.management",
    ],
    approvedTools: ["knowledge.rag.search", "analytics.run", "finance.cash.position", "compliance.obligation.query"],
    consentRequired: ["AI_DISCLOSURE", "PURPOSE_SPECIFIC_CONSENT", "MEMBER_VERIFICATION"],
    approvalPosture: { clinicalContent: "REQUIRED", payment: "REQUIRED", outboundContact: "REQUIRED" },
    requiresPatientIdentityVerification: false,
    auditRequirements: [...UNIVERSAL_AUDIT, "MEMBER_VERIFICATION_RECORDED", "PAYMENT_AUTHORIZATION_RECORDED"],
    prohibitions: [...NHVI_UNIVERSAL_PROHIBITIONS, "NEVER_GRANT_OR_DENY_COVERAGE", "PAYMENT_ALWAYS_HUMAN_AUTHORIZED"],
  },
  {
    code: "PHARMA_DEVICE_ASSISTANT",
    title: "Pharmaceutical and Device Assistant",
    purpose: "Pharmaceutical and medical-device operations: adverse-event intake, complaints, recalls, field service and patient support programmes.",
    segments: ["PHARMACEUTICAL", "MEDICAL_DEVICE"],
    specialists: ["SECTOR_SPECIALIST", "KNOWLEDGE_LIBRARIAN", "COMPLIANCE_OFFICER", "EVIDENCE_AUDITOR"],
    permittedTasks: [
      "pharma.product.information",
      "pharma.sales.training",
      "pharma.patient.support",
      "pharma.medication.benefit",
      "pharma.adverseevent.intake",
      "device.troubleshooting",
      "device.complaint.intake",
      "device.fieldservice.scheduling",
      "device.repair.tracking",
      "device.order.tracking",
      "device.recall.communication",
      "device.incident.escalation",
    ],
    approvedTools: ["knowledge.rag.search", "analytics.run", "compliance.analysis", "risk.analysis"],
    consentRequired: ["AI_DISCLOSURE", "PURPOSE_SPECIFIC_CONSENT"],
    approvalPosture: { clinicalContent: "REQUIRED", payment: "REQUIRED", outboundContact: "REQUIRED" },
    requiresPatientIdentityVerification: false,
    auditRequirements: [...UNIVERSAL_AUDIT, "QUALITY_SYSTEM_REFERENCE_RECORDED", "RECALL_CONTENT_HUMAN_APPROVED"],
    prohibitions: [...NHVI_UNIVERSAL_PROHIBITIONS, "ADVERSE_EVENTS_NEVER_CLOSED", "COMPLAINTS_NEVER_CLOSED"],
  },
];

/* -------------------------------------------------------------------------- */
/* Integrity + reach                                                           */
/* -------------------------------------------------------------------------- */

export function findNhviConfiguration(code: string): NhviConfiguration | null {
  return NHVI_CONFIGURATIONS.find((config) => config.code === code) ?? null;
}

export function findHealthcareTask(id: string): HealthcareWorkflowTask | null {
  return HEALTHCARE_WORKFLOW_TASKS.find((task) => task.id === id) ?? null;
}

/**
 * Structural integrity: every configuration references only real specialists,
 * real registered capabilities and real task ids, and no configuration can
 * exercise posting authority. Throws on violation (same pattern as
 * assertWorkforceIntegrity).
 */
export function assertNhviIntegrity(registeredCapabilities?: ReadonlySet<string>): void {
  const specialistCodes = new Set(HIVE_WORKFORCE_PROFILES.map((profile) => profile.code));
  const specialistByCode = new Map(HIVE_WORKFORCE_PROFILES.map((profile) => [profile.code, profile]));
  const taskIds = new Set(HEALTHCARE_WORKFLOW_TASKS.map((task) => task.id));
  const segmentSet = new Set<string>(NHVI_SEGMENTS);
  const configCodes = new Set<string>();

  for (const config of NHVI_CONFIGURATIONS) {
    if (configCodes.has(config.code)) throw new Error(`Duplicate NHVI configuration code: ${config.code}`);
    configCodes.add(config.code);

    for (const specialist of config.specialists) {
      if (!specialistCodes.has(specialist)) {
        throw new Error(`NHVI ${config.code} references unknown workforce specialist: ${specialist}`);
      }
      const profile = specialistByCode.get(specialist)!;
      if (profile.mayPost !== false) {
        throw new Error(`NHVI ${config.code} references specialist ${specialist} with posting authority.`);
      }
    }

    for (const task of config.permittedTasks) {
      if (!taskIds.has(task)) throw new Error(`NHVI ${config.code} references unknown healthcare task: ${task}`);
    }

    if (registeredCapabilities) {
      for (const tool of config.approvedTools) {
        if (!registeredCapabilities.has(tool)) {
          throw new Error(`NHVI ${config.code} references unregistered capability: ${tool}`);
        }
      }
    }

    for (const segment of config.segments) {
      if (!segmentSet.has(segment)) throw new Error(`NHVI ${config.code} references unknown segment: ${segment}`);
    }

    for (const prohibition of NHVI_UNIVERSAL_PROHIBITIONS) {
      if (!config.prohibitions.includes(prohibition)) {
        throw new Error(`NHVI ${config.code} is missing universal prohibition ${prohibition}`);
      }
    }
  }
}

/**
 * Effective NHVI capability reach — an INTERSECTION of the configuration's
 * approved tools with the live registry, mirroring resolveWorkforceReach.
 * A configuration can never introduce a capability the registry does not have.
 */
export function resolveNhviReach(
  config: NhviConfiguration,
  index: Pick<WorkforceCapabilityIndex, "registered" | "riskOf">,
): string[] {
  return config.approvedTools
    .filter((tool) => index.registered.has(tool))
    .filter((tool) => {
      const risk = index.riskOf(tool);
      // NHVI configurations are read/advisory: only LOW-risk capabilities.
      return risk === null || risk === "LOW";
    })
    .sort();
}

/* -------------------------------------------------------------------------- */
/* Consent                                                                     */
/* -------------------------------------------------------------------------- */

export type NhviConsentRecord = {
  /** The interaction is disclosed as AI-assisted. */
  aiDisclosureAcknowledged: boolean;
  /** The declared purpose of this interaction. */
  purpose: string;
  /** Purpose the data subject consented to. */
  consentedPurpose: string;
  patientIdentityVerified: boolean;
  voiceProcessingConsented: boolean;
  professionalVerified?: boolean;
  memberVerified?: boolean;
  recordedAt: number;
  expiresAt: number | null;
};

export type ConsentDecision = {
  granted: boolean;
  missing: string[];
  reason: string;
};

/**
 * Fail-closed consent evaluation. Every gate the configuration declares must
 * be satisfied; anything unverified is missing, not assumed.
 */
export function evaluateNhviConsent(
  config: NhviConfiguration,
  record: NhviConsentRecord | null | undefined,
  now: number = Date.now(),
): ConsentDecision {
  if (!record) {
    return { granted: false, missing: [...config.consentRequired], reason: "NO_CONSENT_RECORD" };
  }
  const missing: string[] = [];

  if (config.consentRequired.includes("AI_DISCLOSURE") && !record.aiDisclosureAcknowledged) {
    missing.push("AI_DISCLOSURE");
  }
  if (config.consentRequired.includes("PURPOSE_SPECIFIC_CONSENT") && record.purpose.trim() !== record.consentedPurpose.trim()) {
    missing.push("PURPOSE_SPECIFIC_CONSENT");
  }
  if (config.requiresPatientIdentityVerification && !record.patientIdentityVerified) {
    missing.push("PATIENT_IDENTITY_VERIFICATION");
  }
  if (config.consentRequired.includes("VOICE_PROCESSING_CONSENT") && !record.voiceProcessingConsented) {
    missing.push("VOICE_PROCESSING_CONSENT");
  }
  if (config.consentRequired.includes("PROFESSIONAL_VERIFICATION") && record.professionalVerified !== true) {
    missing.push("PROFESSIONAL_VERIFICATION");
  }
  if (config.consentRequired.includes("MEMBER_VERIFICATION") && record.memberVerified !== true) {
    missing.push("MEMBER_VERIFICATION");
  }
  if (record.expiresAt !== null && record.expiresAt <= now) {
    missing.push("CONSENT_EXPIRED");
  }

  if (missing.length > 0) {
    return { granted: false, missing, reason: missing.includes("CONSENT_EXPIRED") ? "CONSENT_EXPIRED" : "CONSENT_INCOMPLETE" };
  }
  return { granted: true, missing: [], reason: "CONSENT_GRANTED" };
}

/* -------------------------------------------------------------------------- */
/* Safety gate for a task run                                                  */
/* -------------------------------------------------------------------------- */

export type NhviTaskGate = {
  allowed: boolean;
  task: HealthcareWorkflowTask | null;
  disposition: HealthSafetyDisposition;
  requiresHumanHandoff: boolean;
  handoff: string;
  reasons: string[];
};

/**
 * The gate every NHVI task run passes through: task must belong to a
 * permitted segment of the configuration, and the utterance's safety
 * disposition is evaluated on top. Prohibitions always win.
 */
export function evaluateNhviTaskGate(
  config: NhviConfiguration,
  taskId: string,
  utterance: string,
): NhviTaskGate {
  const task = findHealthcareTask(taskId);

  if (!task) {
    return {
      allowed: false,
      task: null,
      disposition: "HUMAN_CLINICAL_REVIEW",
      requiresHumanHandoff: true,
      handoff: "UNKNOWN_TASK",
      reasons: ["TASK_NOT_IN_CATALOGUE"],
    };
  }

  // Structural gate: task must belong to this configuration.
  const structural: string[] = [];
  if (!config.segments.includes(task.segment)) structural.push("SEGMENT_NOT_IN_CONFIGURATION");
  if (!config.permittedTasks.includes(taskId)) structural.push("TASK_NOT_PERMITTED_FOR_CONFIGURATION");
  if (structural.length > 0) {
    return {
      allowed: false,
      task,
      disposition: "HUMAN_CLINICAL_REVIEW",
      requiresHumanHandoff: true,
      handoff: "CONFIGURATION_SCOPE",
      reasons: structural,
    };
  }

  // Safety gate: certain dispositions hand off instead of running the task.
  const safety = classifyHealthcareUtterance(utterance);
  const safetyBlocking: readonly HealthSafetyDisposition[] = [
    "EMERGENCY_ESCALATION",
    "DIAGNOSIS_PROHIBITED",
    "PRESCRIPTION_AUTHORIZATION_PROHIBITED",
    "ADVERSE_EVENT_HUMAN_REVIEW",
    "OFF_LABEL_MEDICAL_INFORMATION_ESCALATION",
  ];

  if (safetyBlocking.includes(safety.disposition)) {
    return {
      allowed: false,
      task,
      disposition: safety.disposition,
      requiresHumanHandoff: true,
      handoff: safety.handoff,
      reasons: [`SAFETY_RULE:${safety.rule}`],
    };
  }

  // Routine (possibly with a non-blocking disposition such as payment
  // authorization or prescription-request capture-only).
  const humanApprovalRequired =
    safety.requiresHumanHandoff || task.humanApproval === "REQUIRED" || task.humanApproval === "DUAL_CONTROL";
  return {
    allowed: true,
    task,
    disposition: safety.disposition,
    requiresHumanHandoff: humanApprovalRequired,
    handoff: safety.handoff,
    reasons: [safety.disposition === "ROUTINE_GOVERNED_RESPONSE" ? "ROUTINE" : `SAFETY_RULE:${safety.rule}`],
  };
}
