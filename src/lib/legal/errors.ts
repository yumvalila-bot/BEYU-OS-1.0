/** Domain error for the enterprise legal registry (shared by registry + consistency services). */
export class LegalRegistryError extends Error {
  constructor(
    readonly code:
      | "FORBIDDEN"
      | "CLASSIFICATION_DENIED"
      | "VALIDATION_FAILED"
      | "NOT_FOUND"
      | "TENANT_SCOPE_DENIED"
      | "INVALID_TRANSITION"
      | "EVIDENCE_REQUIRED"
      | "REASON_REQUIRED"
      | "AUTHORITY_REQUIRED"
      | "MACHINE_INITIATED_REFUSED"
      | "CONFLICT"
      | "DUPLICATE_INVENTORY_ID",
    message: string,
    readonly detail?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "LegalRegistryError";
  }
}

export type MutationContext = { traceId: string; ipAddress?: string | null; userAgent?: string | null };
