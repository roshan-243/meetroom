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

## Tech Stack
- Frontend: Single-file HTML/CSS/JS (`index.html`) with LiveKit Client, Yjs, Monaco Editor (via CDN)
- Backend: Vercel serverless functions (`api/token.js` for LiveKit tokens, `api/feedback.js` for feedback)
- Video: LiveKit Cloud
- Dependencies: `livekit-server-sdk`

## Environment Variables (set in Vercel)
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `FEEDBACK_TO` (email address)
- `RESEND_API_KEY` (optional, for feedback emails)
- `FEEDBACK_FROM` (optional)

## How to Run / Deploy
This project is optimized for Vercel.

1. Clone the repository.
2. Connect the GitHub repo to a Vercel project.
3. Set the environment variables listed above.
4. Deploy.

For local development:
```bash
npm install
npx vercel dev
```

## Project Structure
- `index.html` — Main application (UI + all client logic)
- `tutorial.html` — Tutorial / help page
- `api/` — Serverless functions (token + feedback)
- `sw.js` — Service worker for PWA
- `manifest.webmanifest` — PWA manifest
- `vercel.json` — Routing and security headers
- `.gitignore`
- `assets/` — Logo and app icons (PNG)

## Recent Improvements
- Added `.gitignore` and improved `package.json` (version, engines, scripts)
- Added `vercel.json` with SPA routing and security headers
- Expanded documentation

## License & Copyright
**Copyright © 2026 Roshan.s (laue-243). All Rights Reserved.**

This project is proprietary. All source code, logic, and assets are the exclusive intellectual property of the author. Unauthorized copying, downloading, modifying, or using this code for personal, academic, or any other purposes is strictly prohibited.

---
Built by a young developer. Feedback welcome via the in-app form!