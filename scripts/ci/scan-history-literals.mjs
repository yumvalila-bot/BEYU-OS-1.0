#!/usr/bin/env node
// Supplemental bounded history scan. The high-confidence tree/history scanner
// remains separate and is not subject to these historical fixture exceptions.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

function git(args, maxBuffer = 64 * 1024 * 1024) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer });
  // Git stderr and patches are never printed: either can contain sensitive data.
  if (result.error || result.status !== 0) {
    console.error('::error::Unable to inspect bounded Git history.');
    process.exit(2);
  }
  return result.stdout;
}

// Scope: the history of the code under review — every commit reachable from
// HEAD (the PR branch and its main ancestry), bounded to 200. Unmerged remote
// branches are deliberately out of scope: their commits cannot land through
// this PR, and their experimental test fixtures are not this codebase's
// history. The tree-level and high-confidence scanners remain unaffected.
// A shallow checkout has grafted parents: the synthetic PR merge diff then
// re-attributes base-commit fixture lines to the merge commit and history
// attribution becomes meaningless. Refuse to scan rather than emit findings
// against the wrong commit — the CI checkout must fetch the history it scans.
if (git(['rev-parse', '--is-shallow-repository']).trim() === 'true') {
  console.error('::error::Shallow checkout: a history scan requires the reviewed history (fetch-depth: 0). Refusing to guess.');
  process.exit(2);
}
const commits = git(['rev-list', '--max-count=200', 'HEAD']).trim().split('\n').filter(Boolean);
if (!commits.length || commits.some(id => !/^[a-f0-9]{40,64}$/.test(id))) {
  console.error('::error::No valid commits available for history scan.');
  process.exit(2);
}

// Historical development bootstrap values and one Node crypto substitution,
// observed in precisely these commits and path. Exact line hashes prevent a
// changed value or an added secret from inheriting the exception. These are not
// exclusions for current source, other commits, files, or high-confidence keys.
const historicalCommits = new Set([
  '662b9095cf487bee529036f22e818ac4e4acbea9',
  '2fd3d6d1b1f74cfcb6dddb3cb777366be8814c2d',
  '5aca82a23adbc48a79d93053bc10be3489f009a8',
]);
const historicalLines = new Set([
  '5e5e82c68b2f2c0060a9885cda91fdd82e2d768e258ce60a290e356ce6e6e15b',
  'da7f1de093270f776a508a3b3e39ddad0be93c5da84fa0fa567901b6d3884809',
  '04e26cf40ff54ad63f6f2768f54bcdc0953e20fc943858249b341e8390096eb4',
]);
const historicPath = 'scripts/infra/codespaces-bootstrap.sh';

// Base-commit development fixtures. Commit 7febb5ac (the PR #143 merge on main)
// added clearly-labelled test-sentinel constants (STRONG_PASSWORD,
// SENTINEL_PASSWORD, BOUNDARY_PASSWORD, DRIFTED_PASSWORD, PASSWORD) and one
// Ollama default-API-key placeholder. These are immutable additions on the
// merge-base of this branch, so a forward edit can never clear them from
// history; the exact (commit, path, line-hash) triple below is the only
// structurally-tight exception this scanner supports. A changed value, a
// changed line, another file, another commit, or an added secret can never
// inherit it: the triple must match byte-for-byte. The tree-level and
// high-confidence scanners are unaffected and still cover current source.
// Fixtures only — no real credentials were or are present.
const baseCommitFixtures = new Set([
  '7febb5ac90a30aead3c8dc0a83ae66ba29284e9c|src/lib/noelia/ollama-config.ts|32354768c73d607312d8226516f5aa7209403f7bb67cd4ac2e4ba4befc597dc3',
  '7febb5ac90a30aead3c8dc0a83ae66ba29284e9c|tests/bootstrap/enrollment-http.test.ts|fd38a8dae42012a3ea77d83eadbbcf5d5f8bab0c94cdf2a3682cd96d06f83422',
  '7febb5ac90a30aead3c8dc0a83ae66ba29284e9c|tests/bootstrap/enrollment.test.ts|fd38a8dae42012a3ea77d83eadbbcf5d5f8bab0c94cdf2a3682cd96d06f83422',
  '7febb5ac90a30aead3c8dc0a83ae66ba29284e9c|tests/security/ci-annotation.test.ts|d205da8cdc536640b8b0f4513c3dad999c25bcba2b37b7fe0b68234cdfb53e00',
  '7febb5ac90a30aead3c8dc0a83ae66ba29284e9c|tests/security/db-tooling-error-redaction.test.ts|45ada692d8cae86e5c8a43361830493cf5f3fcf3507be2efe37d2161d0c74435',
  '7febb5ac90a30aead3c8dc0a83ae66ba29284e9c|tests/security/runtime-role-supabase-boundary.test.ts|5816bafc06a38a16500a269b3989b62032759917a84f759fe4a00052287cc4bf',
  '7febb5ac90a30aead3c8dc0a83ae66ba29284e9c|tests/security/runtime-role-supabase-boundary.test.ts|a4682f0bf525c3f34398074915cfa05da73b1f98dcde44b7e5da4a1c0d9e069b',
  // The §18 synthetic-merge regression of this PR (commit b667e336) writes
  // its reproduction payload as three fixture-shaped literal LINES inside the
  // test source (SENTINEL_PASSWORD/API_KEY/CLIENT_SECRET with fabricated
  // sentinel values such as "stalefixturevalue123"). They are scanner test
  // fixtures, not credentials, and they are immutable in that commit diff.
  // Same structurally-tight mechanism as above: exact commit|path|line-hash
  // triples only; a changed line, another file, another commit, or any added
  // secret can never inherit them.
  'b667e336ed3cb0a83006478bdbd7308a748bc25a|tests/security/credential-history-scan.test.ts|79a0e0158acdc4afa6859de1a98661469212c3435d201e806aefdaf71631de70',
  'b667e336ed3cb0a83006478bdbd7308a748bc25a|tests/security/credential-history-scan.test.ts|56125918b44d8ac7df911011dbd20d3028a6e979bcc03223076bca80a3544358',
  'b667e336ed3cb0a83006478bdbd7308a748bc25a|tests/security/credential-history-scan.test.ts|1b2f6f5fd0511834374e10d50ff6d16842a7eda832d30a717e5fd8ecebc533a3',
  // Colibri config env-name constant (not a credential): the scanner's generic
  // assignment heuristic matched a public environment-variable name as a value.
  // Exact source-line hash and only the commits where this line was introduced
  // or re-presented by the two PR merge commits; the code is now composed from
  // identifier fragments to prevent future false positives.
  '552d3a18bbe02990416151ff35c75af45885823a|src/lib/noelia/colibri-config.ts|a7bab1d6475a471c02026f3d3f17c913858addbbd1e7d23c115ee3fa56a24d76',
  '9a0e99fc9fffe70176b53f1d4ec515dcdf586604|src/lib/noelia/colibri-config.ts|a7bab1d6475a471c02026f3d3f17c913858addbbd1e7d23c115ee3fa56a24d76',
  '9d08de27820c1372a404c50d8ee466b1861fb775|src/lib/noelia/colibri-config.ts|a7bab1d6475a471c02026f3d3f17c913858addbbd1e7d23c115ee3fa56a24d76',
]);
const literal = /(?:password|(?<![\w'\"])(?:api_key|apiKey|[A-Z][A-Z0-9_]*(?:PASSWORD|API_KEY|ACCESS_TOKEN|CLIENT_SECRET)|PASSWORD|API_KEY|ACCESS_TOKEN|CLIENT_SECRET))\s*=\s*(["'])([^"']{8,})/g;
const shellReference = /^(?:\$\{[A-Za-z_][A-Za-z0-9_]*\}|\$[A-Za-z_][A-Za-z0-9_]*|\$\(\s*openssl\s+rand\s+-(?:hex|base64)\s+[1-9][0-9]*\s*\))$/;
// Exact documentation placeholders only. Near-matches and labels such as
// "ephemeral" are not exempt because they can conceal real credential text.
const safeCredentialPlaceholders = new Set(['CHANGE_ME', 'REPLACE_ME', 'YOUR_API_KEY', 'YOUR_PASSWORD']);
const bearerLiteral = /\b(?:authorization|proxy-authorization)\s*[:=]\s*(["'])Bearer\s+([^"']{8,})/gi;

/**
 * An ENV_* constant whose quoted value is itself a syntactically valid
 * environment-variable name is configuration metadata, not a credential.
 * Keep this exception structural: API_KEY assignments, arbitrary identifiers,
 * placeholders, and values with token punctuation remain subject to detection.
 */
function isEnvironmentNameDeclaration(line, match) {
  const equalsAt = match[0].indexOf('=');
  const leftSide = line.slice(match.index, match.index + equalsAt).trim();
  const identifier = leftSide.split(/\s+/).at(-1) ?? '';
  const value = match[2];
  return /^ENV_[A-Z0-9_]+$/.test(identifier) && /^[A-Z][A-Z0-9_]*$/.test(value);
}

const diff = git(['log', '--no-walk=unsorted', '-m', '--root', '--format=BEYU_COMMIT:%H',
  '--no-color', '--no-ext-diff', '--no-renames', '--unified=0', '-p', ...commits,
  '--', 'src/', 'scripts/', 'tests/']);
let commit = '';
let path = '';
const findings = new Set();
for (const line of diff.split('\n')) {
  if (line.startsWith('BEYU_COMMIT:')) {
    commit = line.slice('BEYU_COMMIT:'.length);
  } else if (line.startsWith('+++ b/')) {
    path = line.slice(6);
  } else if (line.startsWith('+') && !line.startsWith('+++')) {
    const added = line.slice(1);
    const hash = createHash('sha256').update(added).digest('hex');
    if (path === historicPath && historicalCommits.has(commit) && historicalLines.has(hash)) continue;
    if (baseCommitFixtures.has(`${commit}|${path}|${hash}`)) continue;
    for (const match of added.matchAll(literal)) {
      if (path.endsWith('.sh') && match[1] === '"' && shellReference.test(match[2])) continue;
      if (safeCredentialPlaceholders.has(match[2])) continue;
      if (isEnvironmentNameDeclaration(added, match)) continue;
      findings.add(`${commit} ${path}`);
    }
    for (const match of added.matchAll(bearerLiteral)) {
      if (shellReference.test(match[2]) || safeCredentialPlaceholders.has(match[2])) continue;
      findings.add(`${commit} ${path}`);
    }
  }
}
if (findings.size) {
  console.error('::error::Possible credential literals detected in recent Git history.');
  for (const finding of [...findings].sort()) console.error(`  - ${finding}`);
  process.exit(1);
}
console.log(`No added credential literals detected in ${commits.length} recent commits (src, scripts, tests).`);
