// Vercel serverless function: POST /api/token
// Keeps the LiveKit API secret on the server. Stateless, so it works on Vercel.
const crypto = require('crypto');
const { AccessToken } = require('livekit-server-sdk');
const { hit, ipOf } = require('../lib/ratelimit');
const {
  DEFAULT_LEASE_TTL_MS,
  DEFAULT_ROOM_TTL_MS,
  RoomAdmissionError,
  acquireLease,
  createRoom,
} = require('../lib/room-admission');

const PER_IP_PER_HOUR = Number(process.env.TOKEN_PER_IP_PER_HOUR) || 30;
const GLOBAL_PER_HOUR = Number(process.env.TOKEN_GLOBAL_PER_HOUR) || 2000;  // caps total LiveKit spend

const { LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_RE = /^[A-Z0-9]{4,6}$/;
const MAX_BODY_BYTES = 8 * 1024;
const ROOM_CAPACITY = 10;

// Host proof = HMAC(secret, room). Only this server can make one, so guests
// cannot forge it. The host's browser keeps it and sends it when rejoining.
const hostKeyFor = room =>
  crypto.createHmac('sha256', LIVEKIT_API_SECRET).update('host:' + room).digest('hex');
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const newCode = () => Array.from({ length: 6 }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    return res.status(415).json({ error: 'Content-Type must be application/json.' });
  }
  if (Number(req.headers['content-length'] || 0) > MAX_BODY_BYTES) return res.status(413).json({ error: 'Request is too large.' });
  if (!LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) return res.status(500).json({ error: 'Server not configured' });
  try {
    const b = req.body || {};
    if (!b || typeof b !== 'object' || Array.isArray(b)) return res.status(400).json({ error: 'JSON object required' });
    if (b.create !== undefined && typeof b.create !== 'boolean') return res.status(400).json({ error: 'Bad create flag' });
    const name = String(b.name || 'Guest').trim().slice(0, 24);
    const identity = String(b.identity || '');
    if (!/^[a-z0-9]{10,40}$/.test(identity)) return res.status(400).json({ error: 'Bad identity' });
    if (!name) return res.status(400).json({ error: 'Bad name' });
    if (b.hostKey !== undefined && (typeof b.hostKey !== 'string' || b.hostKey.length > 128)) return res.status(400).json({ error: 'Bad host key' });
    if (!b.create && b.room !== undefined && String(b.room).length > 12) return res.status(400).json({ error: 'Bad room code' });
    const ipHits = await hit('rl:tok:ip:' + ipOf(req), PER_IP_PER_HOUR, 3600);
    if (ipHits > PER_IP_PER_HOUR) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    const totalHits = await hit('rl:tok:global', GLOBAL_PER_HOUR, 3600);
    if (totalHits > GLOBAL_PER_HOUR) return res.status(503).json({ error: 'MeetRoom is busy right now. Please try again in a few minutes.' });

    let room, isHost = false, hostKey, admission;
    if (b.create) {                       // starting a new meeting: the server picks the code
      for (let attempt = 0; attempt < 3; attempt += 1) {
        room = newCode();
        const created = await createRoom({ room, capacity: ROOM_CAPACITY, ttlMs: DEFAULT_ROOM_TTL_MS });
        if (created.ok) break;
        if (created.code !== 'room_exists' || attempt === 2) return res.status(503).json({ error: 'Could not reserve a new room.' });
      }
      isHost = true; hostKey = hostKeyFor(room);
      admission = await acquireLease({ room, identity, capacity: ROOM_CAPACITY, ttlMs: DEFAULT_LEASE_TTL_MS });
    } else {
      room = String(b.room || '').toUpperCase();
      if (!ROOM_RE.test(room)) return res.status(400).json({ error: 'Bad room code' });
      if (b.hostKey && safeEq(b.hostKey, hostKeyFor(room))) isHost = true;
      admission = await acquireLease({ room, identity, capacity: ROOM_CAPACITY, ttlMs: DEFAULT_LEASE_TTL_MS, leaseId: b.admissionLease });
    }
    if (!admission.ok) {
      if (admission.code === 'room_full') return res.status(409).json({ error: 'This room is full.', code: admission.code, capacity: admission.capacity });
      if (admission.code === 'room_expired') return res.status(410).json({ error: 'This room has expired.', code: admission.code });
      return res.status(403).json({ error: 'Room admission was denied.', code: admission.code });
    }

    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity, name, ttl: '6h', metadata: JSON.stringify({ host: isHost }),
    });
    at.addGrant({
      room: 'meetroom-' + room, roomJoin: true,
      canPublish: true, canPublishData: true, canSubscribe: true,
      roomAdmin: isHost,
    });
    res.json({ token: await at.toJwt(), room, isHost, hostKey, admissionLease: admission.leaseId, leaseExpiresAt: admission.expiresAt, capacity: admission.capacity });
  } catch (e) {
    if (e instanceof RoomAdmissionError) return res.status(400).json({ error: e.message });
    if (e && e.code === 'RATE_LIMIT_UNAVAILABLE') return res.status(503).json({ error: 'Meeting admission is temporarily unavailable.' });
    if (e && e.code === 'ROOM_ADMISSION_UNAVAILABLE') return res.status(503).json({ error: 'Meeting admission is temporarily unavailable.' });
    console.error(e);
    res.status(500).json({ error: 'Could not create token' });
  }
};
