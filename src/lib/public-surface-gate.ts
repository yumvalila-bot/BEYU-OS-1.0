/**
 * PUBLIC SURFACE GATE — server-side enforcement of the public content allowlist.
 *
 * `@/lib/public-site-content` records which routes are approved for anonymous
 * publication. This module turns that register into a hard server-side
 * decision, so a page cannot become public merely because its file still exists
 * in the repository.
 *
 * WHY notFound() AND NOT A REDIRECT OR A "MEMBER ONLY" NOTICE
 *   A 404 says nothing. A redirect or a "this page is restricted" notice
 *   confirms that the withheld material exists, which is itself a disclosure.
 *
 * WHY THIS IS NOT SECURITY THEATRE
 *   Superseded content is retained deliberately (the mandate forbids deleting
 *   institutional records), so the risk is that a future edit re-links it. The
 *   gate means re-publishing a withheld route requires an explicit, reviewed
 *   change to the allowlist *and* the gate — it cannot happen by accident
 *   through a navigation edit alone.
 *
 * THIS IS NOT AN ACCESS CONTROL
 *   Authorization for authenticated surfaces is unchanged and remains
 *   server-side in `@/lib/authz`, tenant scoping and row-level security. This
 *   gate only decides what the ANONYMOUS public website presents.
 */
import { notFound } from "next/navigation";
import { isPublicSurfaceApproved, PUBLIC_SURFACE_REGISTER } from "@/lib/public-site-content";

/**
 * Stop rendering a withheld public route. Call this at the top of a page
 * component's body, before any data access.
 */
export function enforcePublicSurface(pathname: keyof typeof PUBLIC_SURFACE_REGISTER | string): void {
  if (!isPublicSurfaceApproved(pathname)) notFound();
}

/** Non-throwing form, for tests and diagnostics. */
export function publicSurfaceStatus(pathname: string): "APPROVED" | "WITHHELD_PENDING_APPROVAL" {
  return isPublicSurfaceApproved(pathname) ? "APPROVED" : "WITHHELD_PENDING_APPROVAL";
}
