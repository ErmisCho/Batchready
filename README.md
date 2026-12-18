# Batchready

Batchready is a mock Y Combinator interview on a live video call with an AI partner. It scores the pitch live against 6,260 funded YC startups, then returns a verdict and three improvements.

![Batchready](docs/screenshot.jpg)

Not affiliated with Y Combinator.

## What you get

A founder talks to an AI partner that runs the interview like a YC group partner. The partner is instructed to keep every turn under 25 words, ask one question at a time, and restate the idea after the first answer. Vague answers get pushed for a number or a name. The partner does not coach and does not deliver a verdict on the call. The scripted close says the partners will deliberate and the verdict will appear on the board.

The live board shows:

- the idea, as heard, or nothing until the founder has said it
- six scores from 1 to 5: clarity, problem, insight, market, progress, and team
- a short quote from the founder and a note on each score, once there is evidence
- funded YC companies the pitch resembles, with batch, one-liner, and why

The report gives a verdict of likely invite, borderline, or not yet, a blunt headline, a sharper one-liner, exactly three improvements, and the hardest question a partner would still ask. An improvement names a similar funded company when one illustrates the point. A quick verdict appears while status is still scoring. The final review replaces it and status becomes done.

Typed practice mode is the same loop without a video call.

## Delegated research

Ask the partner to look something up during the call ("who are my closest competitors?"). The partner says the team is on it and keeps interviewing. Grok spots the request in the live transcript, runs a background research job with live web search (about 10 to 20 seconds), and the result appears on the board with its sources. The partner's next turn can reference the finding, and the final verdict takes it into account.

## How it works

The Mazed video agent runs the call. FastAPI polls the session every 3 seconds. When the founder says something new, Grok scores the transcript so far. The browser gets every update over Server-Sent Events.

Live scoring uses grok-4.20 non-reasoning. The default model id is `grok-4.20-0309-non-reasoning`. The final verdict uses grok-4.7. The quick verdict, written first so the page is not blank, uses the live model and is marked quick. The grok-4.7 review is marked final and overwrites it.

Company search is tf-idf cosine over the public yc-oss dataset, saved at `data/yc_raw.json`. Fields used: name, one-liner, long description, tags, and industries. Companies without a one-liner are skipped. The scorer sees the top 25 candidates and keeps up to five that are genuinely close. There is no separate search service and no extra Python dependency for the index.

Grok vision reads camera snapshots from the page. It returns a note only when the founder is clearly holding up or showing something about the startup: a slide, a document, a screen, a product, a prototype, or a sketch. Faces, rooms, and backgrounds are ignored, and a repeat of the same object is ignored. Notes are listed for the founder and added to the text Grok scores.

In typed practice mode, Grok also plays the partner and appends the next question after each founder line.

## Architecture

```mermaid
flowchart LR
  Browser[React app] -->|Mazed join URL| Mazed[Mazed video agent]
  Browser -->|controls and camera snapshots| API[FastAPI port 8765]
  API -->|poll transcript every 3s| Mazed
  API -->|SSE state| Browser
  API -->|live scoring and vision| Live[Grok grok-4.20 non-reasoning]
  API -->|final verdict| Final[Grok grok-4.7]
  API -->|tf-idf cosine| YC[(yc-oss companies)]
  API -->|JSON reports| Reports[(data/reports)]
```

The page is a React app with three views: home, live interview, and report. When `frontend/dist` exists, FastAPI serves it.

## Setup

Create `.env` in the repo root. These are the key names. Do not commit the values.

- `GROK_KEY`
- `MAZED_API_KEY`
- `MAZED_AGENT_ID`

Optional names the code already reads: `GROK_MODEL`, `GROK_REPORT_MODEL`, `MAZED_VOICE`, `MAZED_LIVE_MODEL`, `MAZED_REASONING_MODEL`.

```bash
mkdir -p data
curl -o data/yc_raw.json https://yc-oss.github.io/api/companies/all.json
UV_PROJECT_ENVIRONMENT=.venv uv sync
uv run python backend/mazed_agent.py --apply
cd frontend && npm install && npm run build
cd backend && uv run uvicorn app:app --port 8765
```

Run `uv run python backend/mazed_agent.py` with no flag first if you want a dry run. It prints Mazed blocks, channels, and the spec, and it does not deploy. `--apply` creates or updates the agent named Batchready Partner, deploys it, and prints `MAZED_AGENT_ID`. Put that value in `.env`. The Mazed workspace must already have a video channel.

The process reads `.env`, `data/yc_raw.json`, and `data/reports` from the repo root regardless of the working directory. Open http://127.0.0.1:8765 once `frontend/dist` exists. `GET /api/healthz` returns ok, the number of companies loaded, and whether both Mazed keys are set.

## Typed practice mode

On the home screen, Practice by typing starts an interview with manual mode on. You can also POST `/api/interviews` with manual set to true. No Mazed session is created. The first partner line is: Hi, I'm your partner for today. You have ten minutes. What are you working on?

Type founder answers on the live page. Each one is posted to `/api/interviews/{id}/say`, scored, and answered by the partner. End interview & get verdict runs the same report as a video call.

If `MAZED_API_KEY` or `MAZED_AGENT_ID` is missing, a video start returns HTTP 503 and tells you to use manual mode. A normal start can also include a meeting URL, such as a Google Meet link, and Mazed joins that meeting.

## API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/healthz` | Liveness, loaded company count, Mazed configured |
| GET | `/api/search` | `q` required, `k` optional (default 5). tf-idf search |
| POST | `/api/interviews` | Start. JSON body with `manual` and optional `meeting_url` |
| GET | `/api/interviews/{id}` | Current interview, or a report loaded from disk |
| GET | `/api/interviews/{id}/events` | SSE stream of the full interview JSON until done or failed |
| POST | `/api/interviews/{id}/say` | Append a transcript line. Role is `end_user` or `agent` |
| POST | `/api/interviews/{id}/frame` | JPEG data URL from the camera. Returns a note or null |
| POST | `/api/interviews/{id}/end` | End the Mazed session if any, then write the verdict |

Status values: waiting, live, scoring, done, failed. During scoring, report quality is quick, then final. Reports are written to `data/reports/{id}.json`.

## Built

Built at the Grok Build Hackathon Vienna (18 Dec 2026) for the Mazed challenge.

Not affiliated with Y Combinator.

Batchready is a mock YC interview on a live video call with an AI partner.
Grok scores the pitch live against 6,260 funded YC startups and returns a verdict plus three improvements.
Built at the Grok Build Hackathon Vienna (18 Dec 2026) for the Mazed challenge.
