# MeetRoom Improvement Plan

**Repository reviewed:** `roshan-243/meetroom`

**Review date:** 2026-12-05

**Current baseline:** `main` at `e21a88f` (`Final: original app + working Terminal tab + Vercel Sandbox for all languages`)

## Verification update — 2026-12-18

The earlier review below is retained as roadmap history, but several statements were stale when rechecked against the current `main` branch. The repository now has a committed `package-lock.json`, GitHub Actions CI, 16 passing Node tests, API syntax checks, and zero findings from `npm audit --omit=dev`. The runner already validates supported languages, stdin, project paths, project size, output size, and request IDs.

This iteration additionally makes Judge0 opt-in instead of silently defaulting to the public service, validates token request shape/content type/body size, and adds explicit fail-closed rate-limit behavior through `RATE_LIMIT_FAIL_CLOSED=true`. The remaining architectural and room-admission work below is still open; see `REPOSITORY_AUDIT.md` for the verified current findings and limitations.

## Executive assessment

MeetRoom is a strong feature-rich prototype: it combines LiveKit meetings, screen sharing, chat, direct file transfer, collaborative editing, local file workspaces, host controls, PWA support, and an in-browser/remote code runner. The main limitation is maintainability and trust-boundary hardening rather than feature breadth.

The most important work is to secure and constrain remote code execution, move the 2,400-line inline frontend into testable modules, and make room/host enforcement server-authoritative. After that, add automated quality gates and improve product reliability around reconnects, large files, and browser compatibility.

## Findings from the review

### High priority

1. **`/api/sandbox-run` is an unauthenticated, un-rate-limited code execution endpoint.** Any caller can submit code and create a Vercel Sandbox. This creates cost-abuse, denial-of-service, and operational-risk exposure. The endpoint also accepts arbitrary code by design, so the controls around it must be strict.
2. **Sandbox execution does not implement the documented `stdin` field.** The endpoint comment advertises `{ language, code, stdin }`, but `stdin` is never read or passed to the process.
3. **Several language mappings are not actually complete runners.** Rust and C/C++ invoke compilation but do not execute the produced binary; Java invokes `java` against a source filename without a clear compile/run flow; TypeScript relies on `npx ts-node` being available in the image. Unknown languages silently fall back to Python.
4. **Host controls and bans are mostly client-enforced.** Bans are stored in the host browser's local storage and keyed from a client-derived identity prefix. A user can clear storage or use another browser/device to rejoin. The UI already acknowledges that these controls are not tamper-proof.

### Medium priority

5. **The application is a single 158 KB `index.html` with inline CSS and JavaScript.** This makes changes risky, prevents focused unit testing, increases merge conflicts, and makes security review harder.
6. **No tests, CI workflow, lockfile committed, or deployment smoke checks are present.** The repository has no `.github/workflows` and no test/spec files. A local install generated a lockfile, but it is not currently committed.
7. **CSP is report-only and permits `unsafe-inline`.** This is understandable for the current single-file architecture, but it weakens protection against XSS. Third-party CDN scripts are also loaded without visible SRI hashes.
8. **Room capacity is checked after token issuance and LiveKit connection.** Concurrent joins can race past the client-side `MAX = 10` check. Capacity should be enforced by the room service or a server-side admission mechanism.
9. **The fallback rate limiter is per serverless instance.** It is explicitly weaker without Upstash. Token issuance and feedback limits should fail closed or use a clearly monitored distributed limiter in production.
10. **Large-file handling has browser-memory risk.** Browsers without File System Access API buffer large transfers in memory, despite the advertised 2 GB maximum. There is no visible sender/receiver quota, transfer expiry, resume, checksum, or cleanup policy.
11. **Dependency audit currently reports two high-severity transitive `zod` advisories through `@vercel/sandbox`.** Upgrade needs compatibility testing because the audit indicates a breaking-version jump may be required.

## Prioritized roadmap

### Phase 0 — Production safety gate

Do this before promoting the terminal/code-runner feature:

- Add a distributed rate limit to `/api/sandbox-run`, with separate per-IP and global budgets.
- Add strict request validation: JSON content type, maximum body size, maximum source length, supported-language allowlist, and bounded stdin length.
- Add execution quotas: CPU/wall-clock timeout, memory/process limits where supported, output byte limit, and maximum concurrent sandboxes.
- Return normalized errors without exposing provider/internal details; attach a request ID for server logs.
- Decide whether the runner is public, invite-only, or host-only. If public, add abuse controls and usage accounting; if room-scoped, require a short-lived signed room capability.
- Implement stdin or remove it from the API contract.
- Correct the language runners with explicit compile/run steps and tests for every advertised language. Do not silently fall back unknown languages to Python; return `400`.
- Upgrade `@vercel/sandbox`/the affected transitive dependencies in a branch and run a compatibility smoke test before merging.

**Exit criteria:** an unauthenticated script cannot create unbounded sandbox jobs; each supported language has a passing hello-world, stdin, timeout, compile-error, runtime-error, and output-limit case.

### Phase 1 — Trust boundaries and meeting reliability

- Move host/session admission to a server-authoritative mechanism. At minimum, create a short-lived signed room/session record with host identity, expiry, capacity, and ban state. Prefer LiveKit room metadata/webhooks or a small durable store over local storage.
- Treat browser `cid` values as convenience identifiers, not authentication. Add a clear limitation statement if anonymous, cross-device bans are intentionally not guaranteed.
- Enforce room capacity before or during admission, not only after connection.
- Add reconnect state handling: re-fetch a token when needed, preserve pending chat/editor state, and ensure media tracks are cleaned up on every failure path.
- Add transfer integrity and lifecycle controls: SHA-256 checksum, cancel/timeout cleanup, size quotas, progress throttling, and a documented browser-specific maximum.
- Add room expiry/cleanup behavior and basic operational metrics: token requests, failed joins, runner usage, feedback failures, and LiveKit connection failures.

**Exit criteria:** two simultaneous host/guest tests show deterministic capacity, removal, rejoin, reconnect, and ban behavior; large transfers either stream safely or are rejected with a truthful limit.

### Phase 2 — Frontend architecture and security posture

Split `index.html` into a small static shell plus modules, for example:

```text
src/
  app.js
  state/settings.js
  meeting/livekit.js
  meeting/presence.js
  meeting/controls.js
  collaboration/yjs.js
  collaboration/editor.js
  transfer/files.js
  ui/lobby.js
  ui/room.js
  api/client.js
```

Then:

- Introduce a build step with pinned dependencies and source maps for development.
- Replace string-built HTML with DOM helpers/components where user-controlled values can reach the UI.
- Move CDN dependencies to a controlled, version-pinned strategy; add SRI if CDN delivery remains.
- Convert CSP from report-only to enforcement after inline scripts/styles are removed. Use nonces or hashes during migration.
- Add structured client logging with production-safe redaction and a small error boundary/toast policy.
- Make accessibility a first-class requirement: keyboard navigation, focus management for dialogs, labels, live regions, reduced-motion support, and contrast checks.

**Exit criteria:** the main meeting flow is covered by modules with isolated tests; CSP enforcement works on the deployed preview without breaking meeting, editor, or PWA features.

### Phase 3 — Quality, release, and product polish

- Commit a lockfile and add GitHub Actions for install, lint, format check, API unit tests, frontend unit tests, and a deployment smoke test.
- Add Playwright coverage for lobby, create/join, permissions denied, chat, host controls, file accept/decline, editor sync, and reconnect flows. Use mocked LiveKit/provider boundaries where possible.
- Add API contract tests for token, feedback, rate limiting, and sandbox validation.
- Add dependency update automation and a monthly security review of CDN/library versions.
- Improve onboarding with a clearer first-run permissions flow, invite-link copy/share, room status, and mobile layout testing.
- Add product analytics only if desired, with privacy-preserving, opt-in instrumentation consistent with the privacy page.
- Reconcile documentation with actual behavior: clarify that media/data are encrypted in transit but not end-to-end encrypted, explain anonymous-ban limits, document runner language support, and document required Upstash and sandbox environment variables.

## Suggested first sprint

1. Protect and validate `/api/sandbox-run`.
2. Fix or narrow the advertised language list; implement stdin and output caps.
3. Add API tests and a GitHub Actions workflow.
4. Commit a lockfile after dependency review and resolve the `zod` advisory path.
5. Add a short-lived room capability/admission design before changing the UI.
6. Extract the API client and LiveKit connection logic from `index.html` as the first modularization slice.

## Recommended issue breakdown

- `security: protect sandbox-run from abuse`
- `sandbox: implement stdin and normalized execution results`
- `sandbox: correct compile-and-run language adapters`
- `security: replace client-only bans with server-authoritative room state`
- `reliability: enforce room capacity at admission`
- `build: introduce modular frontend and committed lockfile`
- `test: add API contract and meeting-flow coverage`
- `security: enforce CSP and pin third-party assets`
- `transfer: add checksum, quotas, expiry, and browser-safe limits`
- `docs: reconcile privacy, limits, and deployment configuration`

## Review notes

- Repository metadata: public, `main` branch, no open issues or pull requests, no tags, and no configured CI workflow found.
- Local validation: `api/token.js`, `api/feedback.js`, `api/sandbox-run.js`, and `lib/ratelimit.js` parse successfully with Node's syntax checker.
- No source files were modified or pushed during this review.
