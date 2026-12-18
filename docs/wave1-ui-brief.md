# Wave 1 brief: live page polish (frontend only)

Read frontend/src/App.tsx, App.css, index.css and docs/frontend-brief.md. Backend contract unchanged. No new npm deps. Never use em dashes.

1. Live page, live (non-manual) mode: above the iframe show a clear 3-step strip: "1. Click Start call in the video window  2. Pitch like it's the real YC interview  3. End interview for your verdict". Highlight step 1 until `interview.transcript` contains a line with role `end_user` or `agent`.
2. The transcript panel under the call must render live-mode transcript lines too (roles `agent` = "Partner", `end_user` = "You"); hide `system`/`tool` lines. Auto-scroll.
3. The camera preview box must not cover the iframe's bottom controls: place it in the right column above "What the partner saw" instead of absolutely positioned over the iframe.
4. Score bars: show "listening..." in muted text for criteria with null score instead of an empty bar.
5. Home page: add a 3-item "How it works" row (Pitch on a live video call / Scored against 6,260 funded YC startups / Get a partner-grade verdict) and keep the existing buttons.
6. Make the layout work at 1280x720 (projector) without horizontal scroll.

Run `npm run build` in frontend/ until it passes. Do not touch backend/, .env, backlog/ or docs/. Finish with a 3-line summary.
