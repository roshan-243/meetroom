# Meetroom

Meetroom lets up to 10 people meet by video, share their screen, chat, send files up to 2 GB, and edit code live — all from a room. No accounts, no installs.

🌐 **Live Demo:** [https://meetroom-3.vercel.app](https://meetroom-3.vercel.app)

## Features
- Video meetings (up to 10 participants)
- Screen sharing
- Real-time chat
- File sharing (up to 2 GB)
- Live collaborative code editor (powered by Yjs + Monaco)
- No accounts or installs required
- Progressive Web App (PWA) support with offline shell
- Host controls and room codes
- Themes (midnight, daylight, sunset)
- Feedback form
- Bounded remote code runner with stdin support
- Editor run panel with cancellation, elapsed time, compiler status, diagnostics, and mobile-friendly input/output

## Tech Stack
- Frontend: Single-file HTML/CSS/JS (`index.html`) with LiveKit Client, Yjs, Monaco Editor (via CDN)
- Backend: Vercel serverless functions (`api/token.js`, `api/feedback.js`, and `api/sandbox-run.js`)
- Video: LiveKit Cloud
- Dependencies: `livekit-server-sdk`, `@vercel/sandbox`

## Environment Variables (set in Vercel)
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `FEEDBACK_TO`
- `RESEND_API_KEY` (optional, for feedback emails)
- `FEEDBACK_FROM` (optional)
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (strongly recommended for distributed rate limits)
- `SANDBOX_PER_IP_PER_HOUR` (optional, default `10`)
- `SANDBOX_GLOBAL_PER_HOUR` (optional, default `500`)
- `SANDBOX_COMPILER_IMAGE` (recommended for Go, Rust, Java, C, C++, and TypeScript; point this at an image built from `sandbox/Dockerfile`)

## Code runner safety

The code runner rejects unsupported languages, limits source code to 64 KiB and stdin to 16 KiB, denies sandbox network access, limits execution to 10 seconds, caps output at 64 KiB, and rate-limits requests. It is still an anonymous public execution service: configure the distributed Upstash limiter in production and monitor usage before enabling it for large audiences.

The editor now distinguishes browser tools from remote compilers. JavaScript runs in a worker, Python uses Pyodide, HTML uses the preview pane, and CSS/JSON/Markdown/plain text are editor-only formats. SQL, TypeScript, Go, Rust, Java, C++, and C use the Sandbox toolchain. Build and publish the included compiler image, then set `SANDBOX_COMPILER_IMAGE`; without that variable the editor deliberately marks compiler languages as unavailable instead of pretending the default Node image contains every compiler.

The `.github/workflows/compiler-image.yml` workflow publishes the image to GHCR after changes to `sandbox/Dockerfile` land on `main`. After the first successful workflow run, make the GHCR package public so Vercel Sandbox can pull it, then set this Vercel production variable:

```bash
SANDBOX_COMPILER_IMAGE=ghcr.io/roshan-243/meetroom-compiler:latest
```

For a manual build or a different registry, use the equivalent commands:

```bash
docker build -f sandbox/Dockerfile -t your-registry/meetroom-compiler:latest .
docker push your-registry/meetroom-compiler:latest
```

The `/api/sandbox-capabilities` endpoint drives the editor's compiler status chip and makes the deployment configuration visible without exposing secrets.

## How to Run / Deploy
This project is optimized for Vercel.

1. Clone the repository.
2. Run `npm ci`.
3. Connect the GitHub repo to a Vercel project.
4. Set the environment variables listed above.
5. Deploy.

For local development:
```bash
npm run dev
```

For checks:
```bash
npm test
npm run check
```

## Project Structure
- `index.html` — Main application (UI + client logic)
- `tutorial.html` — Tutorial / help page
- `api/` — Serverless functions
- `lib/` — Shared validation and rate-limiting helpers
- `test/` — Node unit tests
- `.github/workflows/ci.yml` — Automated checks
- `sw.js` — Service worker for PWA
- `manifest.webmanifest` — PWA manifest
- `vercel.json` — Routing and security headers
- `assets/` — Logo and app icons

## License & Copyright
**Copyright © 2026 Roshan.s (laue-243). All Rights Reserved.**

This project is proprietary. All source code, logic, and assets are the exclusive intellectual property of the author. Unauthorized copying, downloading, modifying, or using this code for personal, academic, or any other purposes is strictly prohibited.

---
Built by a young developer. Feedback welcome via the in-app form!
