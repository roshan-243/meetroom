const crypto = require('node:crypto');

const DEFAULT_LEASE_TTL_MS = 90_000;
const DEFAULT_ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const ROOM_CODE_RE = /^[A-Z0-9]{4,6}$/;
const LEASE_ID_RE = /^[a-f0-9]{32,64}$/;

/**
 * KEYS[1] = room metadata hash
 * KEYS[2] = active leases hash: lease id -> identity
 * KEYS[3] = lease expiry sorted set: lease id -> expiry timestamp in ms
 *
 * ARGV[1] = operation: acquire | renew | release
 * ARGV[2] = lease id
 * ARGV[3] = participant identity
 * ARGV[4] = current time in milliseconds
 * ARGV[5] = lease TTL in milliseconds
 * ARGV[6] = requested capacity (the stored room capacity remains authoritative)
 *
 * Return tuple:
 *   { numeric status, string code, string lease id, numeric expiry,
 *     numeric active count, numeric capacity }
 *
 * The script deliberately receives every key it touches through KEYS. This
 * keeps the operation safe for Redis Cluster hash-tagging and makes the
 * capacity check atomic across concurrent serverless invocations.
 */
const ACQUIRE_LEASE_LUA = `--!lua name=meetroom_admission
local now = tonumber(ARGV[4])
local ttl = tonumber(ARGV[5])
local operation = ARGV[1]
local lease_id = ARGV[2]
local identity = ARGV[3]

if not now or not ttl or ttl <= 0 then
  return {0, 'invalid_arguments', lease_id, 0, 0, 0}
end

local expired = redis.call('ZRANGEBYSCORE', KEYS[3], '-inf', now)
for _, expired_id in ipairs(expired) do
  redis.call('HDEL', KEYS[2], expired_id)
end
if #expired > 0 then
  redis.call('ZREM', KEYS[3], unpack(expired))
end

local current = redis.call('HGET', KEYS[2], lease_id)
if operation == 'release' then
  if current then
    if current ~= identity then
      return {0, 'lease_mismatch', lease_id, 0, redis.call('HLEN', KEYS[2]), 0}
    end
    redis.call('HDEL', KEYS[2], lease_id)
    redis.call('ZREM', KEYS[3], lease_id)
  end
  return {1, 'released', lease_id, 0, redis.call('HLEN', KEYS[2]), 0}
end

local room_status = redis.call('HGET', KEYS[1], 'status')
local room_expires = tonumber(redis.call('HGET', KEYS[1], 'expiresAt') or '0')
local room_capacity = tonumber(redis.call('HGET', KEYS[1], 'capacity') or ARGV[6] or '0')
if room_status ~= 'active' or room_expires <= now then
  return {0, 'room_expired', lease_id, 0, redis.call('HLEN', KEYS[2]), room_capacity}
end
if room_capacity < 1 then
  return {0, 'invalid_capacity', lease_id, 0, redis.call('HLEN', KEYS[2]), room_capacity}
end

if current then
  if current ~= identity then
    return {0, 'lease_mismatch', lease_id, 0, redis.call('HLEN', KEYS[2]), room_capacity}
  end
  local renewed_until = now + ttl
  redis.call('ZADD', KEYS[3], renewed_until, lease_id)
  return {1, 'renewed', lease_id, renewed_until, redis.call('HLEN', KEYS[2]), room_capacity}
end

if operation == 'renew' then
  return {0, 'lease_expired', lease_id, 0, redis.call('HLEN', KEYS[2]), room_capacity}
end
if operation ~= 'acquire' then
  return {0, 'invalid_operation', lease_id, 0, redis.call('HLEN', KEYS[2]), room_capacity}
end

local active = redis.call('HLEN', KEYS[2])
if active >= room_capacity then
  return {0, 'room_full', lease_id, 0, active, room_capacity}
end

local expires_at = now + ttl
redis.call('HSET', KEYS[2], lease_id, identity)
redis.call('ZADD', KEYS[3], expires_at, lease_id)
return {1, 'acquired', lease_id, expires_at, active + 1, room_capacity}
`;

const CREATE_ROOM_LUA = `--!lua name=meetroom_create
local now = tonumber(ARGV[1])
local expires_at = tonumber(ARGV[2])
local capacity = tonumber(ARGV[3])
if not now or not expires_at or not capacity or capacity < 1 then
  return {0, 'invalid_arguments'}
end
if redis.call('EXISTS', KEYS[1]) == 1 then
  return {0, 'room_exists'}
end
redis.call('HSET', KEYS[1], 'status', 'active', 'capacity', capacity, 'createdAt', now, 'expiresAt', expires_at)
return {1, 'created'}
`;

const RELEASE_PARTICIPANT_LUA = `--!lua name=meetroom_release_participant
local now = tonumber(ARGV[1]) or 0
local identity = ARGV[2]
local expired = redis.call('ZRANGEBYSCORE', KEYS[3], '-inf', now)
for _, expired_id in ipairs(expired) do
  redis.call('HDEL', KEYS[2], expired_id)
end
if #expired > 0 then
  redis.call('ZREM', KEYS[3], unpack(expired))
end
local released = 0
local leases = redis.call('HGETALL', KEYS[2])
for index = 1, #leases, 2 do
  if leases[index + 1] == identity then
    redis.call('HDEL', KEYS[2], leases[index])
    redis.call('ZREM', KEYS[3], leases[index])
    released = released + 1
  end
end
return {1, 'participant_released', released, redis.call('HLEN', KEYS[2])}
`;

const CLOSE_ROOM_LUA = `--!lua name=meetroom_close
redis.call('DEL', KEYS[1], KEYS[2], KEYS[3])
return {1, 'room_closed'}
`;

class RoomAdmissionUnavailableError extends Error {
  constructor(message = 'Room admission storage is unavailable.') {
    super(message);
    this.name = 'RoomAdmissionUnavailableError';
    this.code = 'ROOM_ADMISSION_UNAVAILABLE';
  }
}

class RoomAdmissionError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = 'RoomAdmissionError';
    this.code = code;
  }
}

function assertRoomCode(room) {
  const value = String(room || '').toUpperCase();
  if (!ROOM_CODE_RE.test(value)) throw new RoomAdmissionError('invalid_room', 'Invalid room code.');
  return value;
}

function assertLeaseId(leaseId) {
  const value = String(leaseId || '');
  if (!LEASE_ID_RE.test(value)) throw new RoomAdmissionError('invalid_lease', 'Invalid admission lease.');
  return value;
}

function assertIdentity(identity) {
  const value = String(identity || '');
  if (!/^[a-z0-9]{10,40}$/.test(value)) throw new RoomAdmissionError('invalid_identity', 'Invalid participant identity.');
  return value;
}

function roomKeys(room) {
  const code = assertRoomCode(room);
  // The hash tag keeps all three keys in the same Redis Cluster slot.
  const tag = `{${code}}`;
  return [`room:${tag}:meta`, `room:${tag}:leases`, `room:${tag}:lease-expiry`];
}

function newLeaseId() {
  return crypto.randomBytes(24).toString('hex');
}

function parseResult(payload) {
  const result = payload && payload.result;
  if (!Array.isArray(result) || result.length < 6) throw new RoomAdmissionUnavailableError('Invalid admission response from Redis.');
  const [ok, code, leaseId, expiresAt, activeCount, capacity] = result;
  if (!Number.isFinite(Number(ok)) || typeof code !== 'string' || typeof leaseId !== 'string') {
    throw new RoomAdmissionUnavailableError('Malformed admission response from Redis.');
  }
  return {
    ok: Number(ok) === 1,
    code,
    leaseId,
    expiresAt: Number(expiresAt) || 0,
    activeCount: Number(activeCount) || 0,
    capacity: Number(capacity) || 0,
  };
}

async function upstashEval(script, keys, args, fetchImpl = globalThis.fetch) {
  const url = String(process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || typeof fetchImpl !== 'function') throw new RoomAdmissionUnavailableError();

  let response;
  try {
    response = await fetchImpl(`${url}/eval`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([script, String(keys.length), ...keys, ...args]),
    });
  } catch (error) {
    throw new RoomAdmissionUnavailableError(error?.message || 'Redis request failed.');
  }
  if (!response || !response.ok) throw new RoomAdmissionUnavailableError(`Redis request failed with status ${response?.status || 'unknown'}.`);
  try { return await response.json(); } catch (error) { throw new RoomAdmissionUnavailableError('Invalid JSON from Redis.'); }
}

async function evalAdmission({ room, operation, leaseId, identity, capacity, ttlMs, nowMs, fetchImpl = globalThis.fetch }) {
  const keys = roomKeys(room);
  const args = [
    operation,
    assertLeaseId(leaseId),
    assertIdentity(identity),
    String(Number.isFinite(nowMs) ? nowMs : Date.now()),
    String(Number.isFinite(ttlMs) ? ttlMs : DEFAULT_LEASE_TTL_MS),
    String(Number.isFinite(capacity) ? capacity : 0),
  ];

  return parseResult(await upstashEval(ACQUIRE_LEASE_LUA, keys, args, fetchImpl));
}

async function createRoom({ room, capacity = 10, ttlMs = DEFAULT_ROOM_TTL_MS, nowMs, fetchImpl = globalThis.fetch }) {
  const keys = roomKeys(room);
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const expiry = now + (Number.isFinite(ttlMs) ? ttlMs : DEFAULT_ROOM_TTL_MS);
  const payload = await upstashEval(CREATE_ROOM_LUA, [keys[0]], [String(now), String(expiry), String(capacity)], fetchImpl);
  const result = payload && payload.result;
  if (!Array.isArray(result) || result.length < 2 || typeof result[1] !== 'string') throw new RoomAdmissionUnavailableError('Malformed room creation response from Redis.');
  return { ok: Number(result[0]) === 1, code: result[1], room: String(room).toUpperCase(), capacity, createdAt: now, expiresAt: expiry };
}

async function releaseParticipant({ room, identity, nowMs, fetchImpl = globalThis.fetch }) {
  const keys = roomKeys(room);
  const payload = await upstashEval(RELEASE_PARTICIPANT_LUA, keys, [String(Number.isFinite(nowMs) ? nowMs : Date.now()), assertIdentity(identity)], fetchImpl);
  const result = payload && payload.result;
  if (!Array.isArray(result) || result.length < 4 || typeof result[1] !== 'string') throw new RoomAdmissionUnavailableError('Malformed participant reconciliation response from Redis.');
  return { ok: Number(result[0]) === 1, code: result[1], released: Number(result[2]) || 0, activeCount: Number(result[3]) || 0 };
}

async function closeRoom({ room, fetchImpl = globalThis.fetch }) {
  const keys = roomKeys(room);
  const payload = await upstashEval(CLOSE_ROOM_LUA, keys, [], fetchImpl);
  const result = payload && payload.result;
  if (!Array.isArray(result) || result.length < 2 || typeof result[1] !== 'string') throw new RoomAdmissionUnavailableError('Malformed room close response from Redis.');
  return { ok: Number(result[0]) === 1, code: result[1] };
}

async function acquireLease(options) {
  const leaseId = options?.leaseId || newLeaseId();
  return evalAdmission({ ...options, operation: 'acquire', leaseId });
}

async function renewLease(options) {
  return evalAdmission({ ...options, operation: 'renew' });
}

async function releaseLease(options) {
  return evalAdmission({ ...options, operation: 'release', ttlMs: 1, capacity: options?.capacity || 1 });
}

module.exports = {
  ACQUIRE_LEASE_LUA,
  CLOSE_ROOM_LUA,
  CREATE_ROOM_LUA,
  DEFAULT_LEASE_TTL_MS,
  DEFAULT_ROOM_TTL_MS,
  RoomAdmissionError,
  RoomAdmissionUnavailableError,
  acquireLease,
  closeRoom,
  createRoom,
  evalAdmission,
  newLeaseId,
  releaseLease,
  releaseParticipant,
  renewLease,
  roomKeys,
};
