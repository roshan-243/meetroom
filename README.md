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
- Modern integrated terminal with Ubuntu, Ubuntu root, Bash, PowerShell-style, and Command Prompt-style profiles
- Best-effort Ubuntu/root execution selector and temporary `pkg install` helper
- Opt-in microphone transcription in supported browsers, with visible participant notices
- Transcript-grounded meeting summaries and questions using explicitly selected read-only text

## Tech Stack
- Frontend: Single-file HTML/CSS/JS (`index.html`) with LiveKit Client, Yjs, Monaco Editor (via CDN)
- Backend: Vercel serverless functions (`api/token.js`, `api/feedback.js`, and `api/sandbox-run.js`)
- Video: LiveKit Cloud
- Dependencies: `livekit-server-sdk`, `@vercel/sandbox`

## Environment Variables (set in Vercel)
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- Configure the LiveKit webhook URL as `https://<your-domain>/api/livekit-webhook`; it uses the same `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` for signed webhook verification.
- `OPENROUTER_API_KEY` (optional; server-side only, enables the floating MeetRoom Assistant)
- `OPENROUTER_MODEL` (optional, default `openrouter/free`)
- `OPENROUTER_SITE_URL` and `OPENROUTER_APP_NAME` (optional OpenRouter attribution headers)
- `ASSISTANT_PER_IP_PER_HOUR` and `ASSISTANT_GLOBAL_PER_HOUR` (optional assistant limits)
- `FEEDBACK_TO`
- `RESEND_API_KEY` (optional, for feedback emails)
- `FEEDBACK_FROM` (optional)
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (strongly recommended for distributed rate limits)
- `RATE_LIMIT_FAIL_CLOSED` (recommended: `true` in production so protected endpoints stop safely if Upstash is unavailable)
- `SANDBOX_PER_IP_PER_HOUR` (optional, default `10`)
- `SANDBOX_GLOBAL_PER_HOUR` (optional, default `500`)
- `JUDGE0_URL` (optional, opt-in; use an approved private/self-hosted endpoint if external execution is enabled)
- `JUDGE0_TOKEN` (optional, for Judge0 installations that require authentication)
- `SANDBOX_COMPILER_IMAGE` (optional for Go, Rust, Java, C, C++, and TypeScript; must be a Vercel Container Registry image such as `vcr.vercel.com/team/project/compiler:latest`)

## Room admission and capacity

Room creation and joining use the configured Upstash Redis store for server-authoritative admission. A room record expires after six hours, and each participant receives a short-lived admission lease that is renewed while connected. Capacity is enforced atomically before a LiveKit token is issued, so concurrent joins cannot consume more than the configured 10 participant slots. The frontend releases leases when leaving and renews them periodically through `/api/room-lease`.

Upstash Redis is required for this admission path; without it, room creation and joining fail safely rather than falling back to instance-local memory. `RATE_LIMIT_FAIL_CLOSED=true` is still recommended so rate limits also fail safely when the distributed store is unavailable.

Admission leases authorize a room session, not a durable person identity. Anonymous users can still clear browser state or use another device. Cross-device bans require an authenticated or invite-bound identity and are not claimed by the current implementation.

LiveKit `participant_left` and `participant_connection_aborted` webhooks atomically remove matching admission leases by participant identity, so capacity is normally freed immediately after LiveKit delivery. `room_finished` removes the room's admission keys. Webhook delivery is asynchronous and can be delayed or retried; lease expiry remains the fallback, and reconciliation is idempotent. Invalid signatures are rejected, while temporary Redis failures return `503` for provider retry.

## MeetRoom Assistant

When `OPENROUTER_API_KEY` is configured, the floating **Ask MeetRoom AI** panel provides an optional server-mediated assistant for MeetRoom help, troubleshooting, agendas, programming concepts, and user-submitted questions. The browser keeps conversation history only for the current page session and sends only messages explicitly submitted in the assistant. It does not automatically read room media, chat, files, editor contents, transcripts, or recordings, and it cannot execute code or perform meeting actions. To ask about the shared document, explicitly enable **Include current shared code (read-only)** before sending a question; only the bounded current shared document is included, and local workspace files remain private. The assistant provides text advice only and never writes back to Monaco/Yjs. If the key is absent, the endpoint returns a clear configuration message and the rest of MeetRoom remains usable.

OpenRouter usage is subject to the selected model's availability, limits, and data policies. Review the model/provider terms before enabling it for sensitive content. The transcript feature is explicitly opt-in: supported browsers can transcribe the current user's microphone locally through browser speech recognition, while MeetRoom broadcasts only start/stop notices to participants. MeetRoom does not record or upload audio, and transcript text remains in page memory unless the user explicitly selects **Include current transcript (read-only)** and submits a summary or question to the assistant. This browser feature is not an all-speaker transcription service; users may paste a transcript or notes from an approved provider. No transcript is persisted by MeetRoom by default.

## HeyGen tutorial videos

The current release does not generate videos automatically or require a paid HeyGen feature. Recommended reusable videos are: MeetRoom welcome; creating and joining a room; sharing screens and files; using the collaborative editor; and using the IDE and terminal. After manually creating them on the available HeyGen tier, host the exported MP4/WebM and caption files on the existing static host or another approved free host, then add responsive `<video controls>` cards to the tutorial page. Placeholder URLs should remain clearly labeled until real assets are supplied.

## Code runner safety

The code runner rejects unsupported languages, limits source code to 64 KiB and stdin to 16 KiB, denies sandbox network access by default, limits execution to 10 seconds, caps output at 64 KiB, and rate-limits requests. The integrated terminal has a VS Code-like **Network** toggle; only shell requests with that checkbox explicitly enabled receive `allow-all` network policy, and ordinary code runs remain deny-all. Network-enabled terminal commands can download packages or contact external hosts, so use the toggle only for commands you trust. Judge0 is not contacted unless `JUDGE0_URL` is explicitly configured; this prevents private source code from being sent to a public provider by default. The runner remains an anonymous public execution service: configure the distributed Upstash limiter and `RATE_LIMIT_FAIL_CLOSED=true` in production, and monitor usage before enabling it for large audiences.

The runner also accepts an optional bounded project manifest for multi-file runs: send `files` as a relative-path-to-source object (maximum 16 files and 256 KiB total) and `entrypoint` as one of those paths. Paths cannot be absolute, traverse parent directories, or contain backslashes. Go projects run all Go sources, Java compiles all Java sources, and C/C++ compile all matching sources; the single-file `{ language, code, stdin }` contract remains supported.

The editor now distinguishes browser tools from remote compilers. JavaScript runs in a worker, Python uses the bounded sandbox runner, HTML uses a live sandboxed preview while you type and can open in a separate live browser tab, CSS/JSON/Markdown/plain text are editor-only formats, and the Terminal tab runs one isolated shell command per request. The terminal has Ubuntu, Ubuntu root, Bash, PowerShell-style, and Command Prompt-style prompt profiles. Its `Run as` selector is best effort inside the sandbox and never escapes the sandbox boundary. The package helper runs `pkg install <name>` using temporary pip/npm targets; enable **Network** when the package must be downloaded. Installs and files remain ephemeral and are destroyed after the command.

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
- `api/` — Serverless functions, including token admission, lease renewal/release, and LiveKit webhook reconciliation
- `lib/` — Shared validation, rate-limiting, and atomic room-admission helpers
- `test/` — Node unit tests
- `.github/workflows/ci.yml` — Automated checks
- `sw.js` — Service worker for PWA
- `manifest.webmanifest` — PWA manifest
- `vercel.json` — Routing and security headers
- `assets/` — Logo and app icons

## License & Copyright
**Copyright © 2026 Roshan.s (roshan-243). All Rights Reserved.**

This project is proprietary. All source code, logic, and assets are the exclusive intellectual property of the author. Unauthorized copying, downloading, modifying, or using this code for personal, academic, or any other purposes is strictly prohibited.

---
Built by a young developer. Feedback welcome via the in-app form!
