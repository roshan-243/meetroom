// Shared rate limiter for serverless functions.
// Uses Upstash Redis when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set,
// so limits hold across all function instances. Without them it falls back to a
// per-instance memory counter (weaker, but still stops simple abuse).

const mem = new Map(); // key -> { count, reset }

async function hit(key, limit, windowSec) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    try {
      const r = await fetch(url.replace(/\/$/, '') + '/pipeline', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify([['INCR', key], ['EXPIRE', key, windowSec, 'NX']]),
      });
      if (r.ok) {
        const j = await r.json();
        return Number(j[0].result);
      }
    } catch (e) { /* fall through to memory */ }
  }
  const now = Date.now();
  let e = mem.get(key);
  if (!e || e.reset < now) { e = { count: 0, reset: now + windowSec * 1000 }; }
  e.count += 1;
  mem.set(key, e);
  if (mem.size > 10000) { for (const [k, v] of mem) if (v.reset < now) mem.delete(k); }
  return e.count;
}

// Client IP. x-real-ip is set by Vercel's edge and cannot be spoofed by the client,
// unlike the first entry of x-forwarded-for.
function ipOf(req) {
  const real = req.headers['x-real-ip'];
  if (real) return String(real).trim();
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  return fwd.length ? fwd[fwd.length - 1] : (req.socket?.remoteAddress || 'unknown');
}

module.exports = { hit, ipOf };
