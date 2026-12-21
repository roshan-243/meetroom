const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_CODE_BYTES,
  MAX_FILES,
  MAX_PROJECT_BYTES,
  MAX_OUTPUT_BYTES,
  PLANS,
  buildScript,
  clipOutput,
  getCapabilities,
  validateRequest,
} = require('../lib/sandbox');

test('accepts supported languages and stdin', () => {
  const result = validateRequest({ language: 'python', code: 'print(input())', stdin: 'hello\n' });
  assert.equal(result.error, undefined);
  assert.equal(result.language, 'python');
  assert.equal(result.stdin, 'hello\n');
  assert.deepEqual(result.files, [{ path: 'main.py', content: 'print(input())' }]);
});

test('rejects unknown languages instead of falling back', () => {
  assert.equal(validateRequest({ language: 'brainfuck', code: '+' }).error, 'Unsupported language.');
});

test('rejects oversized source', () => {
  assert.match(validateRequest({ language: 'js', code: 'x'.repeat(MAX_CODE_BYTES + 1) }).error, /limited/);
});

test('builds compile and run scripts for compiled languages', () => {
  const script = buildScript(PLANS.rust);
  assert.match(script, /rustc/);
  assert.match(script, /\/tmp\/meetroom-main/);
  assert.match(script, /stdin\.txt/);
});

test('validates bounded multi-file projects and includes Go sources', () => {
  const result = validateRequest({
    language: 'go',
    entrypoint: 'main.go',
    files: {'main.go': 'package main\nfunc main() { helper() }', 'helper.go': 'package main\nfunc helper() {}'},
  });
  assert.equal(result.error, undefined);
  assert.equal(result.files.length, 2);
  assert.match(buildScript(result.plan, result.files, result.entrypoint), /'go' 'run' 'main\.go' 'helper\.go'/);
  assert.match(validateRequest({language: 'go', files: {'../escape.go': 'package main'}}).error, /safe/);
  assert.match(validateRequest({language: 'go', files: Object.fromEntries(Array.from({length: MAX_FILES + 1}, (_, i) => [`${i}.go`, 'package main']))}).error, /between/);
  assert.match(validateRequest({language: 'go', files: {'main.go': 'x'.repeat(MAX_PROJECT_BYTES + 1)}}).error, /limited/);
});

test('exposes SQL as a sandbox interpreter and compiler metadata', () => {
  const sql = validateRequest({ language: 'sql', code: 'select 1;' });
  assert.equal(sql.error, undefined);
  assert.equal(sql.plan.bootstrap.includes('sqlite3'), true);
  assert.equal(getCapabilities().rust.compiler, 'rustc');
  assert.equal(getCapabilities().sql.mode, 'sandbox');
  assert.equal(getCapabilities().sql.configuredImage, true);
  assert.equal(getCapabilities().shell.mode, 'runtime');
});

test('supports the isolated shell terminal plan without the compiler image', () => {
  const result = validateRequest({language: 'shell', code: 'printf "hello\\n"'});
  assert.equal(result.error, undefined);
  assert.equal(result.plan.language, 'shell');
  assert.match(buildScript(result.plan, result.files, result.entrypoint), /'sh' 'command\.sh'/);
});

test('allows network only when explicitly requested for shell execution', () => {
  assert.equal(validateRequest({language: 'shell', code: 'curl example.com', networkAccess: true}).networkAccess, true);
  assert.equal(validateRequest({language: 'shell', code: 'curl example.com'}).networkAccess, false);
  assert.equal(validateRequest({language: 'python', code: 'print(1)', networkAccess: true}).networkAccess, false);
});

test('clips oversized output and reports truncation', () => {
  const result = clipOutput('x'.repeat(MAX_OUTPUT_BYTES + 1));
  assert.equal(result.truncated, true);
  assert.equal(Buffer.byteLength(result.value), MAX_OUTPUT_BYTES);
});
