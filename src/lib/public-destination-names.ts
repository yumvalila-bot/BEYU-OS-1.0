/**
 * The public name of a canonical destination — and nothing else.
 *
 * WHY THIS IS A LEAF MODULE
 *   Both the public content register (`public-site-content.ts`) and the internal
 *   destination catalogue (`operating-system-catalog.ts`) need this mapping, and
 *   the register already imports the catalogue. Putting the mapping in either one
 *   would create an import cycle, so it lives here with no imports of its own.
 *
 * WHY THE MAPPING EXISTS AT ALL
 *   The catalogue names the platform: "BEYU OS", "Health OS", "Finance OS" … Those
 *   names are correct as internal records and are not public vocabulary. The
 *   owner's naming decision is that the institution is "BEYU" and its four sectors
 *   are "BEYU Health", "BEYU Finance", "BEYU Agriculture" and "BEYU Ujenzi" — never
 *   an "… OS" suffix in public.
 *
 *   This matters most on the sign-in, which is anonymous on every host: its heading,
 *   its subtitle and the form's accessible name were all built from the catalogue
 *   name until a screenshot showed "Authorised access to BEYU OS".
 *
 *   Withheld destinations (Foundation, Family Office, NOELIA, anything unknown)
 *   resolve to the institution's own name rather than publishing a name the site
 *   does not yet disclose.
 */

/** The institution's own public name. Kept in step with `PUBLIC_INSTITUTION.name` by test. */
export const PUBLIC_INSTITUTION_NAME = "BEYU";

const PUBLIC_DESTINATION_NAMES: Record<string, string> = {
  BEYU: PUBLIC_INSTITUTION_NAME,
  HEALTH: "BEYU Health",
  FINANCE: "BEYU Finance",
  AGRICULTURE: "BEYU Agriculture",
  UJENZI: "BEYU Ujenzi",
};

export function publicDestinationName(code: string | undefined | null): string {
  if (!code) return PUBLIC_INSTITUTION_NAME;
  return PUBLIC_DESTINATION_NAMES[code] ?? PUBLIC_INSTITUTION_NAME;
}

/** True when the code is one of the four sector destinations the site publishes. */
export function isPublicSectorCode(code: string | undefined | null): boolean {
  return code === "HEALTH" || code === "FINANCE" || code === "AGRICULTURE" || code === "UJENZI";
}
