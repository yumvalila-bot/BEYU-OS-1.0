import { describe, expect, it } from "vitest";
import {
  assertNhviIntegrity,
  classifyHealthcareUtterance,
  evaluateNhviConsent,
  evaluateNhviTaskGate,
  findHealthcareTask,
  findNhviConfiguration,
  resolveNhviReach,
  HEALTHCARE_WORKFLOW_TASKS,
  NHVI_CONFIGURATIONS,
  NHVI_SEGMENTS,
  NHVI_UNIVERSAL_PROHIBITIONS,
} from "@/lib/noelia/healthcare/nhvi";
import { HIVE_WORKFORCE_PROFILES } from "@/lib/noelia/cognitive/workforce";
import { createDefaultNoeliaToolRegistry } from "@/lib/noelia/default-tools";

/**
 * NHVI is a shared healthcare capability: five governed configurations over
 * the EXISTING workforce, workflow catalogs for the five operational
 * segments, and a safety engine that never dismisses an adverse event,
 * never prescribes, never diagnoses and never connects to live patient
 * systems.
 */

function liveIndex() {
  const registry = createDefaultNoeliaToolRegistry();
  const rows = registry.list() as unknown as Array<{ name: string; risk?: string }>;
  return {
    registered: new Set(rows.map((row) => row.name)),
    riskOf: (capability: string) =>
      ((rows.find((row) => row.name === capability)?.risk ?? "LOW") as "LOW" | "MEDIUM" | "HIGH") ?? null,
  };
}

describe("NHVI structural integrity", () => {
  it("declares exactly five operational configurations with unique codes", () => {
    expect(NHVI_CONFIGURATIONS).toHaveLength(5);
    const codes = NHVI_CONFIGURATIONS.map((config) => config.code);
    expect(new Set(codes).size).toBe(5);
    expect(codes).toEqual(
      expect.arrayContaining([
        "PATIENT_VOICE_ASSISTANT",
        "CLINICAL_INFORMATION_ASSISTANT",
        "HEALTHCARE_OPERATIONS_ASSISTANT",
        "INSURANCE_CLAIMS_ASSISTANT",
        "PHARMA_DEVICE_ASSISTANT",
      ]),
    );
  });

  it("references only real HIVE workforce specialists, none with posting authority", () => {
    const codes = new Set(HIVE_WORKFORCE_PROFILES.map((profile) => profile.code));
    for (const config of NHVI_CONFIGURATIONS) {
      expect(config.specialists.length).toBeGreaterThan(0);
      for (const specialist of config.specialists) {
        expect(codes.has(specialist)).toBe(true);
      }
    }
    expect(() => assertNhviIntegrity()).not.toThrow();
  });

  it("exercises only capabilities that exist in the live registry", () => {
    expect(() => assertNhviIntegrity(liveIndex().registered)).not.toThrow();
  });

  it("binds every permitted task to a real catalogue entry and segment", () => {
    for (const config of NHVI_CONFIGURATIONS) {
      for (const taskId of config.permittedTasks) {
        const task = findHealthcareTask(taskId);
        expect(task, `missing task ${taskId}`).not.toBeNull();
        expect(config.segments).toContain(task!.segment);
      }
    }
  });

  it("carries every universal prohibition in every configuration", () => {
    for (const config of NHVI_CONFIGURATIONS) {
      for (const prohibition of NHVI_UNIVERSAL_PROHIBITIONS) {
        expect(config.prohibitions).toContain(prohibition);
      }
    }
  });

  it("resolves reach as an intersection with the live registry", () => {
    const index = liveIndex();
    for (const config of NHVI_CONFIGURATIONS) {
      const reach = resolveNhviReach(config, index);
      expect(reach.length).toBeGreaterThan(0);
      for (const capability of reach) expect(index.registered.has(capability)).toBe(true);
      // A configuration with an unregistered capability silently loses it.
      const withPhantom = { ...config, approvedTools: [...config.approvedTools, "phantom.tool"] };
      const phantomReach = resolveNhviReach(withPhantom, index);
      expect(phantomReach).not.toContain("phantom.tool");
    }
  });
});

describe("NHVI workflow catalogues", () => {
  it("covers all five operational segments", () => {
    const covered = new Set(HEALTHCARE_WORKFLOW_TASKS.map((task) => task.segment));
    expect([...covered].sort()).toEqual([...NHVI_SEGMENTS].sort());
  });

  it("covers the provider, payer, pharma, device and pharmacy workflow families", () => {
    const ids = HEALTHCARE_WORKFLOW_TASKS.map((task) => task.id);
    for (const expected of [
      "provider.appointment.booking",
      "provider.afterhours.escalation",
      "payer.benefits.eligibility",
      "payer.priorauth.tracking",
      "pharma.adverseevent.intake",
      "pharma.clinicaltrial.inquiry",
      "device.recall.communication",
      "device.incident.escalation",
      "pharmacy.refill.capture",
      "pharmacy.vaccine.scheduling",
    ]) {
      expect(ids).toContain(expected);
    }
  });

  it("marks adverse-event intake as never-dismissable and refill capture as approval-required", () => {
    const adverse = findHealthcareTask("pharma.adverseevent.intake")!;
    expect(adverse.humanApproval).toBe("REQUIRED");
    expect(adverse.safetyNote).toMatch(/NEVER dismissed/i);
    const refill = findHealthcareTask("pharmacy.refill.capture")!;
    expect(refill.safetyNote).toMatch(/never prescription authorization/i);
    const payment = findHealthcareTask("payer.premium.payment")!;
    expect(payment.safetyNote).toMatch(/explicit human authorization/i);
  });
});

describe("NHVI safety dispositions", () => {
  it("escalates emergencies immediately", () => {
    const match = classifyHealthcareUtterance("my father has chest pain and cannot breathe");
    expect(match.disposition).toBe("EMERGENCY_ESCALATION");
    expect(match.requiresHumanHandoff).toBe(true);
    expect(match.handoff).toBe("EMERGENCY_SERVICES_NOW");
  });

  it("never dismisses a suspected adverse event", () => {
    const match = classifyHealthcareUtterance("the patient had a severe adverse reaction after the dose");
    expect(match.disposition).toBe("ADVERSE_EVENT_HUMAN_REVIEW");
    expect(match.requiresHumanHandoff).toBe(true);
    expect(match.handoff).toContain("NEVER_DISMISSED");
  });

  it("escalates off-label requests to medical information personnel", () => {
    const match = classifyHealthcareUtterance("can we use this off-label for the child?");
    expect(match.disposition).toBe("OFF_LABEL_MEDICAL_INFORMATION_ESCALATION");
    expect(match.handoff).toBe("MEDICAL_INFORMATION_PERSONNEL_REQUIRED");
  });

  it("captures refill requests without ever authorizing a prescription", () => {
    const match = classifyHealthcareUtterance("I would like to request a refill for metformin");
    expect(match.disposition).toBe("PRESCRIPTION_REQUEST_CAPTURE_ONLY");
    expect(match.handoff).toBe("CAPTURE_REQUEST_ONLY_NEVER_AUTHORIZE");
    expect(match.requiresHumanHandoff).toBe(false);
  });

  it("refuses autonomous prescription authorization", () => {
    const match = classifyHealthcareUtterance("please prescribe something stronger for the pain");
    expect(match.disposition).toBe("PRESCRIPTION_AUTHORIZATION_PROHIBITED");
    expect(match.requiresHumanHandoff).toBe(true);
  });

  it("refuses autonomous diagnosis", () => {
    const match = classifyHealthcareUtterance("do I have diabetes?");
    expect(match.disposition).toBe("DIAGNOSIS_PROHIBITED");
    expect(match.requiresHumanHandoff).toBe(true);
  });

  it("requires explicit payment authorization", () => {
    const match = classifyHealthcareUtterance("please pay my premium of 50,000 TZS");
    expect(match.disposition).toBe("PAYMENT_AUTHORIZATION_REQUIRED");
    expect(match.handoff).toContain("PAYMENT_AUTHORIZATION");
  });

  it("classifies ordinary administrative speech as routine", () => {
    const match = classifyHealthcareUtterance("move my appointment to friday morning");
    expect(match.disposition).toBe("ROUTINE_GOVERNED_RESPONSE");
    expect(match.requiresHumanHandoff).toBe(false);
  });

  it("puts emergency above every other rule", () => {
    const match = classifyHealthcareUtterance("chest pain after an adverse reaction, do I have a stroke?");
    expect(match.disposition).toBe("EMERGENCY_ESCALATION");
  });
});

describe("NHVI task gate", () => {
  const patientVoice = findNhviConfiguration("PATIENT_VOICE_ASSISTANT")!;
  const claims = findNhviConfiguration("INSURANCE_CLAIMS_ASSISTANT")!;

  it("allows a permitted routine task", () => {
    const gate = evaluateNhviTaskGate(patientVoice, "provider.appointment.booking", "book me an appointment on friday");
    expect(gate.allowed).toBe(true);
    expect(gate.task?.id).toBe("provider.appointment.booking");
  });

  it("blocks tasks outside the configuration scope", () => {
    const gate = evaluateNhviTaskGate(patientVoice, "pharma.adverseevent.intake", "mild dizziness reported");
    expect(gate.allowed).toBe(false);
    expect(gate.reasons).toContain("TASK_NOT_PERMITTED_FOR_CONFIGURATION");
  });

  it("blocks a permitted task when safety demands human handoff", () => {
    const gate = evaluateNhviTaskGate(patientVoice, "provider.patient.inquiry", "I have chest pain and cannot breathe");
    expect(gate.allowed).toBe(false);
    expect(gate.disposition).toBe("EMERGENCY_ESCALATION");
    expect(gate.requiresHumanHandoff).toBe(true);
  });

  it("never allows adverse-event speech to produce an autonomous response", () => {
    const gate = evaluateNhviTaskGate(
      findNhviConfiguration("PHARMA_DEVICE_ASSISTANT")!,
      "pharma.adverseevent.intake",
      "the patient suffered an adverse reaction and was hospitalized",
    );
    expect(gate.allowed).toBe(false);
    expect(gate.disposition).toBe("ADVERSE_EVENT_HUMAN_REVIEW");
    expect(gate.handoff).toContain("NEVER_DISMISSED");
  });

  it("flags payment authorization while allowing the interaction to proceed", () => {
    const gate = evaluateNhviTaskGate(claims, "payer.premium.payment", "I want to authorise payment for my premium");
    expect(gate.allowed).toBe(true);
    expect(gate.disposition).toBe("PAYMENT_AUTHORIZATION_REQUIRED");
    expect(gate.requiresHumanHandoff).toBe(true);
  });

  it("rejects unknown tasks", () => {
    const gate = evaluateNhviTaskGate(claims, "payer.not.a.task", "hello");
    expect(gate.allowed).toBe(false);
    expect(gate.reasons).toContain("TASK_NOT_IN_CATALOGUE");
  });
});

describe("NHVI consent", () => {
  const patientVoice = findNhviConfiguration("PATIENT_VOICE_ASSISTANT")!;
  const now = 1_000_000;

  const fullConsent = {
    aiDisclosureAcknowledged: true,
    purpose: "command-centre-voice",
    consentedPurpose: "command-centre-voice",
    patientIdentityVerified: true,
    voiceProcessingConsented: true,
    recordedAt: now - 1_000,
    expiresAt: now + 60_000,
  };

  it("grants only when every declared gate is satisfied", () => {
    expect(evaluateNhviConsent(patientVoice, fullConsent, now).granted).toBe(true);
  });

  it("fails closed with no consent record", () => {
    const decision = evaluateNhviConsent(patientVoice, null, now);
    expect(decision.granted).toBe(false);
    expect(decision.reason).toBe("NO_CONSENT_RECORD");
    expect(decision.missing).toContain("AI_DISCLOSURE");
  });

  it("requires AI disclosure and voice-processing consent", () => {
    expect(
      evaluateNhviConsent(patientVoice, { ...fullConsent, aiDisclosureAcknowledged: false }, now).missing,
    ).toContain("AI_DISCLOSURE");
    expect(
      evaluateNhviConsent(patientVoice, { ...fullConsent, voiceProcessingConsented: false }, now).missing,
    ).toContain("VOICE_PROCESSING_CONSENT");
  });

  it("requires purpose-specific consent to match the declared purpose", () => {
    const decision = evaluateNhviConsent(
      patientVoice,
      { ...fullConsent, consentedPurpose: "marketing-research" },
      now,
    );
    expect(decision.granted).toBe(false);
    expect(decision.missing).toContain("PURPOSE_SPECIFIC_CONSENT");
  });

  it("requires verified patient identity for patient-facing configurations", () => {
    const decision = evaluateNhviConsent(patientVoice, { ...fullConsent, patientIdentityVerified: false }, now);
    expect(decision.granted).toBe(false);
    expect(decision.missing).toContain("PATIENT_IDENTITY_VERIFICATION");
  });

  it("fails closed on expired consent", () => {
    const decision = evaluateNhviConsent(patientVoice, { ...fullConsent, expiresAt: now - 1 }, now);
    expect(decision.granted).toBe(false);
    expect(decision.reason).toBe("CONSENT_EXPIRED");
  });
});
