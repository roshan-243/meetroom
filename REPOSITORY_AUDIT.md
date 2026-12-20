# MeetRoom repository audit

**Audit date:** 2026-12-18
**Branch:** `feat/server-authoritative-admission`
**Baseline:** version 3.11.0

## Verified baseline

The repository contains a single-page frontend in `index.html`, Vercel serverless functions under `api/`, shared runner and rate-limit helpers under `lib/`, PWA assets and service-worker files, upgrade modules for the terminal/editor, two Node test files, and GitHub Actions workflows. Contrary to the older improvement-plan notes, the repository already has a committed `package-lock.json`, CI, API syntax checks, and 16 passing tests.

Verified commands:

```text
npm ci                         PASS
npm test                       PASS — 16 tests
npm run check                  PASS
npm audit --omit=dev           PASS — 0 vulnerabilities
```

## Current architecture

The meeting, lobby, settings, collaboration, file transfer, editor, terminal, and runner UI are still concentrated in one large inline HTML/CSS/JavaScript document. The backend preserves API contracts through `api/token.js`, `api/feedback.js`, and `api/sandbox-run.js`. LiveKit, Yjs, Monaco, xterm, and formatting/runtime libraries are loaded from jsDelivr. Monaco and Pyodide are loaded lazily, while the meeting shell remains available when Yjs is unavailable.

## Prioritized findings

### High priority

1. **Remote execution privacy and abuse boundary.** The runner accepts anonymous requests and creates bounded remote executions. It was configured to default to the public Judge0 CE endpoint, which could send private source code to a third party without an explicit deployment choice.
2. **Distributed rate-limit failure semantics.** Upstash is supported, but a failed configured Upstash request previously fell back silently to an instance-local counter. That can create a false sense of protection during an outage.
3. **Server-authoritative room admission remains incomplete.** Host proof is HMAC-based and cannot be forged by ordinary clients, but capacity, bans, and host controls still rely partly on LiveKit/client state and browser storage. Concurrent joins can race, and browser-based bans are not cross-device identity enforcement.

### Medium priority

4. **Frontend maintainability.** The app is still a large single-file surface, making focused testing, CSP enforcement, and safe incremental changes harder.
5. **CSP migration.** Security headers are present, but the policy remains report-only and permits inline scripts/styles because of the current architecture.
6. **File-transfer lifecycle.** Transfers are streamed through LiveKit but still need stronger integrity, expiry, resumability, and browser-specific truthful limits.
7. **Browser-flow coverage.** Existing tests are static/unit-oriented. Playwright coverage for permissions, reconnects, transfers, collaboration, mobile layouts, and IDE interactions remains future work.

## Changes implemented in this iteration

- Added strict JSON content-type, body-size, object-shape, identity, name, room, and host-key validation to `/api/token`.
- Added explicit `RATE_LIMIT_UNAVAILABLE` errors and opt-in fail-closed behavior to the shared limiter via `RATE_LIMIT_FAIL_CLOSED=true`.
- Added safe 503 responses for token, feedback, and runner endpoints when fail-closed rate limiting cannot reach the distributed store.
- Changed Judge0 selection to opt-in: `JUDGE0_URL` must be configured. Source code is no longer silently sent to public Judge0 CE by default.
- Preserved the Vercel Sandbox fallback, existing language validation, execution limits, output clipping, request IDs, and current API response shapes.
- Added atomic Upstash Redis Lua admission for room creation, capacity reservation, lease renewal, expiry cleanup, and release.
- Integrated admission before LiveKit token issuance and added `/api/room-lease` for renewal/release lifecycle calls.
- Removed the frontend-only post-connect capacity check; the frontend now renews its server-issued admission lease while connected.
- Added `/api/livekit-webhook` with signed raw-body verification and atomic reconciliation for participant disconnects and finished rooms.
- Added an optional server-side `/api/assistant` OpenRouter integration with strict validation, rate limits, provider error normalization, and a session-only accessible floating UI panel. The panel does not automatically inspect meeting or editor data.
- Added explicit opt-in browser microphone transcription controls with start/stop notices broadcast to all LiveKit participants, session-only transcript memory, and read-only transcript selection for assistant summaries and questions. This does not record audio or provide all-speaker transcription.

## Remaining limitations and next steps

1. Keep monitoring LiveKit webhook delivery and add durable server-side ban state; webhook reconciliation is best-effort while lease expiry remains the fallback if delivery is delayed.
2. Extract the API client, LiveKit lifecycle, state, and UI surfaces into modules incrementally; keep the current single-file app as a working fallback during migration.
3. Migrate inline CSS/JS to a buildable module surface, then move CSP from report-only to enforcement with pinned third-party assets or self-hosted dependencies.
4. Add transfer checksums, cancellation/expiry cleanup, quotas, and a truthful browser-safe maximum instead of advertising one universal 2 GB limit.
5. Add browser tests with mocked LiveKit/provider boundaries and run deployment smoke tests against a preview.
6. Configure Upstash and set `RATE_LIMIT_FAIL_CLOSED=true` in production. Configure an approved private `JUDGE0_URL` only when external execution is acceptable and disclose that data handling to users.
7. If all-speaker transcription is required, add a separately configured, consent-aware speech-to-text provider or LiveKit audio-processing pipeline; do not silently add recording. The current browser feature deliberately transcribes only the local microphone where the browser supports SpeechRecognition. Continue improving structured summaries and reusable HeyGen tutorial assets only after scripts and hosted files are supplied.
