const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/assistant');

function responseCapture() {
  return { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
function request(body = {}, headers = {'content-type': 'application/json'}) {
  return {method: 'POST', headers, body, socket: {remoteAddress: '198.51.100.10'}};
}

test('assistant rejects missing OpenRouter configuration safely', async () => {
  const previous = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  const response = responseCapture();
  await handler(request({messages: [{role: 'user', content: 'Hello'}]}), response);
  assert.equal(response.statusCode, 503);
  assert.match(response.body.error, /not configured/i);
  if (previous === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = previous;
});

test('assistant validates message shape and size', () => {
  assert.throws(() => handler._test.validateMessages([]), /non-empty/);
  assert.throws(() => handler._test.validateMessages([{role: 'system', content: 'x'}]), /user or assistant/);
  assert.throws(() => handler._test.validateContext('x'.repeat(12001)), /too large/);
});

test('assistant returns the provider answer without exposing the API key', async () => {
  const oldKey = process.env.OPENROUTER_API_KEY;
  const oldFetch = global.fetch;
  process.env.OPENROUTER_API_KEY = 'server-only-test-key';
  let upstreamRequest;
  global.fetch = async (url, options) => {
    upstreamRequest = {url, options};
    return {ok: true, status: 200, text: async () => JSON.stringify({choices: [{message: {content: 'Use the room code to invite others.'}}]})};
  };
  const response = responseCapture();
  await handler(request({messages: [{role: 'user', content: 'Explain this code.'}], context: '[language: js]\nconst answer = 42;'}), response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.answer, 'Use the room code to invite others.');
  assert.equal(upstreamRequest.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.match(upstreamRequest.options.headers.Authorization, /server-only-test-key/);
  assert.match(upstreamRequest.options.body, /Read-only code context explicitly provided by the user/);
  assert.match(upstreamRequest.options.body, /const answer = 42/);
  assert.doesNotMatch(JSON.stringify(response.body), /server-only-test-key/);
  global.fetch = oldFetch;
  if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = oldKey;
});

test('assistant normalizes provider failures', async () => {
  const oldKey = process.env.OPENROUTER_API_KEY;
  const oldFetch = global.fetch;
  process.env.OPENROUTER_API_KEY = 'server-only-test-key';
  global.fetch = async () => ({ok: false, status: 429, text: async () => JSON.stringify({error: {code: 'rate_limited'}})});
  const response = responseCapture();
  await handler(request({messages: [{role: 'user', content: 'Try again'}]}), response);
  assert.equal(response.statusCode, 502);
  assert.match(response.body.error, /provider/i);
  global.fetch = oldFetch;
  if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = oldKey;
});
