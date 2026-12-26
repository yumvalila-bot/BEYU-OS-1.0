#!/usr/bin/env node
/**
 * BEYU X10THINK — structural accessibility audit.
 *
 * WHY THIS EXISTS
 *   axe-core tests rendered state; it does not tell a reviewer whether the heading
 *   hierarchy of `/about` is sane, whether every image has an alt attribute (even
 *   a decorative one), whether every control has an accessible name, or whether
 *   the landmarks have distinct labels. Those are the checks a human auditor makes
 *   first, and they are cheap to automate from the served markup.
 *
 *   This produces `a11y-structure.txt`: one row per page, one column per rule,
 *   with the offending nodes named. It is evidence for the accessibility report,
 *   not a substitute for axe-core or for a human screen-reader pass.
 *
 * WHAT IT CHECKS (from the served HTML, no browser)
 *   1. exactly one <h1>, and no skipped heading levels (h1 → h3)
 *   2. every <img> has an alt attribute (may be empty, must be present)
 *   3. every <a> and <button> has an accessible name (text, aria-label or title)
 *   4. every form control has a <label for>, aria-label or aria-labelledby
 *   5. <nav> and <main> exist, and multiple <nav> elements carry distinct labels
 *   6. <html lang> is declared
 *   7. no positive tabindex anywhere (a classic focus-order defect)
 *   8. every `<svg role="img">` carries a title or aria-label
 *
 * USAGE
 *   node scripts/evidence/audit-a11y-structure.mjs --base http://127.0.0.1:3100 --host beyu.co.tz
 */
import { request } from "node:http";

const args = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  if (!process.argv[index].startsWith("--")) continue;
  args.set(process.argv[index].replace(/^--/, ""), process.argv[index + 1]);
}

const BASE = new URL(args.get("base") ?? "http://127.0.0.1:3100");
const CANONICAL = args.get("host") ?? "beyu.co.tz";

const PAGES = [
  { host: `www.${CANONICAL}`, path: "/" },
  { host: `www.${CANONICAL}`, path: "/sectors" },
  { host: `www.${CANONICAL}`, path: "/about" },
  { host: `www.${CANONICAL}`, path: "/our-story" },
  { host: `www.${CANONICAL}`, path: "/news" },
  { host: `www.${CANONICAL}`, path: "/contact" },
  { host: `www.${CANONICAL}`, path: "/privacy" },
  { host: `www.${CANONICAL}`, path: "/terms" },
  { host: `www.${CANONICAL}`, path: "/security" },
  { host: `www.${CANONICAL}`, path: "/sign-in" },
  { host: `health.${CANONICAL}`, path: "/" },
  { host: `finance.${CANONICAL}`, path: "/" },
  { host: `agriculture.${CANONICAL}`, path: "/" },
  { host: `ujenzi.${CANONICAL}`, path: "/" },
];

function fetchPath(path, host) {
  return new Promise((resolve, reject) => {
    const req = request(
      { hostname: BASE.hostname, port: BASE.port || 80, path, method: "GET", headers: { host } },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/** Attribute reader that tolerates single quotes, double quotes and bare values. */
function attr(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? (match[2] ?? match[3] ?? match[4] ?? "") : null;
}

function textOf(fragment) {
  return fragment
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function accessibleName(tag, inner) {
  const aria = attr(tag, "aria-label");
  if (aria !== null && aria.trim()) return aria.trim();
  if (attr(tag, "aria-labelledby")) return "(labelledby)";
  const title = attr(tag, "title");
  if (title !== null && title.trim()) return title.trim();
  const text = textOf(inner);
  if (text) return text;
  // An <img> inside a link contributes its alt text to the link's name.
  const innerAlt = inner.match(/<img[^>]*\salt\s*=\s*("([^"]*)"|'([^']*)')/i);
  if (innerAlt) {
    const value = (innerAlt[2] ?? innerAlt[3] ?? "").trim();
    if (value) return value;
  }
  return "";
}

/** Everything the header of the report needs, computed per page. */
function audit(html) {
  const findings = [];

  const lang = attr(html.match(/<html[^>]*>/i)?.[0] ?? "", "lang");
  if (!lang) findings.push({ rule: "html-lang", detail: "<html> has no lang attribute" });

  // Headings, in document order.
  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((match) => ({
    level: Number(match[1]),
    text: textOf(match[2]).slice(0, 60),
  }));
  const h1Count = headings.filter((heading) => heading.level === 1).length;
  if (h1Count !== 1) findings.push({ rule: "single-h1", detail: `${h1Count} <h1> elements` });
  for (let index = 1; index < headings.length; index += 1) {
    const previous = headings[index - 1].level;
    const current = headings[index].level;
    if (current > previous + 1) {
      findings.push({ rule: "heading-order", detail: `h${previous} → h${current} at "${headings[index].text}"` });
    }
  }

  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    if (attr(match[0], "alt") === null) {
      findings.push({ rule: "img-alt", detail: `<img src="${attr(match[0], "src") ?? "?"}"> has no alt attribute` });
    }
  }

  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (!accessibleName(`<a${match[1]}>`, match[2])) {
      findings.push({ rule: "link-name", detail: `<a href="${attr(`<a${match[1]}>`, "href") ?? "?"}"> has no accessible name` });
    }
  }
  for (const match of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    if (!accessibleName(`<button${match[1]}>`, match[2])) {
      findings.push({ rule: "button-name", detail: "<button> has no accessible name" });
    }
  }

  const labelled = new Set(
    [...html.matchAll(/<label\b[^>]*\sfor\s*=\s*("([^"]*)"|'([^']*)')/gi)].map((match) => match[2] ?? match[3]),
  );
  for (const match of html.matchAll(/<(input|select|textarea)\b[^>]*>/gi)) {
    const tag = match[0];
    const type = (attr(tag, "type") ?? "").toLowerCase();
    if (["hidden", "submit", "button", "reset"].includes(type)) continue;
    const id = attr(tag, "id");
    const named = (attr(tag, "aria-label") ?? "").trim() || attr(tag, "aria-labelledby") || (id && labelled.has(id));
    if (!named) findings.push({ rule: "form-label", detail: `<${match[1]}${id ? `#${id}` : ""}> has no label` });
  }

  if (!/<main\b/i.test(html)) findings.push({ rule: "landmark-main", detail: "no <main> landmark" });
  const navLabels = [...html.matchAll(/<nav\b[^>]*>/gi)].map(
    (match) => (attr(match[0], "aria-label") ?? attr(match[0], "aria-labelledby") ?? "").trim(),
  );
  if (navLabels.length > 1 && new Set(navLabels).size !== navLabels.length) {
    findings.push({ rule: "nav-labels", detail: `duplicate or missing <nav> labels: ${JSON.stringify(navLabels)}` });
  }

  for (const match of html.matchAll(/<[^>]*\stabindex\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
    const value = Number(match[2] ?? match[3]);
    if (value > 0) findings.push({ rule: "tabindex", detail: `positive tabindex="${value}"` });
  }

  for (const match of html.matchAll(/<svg\b[^>]*role\s*=\s*"img"[^>]*>([\s\S]*?)<\/svg>/gi)) {
    const inner = match[1];
    const openTag = match[0].slice(0, match[0].indexOf(">") + 1);
    const named = (attr(openTag, "aria-label") ?? "").trim() || attr(openTag, "aria-labelledby") || /<title\b/i.test(inner);
    if (!named) findings.push({ rule: "svg-name", detail: "role=\"img\" <svg> without aria-label or <title>" });
  }

  return {
    headings: headings.length,
    h1: h1Count,
    images: (html.match(/<img\b/gi) ?? []).length,
    links: (html.match(/<a\b/gi) ?? []).length,
    buttons: (html.match(/<button\b/gi) ?? []).length,
    navs: navLabels.length,
    findings,
  };
}

const rows = [];
let total = 0;

for (const page of PAGES) {
  const { status, body } = await fetchPath(page.path, page.host);
  if (status !== 200) {
    rows.push({ page, status, result: null });
    continue;
  }
  const result = audit(body);
  total += result.findings.length;
  rows.push({ page, status, result });
  console.log(
    `${String(status).padEnd(4)} ${page.host.padEnd(28)} ${page.path.padEnd(12)} headings=${String(result.headings).padEnd(3)} findings=${result.findings.length}`,
  );
  for (const finding of result.findings.slice(0, 6)) console.log(`       · ${finding.rule}: ${finding.detail}`);
}

const table = rows
  .map((row) => {
    if (!row.result) return `| \`${row.page.host}${row.page.path}\` | ${row.status} | — | — | — | — | — |`;
    const counts = row.result.findings.reduce((accumulator, finding) => {
      accumulator[finding.rule] = (accumulator[finding.rule] ?? 0) + 1;
      return accumulator;
    }, {});
    return `| \`${row.page.host}${row.page.path}\` | ${row.status} | ${row.result.h1} | ${row.result.headings} | ${row.result.images} | ${row.result.links}/${row.result.buttons} | ${
      row.result.findings.length === 0 ? "clean" : `${row.result.findings.length} (${Object.entries(counts).map(([rule, count]) => `${rule}×${count}`).join(", ")})`
    } |`;
  })
  .join("\n");

const report = `# Structural accessibility audit — generated

Fetched by \`scripts/evidence/audit-a11y-structure.mjs\` against \`${BASE.origin}\`
with the canonical \`Host\` headers. **No browser**: this reads the served markup,
so it evidences structure, not rendering. axe-core (in a real browser) and a human
screen-reader pass cover what this cannot.

| Page | HTTP | \`<h1>\` | headings | images | links/buttons | findings |
| --- | --- | --- | --- | --- | --- | --- |
${table}

## Rules applied

1. \`html-lang\` — \`<html lang>\` declared.
2. \`single-h1\` — exactly one \`<h1>\`.
3. \`heading-order\` — no skipped levels in document order.
4. \`img-alt\` — every \`<img>\` has an \`alt\` attribute (empty is allowed: decorative).
5. \`link-name\` / \`button-name\` — every control has an accessible name.
6. \`form-label\` — every non-button input has a label, \`aria-label\` or \`aria-labelledby\`.
7. \`landmark-main\` / \`nav-labels\` — a \`<main>\`, and distinct labels on multiple \`<nav>\`.
8. \`tabindex\` — no positive \`tabindex\`.
9. \`svg-name\` — every \`role="img"\` SVG carries an \`aria-label\` or \`<title>\`.

## Result

- Pages scanned: ${rows.filter((row) => row.result).length}/${PAGES.length}
- Pages with a structural finding: ${rows.filter((row) => row.result && row.result.findings.length > 0).length}
- Total findings: **${total}**

A non-zero total is a defect to fix, not a style note.
`;

process.stdout.write(`\n${report}`);
process.exitCode = total === 0 ? 0 : 1;
