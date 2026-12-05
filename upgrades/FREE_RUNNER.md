# Free Code Runner Alternatives for MeetRoom

Vercel Sandbox is convenient but not free at scale. Here are practical **free / low-cost** options.

## Recommended: Self-hosted Judge0 (free after setup)

Judge0 is open-source (GPL-3.0), supports 60–90+ languages (including Go, Rust, Java, C/C++, Python, JS, TS, SQL), multi-file projects, and has good sandbox isolation via Isolate.

### Setup on a cheap VPS (~$4–5/month or free tier)

1. Get a small Linux VPS (Hetzner, Oracle Free Tier, Lightsail, Contabo, etc.).
2. Install Docker + Docker Compose.
3. Download and start Judge0:

```bash
cd /opt
wget https://github.com/judge0/judge0/releases/download/v1.13.1/judge0-v1.13.1.zip
unzip judge0-v1.13.1.zip
cd judge0-v1.13.1
# Edit judge0.conf if needed (set a strong REDIS_PASSWORD, optional AUTH_TOKEN)
docker compose up -d
```

4. Test: `curl http://localhost:2358/languages`

### Configure MeetRoom

Add these environment variables in Vercel (or your host):

```text
JUDGE0_URL=https://your-vps-ip-or-domain:2358
JUDGE0_TOKEN=your-optional-auth-token
```

The `/api/sandbox-run` endpoint will automatically use Judge0 when `JUDGE0_URL` is set, and fall back to Vercel Sandbox if Judge0 is unreachable.

### Notes
- For production, put Judge0 behind HTTPS (Caddy/Nginx + Let's Encrypt).
- Rate-limit at the VPS level if needed.
- Language IDs are already mapped in `lib/sandbox.js`. Adjust if your instance differs.

## Other free options

| Option | Cost | Languages | Effort | Notes |
|--------|------|-----------|--------|-------|
| **Self-hosted Judge0** | VPS only | 60–90+ | Medium | Best overall free choice |
| **Self-hosted Piston** | VPS only | 70+ | Medium | MIT license, simpler |
| **Browser only** (Pyodide + JS) | $0 | Python, JS, SQL, HTML | Low | Already partially used; no compiled languages |
| **E2B free credits** | $0 then paid | Many | Low | Good for testing |
| **Oracle / Hetzner free tier + Judge0** | $0 | Many | Medium | Fully free if you stay within limits |

## Hybrid recommendation

- Use **browser runners** for JavaScript, Python (Pyodide), and SQL by default.
- Use **self-hosted Judge0** for Go, Rust, Java, C, C++, TypeScript.
- Keep Vercel Sandbox as optional fallback.

This keeps most runs free while still supporting compiled languages.
