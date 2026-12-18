# Brief: delegated tasks panel (edit existing files only: frontend/src/App.tsx, App.css, types.ts)

Backend now adds `tasks: {id: string; title: string; query: string; status: "running" | "done" | "failed"; result: string | null; sources: string[]}[]` to Interview.
1. Add the field to the Interview type in types.ts.
2. Live page, right column, ABOVE the scores: panel "Delegated to the team" listing tasks newest first. Running: title + small spinner + "researching...". Done: title, result rendered as lines (lines starting with "- " as bullets; turn markdown links [text](url) into anchors, strip "[[1]]" style markers to small superscript links), then sources as small links (hostname only), target=_blank. Failed: muted text. Hide the panel when there are no tasks. Animate a new card in (subtle fade/slide).
3. Report page: same cards under a heading "Research the team did during your interview" (only when tasks exist).
4. Also add to the live page hint strip a 4th muted tip: "Tip: ask the partner to look something up, like your competitors."
No new npm deps. Never use em dashes. Run `npm run build` in frontend/ until it passes. Do not touch backend/, docs/, .env, backlog/.
