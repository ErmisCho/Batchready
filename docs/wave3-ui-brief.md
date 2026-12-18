# Brief: robust errors, interview again, history (edit existing files only: frontend/src/App.tsx, App.css, types.ts)

Backend additions (already live): `POST /api/interviews` accepts `previous_id`; Interview has `previous_id: string|null`, `previous: {idea, verdict, scores: Record<string, number|null>}|null`; report may have `vs_previous: string|null`; `GET /api/history?ids=a,b,c` returns `[{id, idea, status, verdict, previous_id}]`; `POST /api/client-error {where, message}` logs a browser error. Error responses are JSON `{"detail": "readable message"}`.

1. One fetch helper `api(path, init?)` used by EVERY call: sends header `ngrok-skip-browser-warning: 1`; if the response is not ok or not JSON, read text, extract `detail` when it is JSON, otherwise use "The server is busy, please try again in a few seconds." Never show raw HTML or response bodies to the user. On any failure also `POST /api/client-error` with {where, message: status + first 300 chars} (fire and forget). Also report `window.onerror` and `unhandledrejection` the same way.
2. Errors render as a small dismissable banner at the top, not a full-page error.
3. History in localStorage key `batchready.history` (array of ids, newest first, max 20): add the id whenever an interview starts. Home page: "Your interviews" list from `/api/history` (idea or "Untitled", verdict badge, date not needed), each row links to `#/report/<id>` (or `#/live/<id>` if status is waiting/live).
4. Report page actions row: "Interview again with this idea" (POST {manual:false, previous_id: id}; if that fails with 503/502 offer typed mode with previous_id), "New interview" (go home), "Your interviews" (scroll/link to home list). If `report.vs_previous`, show it in a highlighted box "Since your last attempt", and show score deltas next to each score (e.g. "3 -> 4", green up, red down) using `previous.scores`.
5. Live page: when status is `scoring`/`done`/`failed`, replace the iframe with a message "Call ended. Your verdict is being written..." (the Mazed link expires after a call and shows an error page).
6. Typed-mode start also supports previous_id the same way.
No new npm deps. Never use em dashes. `npm run build` in frontend/ must pass.


OUTPUT: return the COMPLETE new contents of frontend/src/App.tsx, frontend/src/App.css and frontend/src/types.ts (all three, full files, not diffs). Keep every existing feature working.
