const test = require('node:test');
const assert = require('node:assert/strict');
const { _test } = require('../api/livekit-webhook');

function redisResult(result) {
  return async (url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(url, 'https://redis.example.com/eval');
    assert.equal(body[1], '3');
    return { ok: true, status: 200, json: async () => ({ result }) };
  };
}

test.before(() => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.com';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
});

test('releases a participant lease on participant_left', async () => {
  const result = await _test.reconcileEvent({
    event: 'participant_left',
    room: {name: 'meetroom-AB12'},
    participant: {identity: 'browser1234567890'},
  }, redisResult([1, 'participant_released', 1, 9]));
  assert.deepEqual(result, {ok: true, event: 'participant_left', room: 'AB12', identity: 'browser1234567890', released: 1, activeCount: 9});
});

test('closes all room state on room_finished', async () => {
  const result = await _test.reconcileEvent({event: 'room_finished', room: {name: 'meetroom-AB12'}}, redisResult([1, 'room_closed']));
  assert.deepEqual(result, {ok: true, event: 'room_finished', room: 'AB12', closed: true});
});

test('ignores unrelated LiveKit events without touching admission state', async () => {
  const result = await _test.reconcileEvent({event: 'track_published', room: {name: 'meetroom-AB12'}}, async () => { throw new Error('should not call Redis'); });
  assert.deepEqual(result, {ok: true, ignored: true, event: 'track_published'});
});

test('rejects malformed webhook room and participant identities', async () => {
  await assert.rejects(
    _test.reconcileEvent({event: 'participant_left', room: {name: 'other-room'}, participant: {identity: 'browser1234567890'}}, redisResult([])),
    error => error.code === 'invalid_room',
  );
  await assert.rejects(
    _test.reconcileEvent({event: 'participant_left', room: {name: 'meetroom-AB12'}, participant: {identity: 'not-valid'}}, redisResult([])),
    error => error.code === 'invalid_identity',
  );
});

function responseCapture() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('rejects non-POST webhook requests', async () => {
  const handler = require('../api/livekit-webhook');
  const response = responseCapture();
  await handler({method: 'GET', headers: {}}, response);
  assert.equal(response.statusCode, 405);
});

test('rejects an invalid LiveKit webhook signature', async () => {
  process.env.LIVEKIT_API_KEY = 'test-key';
  process.env.LIVEKIT_API_SECRET = 'test-secret';
  const handler = require('../api/livekit-webhook');
  const response = responseCapture();
  await handler({method: 'POST', headers: {authorization: 'Bearer invalid'}, body: '{}'}, response);
  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.body, {error: 'Invalid LiveKit webhook.'});
});
