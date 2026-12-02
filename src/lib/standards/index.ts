/**
 * BEYU OS — Standards, accreditation & WHO guidance layer (migration 0087).
 *
 * SUBMODULES:
 *   catalogue — version-aware official-metadata catalogue (ISO / NABH / WHO)
 *   guards    — executable honesty rules (certification/accreditation claims,
 *               NABH scope, WHO-is-not-law, child-protection floor)
 *   crosswalk — the PART-54 legal ↔ ISO ↔ NABH ↔ WHO ↔ BEYU mapping table
 *   dashboard — the seven separate HEALTH_OS Quality & Accreditation metrics
 *
 * The legal layer stays in the master compliance register; this layer extends
 * it. It is never a disconnected standards database.
 */
export * from "./catalogue";
export * from "./guards";
export * from "./crosswalk";
export * from "./dashboard";
