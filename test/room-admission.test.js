const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ACQUIRE_LEASE_LUA,
  RoomAdmissionError,
  RoomAdmissionUnavailableError,
  acquireLease,
  createRoom,
  releaseLease,
  renewLease,
  roomKeys,
} = require('../lib/room-admission');

const originalRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
const originalRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.com';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
test.after(() => {
  if (originalRedisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL; else process.env.UPSTASH_REDIS_REST_URL = originalRedisUrl;
  if (originalRedisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN; else process.env.UPSTASH_REDIS_REST_TOKEN = originalRedisToken;
});

function mockRedis(result, capture = {}) {
  return async (url, options) => {
    capture.url = url;
    capture.options = options;
    return { ok: true, status: 200, json: async () => ({ result }) };
  };
}

test('builds a cluster-safe room key set', () => {
  assert.deepEqual(roomKeys('ab12'), [
    'room:{AB12}:meta',
    'room:{AB12}:leases',
    'room:{AB12}:lease-expiry',
  ]);
});

test('creates a durable room record atomically', async () => {
  const capture = {};
  const created = await createRoom({
    room: 'AB12',
    capacity: 10,
    nowMs: 1_700_000_000_000,
    ttlMs: 21_600_000,
    fetchImpl: mockRedis([1, 'created'], capture),
  });
  assert.equal(created.ok, true);
  assert.equal(created.code, 'created');
  assert.equal(created.expiresAt, 1_700_021_600_000);
  const body = JSON.parse(capture.options.body);
  assert.equal(body[0].includes('HSET'), true);
  assert.equal(body[1], '1');
  assert.deepEqual(body.slice(2, 3), ['room:{AB12}:meta']);
});

test('acquire sends one atomic EVAL request with all room keys', async () => {
  const capture = {};
  const result = await acquireLease({
    room: 'AB12',
    identity: 'browser1234567890',
    leaseId: 'a'.repeat(48),
    capacity: 10,
    ttlMs: 90_000,
    nowMs: 1_700_000_000_000,
    fetchImpl: mockRedis([1, 'acquired', 'a'.repeat(48), 1_700_000_090_000, 1, 10], capture),
  });

  assert.equal(result.ok, true);
  assert.equal(result.code, 'acquired');
  assert.equal(result.activeCount, 1);
  assert.equal(result.capacity, 10);
  assert.equal(capture.url, 'https://redis.example.com/eval');

  const body = JSON.parse(capture.options.body);
  assert.equal(body[0], ACQUIRE_LEASE_LUA);
  assert.equal(body[1], '3');
  assert.deepEqual(body.slice(2, 5), roomKeys('AB12'));
  assert.equal(body[5], 'acquire');
  assert.equal(body[6], result.leaseId);
  assert.equal(body[7], 'browser1234567890');
});

test('returns room_full without treating a full room as storage failure', async () => {
  const result = await acquireLease({
    room: 'AB12',
    identity: 'browser1234567890',
    capacity: 10,
    fetchImpl: mockRedis([0, 'room_full', 'b'.repeat(48), 0, 10, 10]),
  });
  assert.deepEqual(result, {
    ok: false,
    code: 'room_full',
    leaseId: 'b'.repeat(48),
    expiresAt: 0,
    activeCount: 10,
    capacity: 10,
  });
});

test('supports renew and release operations through the same atomic script', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push(JSON.parse(options.body));
    const operation = calls.at(-1)[5];
    return { ok: true, json: async () => ({ result: operation === 'renew'
      ? [1, 'renewed', 'c'.repeat(48), 1_700_000_090_000, 1, 10]
      : [1, 'released', 'c'.repeat(48), 0, 0, 10] }) };
  };
  const base = { room: 'AB12', identity: 'browser1234567890', leaseId: 'c'.repeat(48), fetchImpl };
  assert.equal((await renewLease(base)).code, 'renewed');
  assert.equal((await releaseLease(base)).code, 'released');
  assert.equal(calls[0][5], 'renew');
  assert.equal(calls[1][5], 'release');
});

test('rejects malformed identifiers before making a Redis request', async () => {
  await assert.rejects(
    acquireLease({ room: 'bad room', identity: 'browser1234567890', fetchImpl: mockRedis([]) }),
    error => error instanceof RoomAdmissionError && error.code === 'invalid_room',
  );
  await assert.rejects(
    acquireLease({ room: 'AB12', identity: 'bad', fetchImpl: mockRedis([]) }),
    error => error instanceof RoomAdmissionError && error.code === 'invalid_identity',
  );
});

test('fails closed when Upstash configuration or response is unavailable', async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  await assert.rejects(
    acquireLease({ room: 'AB12', identity: 'browser1234567890', fetchImpl: mockRedis([]) }),
    error => error instanceof RoomAdmissionUnavailableError && error.code === 'ROOM_ADMISSION_UNAVAILABLE',
  );
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.com';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
});
