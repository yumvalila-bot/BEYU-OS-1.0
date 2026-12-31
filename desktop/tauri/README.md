# BEYU OS — Desktop Shell (Tauri 2) — X10THINK P4

## Status: `SCAFFOLDED — BUILD BLOCKED (EXTERNAL TOOLCHAIN)`

This directory contains the reviewed scaffold of the BEYU OS desktop executable:
a **thin Tauri 2 shell around the authorized BEYU web surface**. It introduces
no second authority, no local database, no parallel API client and no plugin
that could bypass the server's authorization chain.

### What is implemented here

| Artifact | Purpose |
|---|---|
| `src-tauri/tauri.conf.json` | Window/app configuration; CSP mirrors the web `next.config.ts` posture; updater artifacts disabled until a signing key ceremony is performed |
| `src-tauri/capabilities/default.json` | **Minimal capability set** — core window/webview events only. No `shell`, no `fs`, no `http`, no `sql`, no process spawn |
| `src-tauri/Cargo.toml` | Tauri 2 only; `tauri-plugin-single-instance` is the single permitted plugin |
| `src-tauri/src/main.rs` | Single-instance launcher pointing the WebView at the configured BEYU origin |

### Security invariants (enforced by this scaffold)

1. **No local data authority.** The shell holds no SQLite/SQLCipher store and no
   cache of governed data. Offline behaviour is exactly the web PWA's:
   the service-worker shell plus the encrypted provisional store
   (`src/lib/offline/client`), both served from the canonical origin.
2. **No IPC surface.** No custom Tauri commands are registered; the WebView
   cannot invoke anything in the Rust host beyond stock window management.
3. **Session parity.** The shell authenticates with the SAME cookie/bearer
   session as the web surface; device pairing uses `/api/v1/devices/register`
   like every other client.
4. **Updater off until signed.** `createUpdaterArtifacts` is `false`; enabling
   it requires a key ceremony and a signature-verification policy review.

### Why the build is BLOCKED here

Producing a signed executable requires the Rust toolchain, platform SDKs
(WiX/clang/apple-codesign) and a CI build matrix — none of which exist in this
repository's environment. Per the X10THINK plan (§9, P4) the exit gate is:

- signed artifacts for Windows/macOS/Linux,
- Tauri capability/allowlist review (this file),
- airplane-mode soak test,
- device revocation on reconnect wiping the local provisional store.

Until those run in a real build pipeline, the honest status of the desktop
executable is **`PRODUCTION UNVERIFIED`** — this scaffold makes the work
reviewable; it does not claim a shippable binary.

### Building (outside this environment)

```bash
cd desktop/tauri
# Requires: Rust stable, Node 22, and the Tauri 2 CLI
cargo install tauri-cli --version '^2'
BEYU_DESKTOP_ORIGIN=https://<authorized-beyu-host> cargo tauri build
```

`BEYU_DESKTOP_ORIGIN` must be a canonical, TLS-served BEYU host. The shell
refuses `http://` origins except `http://localhost` for development.
