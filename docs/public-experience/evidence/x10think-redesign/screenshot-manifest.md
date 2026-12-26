# Screenshot manifest

**Status: CAPTURED.** The images in `after/` and `before/` are real browser
screenshots of a production build, taken by Playwright Chromium on the CI runner
(`.github/workflows/public-experience-evidence.yml`), against
`next start -p 3100` with the canonical `Host` headers. The full 90-combination
measurement matrix is in `screenshot-matrix.md`.

**Why they are captured in CI and not locally.** No Chromium can run in the
delivery sandbox: the Playwright CDN is outside its egress allowlist
(`ECONNRESET`), `@sparticuz/chromium` lacks `libnss3`/`libnspr4`, `apt-get` is
unavailable, and `@zshot/cli` traps at exit 133 during CEF zygote launch. That is
an environment limitation, not a property of the site. The screenshots were
therefore produced where a browser exists — the GitHub runner — and committed back
to this branch by the workflow's publish step. The workflow stamps the commit and
the UTC capture time into every generated report, so a reader can tell which build
an image belongs to.

---

## 1. `after/` — this branch's head

Ten screenshots, light unless named otherwise, full page, JPEG quality 80.

| File | Viewport | What it evidences |
| --- | --- | --- |
| `home-light-1920x1080.jpg` | 1920 × 1080 | The composition at the widest brief viewport: hero caps at 1240 px, globe at full size |
| `home-light-1440x900.jpg` | 1440 × 900 | The primary review viewport: two-column hero, four-column sector grid, values row, news rail |
| `home-dark-1440x900.jpg` | 1440 × 900 | The dark theme is composed, not inverted: navy ground, gold accents, same hierarchy |
| `home-light-768x1024.jpg` | 768 × 1024 | Tablet: the drawer becomes the primary navigation, sectors go single-column |
| `home-light-320x720.jpg` | 320 × 720 | The narrowest phone in the brief: no horizontal overflow, 44 px targets, globe still legible |
| `sectors-light-1440x900.jpg` | 1440 × 900 | The `/sectors` overview: four approved sectors, nothing else |
| `sector-health-light-1440x900.jpg` | 1440 × 900 | A sector host page (`health.beyu.co.tz`) at desktop |
| `sector-health-light-390x844.jpg` | 390 × 844 | The same host at phone width |
| `about-light-1440x900.jpg` | 1440 × 900 | `/about` — institutional copy, no platform architecture |
| `sign-in-light-1440x900.jpg` | 1440 × 900 | The public door: mark, one paragraph, four commitments, the form |

## 2. `before/` — the base commit

Nine screenshots of `da3ab18` at the same viewports (no dark theme at that commit),
captured by the same run so that the comparison is not two different browsers,
two different font stacks or two different dates.

| File | Viewport |
| --- | --- |
| `home-light-1920x1080.jpg` | 1920 × 1080 |
| `home-light-1440x900.jpg` | 1440 × 900 |
| `home-light-768x1024.jpg` | 768 × 1024 |
| `home-light-320x720.jpg` | 320 × 720 |
| `sectors-light-1440x900.jpg` | 1440 × 900 |
| `sector-health-light-1440x900.jpg` | 1440 × 900 |
| `sector-health-light-390x844.jpg` | 390 × 844 |
| `about-light-1440x900.jpg` | 1440 × 900 |
| `sign-in-light-1440x900.jpg` | 1440 × 900 |

**Read the before set as the disclosure record.** On `home-light-1440x900.jpg` the
base page publishes, in order: the four tiers of authority, the operational
surface, the control-plane statement, the super-app catalogue, the six Family
Office categories, the NOELIA portrait, six "Sector Operating Systems" (including
NOELIA and HIVE), the ownership and stewardship architecture, the AI authority
tiers, and eight destinations. The after screenshot publishes four sectors. That
difference *is* the finding of `04-public-exposure-register.md`.

## 3. Supporting artefacts in this directory

| File | Kind | What it is |
| --- | --- | --- |
| `screenshot-matrix.md` / `.json` | generated | 90 captures: 5 surfaces × 2 themes × 9 viewports, each with measured overflow, clipping, globe geometry and image count. **90/90 pass, 0 clipped, 0 overflow** |
| `before-matrix.md` | generated | The same measurement for the base commit |
| `axe-and-layout.txt` | generated | axe-core 4.10.2 WCAG 2.1/2.2 A + AA + best-practice results, 7 pages, both themes |
| `a11y-structure.txt` | generated | Structural audit of 14 served pages (one `h1`, heading order, alt, labels, landmarks, tabindex) |
| `confidentiality-rendered.txt` | generated | The forbidden-term scan against the **rendered** page, not the source |
| `hydration-diagnostics.txt` | generated | Console errors, hydration marker, client-side completion |
| `capture-report.md` / `capture.json` | generated | Anonymous-client record of every route and host, including sitemap, robots and the public feed |
| `visual-review-report.md` | review | The design review written against these images and the served markup |
| `hero-globe-served-markup.svg` | served markup | The hero SVG exactly as the browser receives it |
| `hero-globe-component-render-900.png` | component render | A 900 × 900 raster of that SVG. **Not** a page screenshot |

## 4. Reproducing

```bash
npm run build
npx next start -p 3100 -H 127.0.0.1            # with BEYU_CANONICAL_DOMAIN=beyu.co.tz
node scripts/evidence/capture-screenshots.mjs  --base http://127.0.0.1:3100 --domain beyu.co.tz
node scripts/evidence/capture-public-surface.mjs --base http://127.0.0.1:3100 --domain beyu.co.tz
node scripts/evidence/audit-a11y-structure.mjs  --base http://127.0.0.1:3100 --host beyu.co.tz
node scripts/evidence/capture-pr165-final.mjs  --base http://127.0.0.1:3100 --domain beyu.co.tz \
     --out docs/public-experience/evidence/pr-165-final
```

The curated package with the globe crop, the four sector cards and the mobile
navigation states lives in `../pr-165-final/`.
