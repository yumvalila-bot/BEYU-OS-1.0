# BEYU Enterprise Digital Experience & Signature Design System

## 1. Constitutional Scope

This document specifies the **BEYU Signature Institutional Design System**, public information architecture, and eight-destination public web experience implemented in `yumvalila-bot/BEYU-OS-1.0`.

All public components, routes, tokens, and diagrams are **presentation-only**:
- They never authenticate, grant, imply, or widen access.
- Every protected route (`/os/*`, `/health/os`, `/launcher`, `/api/*`) continues to enforce server-side session verification, GlobalUserID, tenant and entity isolation, RBAC/ABAC, step-up MFA, and PostgreSQL `ENABLE` + `FORCE ROW LEVEL SECURITY`.
- The Sector Operating System catalogue remains constitutionally closed at four (`Health OS`, `Finance OS`, `Agriculture OS`, `Ujenzi OS`).
- `BEYU Foundation` is presented strictly as an independent nonprofit sister organization (never a commercial subsidiary or Sector OS).
- `Family Office` is presented strictly as a shared capability inside BEYU OS across its six canonical categories (never an operating system).
- `NOELIA` is presented strictly as one canonical governed intelligence identity on the `HIVE` runtime (advisory by design, permission-scoped, and never autonomous over material actions).

---

## 2. Brand Asset Provenance & Palette Tokens

### Official Brand Marks (SHA-256 Pinned)
- **BEYU OS / Public Institutional Emblem**: `/public/brand/beyu-os-logo.png` (`9fb216119cc6a80557aa75d73b9704a44f550626cd25a30e2acc2b95c4ba1e1d`, `1254×1254`), rendered exclusively via `<BeyuOsLogo />` using a plain `<img>` element without filters, blends, cropping, or recompression.
- **Canonical NOELIA Portrait**: `/public/NOELIA.png`, rendered via `NOELIA_CANONICAL_APPEARANCE` using a plain `<img>` element with `.beyu-noelia-image`.
- **Family Trust Emblem Boundary**: `<FamilyTrustLogo />` (`/public/brand/beyu-family-trust-logo.png`) is reserved strictly for internal fiduciary Family Trust surfaces and is never rendered on public marketing pages.

### Canonical Color System (`src/app/globals.css`)

| Token | Hex | Role & WCAG Contrast Notes |
| --- | --- | --- |
| `--beyu-institutional-navy` | `#0B1F4D` | Primary institutional surface, navigation ink, and structural authority (`16.3:1` on `#FFFFFF`, `15.0:1` on `#F7F5EF`) |
| `--beyu-deep-navy` | `#07152F` | Deep executive headers, utility bar, ecosystem switcher, and footer |
| `--beyu-institutional-gold` | `#D4A017` | Ceremonial graphic rules, active pills, and primary CTA fills (`#07152F` ink on `#D4A017`) |
| `--beyu-gold-ink` | `#8A6A12` | Accessible small-text gold on `#FFFFFF` (`5.06:1`) and `#F7F5EF` (`4.65:1`) — clears WCAG 2.2 AA |
| `--beyu-institutional-green` | `#536D46` | Official botanical leaf green extracted directly from `beyu-os-logo.png` |
| `--beyu-institutional-green-ink` | `#354A2B` | Accessible botanical green text on light/ivory surfaces (`9.3:1` on `#FFFFFF`) |
| `--beyu-warm-ivory` | `#F7F5EF` | Warm institutional editorial background alternating with `#FFFFFF` and `#EDF3FA` |

### Typography Hierarchy (Strict Same-Origin CSP Safe)
Because `next.config.ts` enforces `style-src 'self' 'unsafe-inline'` and `font-src 'self' data:` with zero external CDNs:
- **Display / Institutional Serif** (`--beyu-font-display`): `"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, Cambria, serif` — applied to hero headlines, subpage titles, and major section headings.
- **UI & Body Sans** (`--beyu-font-sans`): `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` — applied to body prose, navigation, tables, and interactive controls.
- **Technical Monospace** (`--beyu-font-mono`): `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`.

---

## 3. Public Information Architecture & Routes

| Route | Component | SEO Scope | Purpose |
| --- | --- | --- | --- |
| `/` | `src/app/page.tsx` (`MarketingPage` / `DestinationHomepage`) | All 8 canonical hosts | 10-stage institutional homepage on `www.beyu.co.tz`; dedicated destination public homepage on each of the 7 subdomains |
| `/about` | `src/app/about/page.tsx` | Central (`centralOnly`) | Institutional purpose, 3-layer summary, values, and boundaries |
| `/our-story` | `src/app/our-story/page.tsx` | Central (`centralOnly`) | African roots, institutional philosophy, and design convictions |
| `/governance` | `src/app/governance/page.tsx` | Central (`centralOnly`) | Interactive 3-layer explorer, 6 structural controls, and governance FAQs |
| `/ecosystem` | `src/app/ecosystem/page.tsx` | Central (`centralOnly`) | 8-destination topology schematic, 4 Sector OSs, and shared capabilities |
| `/sectors` | `src/app/sectors/page.tsx` | Central (`centralOnly`) | Full directory of all 8 canonical destinations and mandates |
| `/innovation` | `src/app/innovation/page.tsx` | Central (`centralOnly`) | Constitutional engineering, forced RLS, ledger truth, and HIVE schematic |
| `/noelia` | `src/app/noelia/page.tsx` | Central (`centralOnly`) | Canonical NOELIA portrait, HIVE 4-gate governance, and advisory limits |
| `/foundation` | `src/app/foundation/page.tsx` | Central (`centralOnly`) | BEYU Foundation sister-organization mandate, safeguarding, and stewardship |
| `/family-office` | `src/app/family-office/page.tsx` | Central (`centralOnly`) | Six canonical Family Office categories and generational governance |
| `/contact` | `src/app/contact/page.tsx` | All 8 canonical hosts | Official Dar es Salaam headquarters channels, email, phone, WhatsApp, security |
| `/news` & `/news/[slug]` | `src/app/news/**` | All 8 hosts (`/news`), Central (`/news/[slug]`) | Maker-checker approved `PUBLIC` + `PUBLISHED` announcements only |
| `/privacy`, `/terms`, `/security` | `src/app/{privacy,terms,security}/page.tsx` | All 8 canonical hosts | Legal, terms, and responsible vulnerability disclosure |

---

## 4. Reusable Component Library

- `src/components/public-design-system.tsx`: `SectionContainer`, `SectionHeader`, `CTAButton`, `StatusPill`, `InstitutionalCard`, `ArchitecturePillarCard`, `ValuePillarCard`, `GovernanceCallout`, `BreadcrumbTrail`, `AccordionItem`.
- `src/components/public-interactive-diagrams.tsx`: `ConstitutionalArchitectureExplorer` (accessible ARIA `tablist`/`tab`/`tabpanel` + vector schematic), `HiveGovernanceSchematic`, `EcosystemTopologySchematic`, `ValueEmblemIcon`.
- `src/components/public-nav-menu.tsx`: `PublicDesktopPrimaryNav` (accessible dropdown & ecosystem mega-menu with `aria-expanded`, `Escape` dismissal, focus-out, and outside-click handling).
- `src/components/public-motion.tsx`: `ScrollReveal` (SSR-visible progressive entrance animation honoring `prefers-reduced-motion: reduce` and `.beyu-reduce-motion`).
