// Shared rate limiter for serverless functions.
// Uses Upstash Redis when both credentials are set, so limits hold across all
// function instances. A local fallback is useful for development, but a
// production deployment can opt into fail-closed behavior with
// RATE_LIMIT_FAIL_CLOSED=true (recommended for public endpoints).

const mem = new Map(); // key -> { count, reset }

class RateLimitUnavailableError extends Error {
  constructor() {
    super('Distributed rate limiting is unavailable.');
    this.name = 'RateLimitUnavailableError';
    this.code = 'RATE_LIMIT_UNAVAILABLE';
  }
}

const failClosed = () => String(process.env.RATE_LIMIT_FAIL_CLOSED || '').toLowerCase() === 'true';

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
    } catch (e) {
      if (failClosed()) throw new RateLimitUnavailableError();
    }
    if (failClosed()) throw new RateLimitUnavailableError();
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

module.exports = { RateLimitUnavailableError, hit, ipOf };
