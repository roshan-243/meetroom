// Vercel serverless function: POST /api/token
// Keeps the LiveKit API secret on the server. Stateless, so it works on Vercel.
const crypto = require('crypto');
const { AccessToken } = require('livekit-server-sdk');
const { hit, ipOf } = require('../lib/ratelimit');

const PER_IP_PER_HOUR = Number(process.env.TOKEN_PER_IP_PER_HOUR) || 30;
const GLOBAL_PER_HOUR = Number(process.env.TOKEN_GLOBAL_PER_HOUR) || 2000;  // caps total LiveKit spend

const { LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_RE = /^[A-Z0-9]{4,6}$/;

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
  if (!LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) return res.status(500).json({ error: 'Server not configured' });
  try {
    const ipHits = await hit('rl:tok:ip:' + ipOf(req), PER_IP_PER_HOUR, 3600);
    if (ipHits > PER_IP_PER_HOUR) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    const totalHits = await hit('rl:tok:global', GLOBAL_PER_HOUR, 3600);
    if (totalHits > GLOBAL_PER_HOUR) return res.status(503).json({ error: 'MeetRoom is busy right now. Please try again in a few minutes.' });

    const b = req.body || {};
    const name = String(b.name || 'Guest').slice(0, 24);
    const identity = String(b.identity || '');
    if (!/^[a-z0-9]{10,40}$/.test(identity)) return res.status(400).json({ error: 'Bad identity' });

    let room, isHost = false, hostKey;
    if (b.create) {                       // starting a new meeting: the server picks the code
      room = newCode(); isHost = true; hostKey = hostKeyFor(room);
    } else {
      room = String(b.room || '').toUpperCase();
      if (!ROOM_RE.test(room)) return res.status(400).json({ error: 'Bad room code' });
      if (b.hostKey && safeEq(b.hostKey, hostKeyFor(room))) isHost = true;
    }

    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity, name, ttl: '6h', metadata: JSON.stringify({ host: isHost }),
    });
    at.addGrant({
      room: 'meetroom-' + room, roomJoin: true,
      canPublish: true, canPublishData: true, canSubscribe: true,
      roomAdmin: isHost,
    });
    res.json({ token: await at.toJwt(), room, isHost, hostKey });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not create token' });
  }
};
