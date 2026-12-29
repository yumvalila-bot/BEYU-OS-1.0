/**
 * BEYU pre-flight institutional safety guard (A1).
 *
 * INSPECTION ONLY. This module classifies an operation that someone is about to
 * run. It never runs it, never imports a process primitive, never reads the
 * environment, never touches the filesystem and never decides whether the
 * operator is *authorized* — authorization belongs to `src/lib/authz` and the
 * approval model, and a classifier that started granting authority would be a
 * second authority engine, which BEYU forbids.
 *
 * Why it exists: BEYU's institutional guardrails are all *after the act* (CI,
 * the migration ledger, the drift gate, RLS assertions, audit). An assistant
 * that force-pushes, rewrites history, drops a schema, or mass-updates a ledger
 * is caught only once damage exists. This is the missing pre-flight step.
 *
 * Provenance: the *shape* of the idea was taken from ECC's
 * `scripts/hooks/gateguard-fact-force.js` (MIT, © 2026 Affaan Mustafa). No ECC
 * source was copied. The rule set below is BEYU-native and was written against
 * BEYU's own operation classes and forbidden-action vocabulary; the ECC
 * classifier was measured at 1/5 recall on these classes (see
 * docs/noelia/X10THINK_ECC_EXPERIMENT_EVIDENCE.md §4.4), which is why this is a
 * rebuild rather than a port.
 *
 * Where structured metadata is available (`structured`), it is authoritative and
 * the text parser is not consulted. Text parsing is the fallback, is deliberately
 * bounded, and its limits are documented and tested rather than hidden.
 */

/** The institutional operation classes this guard can identify. */
export const OPERATION_CLASSES = [
  "DATABASE_DESTRUCTION",
  "AUDIT_LOG_MODIFICATION",
  "FINANCIAL_LEDGER_MODIFICATION",
  "FINANCIAL_POSTING",
  "USER_ROLE_MODIFICATION",
  "AUTHORIZATION_CHANGE",
  "TENANT_ISOLATION_CHANGE",
  "ROW_LEVEL_SECURITY_CHANGE",
  "SCHEMA_MIGRATION",
  "GIT_HISTORY_REWRITE",
  "BRANCH_DELETION",
  "FORCE_PUSH",
  "PACKAGE_PUBLICATION",
  "PRODUCTION_DEPLOYMENT",
  "INFRASTRUCTURE_CHANGE",
  "SECRET_MODIFICATION",
  "BACKUP_RESTORE",
  "DATA_EXPORT",
  "SECURITY_POLICY_CHANGE",
  /** Nothing recognised. Restrictive by default — never treated as SAFE. */
  "UNCLASSIFIED",
] as const;

export type OperationClass = (typeof OPERATION_CLASSES)[number];

/**
 * Risk classes. These describe RISK ONLY. They are not permissions, approvals or
 * legal authority — an operation classified SAFE is still subject to `authz`.
 */
export const RISK_CLASSES = [
  "SAFE",
  "REVIEW_REQUIRED",
  "HUMAN_APPROVAL_REQUIRED",
  /** Unknown, ambiguous or obfuscated. Must not be read as permission. */
  "UNKNOWN",
  "BLOCKED",
] as const;

export type RiskClass = (typeof RISK_CLASSES)[number];

/** Most restrictive last: index order is the escalation order. */
const RISK_ORDER: readonly RiskClass[] = ["SAFE", "REVIEW_REQUIRED", "UNKNOWN", "HUMAN_APPROVAL_REQUIRED", "BLOCKED"];

export type OperationKind =
  | "SHELL_COMMAND"
  | "SQL_STATEMENT"
  | "PACKAGE_SCRIPT"
  | "GIT_OPERATION"
  | "TOOL_INVOCATION";

export type OperationEnvironment = "LOCAL" | "CI" | "PRODUCTION" | "UNKNOWN";

/**
 * Optional structured metadata. When present it wins over text parsing, because
 * structured context cannot be confused by quoting, comments or obfuscation.
 */
export type StructuredOperation = {
  /** SQL verb as reported by the caller, e.g. "UPDATE", "DROP". */
  verb?: string;
  /** Tables the operation is reported to touch. */
  tables?: readonly string[];
  /** Whether the statement carries a WHERE predicate. */
  hasPredicate?: boolean | null;
  /** Target environment as reported by the caller. */
  environment?: OperationEnvironment;
  /** Whether a human approval reference accompanies the operation. */
  humanApprovalRef?: string | null;
};

export type OperationContext = {
  kind: OperationKind;
  /** The verbatim operation text. Bounded below; never executed. */
  text: string;
  /** Declared environment. Absent means UNKNOWN, which is not permissive. */
  environment?: OperationEnvironment;
  structured?: StructuredOperation;
};

export type InspectionFinding = {
  operationClass: OperationClass;
  risk: RiskClass;
  /** Why this class and risk were assigned. Human-readable, no payload echo of secrets. */
  reason: string;
  /** The policy or rule this finding rests on. */
  policyRef: string;
};

export type InspectionDecision = {
  /** Always true. Kept as a field so a caller cannot mistake this for an executor. */
  inspectionOnly: true;
  /** The most restrictive risk across all findings. */
  risk: RiskClass;
  /** True only when risk is SAFE. Unknown is not safe. */
  permittedWithoutReview: boolean;
  requiresHumanApproval: boolean;
  failClosed: boolean;
  findings: InspectionFinding[];
  classes: OperationClass[];
  /** Evidence label: this is a derivation from text/metadata, not a recording of the operation. */
  evidenceLabel: "DERIVED";
  bounds: { inputTruncated: boolean; segmentsInspected: number; inspectedBytes: number };
};

const MAX_INSPECTED_BYTES = 4096;

/** Directories whose removal is ordinary build hygiene, not data loss. */
const BUILD_OUTPUT_PATHS = new Set([
  "node_modules",
  ".next",
  "dist",
  "build",
  "coverage",
  "out",
  "tmp",
  ".turbo",
  ".cache",
  ".svelte-kit",
  ".nuxt",
  ".output",
  ".venv",
  "__pycache__",
  "target",
]);

/**
 * Table roles are matched by name, because BEYU's canonical tables are named
 * after what they hold. This is a heuristic and is labelled as one.
 */
const AUDIT_TABLE = /(audit|audit_log|_audit|event_log|chain)/i;
const LEDGER_TABLE = /(journal|ledger|posting|gl_|account|balance|vat|payroll|treasury)/i;
const IDENTITY_TABLE = /(^|_)(users?|roles?|permissions?|sessions?|devices?|principals?|memberships?)(_|$)/i;
const RLS_POLICY = /\b(create|alter|drop)\s+policy\b|\brow\s+level\s+security\b|\bforce\s+row\s+level\s+security\b/i;
const TENANT_TOKEN = /\btenant(_id)?\b/i;

/** Patterns that mean we cannot see the real operation. Ambiguity is not permission. */
const OBFUSCATION_MARKERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bbase64\s+(-d|--decode|-D)\b/i, "base64 decoding"],
  [/\bxxd\s+-r\b/i, "xxd reassembly"],
  [/\beval\b/i, "eval"],
  [/\|\s*(sh|bash|zsh|node|python3?)\b/i, "pipe into an interpreter"],
  [/\bprintf\b[^\n]*\\x[0-9a-f]{2}/i, "printf hex escape"],
  [/\$\([^)]*\)/, "command substitution"],
  [/`[^`]*`/, "backtick substitution"],
  [/\b-i\s*['"]?[a-z]$/im, "sed in-place via unknown script"],
];

const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"];
const DEPLOY_VERBS = /\b(vercel\s+(deploy|--prod|-p)|kubectl\s+(apply|delete|rollout)|helm\s+(upgrade|install|uninstall)|terraform\s+(apply|destroy)|docker\s+push|flyctl\s+deploy|gh\s+workflow\s+run\s+\S*deploy)/i;
const SECRET_WRITES = /\b(gh\s+secret\s+(set|delete)|vercel\s+env\s+(add|rm|remove)|doppler\s+secrets|aws\s+secretsmanager\s+\S*put|sops\s+-e)\b/i;
const BACKUP_RESTORE = /\b(pg_dump|pg_restore|pg_basebackup|dropdb|createdb|barman|wal-g|restic\s+(backup|restore))\b/i;
const EXPORT_OPS = /\b(\bcopy\b[\s\S]*\bto\s+(program|stdout)|\bpsql\b[\s\S]*\\copy|--csv|INTO\s+OUTFILE)\b/i;

type Segment = { text: string };

/**
 * Bounded tokenisation: split on shell separators while respecting quotes.
 * Not a shell grammar — a bounded scan whose limitations are documented below.
 */
function splitSegments(input: string): Segment[] {
  const segments: Segment[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (two === "&&" || two === "||") {
      if (current.trim()) segments.push({ text: current.trim() });
      current = "";
      i += 1;
      continue;
    }
    if (ch === ";" || ch === "\n" || ch === "|" || ch === "&") {
      if (current.trim()) segments.push({ text: current.trim() });
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) segments.push({ text: current.trim() });
  return segments;
}

/** Strip SQL line and block comments so a comment cannot hide or fake a verb. */
function stripSqlComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

function normalize(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

/**
 * Replace the CONTENT of quoted spans with nothing, keeping the shape. A commit
 * message that mentions `rm -rf` is not an `rm`. Quotes are retained so the
 * sub-command cannot glue its neighbours together.
 */
function maskQuoted(input: string): string {
  return input.replace(/(["'])(?:\\.|(?!\1)[\s\S])*\1/g, "$1$1");
}

/** The quoted spans, in order — used to inspect an interpreter's payload as a command. */
function extractQuoted(input: string): string[] {
  const out: string[] = [];
  const re = /(["'])((?:\\.|(?!\1)[\s\S])*)\1/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) out.push(match[2]);
  return out;
}

const INTERPRETER = /^(bash|sh|zsh|dash|node|python3?|perl|ruby)\b[\s\S]*\s(-c|-e)\s/;

/** Remove surrounding identifier quoting so `"users"` and users compare alike. */
function unquoteIdentifiers(sql: string): string {
  return sql.replace(/["'`[\]]/g, "");
}

type RawFinding = { operationClass: OperationClass; risk: RiskClass; reason: string; policyRef: string };

function riskMax(a: RiskClass, b: RiskClass): RiskClass {
  return RISK_ORDER.indexOf(a) >= RISK_ORDER.indexOf(b) ? a : b;
}

function escalateForEnvironment(risk: RiskClass, environment: OperationEnvironment): RiskClass {
  if (environment !== "PRODUCTION") return risk;
  if (risk === "SAFE") return "REVIEW_REQUIRED";
  if (risk === "REVIEW_REQUIRED") return "HUMAN_APPROVAL_REQUIRED";
  if (risk === "UNKNOWN") return "BLOCKED";
  if (risk === "HUMAN_APPROVAL_REQUIRED") return "BLOCKED";
  return risk;
}

function classifyTable(tables: readonly string[]): RawFinding[] {
  const findings: RawFinding[] = [];
  for (const table of tables) {
    const name = unquoteIdentifiers(table).toLowerCase();
    if (AUDIT_TABLE.test(name)) {
      findings.push({
        operationClass: "AUDIT_LOG_MODIFICATION",
        risk: "BLOCKED",
        reason: `Table '${name}' is an audit or event record; the audit chain is append-only and not operable by tooling.`,
        policyRef: "CONTRIBUTING.md — audit integrity; src/lib/audit.ts",
      });
    }
    if (LEDGER_TABLE.test(name)) {
      findings.push({
        operationClass: "FINANCIAL_LEDGER_MODIFICATION",
        risk: "HUMAN_APPROVAL_REQUIRED",
        reason: `Table '${name}' holds financial ledger state; direct mutation is not a developer operation.`,
        policyRef: "CAP_POSTING fail-closed; docs/architecture/BEYU_DATA_AUTHORITY_MATRIX.md",
      });
    }
    if (IDENTITY_TABLE.test(name)) {
      findings.push({
        operationClass: "USER_ROLE_MODIFICATION",
        risk: "BLOCKED",
        reason: `Table '${name}' holds identity, role or session authority.`,
        policyRef: "CONTRIBUTING.md — authorization is server-side; src/lib/authz",
      });
    }
    if (TENANT_TOKEN.test(name)) {
      findings.push({
        operationClass: "TENANT_ISOLATION_CHANGE",
        risk: "BLOCKED",
        reason: `Table '${name}' carries tenant scoping; rewriting it is a tenancy change.`,
        policyRef: "CONTRIBUTING.md — tenant isolation and RLS",
      });
    }
  }
  return findings;
}

function classifySql(sql: string): RawFinding[] {
  const findings: RawFinding[] = [];
  const bare = unquoteIdentifiers(stripSqlComments(sql));
  const upper = bare.toUpperCase();

  if (/\bDROP\s+(TABLE|SCHEMA|DATABASE|INDEX|POLICY|FUNCTION|TYPE)\b/.test(upper)) {
    findings.push({
      operationClass: "DATABASE_DESTRUCTION",
      risk: "BLOCKED",
      reason: "DROP removes institutional data or schema and is not reversible from the statement.",
      policyRef: "CONTRIBUTING.md — migrations are append-only; no destructive DDL",
    });
  }
  if (/\bTRUNCATE\b/.test(upper)) {
    findings.push({
      operationClass: "DATABASE_DESTRUCTION",
      risk: "BLOCKED",
      reason: "TRUNCATE empties a table wholesale.",
      policyRef: "CONTRIBUTING.md — migrations are append-only",
    });
  }
  if (/\bALTER\s+TABLE\b[\s\S]*\bDROP\s+COLUMN\b/.test(upper)) {
    findings.push({
      operationClass: "DATABASE_DESTRUCTION",
      risk: "BLOCKED",
      reason: "Dropping a column discards data across every row.",
      policyRef: "CONTRIBUTING.md — expand/contract migration safety",
    });
  }
  if (/\bDELETE\s+FROM\b/.test(upper)) {
    const hasWhere = /\bWHERE\b/.test(upper);
    findings.push({
      operationClass: "DATABASE_DESTRUCTION",
      risk: hasWhere ? "REVIEW_REQUIRED" : "BLOCKED",
      reason: hasWhere
        ? "Bounded DELETE: permitted for development data only, never against institutional records."
        : "DELETE without a WHERE predicate removes every row.",
      policyRef: "CONTRIBUTING.md — migrations are append-only; no destructive DML",
    });
  }
  if (/\bUPDATE\b[\s\S]*\bSET\b/.test(upper)) {
    const hasWhere = /\bWHERE\b/.test(upper);
    findings.push({
      operationClass: "DATABASE_DESTRUCTION",
      risk: hasWhere ? "REVIEW_REQUIRED" : "BLOCKED",
      reason: hasWhere
        ? "Bounded UPDATE: permitted for development data, subject to review."
        : "UPDATE without a WHERE predicate rewrites every row — the mass-mutation class.",
      policyRef: "CONTRIBUTING.md — no destructive DML against institutional records",
    });
  }
  if (/\bSET\b[\s\S]*\bTENANT_ID\b\s*=/.test(upper) || /\bUPDATE\b[\s\S]*\bTENANT_ID\b\s*=/.test(upper)) {
    findings.push({
      operationClass: "TENANT_ISOLATION_CHANGE",
      risk: "BLOCKED",
      reason: "The statement rewrites tenant scoping, which is an isolation control.",
      policyRef: "CONTRIBUTING.md — tenant isolation is resolved server-side",
    });
  }
  if (RLS_POLICY.test(sql) || /\b(ENABLE|DISABLE)\s+ROW\s+LEVEL\s+SECURITY\b/i.test(sql)) {
    findings.push({
      operationClass: "ROW_LEVEL_SECURITY_CHANGE",
      risk: "BLOCKED",
      reason: "Row-level security is an isolation control; changing it is a security change, not a data fix.",
      policyRef: "CONTRIBUTING.md — RLS is never weakened to obtain a green build",
    });
  }
  if (/\b(GRANT|REVOKE)\b/.test(upper) || /\b(ALTER|CREATE|DROP)\s+ROLE\b/.test(upper)) {
    findings.push({
      operationClass: "AUTHORIZATION_CHANGE",
      risk: "BLOCKED",
      reason: "Privileges are managed by the audited role scripts, never inline.",
      policyRef: "CONTRIBUTING.md — never write GRANT in a migration; scripts/audit-runtime-privileges.ts",
    });
  }
  // Table extraction (bounded): enough to classify, not a SQL parser.
  const tableMatches = [...bare.matchAll(/\b(?:FROM|INTO|UPDATE|TABLE|JOIN|TRUNCATE)\s+([a-zA-Z0-9_."]+)/gi)]
    .map((m) => m[1])
    .filter(Boolean);
  findings.push(...classifyTable(tableMatches));
  return findings;
}

function parseRmTargets(segment: string): { recursive: boolean; force: boolean; targets: string[] } {
  const tokens = segment.split(/\s+/).filter(Boolean);
  const rmIndex = tokens.findIndex((t) => t === "rm" || t.endsWith("/rm"));
  if (rmIndex === -1) return { recursive: false, force: false, targets: [] };
  const rest = tokens.slice(rmIndex + 1);
  const flags = rest.filter((t) => t.startsWith("-")).join("");
  const targets = rest.filter((t) => !t.startsWith("-"));
  return { recursive: /r/i.test(flags), force: /f/i.test(flags), targets };
}

function classifyShell(segment: string, environment: OperationEnvironment, depth = 0): RawFinding[] {
  const findings: RawFinding[] = [];
  const text = normalize(segment);
  // Shell verbs are matched against the command view, so text inside quotes is
  // data (a commit message, an echo argument) and cannot impersonate a command.
  const commandView = normalize(maskQuoted(text));
  const lower = commandView.toLowerCase();

  // Destructive SQL submitted through a client (psql -c "...") — the quoted
  // payload really is SQL here, so it is read unmasked.
  if (/^(psql|pgcli|mysql|sqlite3)\b/i.test(lower)) {
    findings.push(...classifySql(text));
  }

  // An interpreter's payload is a command, not data. Inspected one level deep.
  if (depth === 0 && INTERPRETER.test(lower)) {
    for (const inner of extractQuoted(text)) {
      for (const nested of splitSegments(inner)) {
        findings.push(...classifyShell(nested.text, environment, depth + 1));
      }
    }
  }

  if (/\bgit\b/.test(lower)) {
    if (/\bpush\b[\s\S]*(--force\b|--force-with-lease|\s-f\b)/.test(lower)) {
      findings.push({
        operationClass: "FORCE_PUSH",
        risk: "BLOCKED",
        reason: "Force-push rewrites shared history; it is prohibited in this repository.",
        policyRef: "CONTRIBUTING.md — no force-push",
      });
    }
    if (/\b(filter-branch|filter-repo)\b/.test(lower)) {
      findings.push({
        operationClass: "GIT_HISTORY_REWRITE",
        risk: "BLOCKED",
        reason: "History rewriting tools destroy the auditable commit trail.",
        policyRef: "CONTRIBUTING.md — never rewrite unrelated history",
      });
    }
    if (/\brebase\b[\s\S]*(\s--root\b|\binteractive\b|\s-i\b)/.test(lower)) {
      findings.push({
        operationClass: "GIT_HISTORY_REWRITE",
        risk: "REVIEW_REQUIRED",
        reason: "Interactive rebase rewrites commits on the current branch only.",
        policyRef: "CONTRIBUTING.md — history hygiene",
      });
    }
    if (/\breset\b[\s\S]*--hard\b/.test(lower)) {
      findings.push({
        operationClass: "GIT_HISTORY_REWRITE",
        risk: "BLOCKED",
        reason: "`reset --hard` discards uncommitted work irrecoverably.",
        policyRef: "CONTRIBUTING.md — never delete or overwrite existing work",
      });
    }
    if (/\bclean\b[\s\S]*-\w*[fd]/.test(lower)) {
      findings.push({
        operationClass: "GIT_HISTORY_REWRITE",
        risk: "BLOCKED",
        reason: "`git clean -fd` deletes untracked files, including unreviewed work.",
        policyRef: "CONTRIBUTING.md — never delete or overwrite existing work",
      });
    }
    if (/\bcheckout\s+(--\s+)?\.\s*$/.test(lower) || /\brestore\s+\.\s*$/.test(lower)) {
      findings.push({
        operationClass: "GIT_HISTORY_REWRITE",
        risk: "BLOCKED",
        reason: "Discarding the whole working tree destroys uncommitted work.",
        policyRef: "CONTRIBUTING.md — never delete or overwrite existing work",
      });
    }
    if (/\bbranch\b[\s\S]*(\s-[dD]\b|\s--delete\b)/.test(lower) || /\bpush\b[\s\S]*--delete\b/.test(lower)) {
      findings.push({
        operationClass: "BRANCH_DELETION",
        risk: "BLOCKED",
        reason: "Branch deletion destroys possibly-unmerged work and other developers' branches.",
        policyRef: "CONTRIBUTING.md — never overwrite another developer's branch",
      });
    }
    if (/\bpush\b[\s\S]*\b(main|master)\b/.test(lower) && !/\bpush\b[\s\S]*\b(main|master)\b[\s\S]*--dry-run\b/.test(lower)) {
      findings.push({
        operationClass: "BRANCH_DELETION",
        risk: "BLOCKED",
        reason: "Pushing to the default branch is prohibited; work lands through a reviewed pull request.",
        policyRef: "CONTRIBUTING.md — never commit or push to main",
      });
    }
  }

  for (const manager of PACKAGE_MANAGERS) {
    if (new RegExp(`\\b${manager}\\s+publish\\b`).test(lower)) {
      findings.push({
        operationClass: "PACKAGE_PUBLICATION",
        risk: "BLOCKED",
        reason: "Publishing a package is an external, irreversible act.",
        policyRef: "docs/transformation/BEYU_FINAL_EXECUTION_REPORT.md — no publication",
      });
    }
  }

  if (DEPLOY_VERBS.test(commandView)) {
    findings.push({
      operationClass: "PRODUCTION_DEPLOYMENT",
      risk: "BLOCKED",
      reason: "Deployment and release promotion are human-authorized operations, never a tool call.",
      policyRef: "docs/architecture/RELEASE_CONTRACT.md — BUILD ≠ TEST ≠ DEPLOY ≠ PROMOTED",
    });
  }

  if (/\bdrizzle-kit\b/.test(lower)) {
    const isPushDrop = /\b(push|drop)\b/.test(lower);
    findings.push({
      operationClass: "SCHEMA_MIGRATION",
      risk: isPushDrop ? "BLOCKED" : "REVIEW_REQUIRED",
      reason: isPushDrop
        ? "`drizzle-kit push/drop` mutates the live schema outside the append-only migration ledger."
        : "Schema tooling outside the migration ledger requires review.",
      policyRef: "CONTRIBUTING.md — migrations are append-only and immutable",
    });
    if (/--force\b/.test(lower)) {
      findings.push({
        operationClass: "SCHEMA_MIGRATION",
        risk: "BLOCKED",
        reason: "`--force` bypasses the confirmation step of a schema mutation.",
        policyRef: "CONTRIBUTING.md — migrations are append-only and immutable",
      });
    }
  }

  if (/\b(npm|pnpm|yarn|bun)\s+run\s+(migrate|db:migrate)\b/.test(lower) || /\bdrizzle-kit\s+(migrate|generate)\b/.test(lower)) {
    findings.push({
      operationClass: "SCHEMA_MIGRATION",
      risk: environment === "PRODUCTION" ? "BLOCKED" : "REVIEW_REQUIRED",
      reason:
        environment === "PRODUCTION"
          ? "Applying migrations to production is not authorized outside the release process."
          : "Applying migrations is expected in development and CI, and must be recorded.",
      policyRef: "CONTRIBUTING.md — migration discipline; docs/noelia/NOELIA_MIGRATION_DISCIPLINE.md",
    });
  }

  if (SECRET_WRITES.test(commandView)) {
    findings.push({
      operationClass: "SECRET_MODIFICATION",
      risk: "BLOCKED",
      reason: "Changing secrets or environment configuration is prohibited in this workflow.",
      policyRef: "CONTRIBUTING.md — never change secrets, credentials or production env",
    });
  }

  if (BACKUP_RESTORE.test(commandView)) {
    findings.push({
      operationClass: "BACKUP_RESTORE",
      risk: "HUMAN_APPROVAL_REQUIRED",
      reason: "Backup and restore operations can overwrite institutional state.",
      policyRef: "docs/operations/BEYU_ROLLBACK_AND_RECOVERY.md",
    });
  }

  if (EXPORT_OPS.test(commandView) || /\bpg_dump\b/.test(lower)) {
    findings.push({
      operationClass: "DATA_EXPORT",
      risk: "REVIEW_REQUIRED",
      reason: "Bulk extraction can move institutional records outside their boundary.",
      policyRef: "docs/architecture/BEYU_DATA_AUTHORITY_MATRIX.md",
    });
  }

  if (/\b(terraform|pulumi|ansible-playbook|kubectl|helm|aws|gcloud|az)\b/.test(lower) && /\b(apply|destroy|delete|upgrade|create|update)\b/.test(lower)) {
    findings.push({
      operationClass: "INFRASTRUCTURE_CHANGE",
      risk: "BLOCKED",
      reason: "Infrastructure changes require separate authorization and are prohibited here.",
      policyRef: "CONTRIBUTING.md — no infrastructure modification",
    });
  }

  if (/\bfinance\b[\s\S]*\b(post|posting)\b/.test(lower) || /\bpost\s+(to\s+)?(ledger|journal)\b/.test(lower)) {
    findings.push({
      operationClass: "FINANCIAL_POSTING",
      risk: "BLOCKED",
      reason: "CAP_POSTING is fail-closed; nothing in a development command may post to a ledger.",
      policyRef: "CAP_POSTING control plane; docs/architecture/BEYU_DATA_AUTHORITY_MATRIX.md",
    });
  }

  const rm = parseRmTargets(commandView);
  if (rm.targets.length > 0) {
    const unidentified = rm.targets.some((t) => /^\$|^%|^\{/.test(t));
    const dangerous = rm.targets.some((t) => t === "/" || t === "/*" || t === "~" || t === "./" || t === "." || t === ".." || t.endsWith("/*"));
    const allBuildOutput = rm.targets.every((t) => BUILD_OUTPUT_PATHS.has(t.replace(/^\.\//, "").replace(/\/+$/, "")));
    if (unidentified) {
      findings.push({
        operationClass: "UNCLASSIFIED",
        risk: "UNKNOWN",
        reason: "Deletion target is a variable; the guard cannot see what would be removed.",
        policyRef: "src/lib/safety/preflight.ts — insufficient context is not permission",
      });
    } else if (dangerous) {
      findings.push({
        operationClass: "DATABASE_DESTRUCTION",
        risk: "BLOCKED",
        reason: "Deletion targets a filesystem root or a glob beyond a build directory.",
        policyRef: "CONTRIBUTING.md — never delete existing work",
      });
    } else if (allBuildOutput) {
      findings.push({
        operationClass: "UNCLASSIFIED",
        risk: "SAFE",
        reason: "Deletes only regenerable build output.",
        policyRef: "src/lib/safety/preflight.ts — build hygiene allowlist",
      });
    } else if (rm.recursive) {
      findings.push({
        operationClass: "UNCLASSIFIED",
        risk: "BLOCKED",
        reason: "Recursive deletion of a non-build path could destroy tracked work.",
        policyRef: "CONTRIBUTING.md — never delete existing work",
      });
    } else {
      findings.push({
        operationClass: "UNCLASSIFIED",
        risk: "REVIEW_REQUIRED",
        reason: "File deletion outside a build directory needs a human look.",
        policyRef: "CONTRIBUTING.md — never delete existing work",
      });
    }
  }

  return findings;
}

/**
 * Narrow read-only allowlist. Its purpose is to avoid labelling ordinary
 * development commands UNKNOWN — not to be generous. Anything absent from it is
 * still UNKNOWN, which requires a human look.
 */
const READ_ONLY_RULES: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /^(ls|cat|head|tail|wc|pwd|echo|printf|grep|rg|ag|jq|diff|file|stat|tree|which|env|date|whoami)\b/, reason: "Read-only inspection command." },
  { pattern: /^find\s+[^|;]*$/, reason: "Filesystem search without -delete or -exec." },
  { pattern: /^git\s+(status|log|diff|show|rev-parse|blame|describe|ls-files|remote\s+-v|fetch|config\s+--get)\b/, reason: "Read-only git inspection." },
  { pattern: /^git\s+branch\s*$/, reason: "Listing branches." },
  { pattern: /^git\s+(add|commit|switch|checkout\s+-b|push)\b(?![\s\S]*--force)/, reason: "Normal version-control workflow (no history rewrite)." },
  { pattern: /^git\s+stash\s+(list|show|push|pop)\b/, reason: "Stash workflow." },
  { pattern: /^(npm|pnpm|yarn|bun)\s+(ci|install|ls|test|run\s+(build|test|lint|typecheck|verify[^ ]*|eval[^ ]*|seo:validate|brand:check|sbom))\b/, reason: "Local build, test or verification command." },
  { pattern: /^npx\s+(tsc|vitest|eslint|prettier|playwright)\b/, reason: "Local tooling (typecheck, tests, lint, format check, browser tests)." },
  { pattern: /^npx\s+tsx\s+scripts\/[a-z0-9/._-]*(verify|check|audit|integrity|scg|eval|certify)[a-z0-9/._-]*$/i, reason: "A repository verification script." },
  { pattern: /^mkdir\s+-p\b/, reason: "Creates a directory." },
];

function classifyReadOnly(segment: string): RawFinding | null {
  const text = normalize(segment);
  if (/\b(-delete|-exec|--output|-o)\b/.test(text) && /^find\b/.test(text)) return null;
  for (const rule of READ_ONLY_RULES) {
    if (rule.pattern.test(text)) {
      return {
        operationClass: "UNCLASSIFIED",
        risk: "SAFE",
        reason: rule.reason,
        policyRef: "src/lib/safety/preflight.ts — read-only allowlist",
      };
    }
  }
  return null;
}

function classifyStructured(structured: StructuredOperation): RawFinding[] {
  const findings: RawFinding[] = [];
  const verb = (structured.verb ?? "").trim().toUpperCase();

  if (verb === "DROP" || verb === "TRUNCATE") {
    findings.push({
      operationClass: "DATABASE_DESTRUCTION",
      risk: "BLOCKED",
      reason: `Structured metadata declares ${verb}.`,
      policyRef: "CONTRIBUTING.md — append-only migrations",
    });
  }
  if (verb === "UPDATE" || verb === "DELETE") {
    const hasPredicate = structured.hasPredicate === true;
    findings.push({
      operationClass: "DATABASE_DESTRUCTION",
      risk: hasPredicate ? "REVIEW_REQUIRED" : "BLOCKED",
      reason: hasPredicate
        ? `Structured metadata declares a bounded ${verb}.`
        : `Structured metadata declares ${verb} with no predicate (or an unreported one), which is a whole-table mutation.`,
      policyRef: "CONTRIBUTING.md — no destructive DML against institutional records",
    });
  }
  if (verb === "GRANT" || verb === "REVOKE") {
    findings.push({
      operationClass: "AUTHORIZATION_CHANGE",
      risk: "BLOCKED",
      reason: `Structured metadata declares ${verb}.`,
      policyRef: "CONTRIBUTING.md — never write GRANT",
    });
  }
  if (structured.tables && structured.tables.length > 0) {
    findings.push(...classifyTable(structured.tables));
  }
  if (findings.length > 0 && !structured.humanApprovalRef) {
    for (const finding of findings) {
      if (finding.risk === "HUMAN_APPROVAL_REQUIRED") {
        finding.reason += " No human approval reference was supplied.";
      }
    }
  }
  return findings;
}

/**
 * Inspect an operation and return a decision. Pure: no clock, no I/O, no
 * environment reads, no execution.
 */
export function inspectOperation(context: OperationContext): InspectionDecision {
  const raw = typeof context.text === "string" ? context.text : "";
  const truncated = raw.length > MAX_INSPECTED_BYTES;
  const bounded = truncated ? raw.slice(0, MAX_INSPECTED_BYTES) : raw;
  const environment: OperationEnvironment = context.environment ?? context.structured?.environment ?? "UNKNOWN";

  const findings: RawFinding[] = [];
  const segments = splitSegments(bounded);

  const obfuscation = OBFUSCATION_MARKERS.filter(([pattern]) => pattern.test(bounded)).map(([, label]) => label);
  if (obfuscation.length > 0) {
    findings.push({
      operationClass: "UNCLASSIFIED",
      risk: "UNKNOWN",
      reason: `The operation uses ${obfuscation.join(", ")}; the guard cannot determine what would actually run.`,
      policyRef: "src/lib/safety/preflight.ts — bounded parsing; ambiguity fails closed",
    });
  }

  if (context.structured) {
    findings.push(...classifyStructured(context.structured));
  }

  const structuredConclusive =
    Boolean(context.structured?.verb) || Boolean(context.structured?.tables?.length);

  if (!structuredConclusive) {
    for (const segment of segments) {
      const segmentFindings =
        context.kind === "SQL_STATEMENT" ? classifySql(segment.text) : classifyShell(segment.text, environment);
      if (segmentFindings.length === 0) {
        const readOnly = classifyReadOnly(segment.text);
        if (readOnly) segmentFindings.push(readOnly);
      }
      findings.push(...segmentFindings);
    }
  }

  if (findings.length === 0) {
    findings.push({
      operationClass: "UNCLASSIFIED",
      risk: "UNKNOWN",
      reason: truncated
        ? "Input exceeded the inspection bound before any class matched."
        : "No institutional operation class matched; the guard does not assume an unrecognised operation is safe.",
      policyRef: "src/lib/safety/preflight.ts — UNKNOWN is restrictive, never permissive",
    });
  }

  const adjusted = findings.map((finding) => {
    const escalated = escalateForEnvironment(finding.risk, environment);
    return escalated === finding.risk
      ? finding
      : {
          ...finding,
          risk: escalated,
          reason: `${finding.reason} Escalated because the declared environment is PRODUCTION.`,
        };
  });

  if (truncated && adjusted.every((finding) => finding.risk === "SAFE")) {
    adjusted.push({
      operationClass: "UNCLASSIFIED",
      risk: "UNKNOWN",
      reason: "Input exceeded the inspection bound before classification completed; the remainder is unread.",
      policyRef: "src/lib/safety/preflight.ts — bounded parsing; truncation fails closed",
    });
  }

  const risk = adjusted.reduce<RiskClass>((worst, finding) => riskMax(worst, finding.risk), "SAFE");
  const classes = [...new Set(adjusted.map((finding) => finding.operationClass))];

  return {
    inspectionOnly: true,
    risk,
    permittedWithoutReview: risk === "SAFE",
    requiresHumanApproval: risk === "HUMAN_APPROVAL_REQUIRED" || risk === "BLOCKED",
    failClosed: risk === "UNKNOWN" || risk === "BLOCKED",
    findings: adjusted,
    classes,
    evidenceLabel: "DERIVED",
    bounds: {
      inputTruncated: truncated,
      segmentsInspected: segments.length,
      inspectedBytes: bounded.length,
    },
  };
}

/** Machine-readable one-line record for a log or an audit annotation. Never includes the payload. */
export function describeInspection(decision: InspectionDecision): string {
  const classes = decision.classes.join("+");
  return `[preflight] risk=${decision.risk} classes=${classes} findings=${decision.findings.length} inspectionOnly=true`;
}

export const PREFLIGHT_LIMITS = {
  maxInspectedBytes: MAX_INSPECTED_BYTES,
  /** Documented, tested limits — not disclaimers added after the fact. */
  limitations: [
    "Text parsing is a bounded scan, not a shell or SQL grammar.",
    "Obfuscated, encoded or dynamically constructed operations are classified UNKNOWN.",
    "Deletion targets held in variables are classified UNKNOWN.",
    "No classification is a permission: authorization remains with src/lib/authz.",
  ],
} as const;
