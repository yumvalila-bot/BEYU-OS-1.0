import { describe, expect, it } from "vitest";
import {
  blockedIpLiteral,
  classifyToolSideEffect,
  pathWithinRoots,
  vetUrlTarget,
} from "@/lib/noelia/policy/advisory";

describe("classifyToolSideEffect — advisory side-effect hints", () => {
  it("recognises read-style action segments", () => {
    expect(classifyToolSideEffect("finance.cash.position").verdict).toBe("UNKNOWN"); // noun-style
    expect(classifyToolSideEffect("risk.register.query")).toMatchObject({
      verdict: "READ",
      recommendApproval: false,
    });
    expect(classifyToolSideEffect("memory.read")).toMatchObject({
      verdict: "READ",
      recommendApproval: false,
    });
    expect(classifyToolSideEffect("get_status")).toMatchObject({ verdict: "READ" });
  });

  it("flags effectful verbs anywhere in the action segment (default-deny)", () => {
    expect(classifyToolSideEffect("knowledge.ingest")).toMatchObject({
      verdict: "EFFECTFUL",
      recommendApproval: true,
    });
    expect(classifyToolSideEffect("email.send")).toMatchObject({ verdict: "EFFECTFUL" });
    expect(classifyToolSideEffect("bulk.delete_all")).toMatchObject({ verdict: "EFFECTFUL" });
    expect(classifyToolSideEffect("memory.write")).toMatchObject({ verdict: "EFFECTFUL" });
    expect(classifyToolSideEffect("payments.transfer")).toMatchObject({ verdict: "EFFECTFUL" });
  });

  it("treats unknown names as requiring approval (never silently read)", () => {
    const advice = classifyToolSideEffect("analytics.run"); // 'run' is effectful
    expect(advice.recommendApproval).toBe(true);
    expect(classifyToolSideEffect("weird.thing")).toEqual({
      verdict: "UNKNOWN",
      recommendApproval: true,
      matchedVerb: null,
    });
  });
});

describe("vetUrlTarget — SSRF gate (adapted from JARVIS bridge/net.mjs)", () => {
  it("allows ordinary public http(s) URLs", () => {
    expect(vetUrlTarget("https://api.example.com/v1")).toEqual({ ok: true });
    expect(vetUrlTarget("http://8.8.8.8/lookup")).toEqual({ ok: true });
  });

  it("refuses non-http schemes", () => {
    expect(vetUrlTarget("file:///etc/passwd")).toMatchObject({ ok: false });
    expect(vetUrlTarget("ftp://example.com")).toMatchObject({ ok: false });
    expect(vetUrlTarget("gopher://x")).toMatchObject({ ok: false });
  });

  it("refuses missing or unparseable URLs", () => {
    expect(vetUrlTarget("")).toMatchObject({ ok: false });
    expect(vetUrlTarget(undefined)).toMatchObject({ ok: false });
    expect(vetUrlTarget("not a url")).toMatchObject({ ok: false });
  });

  it("refuses embedded credentials", () => {
    expect(vetUrlTarget("https://user:pass@example.com")).toMatchObject({ ok: false });
  });

  it("refuses loopback, private, link-local and metadata addresses", () => {
    expect(vetUrlTarget("http://127.0.0.1:8080/admin")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://localhost:3100")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://10.1.2.3/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://192.168.1.1/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://172.16.0.9/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://169.254.169.254/latest/meta-data/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://100.64.0.1/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://[::1]/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://[::ffff:127.0.0.1]/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://[fd00::1]/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://[fe80::1]/")).toMatchObject({ ok: false });
  });

  it("refuses local-only hostname namespaces", () => {
    expect(vetUrlTarget("http://printer.local/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://service.internal/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://nas.home.arpa/")).toMatchObject({ ok: false });
    expect(vetUrlTarget("http://intranet/")).toMatchObject({ ok: false });
  });
});

describe("blockedIpLiteral — address judgement in isolation", () => {
  it("unwraps IPv4-mapped IPv6 before judging", () => {
    expect(blockedIpLiteral("::ffff:169.254.169.254")).toBe(true);
    expect(blockedIpLiteral("::ffff:8.8.8.8")).toBe(false);
    // Hex-canonicalised form as produced by the WHATWG URL parser.
    expect(blockedIpLiteral("::ffff:7f00:1")).toBe(true);
    expect(blockedIpLiteral("::ffff:808:808")).toBe(false);
  });

  it("blocks 0.0.0.0/8, multicast and reserved ranges", () => {
    expect(blockedIpLiteral("0.0.0.0")).toBe(true);
    expect(blockedIpLiteral("224.0.0.1")).toBe(true);
    expect(blockedIpLiteral("255.255.255.255")).toBe(true);
    expect(blockedIpLiteral("8.8.4.4")).toBe(false);
  });

  it("returns false for non-literals (hostname judgement happens elsewhere)", () => {
    expect(blockedIpLiteral("example.com")).toBe(false);
  });
});

describe("pathWithinRoots — lexical confinement + credential refusal", () => {
  const cfg = {
    roots: ["/srv/workspace", "/tmp"],
    cwd: "/srv/workspace",
    home: "/home/user",
  };

  it("allows targets inside an allowed root", () => {
    expect(pathWithinRoots("/srv/workspace/notes/report.txt", cfg)).toEqual({ ok: true });
    expect(pathWithinRoots("relative/report.txt", cfg)).toEqual({ ok: true });
    expect(pathWithinRoots("/tmp/shot.png", cfg)).toEqual({ ok: true });
  });

  it("refuses targets outside every root", () => {
    expect(pathWithinRoots("/etc/passwd", cfg)).toMatchObject({ ok: false });
    expect(pathWithinRoots("/srv/workspace/../../etc/passwd", cfg)).toMatchObject({ ok: false });
    expect(pathWithinRoots("/home/user/anything", cfg)).toMatchObject({ ok: false });
  });

  it("refuses credential paths even inside an allowed root", () => {
    expect(pathWithinRoots("/srv/workspace/.env", cfg)).toMatchObject({ ok: false });
    expect(pathWithinRoots("/srv/workspace/.env.production", cfg)).toMatchObject({ ok: false });
    expect(pathWithinRoots("/srv/workspace/.envrc", cfg)).toMatchObject({ ok: false });
    expect(pathWithinRoots("/srv/workspace/id_rsa", cfg)).toMatchObject({ ok: false });
    expect(pathWithinRoots("/srv/workspace/cert.pem", cfg)).toMatchObject({ ok: false });
  });

  it("refuses credential directories even when home itself is an allowed root", () => {
    // The JARVIS belt-and-braces case: JARVIS_FILE_ROOTS widened to $HOME —
    // ~/.ssh stays refused anyway.
    const wide = { roots: ["/home/user"], cwd: "/home/user", home: "/home/user" };
    expect(pathWithinRoots("~/.ssh/id_ed25519", wide)).toMatchObject({ ok: false });
    expect(pathWithinRoots("~/.aws/credentials", wide)).toMatchObject({ ok: false });
    expect(pathWithinRoots("~/.claude/.credentials.json", wide)).toMatchObject({ ok: false });
    expect(pathWithinRoots("~/notes.txt", wide)).toEqual({ ok: true });
    // Without home in the roots, ordinary home files are simply outside.
    expect(pathWithinRoots("~/notes.txt", cfg)).toMatchObject({ ok: false });
  });

  it("fails closed with no configured roots", () => {
    expect(pathWithinRoots("/srv/workspace/a.txt", { roots: [], cwd: "/srv/workspace" })).toMatchObject({
      ok: false,
    });
  });

  it("refuses missing targets", () => {
    expect(pathWithinRoots("", cfg)).toMatchObject({ ok: false });
    expect(pathWithinRoots(undefined, cfg)).toMatchObject({ ok: false });
  });
});
