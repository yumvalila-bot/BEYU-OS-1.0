/**
 * Demo-data disclosure.
 *
 * This SPA is a design reference: every figure it renders comes from
 * `src/data/mock.ts`, not from the Health OS API. Presenting those numbers
 * without a label is the difference between a mockup and a false claim, so the
 * label is rendered by the shell itself (not by individual screens) and cannot
 * be dismissed.
 *
 * When a screen is wired to the real API, remove it from this shell only after
 * the mock import is gone from that screen — see docs/healthcare/
 * HEALTH_OS_CURRENT_STATE_AUDIT.md (finding A8).
 */
export function DemoDataBadge({ compact = false }: { compact?: boolean }) {
  if (compact)
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-900 border border-amber-300"
        title="All figures are static demo data from src/data/mock.ts — not live Health OS data."
      >
        Demo data
      </span>
    );

  return (
    <div
      role="status"
      className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 lg:px-6 py-1.5 text-[11px] text-amber-900"
    >
      <span className="font-semibold uppercase tracking-wider">Demo data</span>
      <span className="hidden sm:inline text-amber-800">
        Every figure on this screen is static sample data. Nothing here reflects a real facility,
        patient or payment, and no number is read from the Health OS API.
      </span>
      <span className="sm:hidden text-amber-800">Static sample data — not live</span>
    </div>
  );
}
