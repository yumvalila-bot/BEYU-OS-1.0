import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
function stepScript(name) {
  const marker = `      - name: ${name}\n`;
  const start = workflow.indexOf(marker);
  assert.notEqual(start, -1, `missing step ${name}`);
  const end = workflow.indexOf('\n      - name:', start + marker.length);
  const step = workflow.slice(start, end < 0 ? undefined : end);
  const run = step.indexOf('        run: |\n');
  assert.notEqual(run, -1, `missing script in ${name}`);
  const lines = step.slice(run + '        run: |\n'.length).split('\n');
  const script = [];
  for (const line of lines) {
    if (line.trim() && !line.startsWith('          ')) break;
    script.push(line.slice(10));
  }
  return script.join('\n');
}

function fixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'beyu-secret-test-'));
  try {
    for (const p of ['src', 'scripts', 'tests', 'sectors/health/backend']) mkdirSync(join(dir, p), { recursive: true });
    for (const p of ['.env.example', 'sectors/health/.env.example', 'sectors/health/backend/.env.example']) {
      writeFileSync(join(dir, p), 'SAFE=value\n');
    }
    execFileSync('git', ['init', '-q', dir]);
    fn(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function run(name, cwd) {
  return spawnSync('bash', ['-c', stepScript(name)], { cwd, encoding: 'utf8' });
}

for (const [step, file, prefix] of [
  ['Credential literal scan', 'src/fixture.ts', 'password' + '="'],
  ['Committed-secret filename scan', '.env.example', 'PASSWORD' + '='],
]) {
  test(`${step} fails without revealing the matching value`, () => fixture(dir => {
    const synthetic = 'synthetic_' + 'VALUE_12345678901234567890';
    writeFileSync(join(dir, file), `${prefix}${synthetic}"\n`);
    const result = run(step, dir);
    assert.equal(result.status, 1, result.stderr);
    assert.ok((result.stdout + result.stderr).includes(file));
    assert.ok(!(result.stdout + result.stderr).includes(synthetic));
  }));
  test(`${step} accepts clean input`, () => fixture(dir => {
    const result = run(step, dir);
    assert.equal(result.status, 0, result.stderr);
  }));
}

test('credential scanner fails closed when a scan root is missing', () => fixture(dir => {
  rmSync(join(dir, 'scripts'), { recursive: true });
  const result = run('Credential literal scan', dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /scan failed/);
}));

test('template scan fails closed when an expected template is missing', () => fixture(dir => {
  rmSync(join(dir, 'sectors/health/backend/.env.example'));
  const result = run('Committed-secret filename scan', dir);
  assert.notEqual(result.status, 0);
}));

for (const filename of ['.env', '.env.preview']) {
  test(`tracked ${filename} is blocked`, () => fixture(dir => {
    writeFileSync(join(dir, filename), 'fixture\n');
    execFileSync('git', ['add', '-f', filename], { cwd: dir });
    const result = run('Committed-secret filename scan', dir);
    assert.equal(result.status, 1);
    assert.ok(result.stdout.includes(filename));
  }));
}

for (const [label, value] of [
  ['private key', '-----BEGIN ' + 'PRIVATE KEY-----'],
  ['GitHub token', 'gh' + 'p_' + 'A'.repeat(36)],
]) {
  test(`committed-tree scan detects synthetic ${label} without printing it`, () => fixture(dir => {
    writeFileSync(join(dir, 'src/fixture'), value + '\n');
    execFileSync('git', ['add', 'src/fixture'], { cwd: dir });
    const result = run('Scan committed tree for high-confidence credential patterns', dir);
    assert.equal(result.status, 1);
    assert.ok(!(result.stdout + result.stderr).includes(value));
  }));
}

test('recent history scan detects a removed synthetic token', () => fixture(dir => {
  const value = 'gh' + 'p_' + 'B'.repeat(36);
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('config', 'user.name', 'Synthetic Test');
  git('config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(dir, 'src/fixture'), value + '\n');
  git('add', 'src/fixture');
  git('commit', '-qm', 'synthetic fixture');
  writeFileSync(join(dir, 'src/fixture'), 'clean\n');
  git('add', 'src/fixture');
  git('commit', '-qm', 'remove fixture');
  const result = run('Scan recent history for the same patterns (bounded)', dir);
  assert.equal(result.status, 1);
  assert.ok(!(result.stdout + result.stderr).includes(value));
}));

test('credential names referencing environment variables do not match', () => fixture(dir => {
  writeFileSync(join(dir, 'scripts/fixture'), 'runtime_password=$DB_RUNTIME_VALUE\ngovernance_password=$DB_GOVERNANCE_VALUE\n');
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('shell hardcoded password fails without displaying its value', () => fixture(dir => {
  const value = 'synthetic-' + 'db-credential-12345';
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'pass' + `word="${value}"\n`);
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 1);
  assert.ok(!(result.stdout + result.stderr).includes(value));
}));

test('short explicit template placeholder is accepted', () => fixture(dir => {
  writeFileSync(join(dir, '.env.example'), 'PASSWORD=' + 'CHANGE_ME\n');
  const result = run('Committed-secret filename scan', dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('high-confidence API token embedded in source is detected', () => fixture(dir => {
  const token = 'gh' + 'p_' + 'C'.repeat(36);
  writeFileSync(join(dir, 'src/fixture'), 'api' + '_key="' + token + '"\n');
  execFileSync('git', ['add', 'src/fixture'], { cwd: dir });
  const result = run('Scan committed tree for high-confidence credential patterns', dir);
  assert.equal(result.status, 1);
  assert.ok(!(result.stdout + result.stderr).includes(token));
}));

test('generic hardcoded API key is detected without exposing its value', () => fixture(dir => {
  const value = 'synthetic-' + 'api-credential-98765';
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'api' + `_key="${value}"\n`);
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 1);
  assert.ok(!(result.stdout + result.stderr).includes(value));
}));

test('entire shell-generated random credential is accepted', () => fixture(dir => {
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'runtime_pass' + 'word="$(openssl rand -hex 32)"\n');
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('generated credential with an appended literal is not exempt', () => fixture(dir => {
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'runtime_pass' + 'word="$(openssl rand -hex 32)literal"\n');
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 1, result.stderr);
}));

test('short template credential is blocked without printing it', () => fixture(dir => {
  const value = 'syn' + 'th-12';
  writeFileSync(join(dir, '.env.example'), 'PASSWORD=' + value + '\n');
  const result = run('Committed-secret filename scan', dir);
  assert.equal(result.status, 1);
  assert.ok(!(result.stdout + result.stderr).includes(value));
}));

test('template environment reference is accepted', () => fixture(dir => {
  writeFileSync(join(dir, '.env.example'), 'PASSWORD=' + '${DB_PASSWORD}' + '\n');
  const result = run('Committed-secret filename scan', dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('shell-looking string in non-shell source is not exempt', () => fixture(dir => {
  writeFileSync(join(dir, 'src/fixture.js'), 'const pass' + 'word="$(openssl rand -hex 32)";\n');
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 1, result.stderr);
}));

test('single-quoted shell substitution is literal and is not exempt', () => fixture(dir => {
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'runtime_pass' + "word='$(openssl rand -hex 32)'\n");
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 1, result.stderr);
}));

test('quoted shell credential references are accepted', () => fixture(dir => {
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'runtime_pass' + 'word="${RUNTIME_CREDENTIAL}"\ngovernance_pass' + 'word="$GOVERNANCE_CREDENTIAL"\n');
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('mixed shell reference and literal is not exempt', () => fixture(dir => {
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'runtime_pass' + 'word="${RUNTIME_CREDENTIAL}literal"\n');
  const result = run('Credential literal scan', dir);
  assert.equal(result.status, 1, result.stderr);
}));

function commitFixture(dir, content) {
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('config', 'user.name', 'Synthetic Test');
  git('config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(dir, 'scripts/fixture.sh'), content);
  git('add', 'scripts/fixture.sh');
  git('commit', '-qm', 'synthetic fixture');
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'clean\n');
  git('add', 'scripts/fixture.sh');
  git('commit', '-qm', 'remove fixture');
}

function scanLiteralHistory(dir) {
  return spawnSync(process.execPath, [join(process.cwd(), 'scripts/ci/scan-history-literals.mjs')], { cwd: dir, encoding: 'utf8' });
}

for (const name of ['password', 'DB_PASSWORD', 'API_KEY']) {
  test(`added and removed ${name} literal fails the history scan without disclosure`, () => fixture(dir => {
    const value = 'synthetic-' + 'history-secret-82917';
    commitFixture(dir, name + '="' + value + '"\n');
    const result = scanLiteralHistory(dir);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(!(result.stdout + result.stderr).includes(value));
  }));
}

test('new shell-generated random credentials pass literal history scan', () => fixture(dir => {
  commitFixture(dir, 'runtime_pass' + 'word="$(openssl rand -hex 32)"\n');
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('new literal is not allowed merely because it is labelled ephemeral', () => fixture(dir => {
  commitFixture(dir, 'runtime_pass' + 'word="ephemeral_synthetic_not_secret"\n');
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 1, result.stderr);
}));

test('environment-variable names and provider configuration constants are not credential values', () => fixture(dir => {
  const envName = 'ENV_OLLAMA_' + 'API_KEY';
  const cloudEnvName = 'ENV_OLLAMA_CLOUD_' + 'API_KEY';
  const apiKeyName = 'API' + '_KEY';
  const envValue = 'NOELIA_OLLAMA_' + 'API_KEY';
  const cloudEnvValue = 'OLLAMA_' + 'API_KEY';
  const authHeader = 'Author' + 'ization';
  const bearerScheme = 'Bea' + 'rer';
  const bearerReference = '$' + '{BEYU_TOKEN}';
  commitFixture(dir, [
    `export const ${envName} = "${envValue}";`,
    `export const ${cloudEnvName} = "${cloudEnvValue}";`,
    `export const ${apiKeyName} = process.env.OLLAMA_API_KEY ?? "";`,
    'const EMPTY_PASSWORD = "";',
    `const headers = { ${authHeader}: "${bearerScheme} ${bearerReference}" };`,
    '// OLLAMA_API_KEY names the server-side environment setting.',
  ].join("\n") + "\n");
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('only exact documented placeholders are allowed for credential assignments', () => fixture(dir => {
  const apiKeyName = 'API' + '_KEY';
  const passwordName = 'PASS' + 'WORD';
  commitFixture(dir, `const ${apiKeyName} = "YOUR_API_KEY";\nconst ${passwordName} = "CHANGE_ME";\n`);
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('an environment-name declaration assigned a credential-like value still fails', () => fixture(dir => {
  const token = 'gh' + 'p_' + 'D'.repeat(36);
  const envName = 'ENV_OLLAMA_' + 'API_KEY';
  commitFixture(dir, `export const ${envName} = "${token}";\n`);
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(token));
}));

test('hardcoded bearer credentials in history fail without disclosure', () => fixture(dir => {
  const token = 'synthetic-' + 'bearer-token-58291';
  const authHeader = 'Author' + 'ization';
  const bearerScheme = 'Bea' + 'rer';
  commitFixture(dir, `const headers = { ${authHeader}: "${bearerScheme} ${token}" };\n`);
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(token));
}));

test('credential literals in comments and larger strings remain detectable', () => fixture(dir => {
  const value = 'synthetic-' + 'comment-credential-9381';
  const apiKeyName = 'API' + '_KEY';
  commitFixture(dir, `// ${apiKeyName} = "${value}"\nconst message = "${'pass' + 'word'}='${value}'";\n`);
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(value));
}));

test('history scan detects a credential introduced only while resolving a merge', () => fixture(dir => {
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('config', 'user.name', 'Synthetic Test');
  git('config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(dir, 'src/merge-fixture.ts'), 'export const VALUE = "base";\n');
  git('add', 'src/merge-fixture.ts');
  git('commit', '-qm', 'merge fixture base');
  git('branch', '-M', 'main');
  git('switch', '-qc', 'topic');
  writeFileSync(join(dir, 'src/merge-fixture.ts'), 'export const VALUE = "topic";\n');
  git('add', 'src/merge-fixture.ts');
  git('commit', '-qm', 'topic change');
  git('switch', '-q', 'main');
  writeFileSync(join(dir, 'src/merge-fixture.ts'), 'export const VALUE = "main";\n');
  git('add', 'src/merge-fixture.ts');
  git('commit', '-qm', 'main change');
  const merge = spawnSync('git', ['merge', '--no-ff', 'topic', '-m', 'synthetic merge'], { cwd: dir, encoding: 'utf8' });
  assert.notEqual(merge.status, 0, 'fixture must produce a content conflict');
  const token = 'synthetic-' + 'merge-credential-49281';
  const apiKeyName = 'API' + '_KEY';
  writeFileSync(join(dir, 'src/merge-fixture.ts'), `export const ${apiKeyName} = "${token}";\n`);
  git('add', 'src/merge-fixture.ts');
  git('commit', '-qm', 'resolve merge fixture');
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(token));
}));

test('renaming a file cannot hide a credential added in the renamed path', () => fixture(dir => {
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  git('config', 'user.name', 'Synthetic Test');
  git('config', 'user.email', 'fixture@example.invalid');
  writeFileSync(join(dir, 'src/old-name.ts'), 'export const VALUE = "safe";\n');
  git('add', 'src/old-name.ts');
  git('commit', '-qm', 'rename fixture base');
  git('mv', 'src/old-name.ts', 'src/new-name.ts');
  const token = 'synthetic-' + 'rename-credential-73018';
  const apiKeyName = 'API' + '_KEY';
  writeFileSync(join(dir, 'src/new-name.ts'), `export const ${apiKeyName} = "${token}";\n`);
  git('add', '-A');
  git('commit', '-qm', 'rename and add credential fixture');
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(token));
}));

test('literal history scan fails closed for an empty repository', () => fixture(dir => {
  const result = scanLiteralHistory(dir);
  assert.equal(result.status, 2);
}));

function scanTrackedLiterals(dir) {
  return spawnSync(process.execPath, [join(process.cwd(), 'scripts/ci/scan-credential-literals.mjs')], { cwd: dir, encoding: 'utf8' });
}

function scanGeneralSecrets(dir) {
  return spawnSync(process.execPath, [join(process.cwd(), 'scripts/scan-secrets.mjs')], { cwd: dir, encoding: 'utf8' });
}

test('general secret scan accepts explicitly named environment-key references', () => fixture(dir => {
  writeFileSync(join(dir, 'src/provider-env.ts'), 'const provider = { apiKeyEnv: "NOELIA_GEMINI_API_KEY" };\n');
  execFileSync('git', ['add', 'src/provider-env.ts'], { cwd: dir });
  const result = scanGeneralSecrets(dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('general secret scan still rejects a literal value in an apiKey property without disclosure', () => fixture(dir => {
  const value = 'synthetic-' + 'provider-secret-value-91827';
  writeFileSync(join(dir, 'src/provider-config.ts'), `const provider = { apiKey: "${value}" };\n`);
  execFileSync('git', ['add', 'src/provider-config.ts'], { cwd: dir });
  const result = scanGeneralSecrets(dir);
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes('src/provider-config.ts:1:api-key-assignment'));
  assert.ok(!(result.stdout + result.stderr).includes(value));
}));
test('current tracked-tree scan accepts environment names, empty values, and exact placeholders', () => fixture(dir => {
  const envName = 'ENV_OLLAMA_' + 'API_KEY';
  const envValue = 'NOELIA_OLLAMA_' + 'API_KEY';
  const apiKeyName = 'API' + '_KEY';
  const authHeader = 'Author' + 'ization';
  const bearerScheme = 'Bea' + 'rer';
  const bearerReference = '$' + '{BEYU_TOKEN}';
  const content = [
    `export const ${envName} = "${envValue}";`,
    `const ${apiKeyName} = process.env.OLLAMA_API_KEY ?? "";`,
    `const headers = { ${authHeader}: "${bearerScheme} ${bearerReference}" };`,
    'const PASSWORD = "CHANGE_ME";',
  ].join("\n") + "\n";
  writeFileSync(join(dir, 'src/provider-config.ts'), content);
  execFileSync('git', ['add', 'src/provider-config.ts'], { cwd: dir });
  const result = scanTrackedLiterals(dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('current tracked-tree scan detects a hardcoded bearer token', () => fixture(dir => {
  const token = 'synthetic-' + 'bearer-token-74620';
  const authHeader = 'Author' + 'ization';
  const bearerScheme = 'Bea' + 'rer';
  writeFileSync(join(dir, 'src/provider-config.ts'), `const headers = { ${authHeader}: "${bearerScheme} ${token}" };\n`);
  execFileSync('git', ['add', 'src/provider-config.ts'], { cwd: dir });
  const result = scanTrackedLiterals(dir);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(token));
}));

test('current tracked-tree scan still detects a real-looking value under an ENV key', () => fixture(dir => {
  const token = 'gh' + 'p_' + 'E'.repeat(36);
  const envName = 'ENV_OLLAMA_' + 'API_KEY';
  writeFileSync(join(dir, 'src/provider-config.ts'), `export const ${envName} = "${token}";\n`);
  execFileSync('git', ['add', 'src/provider-config.ts'], { cwd: dir });
  const result = scanTrackedLiterals(dir);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(token));
}));

for (const name of ['DB_PASSWORD', 'BEYU_RUNTIME_DB_PASSWORD', 'SOME_SERVICE_API_KEY']) {
  test(`tracked ${name} literal is detected without disclosure`, () => fixture(dir => {
    const value = 'synthetic-' + 'tracked-literal-27182';
    writeFileSync(join(dir, 'src/fixture.ts'), name + '="' + value + '"\n');
    execFileSync('git', ['add', 'src/fixture.ts'], { cwd: dir });
    const result = scanTrackedLiterals(dir);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(!(result.stdout + result.stderr).includes(value));
  }));
}

test('uppercase shell credential generated at runtime is accepted', () => fixture(dir => {
  writeFileSync(join(dir, 'scripts/fixture.sh'), 'DB_' + 'PASS' + 'WORD="$(openssl rand -hex 32)"\n');
  execFileSync('git', ['add', 'scripts/fixture.sh'], { cwd: dir });
  const result = scanTrackedLiterals(dir);
  assert.equal(result.status, 0, result.stderr);
}));

test('approved synthetic fixture exemption is pinned to its exact line', () => fixture(dir => {
  const path = 'tests/security/db-tooling-error-redaction.test.ts';
  mkdirSync(join(dir, 'tests/security'), { recursive: true });
  const original = readFileSync(path, 'utf8').split('\n').find(line => line.startsWith('const PASSWORD '));
  assert.ok(original);
  writeFileSync(join(dir, path), original + '\n');
  execFileSync('git', ['add', path], { cwd: dir });
  assert.equal(scanTrackedLiterals(dir).status, 0);
  writeFileSync(join(dir, path), original + ' // changed\n');
  assert.equal(scanTrackedLiterals(dir).status, 1);
}));

test('uppercase scan fails closed without tracked source files', () => fixture(dir => {
  assert.equal(scanTrackedLiterals(dir).status, 2);
}));
