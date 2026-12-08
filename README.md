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
- `JUDGE0_URL` (optional, defaults to the public Judge0 CE endpoint; use a private/self-hosted endpoint for private source code)
- `JUDGE0_TOKEN` (optional, for Judge0 installations that require authentication)
- `SANDBOX_COMPILER_IMAGE` (optional for Go, Rust, Java, C, C++, and TypeScript; must be a Vercel Container Registry image such as `vcr.vercel.com/team/project/compiler:latest`)

## Code runner safety

The code runner rejects unsupported languages, limits source code to 64 KiB and stdin to 16 KiB, denies sandbox network access, limits execution to 10 seconds, caps output at 64 KiB, and rate-limits requests. It is still an anonymous public execution service: configure the distributed Upstash limiter in production and monitor usage before enabling it for large audiences.

The runner also accepts an optional bounded project manifest for multi-file runs: send `files` as a relative-path-to-source object (maximum 16 files and 256 KiB total) and `entrypoint` as one of those paths. Paths cannot be absolute, traverse parent directories, or contain backslashes. Go projects run all Go sources, Java compiles all Java sources, and C/C++ compile all matching sources; the single-file `{ language, code, stdin }` contract remains supported.

The editor now distinguishes browser tools from remote compilers. JavaScript runs in a worker, Python uses the bounded Judge0 fallback, HTML uses a live sandboxed preview while you type and can open in a separate live browser tab, CSS/JSON/Markdown/plain text are editor-only formats, and the Terminal tab runs one isolated shell command per request. SQL, TypeScript, Go, Rust, Java, C++, and C use Judge0 by default, or the configured Vercel Sandbox compiler image when a valid VCR image is supplied. The run panel shows exit code, total time, provider timing, a request ID for support, and offers copy/save output controls.

The `.github/workflows/compiler-image.yml` workflow publishes the image to GHCR for external consumers. GHCR images cannot be passed directly as the `image` value to `@vercel/sandbox`; Vercel Sandbox resolves images through Vercel Container Registry. For a custom Vercel Sandbox compiler image, publish it to VCR and set this Vercel production variable:

```bash
SANDBOX_COMPILER_IMAGE=vcr.vercel.com/your-team/your-project/meetroom-compiler:latest
```

For a manual build or a different registry, use the equivalent commands:

```bash
docker build -f sandbox/Dockerfile -t your-registry/meetroom-compiler:latest .
docker push your-registry/meetroom-compiler:latest
```

The `/api/sandbox-capabilities` endpoint drives the editor's compiler status chip and makes the deployment configuration visible without exposing secrets. Sandbox failures return a request ID and normalized message; server logs retain only the request ID and provider error message, not submitted source code.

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
