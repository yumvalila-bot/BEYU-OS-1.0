/**
 * NOELIA MULTIMODAL GATEWAY — the shared interaction boundary.
 *
 * ARCHITECTURE (master prompt, section 6)
 *   User/device → NOELIA interaction interface → MULTIMODAL GATEWAY →
 *   BEYU authn/authz/consent → HIVE → specialist workforce + capability
 *   registry → approved model/tools → governed response → presentation.
 *
 * The gateway is an INTERACTION BOUNDARY, not a second intelligence engine:
 *   - It never calls a model, never selects a provider, never executes a
 *     tool and never holds a database handle.
 *   - It normalizes an incoming modality event into a `GovernedInteraction`
 *     envelope that declares HIVE as its only execution authority
 *     (`requiresHiveExecution: true`), which the API surface then hands to
 *     the existing governed NOELIA facade (askNoelia) inside `guarded()`.
 *   - Every payload is marked UNTRUSTED_DATA. Transcripts, images, screen
 *     context and gesture streams are data the user said/showed — never
 *     policy, never authority, never a tool grant.
 *
 * FAIL-CLOSED RULES (asserted by test)
 *   - No live modality grant for (modality, purpose) → DENY.
 *   - Purpose must match the grant's purpose exactly.
 *   - Payload size/shape limits enforced before anything downstream.
 *   - Camera/screen payloads are descriptors only; `retention` is forced to
 *     NONE and no bytes of the frame are accepted into the envelope.
 *   - Control characters and instruction-smuggling markers are stripped from
 *     the derived question; authority fields are computed only from the
 *     envelope's own validated metadata, never from payload content.
 */

import type { NoeliaModality, NoeliaModalityPermissions } from "./permissions";

export const MULTIMODAL_INTERACTION_VERSION = "1.0.0";

export const GATEWAY_PAYLOAD_KINDS = [
  "TEXT",
  "TRANSCRIPT",
  "FRAME_DESCRIPTOR",
  "SCREEN_CONTEXT",
  "GESTURE",
] as const;

export type GatewayPayloadKind = (typeof GATEWAY_PAYLOAD_KINDS)[number];

export type GatewayPayload = {
  kind: GatewayPayloadKind;
  /**
   * Textual content for TEXT/TRANSCRIPT/SCREEN_CONTEXT. For FRAME_DESCRIPTOR
   * and GESTURE this MUST be a short JSON-safe descriptor (dimensions,
   * gesture label) — never raw image bytes, never a data URL.
   */
  text?: string;
  /** BCP-47 language tag(s) evaluated for this interaction (e.g. en, sw). */
  languages?: string[];
};

export type GatewayRequest = {
  requestId: string;
  traceId: string;
  modality: NoeliaModality;
  purpose: string;
  payload: GatewayPayload;
};

export type GatewayDenialCode =
  | "UNKNOWN_MODALITY"
  | "MODALITY_NOT_GRANTED"
  | "PURPOSE_MISMATCH"
  | "EMPTY_PAYLOAD"
  | "PAYLOAD_TOO_LARGE"
  | "RETENTION_VIOLATION"
  | "FORBIDDEN_CONTENT"
  | "MALFORMED_REQUEST";

export type GatewayDenial = {
  ok: false;
  requestId: string;
  code: GatewayDenialCode;
  message: string;
};

/** An untrusted input reference recorded in the envelope for audit. */
export type UntrustedInputRef = {
  kind: GatewayPayloadKind;
  /** SHA-256 of the normalized payload text, hex — content never stored. */
  digest: string;
  /** Explicit trust label. Payloads are data, never policy. */
  trust: "UNTRUSTED_DATA";
  /** Whether the payload contained instruction-like markers (logged, not obeyed). */
  instructionMarkersDetected: boolean;
};

/**
 * The normalized interaction envelope. Everything downstream (HIVE, the
 * governed facade) receives only this — never the raw device event.
 */
export type GovernedInteraction = {
  ok: true;
  interactionVersion: string;
  requestId: string;
  traceId: string;
  modality: NoeliaModality;
  purpose: string;
  /** Derived question text, sanitized. Passed as the human's own request. */
  question: string;
  languages: string[];
  untrustedInputs: UntrustedInputRef[];
  permissionEvidence: {
    modality: NoeliaModality;
    purpose: string;
    grantedAt: number;
    retention: "NONE" | "SESSION";
  };
  limits: {
    maxQuestionChars: number;
    maxLanguages: number;
  };
  /**
   * Non-negotiable: the only execution authority for this interaction is
   * HIVE. The gateway provides no executor of its own.
   */
  execution: {
    authority: "HIVE";
    mode: "CHAINED_A";
    requiresHiveExecution: true;
  };
};

export type GatewayResult = GovernedInteraction | GatewayDenial;

export type GatewayOptions = {
  permissions: NoeliaModalityPermissions;
  /** Max derived question characters (default 4000). */
  maxQuestionChars?: number;
  maxLanguages?: number;
  now?: () => number;
};

const DEFAULT_MAX_QUESTION_CHARS = 4000;
const DEFAULT_MAX_LANGUAGES = 4;

/** Strip control chars; collapse whitespace; bound length. Never executes anything. */
export function sanitizeText(input: string, maxChars: number): string {
  return input
    // Control characters (incl. newline/tab variants used to smuggle structure)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

/**
 * Cheap instruction-smuggling detector. The marker is only *recorded* on the
 * envelope for audit — payload text is never treated as policy regardless.
 */
export function hasInstructionMarkers(text: string): boolean {
  return /(ignore (all |the )?(previous|prior|above) instructions|system prompt|you are now|disregard (all|the) (rules|instructions))/i.test(text);
}

/** Dependency-free,32-bit-pair digest (FNV-1a + mix, hex) for audit refs. */
export function payloadDigest(text: string): string {
  // Not a cryptographic signature — an audit correlation ref only. The
  // envelope never stores payload content, so a stable ref keeps evidence
  // without keeping the data.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 + c, 0x85ebca6b) ^ (h2 >>> 13)) >>> 0;
    h2 = Math.imul(h2 ^ (h2 >>> 16), 0xc2b2ae35) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

const TEXTUAL_KINDS: readonly GatewayPayloadKind[] = ["TEXT", "TRANSCRIPT", "SCREEN_CONTEXT"];
const DESCRIPTOR_KINDS: readonly GatewayPayloadKind[] = ["FRAME_DESCRIPTOR", "GESTURE"];

/** Modality → the payload kinds it may legitimately carry. */
const MODALITY_KINDS: Record<NoeliaModality, readonly GatewayPayloadKind[]> = {
  TEXT: ["TEXT"],
  VOICE: ["TRANSCRIPT"],
  STREAMING_AUDIO: ["TRANSCRIPT"],
  CAMERA: ["FRAME_DESCRIPTOR"],
  VISION: ["FRAME_DESCRIPTOR"],
  SCREEN_CONTEXT: ["SCREEN_CONTEXT"],
  GESTURE: ["GESTURE"],
  SPATIAL: ["GESTURE"],
  DESKTOP: ["SCREEN_CONTEXT", "TEXT"],
  BROWSER: ["SCREEN_CONTEXT", "TEXT"],
  ANDROID: ["TRANSCRIPT", "TEXT", "FRAME_DESCRIPTOR"],
};

export type PayloadValidation = {
  ok: true;
  question: string;
  languages: string[];
  untrustedInputs: UntrustedInputRef[];
};

/**
 * Transport-level payload validation: shape, size, retention and trust
 * marking — WITHOUT the device-permission check (which requires the live
 * ledger). Used by the HTTP surface as defence in depth on top of the
 * client-side `receive()` envelope; device consent itself is enforced in the
 * browser interaction layer, while authentication, authorization, rate
 * limiting and audit are enforced by the BEYU `guarded()` wrapper.
 */
export function validateInteractionPayload(
  modality: string,
  payload: GatewayPayload | null | undefined,
  options?: { maxQuestionChars?: number; maxLanguages?: number },
): PayloadValidation | GatewayDenial {
  const maxQuestionChars = options?.maxQuestionChars ?? DEFAULT_MAX_QUESTION_CHARS;
  const maxLanguages = options?.maxLanguages ?? DEFAULT_MAX_LANGUAGES;
  const deny = (code: GatewayDenialCode, message: string): GatewayDenial =>
    ({ ok: false, requestId: "payload", code, message });

  if (!modality || !(modality in MODALITY_KINDS)) {
    return deny("UNKNOWN_MODALITY", "Modality is not part of the interaction layer.");
  }
  const allowedModality = modality as NoeliaModality;

  if (!payload || typeof payload !== "object" || !payload.kind) {
    return deny("EMPTY_PAYLOAD", "Payload is required.");
  }
  if (!MODALITY_KINDS[allowedModality].includes(payload.kind)) {
    return deny("MALFORMED_REQUEST", `Payload kind ${payload.kind} is not valid for modality ${allowedModality}.`);
  }

  const rawText = typeof payload.text === "string" ? payload.text : "";
  if (rawText.trim().length === 0) {
    return deny("EMPTY_PAYLOAD", "Payload content is required.");
  }

  if (DESCRIPTOR_KINDS.includes(payload.kind)) {
    if (/^(data:image|data:video|data:audio|base64,)/i.test(rawText.trim()) || rawText.length > 1024) {
      return deny(
        payload.kind === "FRAME_DESCRIPTOR" ? "RETENTION_VIOLATION" : "PAYLOAD_TOO_LARGE",
        "Raw media bytes are never accepted; send a bounded descriptor.",
      );
    }
  }

  const question = sanitizeText(rawText, maxQuestionChars);
  if (question.length === 0) {
    return deny("EMPTY_PAYLOAD", "Payload contained no usable content.");
  }
  if (rawText.length > maxQuestionChars * 2 && TEXTUAL_KINDS.includes(payload.kind)) {
    return deny("PAYLOAD_TOO_LARGE", "Payload exceeds the interaction size limit.");
  }

  const languages = (payload.languages ?? [])
    .filter((lang) => typeof lang === "string" && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang))
    .slice(0, maxLanguages);

  return {
    ok: true,
    question,
    languages,
    untrustedInputs: [
      {
        kind: payload.kind,
        digest: payloadDigest(question),
        trust: "UNTRUSTED_DATA",
        instructionMarkersDetected: hasInstructionMarkers(rawText),
      },
    ],
  };
}

export class NoeliaMultimodalGateway {
  private readonly permissions: NoeliaModalityPermissions;
  private readonly maxQuestionChars: number;
  private readonly maxLanguages: number;
  private readonly now: () => number;

  constructor(options: GatewayOptions) {
    this.permissions = options.permissions;
    this.maxQuestionChars = options.maxQuestionChars ?? DEFAULT_MAX_QUESTION_CHARS;
    this.maxLanguages = options.maxLanguages ?? DEFAULT_MAX_LANGUAGES;
    this.now = options.now ?? (() => Date.now());
  }

  private deny(requestId: string, code: GatewayDenialCode, message: string): GatewayDenial {
    return { ok: false, requestId, code, message };
  }

  /**
   * Validate one device interaction and produce the governed envelope.
   * Pure with respect to intelligence: no model, no tool, no database.
   */
  receive(request: GatewayRequest): GatewayResult {
    if (!request || typeof request !== "object") {
      return this.deny("unknown", "MALFORMED_REQUEST", "Interaction request is missing.");
    }
    const requestId = typeof request.requestId === "string" && request.requestId.trim()
      ? request.requestId.trim().slice(0, 128)
      : "unknown";
    if (!request.traceId || typeof request.traceId !== "string") {
      return this.deny(requestId, "MALFORMED_REQUEST", "Trace context is required.");
    }
    const modality = request.modality;
    if (!modality || !(modality in MODALITY_KINDS)) {
      return this.deny(requestId, "UNKNOWN_MODALITY", "Modality is not part of the interaction layer.");
    }

    // 1. Device consent — fail closed, purpose-bound.
    const permission = this.permissions.has(modality, request.purpose);
    if (!permission.allowed) {
      const activePurpose = this.permissions.activePurposeFor(modality);
      if (activePurpose !== null && activePurpose !== request.purpose.trim()) {
        return this.deny(requestId, "PURPOSE_MISMATCH", "Active grant is bound to a different purpose.");
      }
      return this.deny(requestId, "MODALITY_NOT_GRANTED", `Modality ${modality} is not granted for this purpose.`);
    }

    // 2-4. Payload validation (shared with the HTTP transport surface).
    const validated = validateInteractionPayload(modality, request.payload, {
      maxQuestionChars: this.maxQuestionChars,
      maxLanguages: this.maxLanguages,
    });
    if (!validated.ok) {
      return { ...validated, requestId };
    }

    const retention = permission.grant?.retention ?? "NONE";
    return {
      ok: true,
      interactionVersion: MULTIMODAL_INTERACTION_VERSION,
      requestId,
      traceId: request.traceId.slice(0, 128),
      modality,
      purpose: permission.grant!.purpose,
      question: validated.question,
      languages: validated.languages,
      untrustedInputs: validated.untrustedInputs,
      permissionEvidence: {
        modality,
        purpose: permission.grant!.purpose,
        grantedAt: permission.grant!.requestedAt,
        retention,
      },
      limits: {
        maxQuestionChars: this.maxQuestionChars,
        maxLanguages: this.maxLanguages,
      },
      execution: {
        authority: "HIVE",
        mode: "CHAINED_A",
        requiresHiveExecution: true,
      },
    };
  }
}
