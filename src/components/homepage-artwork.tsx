import type { ReactNode } from "react";

/**
 * Self-contained, CSP-safe institutional artwork for the BEYU public homepage.
 *
 * All illustrations are pure inline SVG (zero external URLs, zero raster bloat,
 * crisp at any DPI, and honouring `prefers-reduced-motion` because none of them
 * depends on animation to be legible).
 *
 * Premium 2.0 refinement — one illustration language across the whole homepage:
 *   • one palette: institutional navy #0B1F4D, deep navy #07152F, gold #D4A017,
 *     green #536D46, warm ivory #F7F5EF, white
 *   • one geometry: 1.4px gold hairlines, 12–16px radii, a single gold node
 *     grammar, and no ornamental clutter
 *   • one proportion: every banner keeps its declared viewBox aspect ratio, so
 *     nothing is ever stretched to fill a container
 */

/* -------------------------------------------------------------------------- */
/* A. Executive hero — Africa-centred ecosystem globe                          */
/* -------------------------------------------------------------------------- */

/**
 * The Africa-centred BEYU ecosystem globe.
 *
 * Composition (deliberately calm, institutional, not "tech-startup"):
 *   • a deep-navy sphere lit from the upper left, carrying a restrained
 *     meridian/latitude grid rather than a photographic texture
 *   • the African landmass in institutional blue with a single warm-gold
 *     Tanzania / East Africa highlight — the institutional point of origin
 *   • four Sector OS medallions connected by thin gold filaments (the four
 *     Sector Operating Systems are the only Sector OSs — constitutionally
 *     closed at four)
 *   • a BEYU medallion at the centre of gravity
 */
export function HeroEcosystemGlobe() {
  return (
    <div
      className="beyu-hero-visual"
      role="img"
      aria-label="Africa-centred BEYU ecosystem globe connecting Health OS, Finance OS, Agriculture OS and Ujenzi OS, with Tanzania and East Africa highlighted as the institutional point of origin"
    >
      <svg viewBox="0 0 560 470" aria-hidden="true" className="beyu-hero-globe-svg beyu-hero-globe-full">
        <defs>
          <radialGradient id="beyuGlobeAmbient" cx="50%" cy="46%" r="52%">
            <stop offset="0%" stopColor="#2f6fd0" stopOpacity="0.34" />
            <stop offset="58%" stopColor="#1d4ed8" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#06122e" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="beyuGlobeSphere" cx="34%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#4a9ae8" />
            <stop offset="34%" stopColor="#2467bd" />
            <stop offset="72%" stopColor="#10306e" />
            <stop offset="100%" stopColor="#061430" />
          </radialGradient>
          <radialGradient id="beyuGlobeHalo" cx="50%" cy="50%" r="50%">
            <stop offset="52%" stopColor="#4a9ae8" stopOpacity="0.34" />
            <stop offset="76%" stopColor="#2f6fd0" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#2f6fd0" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="beyuGlobeGoldRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f0c75a" stopOpacity="0.85" />
            <stop offset="52%" stopColor="#d4a017" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id="beyuGlobeFilament" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f0c75a" stopOpacity="0.15" />
            <stop offset="46%" stopColor="#f0c75a" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#f0c75a" stopOpacity="0.28" />
          </linearGradient>
          <radialGradient id="beyuTanzaniaHalo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f4c84a" stopOpacity="0.55" />
            <stop offset="60%" stopColor="#f4c84a" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#f4c84a" stopOpacity="0" />
          </radialGradient>
          <clipPath id="beyuGlobeSphereClip">
            <circle cx="280" cy="228" r="126" />
          </clipPath>
        </defs>

        {/* Ambient institutional lighting */}
        <circle cx="280" cy="222" r="214" fill="url(#beyuGlobeAmbient)" />

        {/* Orbital rings — the ecosystem, not decoration: two great circles */}
        <ellipse
          cx="280"
          cy="228"
          rx="208"
          ry="76"
          transform="rotate(-16 280 228)"
          fill="none"
          stroke="url(#beyuGlobeGoldRing)"
          strokeWidth="1.4"
          strokeOpacity="0.6"
        />
        <ellipse
          cx="280"
          cy="228"
          rx="196"
          ry="90"
          transform="rotate(20 280 228)"
          fill="none"
          stroke="#60a5fa"
          strokeWidth="1"
          strokeOpacity="0.32"
          strokeDasharray="3 7"
        />
        <circle
          cx="280"
          cy="228"
          r="162"
          fill="none"
          stroke="#d4a017"
          strokeOpacity="0.2"
          strokeWidth="1"
          strokeDasharray="1.5 8"
        />

        {/* Gold filaments from the sphere to each of the four Sector OS hubs */}
        <path d="M190 168 Q 148 136 112 124" fill="none" stroke="url(#beyuGlobeFilament)" strokeWidth="1.3" />
        <path d="M370 168 Q 412 136 448 124" fill="none" stroke="url(#beyuGlobeFilament)" strokeWidth="1.3" />
        <path d="M190 288 Q 148 320 112 332" fill="none" stroke="url(#beyuGlobeFilament)" strokeWidth="1.3" />
        <path d="M370 288 Q 412 320 448 332" fill="none" stroke="url(#beyuGlobeFilament)" strokeWidth="1.3" />

        {/* Luminous atmosphere, then the sphere itself */}
        <circle cx="280" cy="228" r="196" fill="url(#beyuGlobeHalo)" />
        <circle
          cx="280"
          cy="228"
          r="126"
          fill="url(#beyuGlobeSphere)"
          stroke="#7fb0f5"
          strokeOpacity="0.4"
          strokeWidth="1.2"
        />

        <g clipPath="url(#beyuGlobeSphereClip)">
          {/* Meridian + latitude grid */}
          <ellipse cx="280" cy="228" rx="126" ry="36" fill="none" stroke="#9dc4f7" strokeOpacity="0.2" strokeWidth="0.9" />
          <ellipse cx="280" cy="228" rx="126" ry="76" fill="none" stroke="#9dc4f7" strokeOpacity="0.16" strokeWidth="0.9" />
          <ellipse cx="280" cy="228" rx="126" ry="108" fill="none" stroke="#9dc4f7" strokeOpacity="0.1" strokeWidth="0.9" />
          <ellipse cx="280" cy="228" rx="42" ry="126" fill="none" stroke="#9dc4f7" strokeOpacity="0.18" strokeWidth="0.9" />
          <ellipse cx="280" cy="228" rx="86" ry="126" fill="none" stroke="#9dc4f7" strokeOpacity="0.13" strokeWidth="0.9" />
          <line x1="154" y1="228" x2="406" y2="228" stroke="#9dc4f7" strokeOpacity="0.2" strokeWidth="0.9" />

          {/*
           * Africa — a legible continental silhouette, not a decorative blob:
           * the north-west bulge, the Gulf of Guinea concavity, the Horn of
           * Africa and the narrowing southern tip are all drawn explicitly.
           */}
          <path
            d="M235 115 L268 112 L299 127 L313 130 L323 158 L336 188 L350 191 L340 219 L332 231 L327 246 L319 286 L311 317 L284 329 L272 280 L272 252 L266 212 L257 219 L247 210 L231 210 L224 207 L212 179 L212 161 L218 143 L229 127 Z"
            fill="#2a6fca"
            fillOpacity="0.72"
            stroke="#f0c75a"
            strokeOpacity="0.7"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />

          {/* East Africa / Tanzania — the single warm-gold institutional highlight */}
          <circle cx="326" cy="231" r="30" fill="url(#beyuTanzaniaHalo)" />
          <circle cx="326" cy="231" r="9" fill="none" stroke="#f4c84a" strokeWidth="1.2" strokeOpacity="0.9" />
          <circle cx="326" cy="231" r="3.8" fill="#f4c84a" />
          {/* Institutional network nodes: reference points, joined by hairlines */}
          <circle cx="262" cy="168" r="2.2" fill="#9dc4f7" />
          <circle cx="294" cy="296" r="2.2" fill="#9dc4f7" />
          <path d="M262 168 L326 231 L294 296" fill="none" stroke="#f4c84a" strokeOpacity="0.22" strokeWidth="0.8" />
        </g>

        {/* Sphere rim lighting */}
        <path
          d="M178 180 A 124 124 0 0 1 266 106"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.14"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/*
         * Central BEYU medallion, drawn as the reference's ivory disc rather than
         * a floating plate: warm ivory field, gold rim, institutional navy type.
         * The group holds no <rect>, so no text can be measured against an
         * unrelated box.
         */}
        <g>
          <circle cx="266" cy="252" r="50" fill="#fdf8e8" stroke="#d4a017" strokeWidth="2.2" />
          <circle cx="266" cy="252" r="43" fill="none" stroke="#d4a017" strokeOpacity="0.4" strokeWidth="1" />
          <text x="266" y="248" textAnchor="middle" fill="#0b1f4d" fontSize="19" fontWeight="800" letterSpacing="2.4">
            BEYU
          </text>
          <text x="266" y="265" textAnchor="middle" fill="#8a6a12" fontSize="7.8" fontWeight="700" letterSpacing="1.7">
            ECOSYSTEM
          </text>
          <path d="M244 272 H288" stroke="#d4a017" strokeOpacity="0.55" strokeWidth="1" />
        </g>

        {/* Sector OS medallions — Health OS */}
        <g transform="translate(30, 78)">
          <rect x="0" y="0" width="150" height="64" rx="11" fill="#0a1f4b" fillOpacity="0.95" stroke="#d4a017" strokeOpacity="0.5" strokeWidth="1.2" />
          <circle cx="31" cy="32" r="17" fill="#10275c" stroke="#f4c84a" strokeOpacity="0.85" strokeWidth="1.2" />
          <path d="M31 23 V41 M22 32 H40" stroke="#f4c84a" strokeWidth="2.8" strokeLinecap="round" />
          <text x="57" y="29" fill="#ffffff" fontSize="12.5" fontWeight="750" letterSpacing="0">
            Health OS
          </text>
          <text x="57" y="45" fill="#a9c2e8" fontSize="9.5">
            Care &amp; Clinical
          </text>
        </g>

        {/* Sector OS medallions — Agriculture OS */}
        <g transform="translate(380, 78)">
          <rect x="0" y="0" width="150" height="64" rx="11" fill="#0a1f4b" fillOpacity="0.95" stroke="#d4a017" strokeOpacity="0.5" strokeWidth="1.2" />
          <circle cx="31" cy="32" r="17" fill="#10275c" stroke="#f4c84a" strokeOpacity="0.85" strokeWidth="1.2" />
          <path
            d="M31 43 V25 M31 35 C24 33 23 26 28 23 C32 25 32 31 31 35 Z M31 32 C38 30 40 24 35 21 C31 23 30 28 31 32 Z"
            fill="none"
            stroke="#f4c84a"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x="57" y="29" fill="#ffffff" fontSize="11" fontWeight="750" letterSpacing="0">
            Agriculture OS
          </text>
          <text x="57" y="45" fill="#a9c2e8" fontSize="9.5">
            Agribusiness
          </text>
        </g>

        {/* Sector OS medallions — Finance OS */}
        <g transform="translate(30, 314)">
          <rect x="0" y="0" width="150" height="64" rx="11" fill="#0a1f4b" fillOpacity="0.95" stroke="#d4a017" strokeOpacity="0.5" strokeWidth="1.2" />
          <circle cx="31" cy="32" r="17" fill="#10275c" stroke="#f4c84a" strokeOpacity="0.85" strokeWidth="1.2" />
          <path
            d="M22 39 L28 32 L33 35 L40 25 M35 25 H40 V30"
            fill="none"
            stroke="#f4c84a"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x="57" y="29" fill="#ffffff" fontSize="12.5" fontWeight="750" letterSpacing="0">
            Finance OS
          </text>
          <text x="57" y="45" fill="#a9c2e8" fontSize="9.5">
            Ledger &amp; Treasury
          </text>
        </g>

        {/* Sector OS medallions — Ujenzi OS */}
        <g transform="translate(380, 314)">
          <rect x="0" y="0" width="150" height="64" rx="11" fill="#0a1f4b" fillOpacity="0.95" stroke="#d4a017" strokeOpacity="0.5" strokeWidth="1.2" />
          <circle cx="31" cy="32" r="17" fill="#10275c" stroke="#f4c84a" strokeOpacity="0.85" strokeWidth="1.2" />
          <path
            d="M22 41 H40 M25 41 V27 L31 23 L37 27 V41 M29 32 H33"
            fill="none"
            stroke="#f4c84a"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x="57" y="29" fill="#ffffff" fontSize="12.5" fontWeight="750" letterSpacing="0">
            Ujenzi OS
          </text>
          <text x="57" y="45" fill="#a9c2e8" fontSize="9.5">
            Infrastructure
          </text>
        </g>

        {/* Point-of-origin caption — outside every card, so no text can clip */}
        <g opacity="0.92">
          <text x="280" y="433" textAnchor="middle" fill="#e9c469" fontSize="8.6" fontWeight="700" letterSpacing="1.7">
            TANZANIA · EAST AFRICA
          </text>
        </g>

        {/* Sparse sparkle field — light, not noise */}
        <g fill="#ffffff">
          <circle cx="196" cy="96" r="1.5" fillOpacity="0.5" />
          <circle cx="372" cy="118" r="1.2" fillOpacity="0.38" />
          <circle cx="404" cy="286" r="1.6" fillOpacity="0.42" />
          <circle cx="168" cy="330" r="1.2" fillOpacity="0.34" />
          <circle cx="330" cy="360" r="1.4" fillOpacity="0.3" />
          <circle cx="214" cy="386" r="1.1" fillOpacity="0.26" />
        </g>
        <g fill="#f4c84a">
          <circle cx="352" cy="72" r="1.7" fillOpacity="0.55" />
          <circle cx="182" cy="372" r="1.5" fillOpacity="0.4" />
        </g>

        {/* Restrained accent nodes */}
        <circle cx="152" cy="222" r="2.4" fill="#f4c84a" fillOpacity="0.75" />
        <circle cx="408" cy="216" r="2.4" fill="#7fb0f5" fillOpacity="0.75" />
        <circle cx="280" cy="72" r="2.4" fill="#f4c84a" fillOpacity="0.55" />
      </svg>
    </div>
  );
}

/**
 * Compact hero globe for narrow viewports.
 *
 * Below 600px the full composition's four Sector OS medallions would render at
 * roughly 7px type. Rather than shrink unreadable cards, the compact variant
 * keeps the SAME identity (Africa-centred sphere, Tanzania highlight, BEYU
 * medallion, the four Sector OS names) at a legible size. One of the two is
 * `display:none`, so it is absent from the accessibility tree as well.
 */
export function HeroEcosystemGlobeCompact() {
  return (
    <div
      className="beyu-hero-visual beyu-hero-visual-compact"
      role="img"
      aria-label="Africa-centred BEYU ecosystem globe with Tanzania highlighted and the four Sector Operating Systems named"
    >
      <svg viewBox="0 0 420 400" aria-hidden="true" className="beyu-hero-globe-svg beyu-hero-globe-compact">
        <defs>
          <radialGradient id="beyuGlobeAmbientCompact" cx="50%" cy="44%" r="54%">
            <stop offset="0%" stopColor="#2f6fd0" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#06122e" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="beyuGlobeSphereCompact" cx="34%" cy="28%" r="76%">
            <stop offset="0%" stopColor="#4a9ae8" />
            <stop offset="34%" stopColor="#2467bd" />
            <stop offset="72%" stopColor="#10306e" />
            <stop offset="100%" stopColor="#061430" />
          </radialGradient>
          <radialGradient id="beyuGlobeHaloCompact" cx="50%" cy="50%" r="50%">
            <stop offset="50%" stopColor="#4a9ae8" stopOpacity="0.3" />
            <stop offset="78%" stopColor="#2f6fd0" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#2f6fd0" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="beyuTanzaniaHaloCompact" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f4c84a" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#f4c84a" stopOpacity="0" />
          </radialGradient>
          <clipPath id="beyuGlobeSphereClipCompact">
            <circle cx="210" cy="180" r="112" />
          </clipPath>
        </defs>

        <circle cx="210" cy="176" r="190" fill="url(#beyuGlobeAmbientCompact)" />
        <ellipse cx="210" cy="180" rx="176" ry="64" transform="rotate(-16 210 180)" fill="none" stroke="#d4a017" strokeOpacity="0.45" strokeWidth="1.2" />
        <ellipse cx="210" cy="180" rx="164" ry="78" transform="rotate(20 210 180)" fill="none" stroke="#60a5fa" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 7" />

        <circle cx="210" cy="180" r="182" fill="url(#beyuGlobeHaloCompact)" />
        <circle cx="210" cy="180" r="112" fill="url(#beyuGlobeSphereCompact)" stroke="#7fb0f5" strokeOpacity="0.38" strokeWidth="1.2" />
        <g clipPath="url(#beyuGlobeSphereClipCompact)">
          <ellipse cx="210" cy="180" rx="112" ry="32" fill="none" stroke="#9dc4f7" strokeOpacity="0.18" strokeWidth="0.9" />
          <ellipse cx="210" cy="180" rx="112" ry="68" fill="none" stroke="#9dc4f7" strokeOpacity="0.14" strokeWidth="0.9" />
          <ellipse cx="210" cy="180" rx="38" ry="112" fill="none" stroke="#9dc4f7" strokeOpacity="0.16" strokeWidth="0.9" />
          <ellipse cx="210" cy="180" rx="76" ry="112" fill="none" stroke="#9dc4f7" strokeOpacity="0.11" strokeWidth="0.9" />
          <path
            d="M176 104 L196 97 L218 99 L234 104 L244 117 L254 130 L246 140 L252 151 L249 165 L243 181 L237 200 L228 221 L218 234 L210 232 L205 217 L195 200 L187 184 L179 172 L172 156 L177 140 Z"
            fill="#1c56ad"
            fillOpacity="0.55"
            stroke="#f0c75a"
            strokeOpacity="0.6"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <circle cx="248" cy="146" r="26" fill="url(#beyuTanzaniaHaloCompact)" />
          <circle cx="248" cy="146" r="8" fill="none" stroke="#f4c84a" strokeWidth="1.2" />
          <circle cx="248" cy="146" r="3.6" fill="#f4c84a" />
        </g>

        {/* Same ivory medallion as the full composition, sized for a phone */}
        <g>
          <circle cx="210" cy="210" r="42" fill="#fdf8e8" stroke="#d4a017" strokeWidth="2" />
          <circle cx="210" cy="210" r="35" fill="none" stroke="#d4a017" strokeOpacity="0.4" strokeWidth="0.9" />
          <text x="210" y="207" textAnchor="middle" fill="#0b1f4d" fontSize="15.5" fontWeight="800" letterSpacing="1.9">
            BEYU
          </text>
          <text x="210" y="222" textAnchor="middle" fill="#8a6a12" fontSize="6.8" fontWeight="700" letterSpacing="1.4">
            ECOSYSTEM
          </text>
          <path d="M192 229 H228" stroke="#d4a017" strokeOpacity="0.55" strokeWidth="0.9" />
        </g>

        {/*
         * Four Sector OS names — legible at 360px without shrunken medallion
         * cards. Left labels are start-anchored, right labels end-anchored, so
         * no label can ever collide with its own node dot.
         */}
        <g fontSize="12.5" fontWeight="700">
          <circle cx="26" cy="41" r="4" fill="#f4c84a" />
          <text x="40" y="45" fill="#ffffff">Health OS</text>
          <text x="376" y="45" fill="#ffffff" textAnchor="end">Agriculture OS</text>
          <circle cx="394" cy="41" r="4" fill="#f4c84a" />
          <circle cx="26" cy="338" r="4" fill="#f4c84a" />
          <text x="40" y="342" fill="#ffffff">Finance OS</text>
          <text x="376" y="342" fill="#ffffff" textAnchor="end">Ujenzi OS</text>
          <circle cx="394" cy="338" r="4" fill="#f4c84a" />
        </g>

        <text x="210" y="384" textAnchor="middle" fill="#e9c469" fontSize="9" fontWeight="700" letterSpacing="2.4">
          TANZANIA · EAST AFRICA
        </text>
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* B. Institutional introduction — Dar es Salaam headquarters                  */
/* -------------------------------------------------------------------------- */

/**
 * The institutional headquarters illustration.
 *
 * Deliberately drawn, not photographed: a calm, sunlit institutional campus in
 * the BEYU palette. It reads as permanence and stewardship rather than as
 * generic corporate stock imagery, and it carries no external dependency.
 */
export function AboutHeadquartersIllustration() {
  return (
    <div className="beyu-about-art">
      <svg
        viewBox="0 0 540 340"
        className="beyu-about-svg"
        role="img"
        aria-label="Illustration of the BEYU institutional headquarters campus in Dar es Salaam at sunrise"
      >
        <defs>
          <linearGradient id="hqSky" x1="0%" y1="0%" x2="80%" y2="100%">
            <stop offset="0%" stopColor="#e9f2fc" />
            <stop offset="54%" stopColor="#f5f8fc" />
            <stop offset="100%" stopColor="#fcf5e4" />
          </linearGradient>
          <linearGradient id="hqGlassMain" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1c4389" />
            <stop offset="52%" stopColor="#0d2a63" />
            <stop offset="100%" stopColor="#071a40" />
          </linearGradient>
          <linearGradient id="hqGlassFlank" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#4a86d8" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#123470" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="hqSun" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f8dd93" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#f0ae35" stopOpacity="0.04" />
          </linearGradient>
          <linearGradient id="hqGround" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1b3960" />
            <stop offset="100%" stopColor="#08182f" />
          </linearGradient>
        </defs>

        <rect width="540" height="340" rx="4" fill="url(#hqSky)" />

        {/* Sunrise behind the campus */}
        <circle cx="440" cy="86" r="66" fill="url(#hqSun)" />
        <path d="M46 74 Q76 54 114 68 Q142 58 164 78 Z" fill="#ffffff" fillOpacity="0.55" />
        <path d="M296 56 Q322 42 352 54 Q374 46 396 62 Z" fill="#ffffff" fillOpacity="0.45" />

        {/* Distant city depth */}
        <g fill="#c2d6ec" fillOpacity="0.75">
          <rect x="10" y="242" width="46" height="32" />
          <rect x="62" y="230" width="30" height="44" />
          <rect x="470" y="236" width="38" height="38" />
          <rect x="512" y="248" width="24" height="26" />
        </g>

        {/* Left institutional wing */}
        <polygon points="88,164 196,144 196,272 88,272" fill="#2a4b86" />
        <polygon points="96,174 188,157 188,268 96,268" fill="url(#hqGlassFlank)" fillOpacity="0.55" />
        {[190, 208, 226, 244, 262].map((y) => (
          <line key={y} x1="94" y1={y} x2="190" y2={y - 14} stroke="#dce9f8" strokeOpacity="0.4" strokeWidth="1" />
        ))}
        <polyline points="88,164 196,144" fill="none" stroke="#d4a017" strokeWidth="2.2" />

        {/* Central tower */}
        <polygon points="196,62 340,36 340,272 196,272" fill="url(#hqGlassMain)" />
        <polygon points="340,36 438,80 438,272 340,272" fill="#0b1f4d" />

        {/* Tower curtain-wall mullions and floor bands */}
        {[222, 250, 278, 306].map((x) => (
          <line key={x} x1={x} y1="60" x2={x} y2="270" stroke="#8fb6ea" strokeOpacity="0.28" strokeWidth="1" />
        ))}
        {[90, 116, 142, 168, 194, 220, 246].map((y) => (
          <line key={y} x1="198" y1={y} x2="340" y2={y - 22} stroke="#a8c8ef" strokeOpacity="0.28" strokeWidth="1" />
        ))}
        {[356, 380, 404, 424].map((x) => (
          <line
            key={x}
            x1={x}
            y1={36 + (x - 340) * 0.449}
            x2={x}
            y2="272"
            stroke="#5f92d8"
            strokeOpacity="0.24"
            strokeWidth="1"
          />
        ))}
        {[104, 130, 156, 182, 208, 234, 258].map((y) => (
          <line key={y} x1="340" y1={y - 22} x2="436" y2={y + 6} stroke="#5f92d8" strokeOpacity="0.22" strokeWidth="1" />
        ))}

        {/* Warm interior light — the "care" note in an institutional drawing */}
        <rect x="212" y="146" width="9" height="22" fill="#f8dd93" fillOpacity="0.22" />
        <rect x="252" y="172" width="9" height="22" fill="#f8dd93" fillOpacity="0.16" />
        <rect x="286" y="120" width="9" height="20" fill="#f8dd93" fillOpacity="0.12" />
        <rect x="364" y="132" width="9" height="20" fill="#f8dd93" fillOpacity="0.12" />
        <rect x="404" y="176" width="9" height="20" fill="#f8dd93" fillOpacity="0.1" />

        {/* Gold cornice and institutional crest */}
        <polyline points="196,62 340,36 438,80" fill="none" stroke="#d4a017" strokeWidth="2.6" strokeLinejoin="round" />
        <rect x="246" y="212" width="84" height="26" rx="2" fill="#06152f" stroke="#d4a017" strokeWidth="1.1" />
        <text x="288" y="230" textAnchor="middle" fill="#f4c84a" fontSize="11.5" fontWeight="800" letterSpacing="2.4">
          BEYU
        </text>

        {/* Entrance canopy and steps */}
        <rect x="240" y="246" width="96" height="26" rx="2" fill="#0d2350" fillOpacity="0.92" />
        <line x1="240" y1="246" x2="336" y2="246" stroke="#d4a017" strokeOpacity="0.7" strokeWidth="1.3" />
        <line x1="244" y1="252" x2="332" y2="252" stroke="#8fb6ea" strokeOpacity="0.35" strokeWidth="1" />
        <line x1="252" y1="262" x2="324" y2="262" stroke="#8fb6ea" strokeOpacity="0.28" strokeWidth="1" />

        {/* Grounds and plaza */}
        <path d="M0 272 Q180 260 360 271 T540 266 L540 340 L0 340 Z" fill="url(#hqGround)" />
        <path d="M0 292 Q190 282 370 292 T540 286 L540 340 L0 340 Z" fill="#06132a" fillOpacity="0.8" />
        <path d="M196 274 L336 274 L392 340 L140 340 Z" fill="#ffffff" fillOpacity="0.05" />
        {[292, 310, 328].map((y) => (
          <line key={y} x1={210 - (y - 274) * 0.7} y1={y} x2={330 + (y - 274) * 0.7} y2={y} stroke="#ffffff" strokeOpacity="0.06" strokeWidth="1" />
        ))}
        <line x1="196" y1="274" x2="336" y2="274" stroke="#d4a017" strokeOpacity="0.3" strokeWidth="1" />

        {/* Landscaped campus — canopy, trunk and hedge, not flat discs */}
        <g>
          <rect x="70" y="268" width="4" height="18" fill="#3f2c18" />
          <circle cx="66" cy="264" r="18" fill="#2f5c37" />
          <circle cx="84" cy="268" r="13" fill="#22452a" />
          <circle cx="58" cy="270" r="11" fill="#3a6d42" />
          <rect x="470" y="264" width="4" height="20" fill="#3f2c18" />
          <circle cx="474" cy="260" r="20" fill="#2f5c37" />
          <circle cx="492" cy="266" r="14" fill="#22452a" />
          <circle cx="458" cy="268" r="12" fill="#3a6d42" />
        </g>
        <path d="M40 296 Q140 288 240 296" fill="none" stroke="#3a6d42" strokeOpacity="0.5" strokeWidth="3" />
        <path d="M330 298 Q420 292 512 298" fill="none" stroke="#3a6d42" strokeOpacity="0.4" strokeWidth="3" />

        {/*
         * Palms — the Dar es Salaam campus signature from the reference
         * appearance, drawn as silhouettes so they read at any card width.
         */}
        {[
          { x: 128, y: 292, height: 56 },
          { x: 432, y: 296, height: 62 },
        ].map((palm) => {
          const topX = palm.x - 6;
          const topY = palm.y - palm.height;
          return (
            <g key={palm.x} stroke="#24512c" strokeLinecap="round" fill="none">
              <path
                d={`M${palm.x} ${palm.y} Q ${palm.x - 2} ${palm.y - palm.height * 0.5} ${topX} ${topY}`}
                strokeWidth="3.2"
              />
              <g strokeWidth="2.1">
                <path d={`M${topX} ${topY} Q ${topX - 15} ${topY - 9} ${topX - 26} ${topY - 1}`} />
                <path d={`M${topX} ${topY} Q ${topX + 14} ${topY - 11} ${topX + 25} ${topY - 4}`} />
                <path d={`M${topX} ${topY} Q ${topX - 9} ${topY - 15} ${topX - 17} ${topY - 18}`} />
                <path d={`M${topX} ${topY} Q ${topX + 7} ${topY - 16} ${topX + 15} ${topY - 20}`} />
                <path d={`M${topX} ${topY} Q ${topX - 3} ${topY + 11} ${topX - 10} ${topY + 16}`} />
              </g>
            </g>
          );
        })}

        {/* Flag mast — a small, restrained institutional signature */}
        <line x1="160" y1="272" x2="160" y2="196" stroke="#d4a017" strokeOpacity="0.65" strokeWidth="1.2" />
        <path d="M160 198 L188 204 L160 212 Z" fill="#d4a017" fillOpacity="0.85" />
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* C. Four Sector Operating Systems — banner artwork                           */
/* -------------------------------------------------------------------------- */

/**
 * Sector OS banner artwork — one shared geometry, four distinct visual codes.
 * `aspect-ratio: 360 / 156` is declared in CSS; the SVG viewBox matches it
 * exactly, so the artwork is never distorted.
 */
export function SectorBannerArtwork({ sector }: { sector: "HEALTH" | "FINANCE" | "AGRICULTURE" | "UJENZI" }) {
  /*
   * Each banner is a scene, not an abstraction: a dusk hospital campus, a
   * finance district with a rising ledger curve, cultivated fields at dawn and
   * a construction frame with a tower crane. The reference appearance uses
   * photography for these four cards; licensed photography is not available and
   * generic stock imagery is prohibited, so the same subject matter is drawn in
   * one flat, institutional vector language (brand palette only, no gradients
   * beyond the sky wash, no external asset).
   */

  if (sector === "HEALTH") {
    return (
      <svg viewBox="0 0 360 156" className="beyu-sector-banner-svg" aria-hidden="true">
        <defs>
          <linearGradient id="secHealthSky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#07152f" />
            <stop offset="62%" stopColor="#0b2a5e" />
            <stop offset="100%" stopColor="#164b86" />
          </linearGradient>
          <linearGradient id="secHealthGlass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#2f6fbf" />
            <stop offset="100%" stopColor="#0a2350" />
          </linearGradient>
          <radialGradient id="secHealthGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f4c84a" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#f4c84a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="360" height="156" fill="url(#secHealthSky)" />
        <circle cx="292" cy="42" r="64" fill="url(#secHealthGlow)" />

        {/* Distant ward blocks */}
        <g fill="#0a2148" fillOpacity="0.9">
          <rect x="16" y="86" width="54" height="44" />
          <rect x="78" y="96" width="38" height="34" />
        </g>

        {/* Main hospital block: glass curtain wall, lit wards, gold cornice */}
        <rect x="132" y="44" width="132" height="86" fill="url(#secHealthGlass)" />
        <g stroke="#a8c8ef" strokeOpacity="0.3" strokeWidth="1">
          <line x1="158" y1="44" x2="158" y2="130" />
          <line x1="184" y1="44" x2="184" y2="130" />
          <line x1="210" y1="44" x2="210" y2="130" />
          <line x1="236" y1="44" x2="236" y2="130" />
          <line x1="132" y1="66" x2="264" y2="66" />
          <line x1="132" y1="88" x2="264" y2="88" />
          <line x1="132" y1="110" x2="264" y2="110" />
        </g>
        <g fill="#fdf0cd" fillOpacity="0.55">
          <rect x="162" y="70" width="18" height="12" />
          <rect x="214" y="92" width="18" height="12" />
          <rect x="240" y="70" width="18" height="12" />
        </g>
        <rect x="132" y="44" width="132" height="3" fill="#d4a017" />

        {/* Cross signage — the reference's plus medallion */}
        <circle cx="96" cy="62" r="19" fill="#06152f" stroke="#f4c84a" strokeWidth="1.6" />
        <path d="M96 52 V72 M86 62 H106" stroke="#f4c84a" strokeWidth="3.4" strokeLinecap="round" />

        {/* Palms — stroked trunk and fronds, so they read at card size */}
        {[
          { x: 40, y: 132, height: 34 },
          { x: 312, y: 132, height: 30 },
        ].map((palm) => {
          const topX = palm.x - 4;
          const topY = palm.y - palm.height;
          return (
            <g key={palm.x} stroke="#1e5233" strokeLinecap="round" fill="none">
              <path d={`M${palm.x} ${palm.y} Q ${palm.x - 1} ${palm.y - palm.height * 0.5} ${topX} ${topY}`} strokeWidth="2.6" />
              <g strokeWidth="1.6">
                <path d={`M${topX} ${topY} Q ${topX - 10} ${topY - 6} ${topX - 17} ${topY - 1}`} />
                <path d={`M${topX} ${topY} Q ${topX + 9} ${topY - 8} ${topX + 16} ${topY - 3}`} />
                <path d={`M${topX} ${topY} Q ${topX - 5} ${topY - 10} ${topX - 10} ${topY - 13}`} />
                <path d={`M${topX} ${topY} Q ${topX + 4} ${topY - 11} ${topX + 9} ${topY - 14}`} />
              </g>
            </g>
          );
        })}

        {/* Vital-sign trace across the campus */}
        <path
          d="M8 138 H64 L74 126 L84 146 L96 112 L108 138 H180 L190 130 L200 138 H352"
          fill="none"
          stroke="#f0c75a"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.85"
        />
      </svg>
    );
  }

  if (sector === "FINANCE") {
    return (
      <svg viewBox="0 0 360 156" className="beyu-sector-banner-svg" aria-hidden="true">
        <defs>
          <linearGradient id="secFinSky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#050f24" />
            <stop offset="70%" stopColor="#0b1f4d" />
            <stop offset="100%" stopColor="#17356d" />
          </linearGradient>
        </defs>
        <rect width="360" height="156" fill="url(#secFinSky)" />

        {/* Finance-district skyline */}
        <g fill="#132c58">
          <rect x="8" y="62" width="34" height="68" />
          <rect x="48" y="44" width="26" height="86" />
          <rect x="80" y="74" width="30" height="56" />
          <rect x="224" y="54" width="30" height="76" />
          <rect x="260" y="70" width="24" height="60" />
          <rect x="290" y="46" width="30" height="84" />
          <rect x="326" y="80" width="26" height="50" />
        </g>
        <g fill="#7fb0f5" fillOpacity="0.24">
          <rect x="14" y="70" width="4" height="4" />
          <rect x="24" y="82" width="4" height="4" />
          <rect x="54" y="54" width="4" height="4" />
          <rect x="64" y="72" width="4" height="4" />
          <rect x="296" y="58" width="4" height="4" />
          <rect x="306" y="78" width="4" height="4" />
        </g>

        {/* Ledger columns — the growth curve, drawn as disciplined bars */}
        <g>
          <rect x="118" y="112" width="18" height="18" fill="#4a7fc1" fillOpacity="0.55" />
          <rect x="142" y="98" width="18" height="32" fill="#4a7fc1" fillOpacity="0.7" />
          <rect x="166" y="82" width="18" height="48" fill="#d4a017" fillOpacity="0.75" />
          <rect x="190" y="64" width="18" height="66" fill="#f4c84a" />
        </g>
        <path
          d="M112 122 L151 104 L175 88 L199 66 L244 52 L318 30"
          fill="none"
          stroke="#f7db8c"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="318" cy="30" r="4" fill="#f7db8c" />
        <circle cx="244" cy="52" r="2.6" fill="#f7db8c" fillOpacity="0.8" />

        {/* Reconciliation rule */}
        <line x1="112" y1="134" x2="318" y2="134" stroke="#d4a017" strokeOpacity="0.55" strokeWidth="1.4" />
      </svg>
    );
  }

  if (sector === "AGRICULTURE") {
    return (
      <svg viewBox="0 0 360 156" className="beyu-sector-banner-svg" aria-hidden="true">
        <defs>
          <linearGradient id="secAgriSky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#12324a" />
            <stop offset="52%" stopColor="#2c5c52" />
            <stop offset="100%" stopColor="#7f8f3c" />
          </linearGradient>
          <linearGradient id="secAgriField" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3e5f34" />
            <stop offset="100%" stopColor="#22401f" />
          </linearGradient>
          <radialGradient id="secAgriSun" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fdf0cd" stopOpacity="0.85" />
            <stop offset="46%" stopColor="#f7db8c" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#f7db8c" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="360" height="156" fill="url(#secAgriSky)" />
        <circle cx="286" cy="44" r="58" fill="url(#secAgriSun)" />
        <circle cx="286" cy="44" r="19" fill="#fdf0cd" fillOpacity="0.9" />

        {/* Rolling highlands */}
        <path d="M0 92 Q60 74 118 90 T236 84 T360 92 L360 156 L0 156 Z" fill="#2f4b2b" fillOpacity="0.85" />

        {/* Cultivated rows converging to the horizon */}
        <path d="M0 156 L118 92 L242 92 L360 156 Z" fill="url(#secAgriField)" />
        <g stroke="#8ba64a" strokeOpacity="0.5" strokeWidth="1.2">
          <path d="M20 156 L126 96" />
          <path d="M70 156 L150 96" />
          <path d="M120 156 L176 96" />
          <path d="M170 156 L202 96" />
          <path d="M220 156 L228 96" />
          <path d="M270 156 L254 96" />
          <path d="M320 156 L280 96" />
          <path d="M352 148 L300 96" />
        </g>

        {/* Acacia at the field edge */}
        <g fill="#17301a">
          <path d="M56 100 V72 M56 74 L40 60 M56 74 L72 60" stroke="#17301a" strokeWidth="2.4" fill="none" />
          <ellipse cx="56" cy="58" rx="26" ry="7" />
          <ellipse cx="38" cy="63" rx="13" ry="4" />
        </g>

        {/* Tractor silhouette */}
        <g fill="#06180f">
          <rect x="196" y="112" width="52" height="20" rx="3" />
          <rect x="206" y="98" width="26" height="16" rx="2" />
          <circle cx="208" cy="136" r="12" />
          <circle cx="248" cy="140" r="8" />
          <rect x="252" y="118" width="18" height="6" rx="3" />
        </g>
        <circle cx="208" cy="136" r="4.4" fill="#8ba64a" />
        <circle cx="248" cy="140" r="3" fill="#8ba64a" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 360 156" className="beyu-sector-banner-svg" aria-hidden="true">
      <defs>
        <linearGradient id="secUjenziSky" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#07152f" />
          <stop offset="64%" stopColor="#132f60" />
          <stop offset="100%" stopColor="#3b5a86" />
        </linearGradient>
      </defs>
      <rect width="360" height="156" fill="url(#secUjenziSky)" />
      <circle cx="64" cy="40" r="62" fill="url(#secUjenziGlow)" />

      {/* Building frame under construction: slabs and columns */}
      <g fill="#12325f" stroke="#8fb6ea" strokeOpacity="0.4" strokeWidth="1">
        <rect x="196" y="56" width="112" height="78" />
        <rect x="140" y="86" width="60" height="48" />
      </g>
      {/* Scaffold lattice on the annex */}
      <g stroke="#7fb0f5" strokeOpacity="0.4" strokeWidth="1">
        <path d="M140 98 L200 122 M200 98 L140 122" />
      </g>
      <g stroke="#9dc4f7" strokeOpacity="0.34" strokeWidth="1">
        <line x1="196" y1="82" x2="308" y2="82" />
        <line x1="196" y1="108" x2="308" y2="108" />
        <line x1="224" y1="56" x2="224" y2="134" />
        <line x1="252" y1="56" x2="252" y2="134" />
        <line x1="280" y1="56" x2="280" y2="134" />
      </g>
      <g fill="#fdf0cd" fillOpacity="0.5">
        <rect x="230" y="88" width="10" height="10" />
        <rect x="258" y="62" width="10" height="10" />
      </g>
      {/* Diagonal bracing — this is a structure under construction, not a facade */}
      <g stroke="#f4c84a" strokeOpacity="0.35" strokeWidth="1">
        <path d="M224 82 L280 108 M280 82 L224 108" />
        <path d="M224 108 L252 134 M252 108 L224 134" />
        <path d="M252 56 L280 82 M280 56 L252 82" />
      </g>
      {/* Delivered materials on the plot */}
      <g fill="#f4c84a" fillOpacity="0.55">
        <rect x="52" y="118" width="56" height="5" rx="1" />
        <rect x="44" y="126" width="64" height="5" rx="1" />
        <rect x="58" y="110" width="44" height="5" rx="1" />
      </g>
      <rect x="196" y="56" width="112" height="2.4" fill="#d4a017" />

      {/* Tower crane */}
      <g stroke="#f4c84a" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M96 134 V28" />
        <path d="M40 34 H120" />
        <path d="M96 28 L120 34 M96 28 L72 34" strokeOpacity="0.6" />
        <path d="M40 34 V58" strokeOpacity="0.85" />
      </g>
      <rect x="34" y="58" width="12" height="10" rx="1.5" fill="#f4c84a" fillOpacity="0.9" />
      <path d="M96 46 L104 46 L104 52 L96 52 Z" fill="#f4c84a" fillOpacity="0.8" />

      {/* Ground line + scaffold details */}
      <rect x="0" y="134" width="360" height="22" fill="#071630" fillOpacity="0.9" />
      <g stroke="#d4a017" strokeOpacity="0.4" strokeWidth="1.4">
        <line x1="140" y1="134" x2="176" y2="134" />
        <line x1="196" y1="134" x2="308" y2="134" />
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* D. Shared capability glyphs                                                  */
/* -------------------------------------------------------------------------- */

export function CapabilityIcon({
  kind,
}: {
  kind: "governance" | "hcm" | "family-office" | "risk" | "knowledge" | "audit";
}): ReactNode {
  const common = {
    viewBox: "0 0 28 28",
    className: "beyu-cap-icon-svg",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (kind) {
    case "governance":
      return (
        <svg {...common}>
          <path d="M4 11 H24 L14 5 Z" />
          <path d="M7 11 V20 M12 11 V20 M16 11 V20 M21 11 V20 M4 22 H24" />
        </svg>
      );
    case "hcm":
      return (
        <svg {...common}>
          <circle cx="14" cy="9.5" r="3.2" />
          <path d="M8.5 20.5 C8.5 17 11 15 14 15 C17 15 19.5 17 19.5 20.5" />
          <circle cx="7" cy="11.5" r="2.2" />
          <circle cx="21" cy="11.5" r="2.2" />
        </svg>
      );
    case "family-office":
      return (
        <svg {...common}>
          <path d="M14 4 L22 7.5 V14 C22 18.8 18.4 22.3 14 24 C9.6 22.3 6 18.8 6 14 V7.5 Z" />
          <path d="M10.5 14.5 L14 11 L17.5 14.5 M11.5 14 V18 H16.5 V14" />
        </svg>
      );
    case "risk":
      return (
        <svg {...common}>
          <path d="M14 4 L22 7.5 V13.8 C22 18.5 18.4 22 14 23.8 C9.6 22 6 18.5 6 13.8 V7.5 Z" />
          <path d="M10.5 14 L13 16.5 L18 11" />
        </svg>
      );
    case "knowledge":
      return (
        <svg {...common}>
          <path d="M5 7.5 C7.5 6.5 11.5 6.5 14 8.5 C16.5 6.5 20.5 6.5 23 7.5 V20.5 C20.5 19.5 16.5 19.5 14 21.5 C11.5 19.5 7.5 19.5 5 20.5 Z" />
          <path d="M14 8.5 V21.5" />
        </svg>
      );
    case "audit":
      return (
        <svg {...common}>
          <rect x="6" y="4.5" width="13" height="18.5" rx="2" />
          <path d="M9.5 9.5 H15.5 M9.5 13.5 H14.5" />
          <circle cx="19" cy="18.5" r="3.2" />
          <path d="M21.4 20.9 L23.5 23" />
        </svg>
      );
  }
}

/* -------------------------------------------------------------------------- */
/* E. Ecosystem emblems — one lockup for every institutional destination       */
/* -------------------------------------------------------------------------- */

export type EcosystemEmblemKind =
  | "health"
  | "finance"
  | "agriculture"
  | "ujenzi"
  | "foundation"
  | "family-office"
  | "noelia"
  | "directory";

/**
 * The single ecosystem emblem grammar.
 *
 * Every public destination (four Sector OSs, the independent nonprofit sister
 * organisation, the Family Office shared capability, the one NOELIA identity and
 * the directory) is drawn in the same circle, at the same stroke weight, in the
 * institutional gold. This is what makes the ecosystem read as one institution
 * rather than as seven unrelated products.
 */
export function EcosystemEmblem({ kind }: { kind: EcosystemEmblemKind }) {
  const common = {
    viewBox: "0 0 32 32",
    className: "beyu-eco-emblem-svg",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  return (
    <span className="beyu-eco-emblem" aria-hidden="true">
      {kind === "health" && (
        <svg {...common}>
          <path d="M16 7 V25 M8 16 H24" />
        </svg>
      )}
      {kind === "finance" && (
        <svg {...common}>
          <path d="M6 25 H26 M9 25 V14 M15 25 V10 M21 25 V17 M27 25 V6" />
        </svg>
      )}
      {kind === "agriculture" && (
        <svg {...common}>
          <path d="M16 26 V12" />
          <path d="M16 19 C10 18 8 13 12 9 C15 11 16 15 16 19 Z" />
          <path d="M16 16 C22 15 24 10 20 6 C17 8 16 12 16 16 Z" />
        </svg>
      )}
      {kind === "ujenzi" && (
        <svg {...common}>
          <path d="M5 26 H27 M9 26 V12 L16 7 L23 12 V26 M13 17 H19 V21 H13 Z" />
        </svg>
      )}
      {kind === "foundation" && (
        <svg {...common}>
          <path d="M16 25 C16 25 7 19.5 7 13.4 C7 10.4 9.4 8 12.4 8 C14.2 8 15.4 8.9 16 10.2 C16.6 8.9 17.8 8 19.6 8 C22.6 8 25 10.4 25 13.4 C25 19.5 16 25 16 25 Z" />
        </svg>
      )}
      {kind === "family-office" && (
        <svg {...common}>
          <path d="M16 6 L25 10 V16.5 C25 21.4 21.1 25 16 26.7 C10.9 25 7 21.4 7 16.5 V10 Z" />
          <path d="M12 17 L16 13 L20 17 M13 16 V20 H19 V16" />
        </svg>
      )}
      {kind === "noelia" && (
        <svg {...common}>
          <polygon points="16,5 25.5,10.5 25.5,21.5 16,27 6.5,21.5 6.5,10.5" />
          <circle cx="16" cy="16" r="3.4" />
          <path d="M16 8.4 V12.6 M16 19.4 V23.6 M9.7 12.4 L13.4 14.4 M18.6 17.6 L22.3 19.6" />
        </svg>
      )}
      {kind === "directory" && (
        <svg {...common}>
          <rect x="7" y="6" width="18" height="20" rx="2" />
          <path d="M11 11 H21 M11 16 H21 M11 21 H17" />
        </svg>
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* F. Foundation & community commitment — East African landscape               */
/* -------------------------------------------------------------------------- */

export function VisionSavannaArtwork() {
  return (
    <svg
      viewBox="0 0 640 300"
      preserveAspectRatio="xMidYMid slice"
      className="beyu-vision-bg-svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="savannaSky" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0d1f3d" />
          <stop offset="36%" stopColor="#5a3a12" />
          <stop offset="70%" stopColor="#a5680f" />
          <stop offset="100%" stopColor="#e8b23c" />
        </linearGradient>
        <radialGradient id="savannaSun" cx="74%" cy="58%" r="34%">
          <stop offset="0%" stopColor="#fdf0cd" stopOpacity="0.9" />
          <stop offset="48%" stopColor="#e8a12a" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#e8a12a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="savannaScrim" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#06122c" stopOpacity="0.94" />
          <stop offset="64%" stopColor="#06122c" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#06122c" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="640" height="300" fill="url(#savannaSky)" />
      <rect width="640" height="300" fill="url(#savannaSun)" />
      <circle cx="486" cy="164" r="34" fill="#fdf0cd" fillOpacity="0.85" />
      {/* Distant highlands */}
      <path d="M0 216 L120 180 L220 200 L340 158 L450 194 L560 170 L640 196 L640 300 L0 300 Z" fill="#2a1508" fillOpacity="0.62" />
      {/* Savanna horizon */}
      <path d="M0 238 Q180 222 360 240 T640 230 L640 300 L0 300 Z" fill="#150d06" />
      {/* Acacia */}
      <g fill="#0f0904">
        <path d="M472 246 L468 188 L434 156 L442 152 L472 178 L480 150 L488 152 L482 182 L524 156 L530 162 L484 194 L486 246 Z" />
        <ellipse cx="480" cy="146" rx="84" ry="18" />
        <ellipse cx="436" cy="154" rx="44" ry="11" />
        <ellipse cx="526" cy="156" rx="42" ry="11" />
      </g>
      {/* Readability scrim, kept to the copy column */}
      <rect width="440" height="300" fill="url(#savannaScrim)" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* G. Interface icons                                                          */
/* -------------------------------------------------------------------------- */

export function SignInLockIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="beyu-signin-lock"
      aria-hidden="true"
    >
      <rect x="4" y="9" width="12" height="8.5" rx="2" />
      <path d="M6.8 9V6.6a3.2 3.2 0 0 1 6.4 0V9" />
    </svg>
  );
}

export function QuickAccessIcon({
  kind,
}: {
  kind: "services" | "announcements" | "calendar" | "directory" | "partner";
}) {
  const common = {
    viewBox: "0 0 24 24",
    width: 18,
    height: 18,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: "beyu-quick-icon",
    "aria-hidden": true as const,
  };

  switch (kind) {
    case "services":
      return (
        <svg {...common}>
          <rect x="3.5" y="7" width="17" height="12.5" rx="2.2" />
          <path d="M8.5 7V5.4A1.9 1.9 0 0 1 10.4 3.5h3.2a1.9 1.9 0 0 1 1.9 1.9V7" />
          <path d="M3.5 12h17" />
        </svg>
      );
    case "announcements":
      return (
        <svg {...common}>
          <path d="M4 13.5v-3a1.5 1.5 0 0 1 1.5-1.5H9l8-4v14l-8-4H5.5A1.5 1.5 0 0 1 4 13.5Z" />
          <path d="M9 15l1.3 4.2" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3.5" y="5.5" width="17" height="15" rx="2" />
          <path d="M8 3.5v3.5M16 3.5v3.5M3.5 10h17M8.5 14h2M13.5 14h2" />
        </svg>
      );
    case "directory":
      return (
        <svg {...common}>
          <path d="M4.5 20.5V5.5L12 3l7.5 2.5v15" />
          <path d="M3 20.5h18M9 9h2M13 9h2M9 13h2M13 13h2M11 20.5V17h2v3.5" />
        </svg>
      );
    case "partner":
      return (
        <svg {...common}>
          <circle cx="9" cy="8.5" r="2.8" />
          <path d="M4 19c0-2.6 2.2-4.6 5-4.6s5 2 5 4.6" />
          <circle cx="16.8" cy="9.8" r="2.1" />
          <path d="M16.2 14.8c2 .3 3.8 1.8 3.8 4.2" />
        </svg>
      );
  }
}

export function NewsMegaphoneIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="beyu-news-megaphone"
      aria-hidden="true"
    >
      <path d="M3.5 13.5v-3A1.5 1.5 0 0 1 5 9h3.8L17.5 4.5v15L8.8 15H5a1.5 1.5 0 0 1-1.5-1.5Z" />
      <path d="M8.5 15l1.5 4.5M20 9.5a4 4 0 0 1 0 5" />
    </svg>
  );
}

export function JourneyHandshakeBadge() {
  return (
    <span className="beyu-journey-badge" aria-hidden="true">
      <svg
        viewBox="0 0 40 40"
        width="34"
        height="34"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 19l5.5-5.5a3.5 3.5 0 0 1 5 0l1.5 1.5" />
        <path d="M31 19l-5.5-5.5a3.5 3.5 0 0 0-5 0l-3.2 3.2a2.2 2.2 0 0 0 3.1 3.1l2.2-2.2" />
        <path d="M13 24l4.5 4.2a2.4 2.4 0 0 0 3.4-.1l6.6-6.6" />
        <path d="M9 19l4 5M31 19l-3.5 3.5" />
      </svg>
    </span>
  );
}

/**
 * Footer horizon — one restrained gold horizon line, no wave animation.
 * Kept as a separate component so the footer keeps its signature accent while
 * the surrounding composition becomes quieter.
 */
export function FooterWaveAccent() {
  return (
    <svg viewBox="0 0 1440 110" preserveAspectRatio="none" className="beyu-footer-wave" aria-hidden="true">
      <path d="M0,84 C360,34 720,102 1120,52 C1260,32 1365,40 1440,50 L1440,110 L0,110 Z" fill="#0f2a63" fillOpacity="0.55" />
      <path d="M0,96 C320,62 760,104 1180,64 C1305,52 1388,58 1440,64 L1440,110 L0,110 Z" fill="#d4a017" fillOpacity="0.62" />
      <path d="M0,102 C390,78 820,108 1230,80 C1330,72 1396,76 1440,80 L1440,110 L0,110 Z" fill="#06122c" />
    </svg>
  );
}
