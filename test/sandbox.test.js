const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_CODE_BYTES,
  MAX_OUTPUT_BYTES,
  PLANS,
  buildScript,
  clipOutput,
  validateRequest,
} = require('../lib/sandbox');

test('accepts supported languages and stdin', () => {
  const result = validateRequest({ language: 'python', code: 'print(input())', stdin: 'hello\n' });
  assert.equal(result.error, undefined);
  assert.equal(result.language, 'python');
  assert.equal(result.stdin, 'hello\n');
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

test('clips oversized output and reports truncation', () => {
  const result = clipOutput('x'.repeat(MAX_OUTPUT_BYTES + 1));
  assert.equal(result.truncated, true);
  assert.equal(Buffer.byteLength(result.value), MAX_OUTPUT_BYTES);
});
