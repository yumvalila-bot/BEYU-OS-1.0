#!/usr/bin/env node
/**
 * Reproducible, opt-in local Colibri smoke benchmark.
 *
 * This script NEVER downloads models, starts/stops runtimes, follows arbitrary
 * endpoints, or uses paid services. It measures only sequential, synthetic,
 * non-streaming chat requests against an explicitly selected loopback Colibri
 * endpoint. The runtime/model must already be installed and separately
 * authorized. It reports latency and runtime-reported token throughput only;
 * it cannot measure TTFT, CPU/RAM/VRAM, energy or quality.
 *
 * Required explicit opt-in: BEYU_COLIBRI_BENCHMARK=1
 * Required: NOELIA_COLIBRI_MODEL=an-approved-existing-model
 * Optional: NOELIA_COLIBRI_BASE_URL=http://127.0.0.1:8000
 * Optional: COLIBRI_BENCHMARK_RUNS=5 (1..30), COLIBRI_BENCHMARK_MAX_TOKENS=64 (1..256)
 * Optional: NOELIA_COLIBRI_API_KEY only applies to remote endpoints, which this
 * script rejects by design. No credentials are used for loopback.
 */
import { performance } from "node:perf_hooks";
import { writeFile } from "node:fs/promises";
import { isIP } from "node:net";

const env = process.env;
if (env.BEYU_COLIBRI_BENCHMARK !== "1") {
  console.error("BLOCKED: set BEYU_COLIBRI_BENCHMARK=1 only after separately authorizing a local runtime/model test.");
  process.exit(2);
}
const model = env.NOELIA_COLIBRI_MODEL?.trim();
if (!model || model.length > 128 || !/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(model) || model.includes("..")) {
  console.error("BLOCKED: NOELIA_COLIBRI_MODEL must name a valid, already-approved model.");
  process.exit(2);
}
const baseUrl = env.NOELIA_COLIBRI_BASE_URL?.trim() || "http://127.0.0.1:8000";
let url;
try {
  url = new URL(baseUrl);
} catch {
  console.error("BLOCKED: invalid endpoint URL.");
  process.exit(2);
}
const loopback = url.hostname === "localhost" || url.hostname === "::1" || url.hostname === "[::1]" ||
  (isIP(url.hostname) === 4 && url.hostname.split(".")[0] === "127");
if (!loopback || url.protocol !== "http:" || url.username || url.password || url.search || url.hash) {
  console.error("BLOCKED: benchmark permits only credential-free HTTP loopback endpoints.");
  process.exit(2);
}
const runs = Number(env.COLIBRI_BENCHMARK_RUNS ?? "5");
const maxTokens = Number(env.COLIBRI_BENCHMARK_MAX_TOKENS ?? "64");
if (!Number.isInteger(runs) || runs < 1 || runs > 30 || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 256) {
  console.error("BLOCKED: runs must be 1..30 and max tokens 1..256.");
  process.exit(2);
}
const endpoint = `${url.origin}/v1/chat/completions`;
const latenciesMs = [];
const successfulLatenciesMs = [];
const completionTokens = [];
const failures = [];
const prompt = "Synthetic benchmark only. Reply with a brief greeting and the number 7.";
const startedAt = new Date().toISOString();
for (let run = 0; run < runs; run += 1) {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
        max_tokens: maxTokens,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      // Never persist/print upstream bodies; they may contain sensitive details.
      failures.push(`HTTP_${response.status}`);
      await response.body?.cancel();
      latenciesMs.push(performance.now() - started);
      continue;
    }
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > 1_048_576) {
      failures.push("RESPONSE_TOO_LARGE");
      latenciesMs.push(performance.now() - started);
      continue;
    }
    let payload;
    try { payload = JSON.parse(text); } catch { failures.push("MALFORMED_JSON"); latenciesMs.push(performance.now() - started); continue; }
    if (payload?.model !== undefined && payload.model !== model) {
      failures.push("MODEL_MISMATCH");
      latenciesMs.push(performance.now() - started);
      continue;
    }
    if (typeof payload?.choices?.[0]?.message?.content !== "string") {
      failures.push("MALFORMED_CHOICE");
      latenciesMs.push(performance.now() - started);
      continue;
    }
    const tokens = payload?.usage?.completion_tokens;
    completionTokens.push(Number.isInteger(tokens) && tokens >= 0 ? tokens : null);
    const elapsed = performance.now() - started;
    latenciesMs.push(elapsed);
    successfulLatenciesMs.push(elapsed);
  } catch (error) {
    failures.push(error?.name === "AbortError" ? "TIMEOUT" : "UNREACHABLE");
    latenciesMs.push(performance.now() - started);
  } finally {
    clearTimeout(timer);
  }
}
const sorted = [...latenciesMs].sort((a, b) => a - b);
const percentile = (p) => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] * 100) / 100 : null;
const validTokens = completionTokens.filter(Number.isFinite);
const validLatency = successfulLatenciesMs;
const throughput = validTokens.length
  ? Math.round(validTokens.reduce((sum, value) => sum + value, 0) / (validLatency.reduce((sum, value) => sum + value, 0) / 1000) * 100) / 100
  : null;
const report = {
  evidence: "RECORDED",
  scope: "local-loopback-only; sequential; synthetic prompt; non-streaming",
  startedAt,
  completedAt: new Date().toISOString(),
  endpoint: url.origin,
  model,
  requestedRuns: runs,
  successfulRuns: completionTokens.length,
  failures,
  latencyMs: { p50: percentile(0.50), p95: percentile(0.95), max: sorted.length ? Math.round(sorted.at(-1) * 100) / 100 : null },
  runtimeReportedCompletionTokens: validTokens.length ? validTokens : null,
  runtimeReportedTokensPerSecond: throughput,
  unavailable: ["time-to-first-token", "peak/average RAM", "VRAM", "CPU/GPU utilization", "disk/energy", "quality/comparative results"],
  limitations: ["No streaming; latency is full response time.", "Token throughput uses runtime-reported completion token counts.", "Runtime-reported model id must match the configured model when present."],
};
const outputPath = env.COLIBRI_BENCHMARK_OUTPUT;
if (outputPath) {
  // Caller-controlled destination; never writes by default. Avoid output under
  // public/static directories; use an isolated local evidence folder.
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, { flag: "wx", mode: 0o600 });
}
console.log(JSON.stringify(report, null, 2));
if (completionTokens.length !== runs) process.exitCode = 1;
