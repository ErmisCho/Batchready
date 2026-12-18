# Frontend brief: Batchready

Build the single-page React + TypeScript UI in `frontend/` (Vite already scaffolded, deps installed). Replace the Vite demo in `src/App.tsx`, `src/App.css`, `src/index.css`. No new npm dependencies. No router library: use `location.hash` (`#/` home, `#/live/<id>`, `#/report/<id>`).

Product: Batchready, a mock Y Combinator interview. A founder pitches on a video call to an AI partner (Mazed web call). Beside the call, a live board shows how the pitch scores and which funded YC startups it resembles. After the call, a report page. Footer note: "Not affiliated with Y Combinator."

Look: dark, confident, startup-y. YC orange `#f26522` as the accent. Big readable type (judges watch on a projector). Never use em dashes in UI text.

## Backend API (FastAPI on http://127.0.0.1:8765, already built, do not change it)

Add a Vite dev proxy: `/api` -> `http://127.0.0.1:8765`.

- `POST /api/interviews` body `{"manual": bool, "meeting_url"?: string}` -> Interview. `manual:true` = no video call, transcript typed in (fallback/testing). If it returns 503, show the message and offer manual mode.
- `GET /api/interviews/{id}` -> Interview
- `GET /api/interviews/{id}/events` -> Server-Sent Events, each `data:` line is the full Interview JSON. Use `EventSource`; it closes after status `done`/`failed`.
- `POST /api/interviews/{id}/say` body `{"role":"end_user"|"agent","text":string}` (manual mode only)
- `POST /api/interviews/{id}/end` -> starts the final report (takes ~40 s; show a "Partners are deliberating..." state)

```ts
type Score = { score: number | null; evidence: string | null; note: string | null };
type Company = { name: string; batch: string; one_liner: string; status: string; url: string; logo: string; why?: string };
type Interview = {
  id: string; session_id: string | null; join_url: string | null;
  status: "waiting" | "live" | "scoring" | "done" | "failed";
  transcript: { role: "agent" | "end_user" | "tool" | "system"; text: string }[];
  idea: string | null; similar: Company[];
  scores: Record<"clarity"|"problem"|"insight"|"market"|"progress"|"team", Score>;
  report: null | {
    verdict: "likely invite" | "borderline" | "not yet"; headline: string;
    scores: Record<string, Score>;
    improvements: { title: string; detail: string; inspired_by: string | null }[];
    one_liner: string; next_question: string;
  };
  error: string | null;
};
```

## Screens

1. **Home `#/`**: headline ("Rehearse your YC interview with an AI partner" or better), one line on how it works, button "Start interview" (POST manual:false) and a smaller "Practice by typing" (manual:true). Optional input for a Google Meet link (sent as meeting_url). On success go to `#/live/<id>`.
2. **Live `#/live/<id>`**: left 60%: the call. If `join_url`, an `<iframe src=join_url allow="camera; microphone; autoplay; display-capture">` plus an "open in new tab" link. If manual, a chat box with role toggle (Founder/Partner) posting to `/say`. Under it, the scrolling transcript. Right 40%: "Your idea, as heard" (idea), six score bars 1-5 that animate as they change with the note and quoted evidence on hover/expand, and "Funded YC companies like yours" cards (logo, name, batch, one_liner, why, link to url). Button "End interview & get verdict" (POST /end). When status becomes `done`, go to `#/report/<id>`.
3. **Report `#/report/<id>`** (GET once, shareable): big verdict badge (green/amber/red), headline, sharper one-liner, six scores with evidence quotes, 3 improvement cards (with "inspired by X" chip linking the similar company), "the question a partner would still ask", similar companies, "Copy link" button, "Try again" button.

## Done when

- `npm run build` passes with zero TypeScript errors.
- Manual mode works end to end against the running backend: start, type 2 founder answers, see scores and companies update live, end, land on the report.
- Report page loads directly from a pasted URL.

## Round 2 changes (backend already supports them)

1. Interview has a new field `seen: string[]` (the partner's notes on what the founder showed on camera) and `report.quality: "quick" | "final"`.
2. **Two-step verdict.** After `/end`, a quick report appears (~10 s) while status is still `scoring`; the final one replaces it (~70 s) and status becomes `done`. Live page: navigate to `#/report/<id>` as soon as `report` is non-null (not only on `done`). Report page: if status is not `done`, keep an `EventSource` open on `/events` and re-render on each message; while `quality === "quick"` show a subtle badge "Quick verdict. The full partner review is coming..." with a spinner, and swap content in place when the final arrives.
3. **Camera snapshots (vision).** On the live page, while status is `waiting` or `live`, open the camera with `getUserMedia({video:true})` (separate from the iframe; if it fails, just hide the feature), and every 12 s draw a frame to a canvas at max 640 px wide and POST `{"image": canvas.toDataURL("image/jpeg", 0.7)}` to `/api/interviews/{id}/frame`. Also a button "Show this to the partner" that sends a frame immediately. Show a small muted camera preview (160 px) and a panel "What the partner saw" listing `seen` (newest first). Stop the camera tracks when leaving the page.
4. Report page: if `seen` is non-empty, show "What you showed" with those notes.

Done when: `npm run build` passes; manual mode still works end to end; the report page shows the quick verdict first and then the final one without reload.
