/**
 * BEYU LOGIN SURFACE — the ONE presentation layer of the canonical sign-in.
 *
 * WHAT THIS FILE IS
 *   Presentation ONLY. It renders the institutional sign-in composition: the
 *   authoritative emblem, the wordmark and descriptor, the institutional
 *   headline, the ONE shared form in its card, the five approved values, and the
 *   institutional band (the four public sectors, the governed notices and the
 *   legal links).
 *
 * WHY IT LOOKS LIKE THIS NOW
 *   It used to reproduce a supplied reference PNG (`BEYU LOGIN PAGE .png`) whose
 *   copy described a hospital: "Transforming Healthcare for Generations", "A
 *   future of better health", a five-pillar block ending in "Shaping a healthier
 *   environment", a drawn hospital campus, and a six-item capability strip
 *   reading "AI Powered Insights", "Cloud Native", "Connected Ecosystem". That
 *   is the wrong institution on three of the four doors — the Finance,
 *   Agriculture and Ujenzi sign-ins are not health pages — and the capability
 *   strip was platform marketing on an anonymous page, which is not the approved
 *   public vocabulary (register C-17 … C-20).
 *
 *   The door now says what the institution says everywhere else, from the same
 *   sources: the values come from `PUBLIC_VALUES`, the sectors from
 *   `PUBLIC_SECTORS`, the institution's name from `publicDestinationName()`, and
 *   the palette and typography are the ones the public pages already use. There
 *   is no second copy of any of it in this file.
 *
 * WHAT THIS FILE IS NOT
 *   It resolves NO identity, NO session, NO hostname and NO authorization. It
 *   reads no credential, sets no cookie, and posts nothing. The form that DOES
 *   authenticate is the single shared `SignInForm`
 *   (`src/app/sign-in-form.tsx`, posting to the single `/api/v1/auth/login`).
 *   Neither `src/app/page.tsx` (control plane) nor
 *   `src/app/governed-sign-in.tsx` (canonical destinations) may grow a second
 *   form: they compose this layer around the SAME form component.
 *
 * CANONICAL IDENTITY, NEVER A REDRAW
 *   The emblem is the authoritative BEYU OS mark (`BeyuOsLogo` →
 *   `/brand/beyu-os-logo.png`, byte-exact, never recoloured, cropped or
 *   re-encoded) presented on a white plate because the source carries a white
 *   studio matte. The remaining artwork here is decorative background
 *   illustration (aria-hidden, no accessible name, no authority). No new logo,
 *   no second brand, no substitute symbol is introduced.
 *
 * PALETTE
 *   Institutional NAVY `#0B1F4D` and GOLD `#D4A017` (already declared as
 *   `--beyu-institutional-navy` / `--beyu-institutional-gold` in globals.css).
 *   Gold is used for graphics, rules and on-navy text (6.7:1 against navy).
 *   Where gold must carry SMALL TEXT ON A LIGHT SURFACE the accessible
 *   `--beyu-gold-ink` (#8A6A12, 4.6:1 on the page background) is used instead,
 *   because #D4A017 on a light surface is only 2.2:1 — the one deviation, and
 *   it is a contrast correction, not a palette change.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { BeyuOsLogo } from "@/components/beyu-os-logo";
import { PUBLIC_SECTORS, PUBLIC_VALUES } from "@/lib/public-site-content";

/* -------------------------------------------------------------------------- */
/* Canonical copy — the five pillars and the six capabilities, exactly as the  */
/* reference renders them. Text, not configuration: nothing here is a guard.   */
/* -------------------------------------------------------------------------- */

/**
 * THE FIVE APPROVED VALUES — `PUBLIC_VALUES`, not a second copy of them.
 *
 * The pillars used to be hard-coded here with a description of their own, the
 * last two of which ("Technology for a healthier tomorrow", "Shaping a healthier
 * environment") described a health provider rather than an institution that also
 * runs finance, agriculture and construction. Reusing the approved register means
 * the sign-in cannot drift from the homepage, and a change there is a change here.
 */
export const BEYU_LOGIN_PILLARS = PUBLIC_VALUES.map((value) => ({
  key: value.key,
  title: value.title,
  copy: value.statement,
}));

export type PillarKey = (typeof PUBLIC_VALUES)[number]["key"];

/*
  THE CAPABILITY STRIP IS GONE (register C-19).
  "AI Powered Insights", "Cloud Native" and "Connected Ecosystem" — beside
  "Patient Centered" and "Better Outcomes" — were platform marketing and health
  framing on an anonymous door, and none of it is approved public vocabulary. The
  band below says what the institution is, in the words the public pages use.
*/

/* -------------------------------------------------------------------------- */
/* Glyphs (decorative, currentColor, no accessible name)                       */
/* -------------------------------------------------------------------------- */

const glyphProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: "false" as const,
};

const PILLAR_GLYPHS: Record<PillarKey, ReactNode> = {
  /* Trust — shield with a check. */
  trust: (
    <>
      <path d="M12 2.6 4.9 5.3v5.9c0 4.3 2.9 8 7.1 9.3 4.2-1.3 7.1-5 7.1-9.3V5.3L12 2.6Z" />
      <path d="m8.9 12.1 2.2 2.2 4-4.5" />
    </>
  ),
  /* Care — a heart held in open hands. */
  care: (
    <>
      <path d="M12 8.4c1-1.7 3.4-1.6 4.2.2.7 1.5-.4 3-1.9 4.2L12 14.9l-2.3-2.1c-1.5-1.2-2.6-2.7-1.9-4.2.8-1.8 3.2-1.9 4.2-.2Z" />
      <path d="M2.6 14.9c1.9-1.5 3.5-1.1 5.4.4" />
      <path d="M21.4 14.9c-1.9-1.5-3.5-1.1-5.4.4" />
      <path d="M4.6 19.6h14.8" />
    </>
  ),
  /* Integrity — the scales. */
  integrity: (
    <>
      <path d="M12 3.4v16.9M8.4 20.6h7.2M6.4 7.2h11.2" />
      <path d="M4.4 13.1h4.8a2.4 2.4 0 0 1-4.8 0ZM14.8 13.1h4.8a2.4 2.4 0 0 1-4.8 0Z" />
    </>
  ),
  /* Innovation — a lamp of ideas. */
  innovation: (
    <>
      <path d="M12 4.4a5.5 5.5 0 0 0-3.2 9.9v2.3h6.4v-2.3A5.5 5.5 0 0 0 12 4.4Z" />
      <path d="M9.8 19.1h4.4M12 1.6v1.2M4.4 5.2l1 1M19.6 5.2l-1 1" />
    </>
  ),
  /* Impact — the world. */
  impact: (
    <>
      <circle cx="12" cy="12" r="7.4" />
      <path d="M12 4.6c2.5 1.6 3.7 4.4 3.7 7.4S14.5 17.8 12 19.4c-2.5-1.6-3.7-4.4-3.7-7.4S9.5 6.2 12 4.6ZM4.9 10.4h14.2M4.9 13.9h14.2" />
    </>
  ),
};

export function PillarGlyph({ name, className }: { name: PillarKey; className?: string }) {
  return (
    <svg {...glyphProps} className={className}>
      {PILLAR_GLYPHS[name]}
    </svg>
  );
}

/** The padlock of the sign-in card badge. */
export function PadlockGlyph({ className }: { className?: string }) {
  return (
    <svg {...glyphProps} className={className}>
      <rect x="4.6" y="10.3" width="14.8" height="10.3" rx="2.6" />
      <path d="M8.3 10.3V7.7a3.7 3.7 0 0 1 7.4 0v2.6" />
      <circle cx="12" cy="14.6" r="1.1" fill="currentColor" stroke="none" />
      <path d="M12 15.7v2" />
    </svg>
  );
}

/** Field adornments (inside the inputs — decorative, the label carries the name). */
export function PersonGlyph({ className }: { className?: string }) {
  return (
    <svg {...glyphProps} className={className}>
      <circle cx="12" cy="8.6" r="3.4" />
      <path d="M5.4 19.6c0-3.2 3-5.6 6.6-5.6s6.6 2.4 6.6 5.6" />
    </svg>
  );
}

export function LockGlyph({ className }: { className?: string }) {
  return (
    <svg {...glyphProps} strokeWidth={1.6} className={className}>
      <rect x="5.2" y="10.6" width="13.6" height="9.4" rx="2.4" />
      <path d="M8.6 10.6V8.2a3.4 3.4 0 0 1 6.8 0v2.4" />
    </svg>
  );
}

export function EyeGlyph({ className }: { className?: string }) {
  return (
    <svg {...glyphProps} strokeWidth={1.6} className={className}>
      <path d="M2.6 12S6 5.9 12 5.9 21.4 12 21.4 12 18 18.1 12 18.1 2.6 12 2.6 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  );
}

export function EyeOffGlyph({ className }: { className?: string }) {
  return (
    <svg {...glyphProps} strokeWidth={1.6} className={className}>
      <path d="M3.4 9.2C2.9 9.9 2.6 12 2.6 12s3.4 6.1 9.4 6.1c1 0 1.9-.2 2.7-.4M9.1 6.4A9.9 9.9 0 0 1 12 5.9c6 0 9.4 6.1 9.4 6.1a15.5 15.5 0 0 1-3 3.7" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3.4 3.4l17.2 17.2" />
    </svg>
  );
}

/** Gold rule broken by the reference's centre diamond. */
export function GoldRule({ className }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className ?? ""}`} aria-hidden="true">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d4a017]" />
      <span className="h-1.5 w-1.5 rotate-45 bg-[#d4a017]" />
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d4a017]" />
    </div>
  );
}

/**
 * The continent, drawn as an OUTLINE with one solid marker.
 *
 * Filled solid at the size this line uses, the silhouette read as a gold blob
 * rather than as Africa (seen in the rendered review). Outline + a single gold
 * dot for Dar es Salaam says the same thing and stays legible at 44px.
 */
function AfricaGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <path
        d="M46 8 58 10 68 12 76 16 80 22 86 26 92 30 84 36 78 42 76 50 74 58 72 66 68 74 62 82 54 90 46 88 40 82 36 72 34 62 30 54 26 48 22 44 18 40 12 34 8 28 6 22 10 16 16 12 26 9 36 7Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M78 70 84 70 82 78 77 76Z" fill="currentColor" opacity="0.9" />
      {/* Dar es Salaam — the institution's own coordinate, marked not named. */}
      <circle cx="72" cy="55" r="3.2" fill="currentColor" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Decorative background: the continent, as a network of nodes                 */
/* -------------------------------------------------------------------------- */

function NetworkAfrica({ className }: { className?: string }) {
  const nodes: Array<[number, number, number]> = [
    [22, 26, 0.9], [34, 20, 0.7], [47, 15, 1], [60, 19, 0.8], [71, 24, 1.2], [82, 29, 0.8],
    [29, 34, 0.9], [42, 31, 0.8], [56, 33, 1], [69, 38, 0.9], [78, 44, 1.1],
    [25, 44, 0.8], [38, 42, 1], [52, 46, 0.9], [65, 50, 1.3], [73, 57, 0.9],
    [31, 55, 0.9], [45, 57, 1.1], [58, 60, 0.8], [66, 66, 1],
    [37, 66, 0.8], [49, 70, 1.2], [58, 75, 0.8], [45, 79, 1], [52, 84, 0.9],
    [16, 32, 0.7], [62, 27, 0.7],
  ];
  const edges: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 6], [6, 7], [7, 8], [8, 9], [9, 10],
    [1, 7], [2, 8], [3, 9], [4, 10], [6, 11], [7, 12], [8, 13], [9, 14], [10, 15],
    [11, 12], [12, 13], [13, 14], [14, 15], [11, 16], [12, 17], [13, 18], [14, 19],
    [16, 17], [17, 18], [18, 19], [16, 20], [17, 21], [18, 22], [19, 23], [20, 21],
    [21, 22], [22, 23], [21, 24], [20, 24], [24, 23], [26, 11], [25, 6], [26, 8],
  ];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="beyuLoginNode" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="45%" stopColor="#bcdcff" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#bcdcff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g fill="#cfe4fb" opacity="0.5">
        <path
          d="M46 8 58 10 68 12 76 16 80 22 86 26 92 30 84 36 78 42 76 50 74 58 72 66 68 74 62 82 54 90 46 88 40 82 36 72 34 62 30 54 26 48 22 44 18 40 12 34 8 28 6 22 10 16 16 12 26 9 36 7Z"
          fillOpacity="0.35"
        />
        <path d="M78 70 84 70 82 78 77 76Z" fillOpacity="0.35" />
      </g>
      <g stroke="#cfe4fb" strokeWidth="0.25" opacity="0.55">
        {edges.map(([a, b]) => (
          <line key={`${a}-${b}`} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} />
        ))}
      </g>
      <g>
        {nodes.map(([x, y, r], index) => (
          <g key={`${x}-${y}-${index}`}>
            <circle cx={x} cy={y} r={r * 4.2} fill="url(#beyuLoginNode)" opacity={index % 5 === 0 ? 0.9 : 0.5} />
            <circle cx={x} cy={y} r={r * 0.7} fill="#ffffff" opacity="0.9" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/**
 * The page backdrop. Purely decorative: no accessible name, no interactive
 * element, no authority. It is hidden from assistive technology in full.
 */
export function LoginBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" aria-hidden="true">
      {/* The same fine grid the public pages use — an institutional field, not a
          clinical one: no cross, capsule, helix or vital-sign trace. */}
      <div className="beyu-login-bg absolute inset-0" />
      <div className="beyu-login-grid absolute inset-0" />
      <NetworkAfrica className="absolute -right-14 -top-4 h-[300px] w-[380px] opacity-90 sm:h-[360px] sm:w-[460px]" />
      <div className="beyu-login-glow absolute -bottom-40 left-1/2 h-[520px] w-[1100px] -translate-x-1/2" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page shell + brand hero                                                     */
/* -------------------------------------------------------------------------- */

export function LoginShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-x-hidden bg-[#eef5fd] text-[#0B1F4D]">
      <LoginBackdrop />
      <div className="relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6">{children}</div>
    </main>
  );
}

/**
 * The institutional sign-in hero: emblem, wordmark, descriptor, headline, the
 * institution's own line, and the Africa descriptor. It carries NO page heading
 * (each surface owns its own `h1`), so the document outline stays honest.
 *
 * `eyebrow` and `destination` let a canonical host say which door this is without
 * a second composition: the apex lists the institution's sectors, a sector host
 * names itself. Neither can introduce vocabulary of its own — the caller passes
 * public names from `publicDestinationName()` and `PUBLIC_SECTORS`.
 */
export function LoginHero({
  eyebrow,
  destination,
}: {
  eyebrow?: readonly string[];
  destination?: string;
} = {}) {
  const sectors = eyebrow ?? PUBLIC_SECTORS.map((sector) => sector.name.toUpperCase());
  return (
    <header className="pt-8 text-center sm:pt-12">
      <span className="inline-flex items-center justify-center rounded-sm bg-white p-3 ring-1 ring-[#d4a017]/40 sm:p-4">
        <BeyuOsLogo size={112} ariaLabel="BEYU — official emblem" />
      </span>

      <p className="mt-4 text-[38px] leading-none font-semibold tracking-[0.26em] text-[#0B1F4D] sm:text-[50px]">
        BEYU
      </p>

      <GoldRule className="mx-auto mt-5 max-w-[520px]" />

      {/* C-18: the institution's sectors, not four words that were never sectors. */}
      <p className="mt-5 text-[10.5px] font-semibold tracking-[0.16em] text-[#0B1F4D] sm:text-[12px]">
        {sectors.map((label, index) => (
          <span key={label}>
            {index > 0 ? <span className="text-[#8A6A12]"> &#9679; </span> : null}
            {label}
          </span>
        ))}
      </p>

      {/* C-17: the institution's motto, and the door it is on. */}
      <p className="mx-auto mt-6 max-w-[860px] text-[24px] leading-[1.25] font-semibold text-[#0B1F4D] sm:text-[32px] lg:text-[38px]">
        Bridging Care. Building Trust.
        {destination ? (
          <>
            <br />
            <span className="beyu-gold-ink">{destination}</span>
          </>
        ) : null}
      </p>

      <p className="mx-auto mt-6 max-w-[720px] text-[13px] leading-relaxed text-[#41527a] sm:text-[14.5px]">
        BEYU is an African institution serving healthcare, finance, agriculture and infrastructure — bridging care
        and building trust from Dar es Salaam, Tanzania.
      </p>

      <div className="mx-auto mt-6 flex max-w-[640px] items-center gap-4 text-left sm:mt-7">
        <AfricaGlyph className="h-11 w-11 shrink-0 text-[#c99a2e] sm:h-14 sm:w-14" />
        <span className="border-l border-[#d4a017]/60 pl-4 text-[13px] leading-snug text-[#0B1F4D] sm:text-[15px]">
          Building a great Africa through
          <br />
          technology, compassion and excellence
        </span>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Values, sign-in card shell, institutional band                               */
/* -------------------------------------------------------------------------- */

export type Pillar = { title: string; copy: string; key: PillarKey };

/**
 * The five approved values, from `PUBLIC_VALUES`. `extra` lets a surface add
 * its own governed foundations underneath without changing the canonical five.
 */
export function LoginPillars({ extra, className }: { extra?: ReactNode; className?: string }) {
  return (
    <section aria-labelledby="beyu-pillars-heading" className={className}>
      <h2 id="beyu-pillars-heading" className="beyu-gold-ink text-[13px] font-bold tracking-[0.2em] sm:text-[15px]">
        OUR VALUES
      </h2>
      <ul className="mt-4 list-none space-y-0 p-0">
        {BEYU_LOGIN_PILLARS.map((pillar) => (
          <li
            key={pillar.key}
            className="flex items-start gap-3 border-b border-[#d4a017]/30 py-3 last:border-b-0 sm:gap-4"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm bg-[#0B1F4D] text-[#e2c25f] sm:h-12 sm:w-12">
              <PillarGlyph name={pillar.key} className="h-6 w-6" />
            </span>
            <div className="min-w-0 pt-0.5">
              <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[#0B1F4D] sm:text-[15.5px]">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#8A6A12]" aria-hidden="true" />
                {pillar.title}
              </div>
              <p className="mt-0.5 text-[12.5px] leading-snug text-[#5b6b85]">{pillar.copy}</p>
            </div>
          </li>
        ))}
      </ul>
      {extra}
    </section>
  );
}

/**
 * The white sign-in card shell: padlock badge, "Welcome",
 * "Log in to access your account", the surface's own canonical sub-line and the
 * gold rule — then the ONE shared form as its only child.
 */
export function LoginCard({
  titleId,
  signInSubtitle,
  heading = "Welcome",
  headingLevel = "h2",
  subline = "Log in to access your account",
  children,
  className,
}: {
  titleId: string;
  signInSubtitle: string;
  /** Card heading. The sign-in surfaces use the reference's "Welcome". */
  heading?: string;
  /** `h2` under a page `h1` (the sign-in surfaces); `h1` when the card IS the page. */
  headingLevel?: "h1" | "h2";
  /** The reference's sub-line; `null` for surfaces that must not claim it. */
  subline?: string | null;
  children: ReactNode;
  className?: string;
}) {
  const Heading = headingLevel;
  return (
    <section
      aria-labelledby={titleId}
      className={`beyu-login-card rounded-sm bg-white p-5 ring-1 ring-[#0B1F4D]/[0.07] sm:p-7 ${className ?? ""}`}
    >
      <div className="flex items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-sm bg-[#eef5fd] text-[#0B1F4D] sm:h-16 sm:w-16">
          <PadlockGlyph className="h-7 w-7" />
        </span>
        <div className="min-w-0">
          <Heading id={titleId} className="text-[24px] leading-tight font-semibold text-[#0B1F4D] sm:text-[27px]">
            {heading}
          </Heading>
          {subline ? (
            <p className="text-[12.5px] text-[#5b6b85] sm:text-[13.5px]">{subline}</p>
          ) : null}
        </div>
      </div>

      <GoldRule className="my-5" />

      <p className="mb-4 text-[11.5px] font-medium text-[#0B1F4D]/80">{signInSubtitle}</p>

      {children}
    </section>
  );
}

/** The dusk hospital campus of the reference, drawn — no photograph is shipped. */
/**
 * THE INSTITUTIONAL BAND — what this door belongs to, in approved vocabulary.
 *
 * It replaces two things. The drawn dusk hospital campus (a healthcare facility
 * on all four doors, including Finance and Ujenzi) and the six-capability strip,
 * which was platform marketing on an anonymous page: "AI Powered Insights",
 * "Cloud Native" and "Connected Ecosystem" are not approved public claims and
 * said nothing a visitor could verify (register C-19).
 *
 * What remains is institutional and checkable: the four public sectors with the
 * categories the public register already uses, the governed notices the surface
 * supplies (least-privilege statement, first-time enrolment), and the legal and
 * security links. The band itself decides nothing and links nowhere new.
 */
export function LoginInstitutionalBand({ notices }: { notices?: ReactNode }) {
  return (
    <section
      aria-label="The institution this sign-in belongs to"
      className="mt-10 overflow-hidden rounded-sm bg-[#0B1F4D] shadow-[0_30px_70px_-45px_rgba(11,31,77,0.8)] lg:mt-14"
    >
      <div className="px-4 pt-8 pb-6 sm:px-8 sm:pt-10">
        <p className="text-[10px] font-semibold tracking-[0.22em] text-[#e2c25f]">THE INSTITUTION</p>
        <h2 className="mt-3 max-w-[680px] text-[19px] leading-tight font-semibold text-white sm:text-[23px]">
          One institution. Four sectors. One standard of care.
        </h2>

        {/* The four approved public sectors — the register's own names and
            categories, so this band cannot invent a fifth or rename one. */}
        <ul className="mt-6 grid list-none grid-cols-2 gap-x-5 gap-y-5 p-0 sm:grid-cols-4">
          {PUBLIC_SECTORS.map((sector) => (
            <li key={sector.code} className="border-t border-white/15 pt-3">
              <p className="text-[13.5px] font-semibold text-white">{sector.name}</p>
              <p className="mt-1 text-[11.5px] leading-snug text-white/70">{sector.category}</p>
            </li>
          ))}
        </ul>

        {notices ? <div className="mt-7 max-w-[860px] text-white/70">{notices}</div> : null}

        <div className="mt-6 border-t border-white/15 pt-5">
          <nav
            aria-label="Institutional legal and security links"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-white/70"
          >
            <Link
              href="/privacy"
              className="transition hover:text-[#e2c25f] hover:underline focus-visible:ring-2 focus-visible:ring-[#e2c25f]/60 focus-visible:outline-none"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              className="transition hover:text-[#e2c25f] hover:underline focus-visible:ring-2 focus-visible:ring-[#e2c25f]/60 focus-visible:outline-none"
            >
              Terms &amp; Conditions
            </Link>
            <Link
              href="/security"
              className="transition hover:text-[#e2c25f] hover:underline focus-visible:ring-2 focus-visible:ring-[#e2c25f]/60 focus-visible:outline-none"
            >
              Security
            </Link>
            <Link
              href="/contact"
              className="transition hover:text-[#e2c25f] hover:underline focus-visible:ring-2 focus-visible:ring-[#e2c25f]/60 focus-visible:outline-none"
            >
              Institutional enquiries
            </Link>
          </nav>

          <p className="pt-5 text-[15px] font-semibold tracking-[0.62em] text-[#d4a017] sm:text-[17px]">BEYU</p>
          <p className="mt-1 text-[10.5px] tracking-[0.12em] text-white/55">DAR ES SALAAM · TANZANIA</p>
        </div>
      </div>
    </section>
  );
}
