#!/usr/bin/env node
/**
 * Fail if server-side Health configuration was emitted into browser assets.
 *
 * Usage (after `next build`):
 *   node scripts/check-health-client-secrets.mjs
 *
 * The check scans `.next/static` only. The DSN value itself is never printed.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(process.cwd(), ".next", "static");
if (!existsSync(root)) {
  console.error("HEALTH_CLIENT_SECRET_CHECK_FAILED: .next/static is missing; run the build first.");
  process.exit(1);
}

const secrets = [
  ["BEYU_HEALTH_DATABASE_URL", process.env.BEYU_HEALTH_DATABASE_URL],
  ["BEYU_HEALTH_ADMIN_DATABASE_URL", process.env.BEYU_HEALTH_ADMIN_DATABASE_URL],
  ["BEYU_ADMIN_DATABASE_URL", process.env.BEYU_ADMIN_DATABASE_URL],
  ["DATABASE_URL", process.env.DATABASE_URL],
  ["BEYU_HEALTH_FEDERATION_READER_PASSWORD", process.env.BEYU_HEALTH_FEDERATION_READER_PASSWORD],
  ["BEYU_HEALTH_FEDERATION_DB_PASSWORD", process.env.BEYU_HEALTH_FEDERATION_DB_PASSWORD],
  ["HEALTH_API_URL", process.env.HEALTH_API_URL],
].filter(([, value]) => typeof value === "string" && value.length >= 8);

const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path);
    else if (stat.isFile() && stat.size <= 25 * 1024 * 1024) files.push(path);
  }
}
walk(root);

const findings = [];
for (const file of files) {
  const body = readFileSync(file, "utf8");
  for (const [name, value] of secrets) {
    if (body.includes(value)) findings.push(`${name} value in ${file.replace(process.cwd(), ".")}`);
  }
  if (/postgres(?:ql)?:\/\//i.test(body)) findings.push(`postgres URL literal in ${file.replace(process.cwd(), ".")}`);
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(body)) {
    findings.push(`private key material in ${file.replace(process.cwd(), ".")}`);
  }
}

if (findings.length > 0) {
  console.error(`HEALTH_CLIENT_SECRET_CHECK_FAILED: ${findings.length} finding(s)`);
  for (const finding of findings.slice(0, 20)) console.error(`- ${finding}`);
  process.exit(1);
}
console.log(`HEALTH_CLIENT_SECRET_CHECK_OK (${files.length} browser assets scanned)`);
