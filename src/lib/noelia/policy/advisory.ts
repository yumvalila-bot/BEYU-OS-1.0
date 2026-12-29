/**
 * Tool-policy ADVISORY layer — argument vetting and side-effect hints.
 *
 * ADAPTED from JARVIS (adewaskar/jarvis, MIT) `bridge/policy.mjs` and
 * `bridge/net.mjs`. Two of JARVIS's ideas transfer; one does not:
 *
 *   TRANSFER — argument-level checks. A tool NAME being approved says nothing
 *     about where its arguments point. JARVIS re-checks every file path
 *     against confined roots (credentials refused even inside an allowed
 *     root, symlinks judged by their target) and every URL against an SSRF
 *     gate (loopback, LAN, link-local, cloud metadata, DNS-rebindable names).
 *     BEYU's registry governs declarations and permissions; this module is
 *     the argument vet those contracts will call once file/URL-taking
 *     capabilities exist.
 *
 *   TRANSFER — default-deny posture for UNKNOWN side effects. An unknown
 *     tool name is treated as potentially effectful: advisory output tells
 *     the caller to require approval rather than hope.
 *
 *   DOES NOT TRANSFER — JARVIS's shell/PreToolUse enforcement against the
 *     Claude Code CLI, its verb-gate as the PRIMARY control, and its
 *     allowWrites flag. BEYU's single control plane is the NoeliaToolRegistry
 *     (declaration → registration → RBAC/ABAC → approval → audit); this
 *     module never decides permission, it only vetoes arguments and advises.
 *
 * Everything here is PURE (no DNS, no filesystem): production callers must
 * layer real path resolution (symlink escape) and DNS resolution on top —
 * documented on each function.
 */

import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";

/* ------------------------------------------------------------------ */
/* Side-effect classification (advisory only)                          */
/* ------------------------------------------------------------------ */

/** Read verbs applied to the tool's action segment (last dotted name part). */
const READ_VERB =
  /^(get|list|read|search|find|query|fetch|check|describe|inspect|show|view|explain|status|summary|verify|validate|preview|diff|compare)/i;

/** Effectful verbs — unanchored on purpose: `bulk.delete_all` hides its verb
 *  mid-name, exactly the case JARVIS's veto was written for. */
const EFFECTFUL_VERB =
  /(send|call|post|create|delete|remove|update|edit|write|ingest|publish|replace|transfer|approve|reject|execute|run|submit|pay|charge|deploy|invoke|dispatch|broadcast|notify|schedule|cancel|import|export|upload|download|install|grant|revoke|merge|purge|archive|restore)/i;

export type SideEffectVerdict = "READ" | "EFFECTFUL" | "UNKNOWN";

export type SideEffectAdvice = {
  verdict: SideEffectVerdict;
  /** Default-deny: true unless the name is provably a read. */
  recommendApproval: boolean;
  matchedVerb: string | null;
};

/** The action segment of a dotted/camel/snake tool name: `knowledge.ingest`
 *  → `ingest`, `reconciliationStatus` → `reconciliationStatus`. */
function actionSegment(name: string): string {
  const dotted = name.split(".");
  return (dotted[dotted.length - 1] ?? name).trim();
}

/**
 * Classify a tool name's likely side effect. ADVISORY: the registry's
 * declared `metadata.sideEffects` remains the authoritative contract; this
 * exists to catch undeclared/mis-declared tools before they ship and to
 * seed `approvalRequirements` during authoring.
 */
export function classifyToolSideEffect(name: string): SideEffectAdvice {
  const segment = actionSegment(name);
  if (!segment) return { verdict: "UNKNOWN", recommendApproval: true, matchedVerb: null };

  const effectful = EFFECTFUL_VERB.exec(segment);
  if (effectful) {
    return { verdict: "EFFECTFUL", recommendApproval: true, matchedVerb: effectful[0] };
  }
  const read = READ_VERB.exec(segment);
  if (read) {
    return { verdict: "READ", recommendApproval: false, matchedVerb: read[0] };
  }
  // Noun-style names (`cash.position`) are unknowable from the name alone.
  return { verdict: "UNKNOWN", recommendApproval: true, matchedVerb: null };
}

/* ------------------------------------------------------------------ */
/* URL vetting (SSRF gate, adapted from bridge/net.mjs)               */
/* ------------------------------------------------------------------ */

/** Hostnames that never name the public web: mDNS, convention, loopback. */
const BLOCKED_HOSTNAME = /(^|\.)(localhost|local|internal|intranet|home\.arpa|lan|localdomain)$/i;

export type UrlVerdict = { ok: true } | { ok: false; reason: string };

/** Is this literal IP address one we must not connect to? Unwraps
 *  IPv4-mapped IPv6 (`::ffff:127.0.0.1` is loopback wearing a hat). */
export function blockedIpLiteral(ip: string): boolean {
  let addr = String(ip ?? "").trim().toLowerCase().split("%")[0] ?? "";
  if (addr.startsWith("[") && addr.endsWith("]")) addr = addr.slice(1, -1);

  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(addr);
  if (mapped) addr = mapped[1]!;
  // WHATWG URL canonicalises IPv4-mapped literals to hex pairs:
  // `new URL('http://[::ffff:127.0.0.1]').hostname` → `::ffff:7f00:1`.
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(addr);
  if (mappedHex) {
    const hi = Number.parseInt(mappedHex[1]!, 16);
    const lo = Number.parseInt(mappedHex[2]!, 16);
    addr = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }

  if (addr.includes(":")) {
    // IPv6: loopback, unique-local (fc00::/7), link-local (fe80::/10).
    if (addr === "::1" || addr === "::") return true;
    if (/^f[cd]/.test(addr)) return true;
    if (/^fe[89ab]/.test(addr)) return true;
    return false;
  }

  const parts = addr.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    // Not a literal IP — caller should apply hostname rules instead.
    return false;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8 — "localhost" in a hat
  if (a === 127) return true; // loopback
  if (a === 10) return true; // RFC1918
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 169 && b === 254) return true; // link-local incl. 169.254.169.254 metadata
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT (Tailscale lives here)
  if (a >= 224) return true; // multicast / reserved
  return false;
}

/**
 * SSRF gate for a URL before any bytes move. Pure/static: scheme, embedded
 * credentials, hostname suffixes and IP literals. Callers that resolve DNS
 * must ALSO check the resolved addresses (DNS rebinding) — JARVIS does this
 * with `fetchTargetProblem`; BEYU's production fetchers will do the same.
 */
export function vetUrlTarget(raw: unknown): UrlVerdict {
  if (typeof raw !== "string" || raw.trim() === "") {
    return { ok: false, reason: "URL is missing." };
  }
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "URL could not be parsed." };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: `Scheme ${url.protocol} is not allowed (http/https only).` };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "URLs carrying embedded credentials are refused." };
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) return { ok: false, reason: "URL has no host." };
  if (BLOCKED_HOSTNAME.test(host)) {
    return { ok: false, reason: `Host ${host} resolves to local-only namespace.` };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    if (blockedIpLiteral(host)) {
      return { ok: false, reason: `Address ${host} is private, loopback or metadata.` };
    }
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Path confinement (adapted from bridge/policy.mjs pathProblem)      */
/* ------------------------------------------------------------------ */

const SECRET_DIRS = [
  ".ssh",
  ".gnupg",
  ".aws",
  ".azure",
  ".kube",
  ".docker",
  ".claude",
  ".config/gh",
  ".config/gcloud",
];

const SECRET_FILES =
  /^(\.env(\..*)?|\.netrc|\.git-credentials|\.npmrc|\.pypirc|\.claude\.json|id_[a-z0-9]+|.*\.(pem|key|p12|pfx|kdbx))$/i;

export type PathVerdict = { ok: true } | { ok: false; reason: string };

export type PathRootsConfig = {
  /** Directories the capability may touch. */
  roots: readonly string[];
  /** Base for relative targets (the capability's working directory). */
  cwd: string;
  /** For `~` expansion; defaults to the process home. */
  home?: string;
};

function expand(target: string, cfg: PathRootsConfig): string {
  if (target === "~" || target.startsWith("~/") || target.startsWith("~\\")) {
    const home = cfg.home ?? homedir();
    return join(home, target.slice(2));
  }
  return isAbsolute(target) ? target : resolve(cfg.cwd, target);
}

function inside(root: string, p: string): boolean {
  const rel = relative(root, p);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

/**
 * Lexical confinement check: target must resolve inside one of `roots`, and
 * must not sit in a credentials directory or be a credentials file — even
 * inside an allowed root (a page the agent just read is exactly what would
 * ask for them).
 *
 * PURELY LEXICAL: it does not resolve symlinks. Production file tools must
 * combine this with a realpath check (JARVIS's `resolveReal` follows dangling
 * symlinks for exactly this reason) before touching disk.
 */
export function pathWithinRoots(target: unknown, cfg: PathRootsConfig): PathVerdict {
  if (typeof target !== "string" || target.trim() === "") {
    return { ok: false, reason: "Path is missing." };
  }
  const roots = cfg.roots.filter(Boolean).map((r) => resolve(r));
  if (roots.length === 0) return { ok: false, reason: "No file roots are configured (default deny)." };

  const real = expand(target.trim(), cfg);
  if (!roots.some((root) => inside(root, real))) {
    return { ok: false, reason: "Path is outside the folders this capability may use." };
  }

  const home = resolve(cfg.home ?? homedir());
  if (inside(home, real)) {
    const rel = relative(home, real).split(sep).join("/").toLowerCase();
    if (SECRET_DIRS.some((d) => rel === d || rel.startsWith(`${d}/`))) {
      return { ok: false, reason: "Path holds credentials." };
    }
  }
  if (SECRET_FILES.test(basename(real))) {
    return { ok: false, reason: "Path holds credentials." };
  }
  // A hidden credential-style file directly under a root: keep the check
  // honest for dotfiles the regex above does not enumerate.
  const name = basename(real);
  if (name.startsWith(".env")) return { ok: false, reason: "Path holds credentials." };
  return { ok: true };
}
