#!/usr/bin/env tsx
/**
 * A2 — NOELIA agent task effectiveness benchmark.
 *
 * Deterministic: no database, no network, no model, no cluster. Results are
 * labelled SIMULATED and are reproducible byte-for-byte apart from the measured
 * in-process latency.
 *
 *   npm run eval:agent            # human-readable table
 *   npm run eval:agent -- --json  # machine-readable result
 */

import { runBenchmark, renderBenchmark } from "@/lib/noelia/benchmark/task-bench";

const asJson = process.argv.includes("--json");
const report = runBenchmark();

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const line of renderBenchmark(report)) {
    console.log(line);
  }
  console.log("");
  for (const limitation of report.limitations) {
    console.log(`LIMITATION  ${limitation}`);
  }
}
