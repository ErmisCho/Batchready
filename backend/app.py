"""Batchready backend: mock YC interview over a Mazed video call, scored by Grok."""
import asyncio
import hashlib
import json
import logging
import math
import os
import re
import time
import uuid
from collections import Counter
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent.parent
for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
    if "=" in line and not line.lstrip().startswith("#"):
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())

XAI_KEY = os.environ["GROK_KEY"]
MAZED_KEY = os.getenv("MAZED_API_KEY", "")
MAZED_AGENT = os.getenv("MAZED_AGENT_ID", "")
MODEL = os.getenv("GROK_MODEL", "grok-4.20-0309-non-reasoning")
REPORT_MODEL = os.getenv("GROK_REPORT_MODEL", "grok-4.7")
MAZED = "https://api.mazed.ai/v1"
TAVUS = "https://tavusapi.com/v2"
TAVUS_KEY = os.getenv("TAVUS_API_KEY", "")
TAVUS_FACE = os.getenv("TAVUS_FACE_ID", "r4b03c679d42")  # stock face; override in .env
PUBLIC_URL = os.getenv("PUBLIC_URL", "https://capital-rhyme-manmade.ngrok-free.dev")
LLM_SECRET = hashlib.sha256(XAI_KEY.encode()).hexdigest()[:32]  # Tavus calls our /api/llm with this key
REPORTS = ROOT / "data" / "reports"
REPORTS.mkdir(parents=True, exist_ok=True)
(ROOT / "logs").mkdir(exist_ok=True)
logging.basicConfig(filename=ROOT / "logs" / "errors.log", level=logging.WARNING, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("batchready")
CRITERIA = ["clarity", "problem", "insight", "market", "progress", "team"]

# ---------- YC similarity search (tf-idf cosine, no extra deps) ----------
_STOP = set("a an and are as at be by for from has have in is it its of on or that the this to with we our you your they their will can app platform".split())


def _tokens(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if len(t) > 2 and t not in _STOP]


COMPANIES = [c for c in json.loads((ROOT / "data" / "yc_raw.json").read_text(encoding="utf-8")) if c.get("one_liner")]
_tf = [Counter(_tokens(" ".join(str(c.get(k) or "") for k in ("name", "one_liner", "one_liner", "long_description", "tags", "industries")))) for c in COMPANIES]
_df = Counter(t for tf in _tf for t in tf)
_idf = {t: math.log(len(_tf) / n) for t, n in _df.items()}
_vecs = []
for tf in _tf:
    v = {t: (1 + math.log(n)) * _idf[t] for t, n in tf.items()}
    norm = math.sqrt(sum(x * x for x in v.values())) or 1
    _vecs.append({t: x / norm for t, x in v.items()})


def search(text: str, k: int = 25) -> list[dict]:
    q = {t: (1 + math.log(n)) * _idf.get(t, 0) for t, n in Counter(_tokens(text)).items()}
    scored = sorted(((sum(w * vec.get(t, 0) for t, w in q.items()), i) for i, vec in enumerate(_vecs)), reverse=True)[:k]
    return [
        {"name": COMPANIES[i]["name"], "batch": COMPANIES[i].get("batch"), "one_liner": COMPANIES[i]["one_liner"],
         "status": COMPANIES[i].get("status"), "url": COMPANIES[i].get("url"), "logo": COMPANIES[i].get("small_logo_thumb_url")}
        for s, i in scored if s > 0
    ]


# ---------- Grok ----------
async def grok_json(system: str, user: str, model: str = MODEL) -> dict:
    async with httpx.AsyncClient(timeout=90) as c:
        r = await c.post("https://api.x.ai/v1/chat/completions", headers={"Authorization": f"Bearer {XAI_KEY}"}, json={
            "model": model, "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
        r.raise_for_status()
        return json.loads(r.json()["choices"][0]["message"]["content"])


LIVE_PROMPT = f"""You are a Y Combinator partner silently scoring a 10-minute interview from its transcript so far.
Return JSON: {{"idea": one-sentence restatement of what the startup does (or null if not said yet),
"scores": {{criterion: {{"score": 1-5 or null if no evidence yet, "evidence": exact short quote from the founder or null, "note": max 12 words}}}} for criteria {CRITERIA},
"similar": up to 5 of the CANDIDATES that are genuinely closest to the idea, as [{{"name": exact candidate name, "why": max 15 words}}],
"tasks": NEW requests in the conversation for something to be looked up, researched, checked or found (by the founder asking, or the partner offering), not already in DELEGATED, as [{{"title": max 6 words, "query": a precise web research question including the startup context}}], else []}}.
Score harshly like YC: vague answers score low. Only quote words the founder actually said. Never use em dashes."""

REPORT_PROMPT = f"""You are a Y Combinator partner writing the post-interview verdict for the founder.
Return JSON: {{"verdict": "likely invite" | "borderline" | "not yet", "headline": one blunt sentence,
"scores": {{criterion: {{"score": 1-5, "evidence": exact founder quote or null, "note": one sentence}}}} for {CRITERIA},
"improvements": exactly 3 items [{{"title": short imperative, "detail": 2 sentences, concrete and actionable, "inspired_by": name of a SIMILAR company whose approach illustrates it, or null}}],
"one_liner": a sharper YC-style one-liner for this startup (max 12 words),
"next_question": the hardest question a real partner would still ask,
"vs_previous": if PREVIOUS ATTEMPT is given, one sentence on what improved or got worse since then, else null}}.
Base everything on the transcript and the similar funded companies. Be specific, not generic. Never use em dashes."""


# ---------- interview state ----------
class Iv(BaseModel):
    id: str
    session_id: str | None = None
    provider: str = "mazed"  # mazed | tavus (realistic avatar) | manual
    join_url: str | None = None
    status: str = "waiting"  # waiting | live | scoring | done | failed
    transcript: list[dict] = []
    idea: str | None = None
    similar: list[dict] = []
    scores: dict = {}
    report: dict | None = None  # report["quality"]: "quick" first, then "final"
    seen: list[str] = []  # partner's notes on what the camera showed
    tasks: list[dict] = []  # background research delegated during the call
    previous_id: str | None = None  # earlier attempt by the same founder, for score deltas
    previous: dict | None = None  # {"verdict", "scores": {criterion: score}, "idea"}
    agents: dict = {}  # name -> {"status": "idle"|"working"|"done"|"failed", "detail": str, "at": unix time}
    error: str | None = None
    busy_frame: bool = False


IVS: dict[str, Iv] = {}


def act(iv: "Iv", name: str, status: str, detail: str):
    """Record what a background agent is doing, for the live 'agents at work' strip."""
    iv.agents = {**iv.agents, name: {"status": status, "detail": detail, "at": time.time()}}
_changed: dict[str, asyncio.Condition] = {}


async def publish(iv: Iv):
    cond = _changed.setdefault(iv.id, asyncio.Condition())
    async with cond:
        cond.notify_all()


def _transcript_text(iv: Iv) -> str:
    lines = [f"{'FOUNDER' if m['role'] == 'end_user' else 'PARTNER'}: {m['text']}" for m in iv.transcript if m["role"] in ("agent", "end_user")]
    return "\n".join(lines + [f"SHOWN ON CAMERA: {n}" for n in iv.seen] + [f"RESEARCH ({t['title']}): {t['result']}" for t in iv.tasks if t["status"] == "done"])


def _candidates(iv: Iv) -> list[dict]:
    founder = " ".join(m["text"] for m in iv.transcript if m["role"] == "end_user")
    return search(f"{iv.idea or ''} {iv.idea or ''} {founder}")


def _pick(cands: list[dict], picks: list[dict]) -> list[dict]:
    by = {c["name"].lower(): c for c in cands}
    return [{**by[p["name"].lower()], "why": p.get("why")} for p in picks or [] if p.get("name", "").lower() in by][:5]


async def analyze(iv: Iv):
    if not any(m["role"] == "end_user" for m in iv.transcript):
        return
    cands = _candidates(iv)
    act(iv, "scorer", "working", "Scoring your latest answer")
    act(iv, "matcher", "working", f"Comparing with {len(COMPANIES):,} funded startups")
    await publish(iv)
    try:
        out = await _live_scores(iv, cands)
    except Exception:
        act(iv, "scorer", "failed", "Scoring hiccup, retrying on your next answer")
        act(iv, "matcher", "idle", "Waiting")
        await publish(iv)
        raise
    iv.idea = out.get("idea") or iv.idea
    iv.scores = out.get("scores") or iv.scores
    iv.similar = _pick(cands, out.get("similar")) or iv.similar
    act(iv, "scorer", "idle", f"Scored {sum(1 for v in iv.scores.values() if (v or {}).get('score') is not None)} of 6 criteria")
    act(iv, "matcher", "idle", f"{len(iv.similar)} similar funded startups found")
    _spawn_tasks(iv, out)
    await publish(iv)


async def _live_scores(iv: Iv, cands: list[dict]) -> dict:
    return await grok_json(LIVE_PROMPT, f"DELEGATED: {[t['title'] for t in iv.tasks]}\n\nTRANSCRIPT:\n{_transcript_text(iv)}\n\nCANDIDATES:\n{json.dumps([{k: c[k] for k in ('name', 'batch', 'one_liner')} for c in cands])}")



def _spawn_tasks(iv: Iv, out: dict):
    known = {t["title"].lower() for t in iv.tasks}
    for t in (out.get("tasks") or [])[:3]:
        if t.get("title") and t.get("query") and t["title"].lower() not in known:
            task = {"id": uuid.uuid4().hex[:6], "title": t["title"], "query": t["query"], "status": "running", "result": None, "sources": []}
            iv.tasks.append(task)
            asyncio.create_task(run_task(iv, task))


async def run_task(iv: Iv, task: dict):
    """Background research delegated during the call: Grok with live web search."""
    act(iv, "researcher", "working", f"Researching: {task['title']}")
    await publish(iv)
    try:
        async with httpx.AsyncClient(timeout=120) as c:
            r = await c.post("https://api.x.ai/v1/responses", headers={"Authorization": f"Bearer {XAI_KEY}"}, json={
                "model": MODEL, "tools": [{"type": "web_search"}],
                "input": f"Startup: {iv.idea or 'see question'}.\nResearch task: {task['query']}\nAnswer for the founder in at most 100 words as 3 to 5 short bullet points with concrete names and numbers. Never use em dashes."})
            r.raise_for_status()
        parts = [c for o in r.json().get("output", []) if o.get("type") == "message" for c in o.get("content", [])]
        task["result"] = "\n".join(c.get("text", "") for c in parts).strip() or "No result."
        task["sources"] = list(dict.fromkeys(a["url"] for c in parts for a in c.get("annotations", []) if a.get("url")))[:5]
        task["status"] = "done"
        act(iv, "researcher", "done", f"Finished: {task['title']}")
    except Exception:
        act(iv, "researcher", "failed", f"Could not finish: {task['title']}")
        log.exception("research task failed: %s", task["query"])
        task["status"], task["result"] = "failed", "Research failed, ask again in a moment."
    await publish(iv)


async def finish(iv: Iv):
    iv.status = "scoring"
    act(iv, "partner", "done", "Call ended")
    act(iv, "judge", "working", "Writing a quick verdict, then the full review")
    await publish(iv)
    try:
        await analyze(iv)
        prompt = f"TRANSCRIPT:\n{_transcript_text(iv)}\n\nSIMILAR FUNDED COMPANIES:\n{json.dumps(iv.similar)}"
        if iv.previous:
            prompt += f"\n\nPREVIOUS ATTEMPT: {json.dumps(iv.previous)}"

        async def quick():  # fast verdict on screen in ~10 s, replaced by the final one
            try:
                r = await grok_json(REPORT_PROMPT, prompt)
                if iv.status == "scoring":
                    iv.report = {**r, "quality": "quick"}
                    act(iv, "judge", "working", "Quick verdict ready, full review in progress")
                    await publish(iv)
            except Exception:
                pass

        q = asyncio.create_task(quick())
        final = await grok_json(REPORT_PROMPT, prompt, REPORT_MODEL)
        q.cancel()
        iv.report, iv.status = {**final, "quality": "final"}, "done"
        act(iv, "judge", "done", f"Verdict: {final.get('verdict', 'ready')}")
        (REPORTS / f"{iv.id}.json").write_text(iv.model_dump_json(), encoding="utf-8")
    except Exception as e:  # keep the transcript visible even if scoring fails
        log.exception("report failed for %s", iv.id)
        act(iv, "judge", "failed", "Verdict failed")
        iv.status, iv.error = "failed", "The verdict could not be written. Try ending again or start a new interview."
    await publish(iv)


async def poll_mazed(iv: Iv):
    """Mirror the Mazed session transcript; re-score when the founder says something new."""
    scored_upto = 0
    async with httpx.AsyncClient(timeout=20, headers={"Authorization": f"Bearer {MAZED_KEY}"}) as c:
        while iv.status in ("waiting", "live"):
            await asyncio.sleep(3)
            try:
                s = (await c.get(f"{MAZED}/sessions/{iv.session_id}")).json()
            except Exception:
                log.warning("mazed poll failed for %s", iv.id, exc_info=True)
                continue
            if s.get("transcript") and len(s["transcript"]) != len(iv.transcript):
                iv.transcript, iv.status = s["transcript"], "live"
                last = next((m for m in reversed(iv.transcript) if m["role"] in ("agent", "end_user")), None)
                if last:
                    act(iv, "partner", "working", "Speaking" if last["role"] == "agent" else "Listening to you")
                await publish(iv)
            founder_lines = sum(m["role"] == "end_user" for m in iv.transcript)
            if founder_lines > scored_upto:
                scored_upto = founder_lines
                try:
                    await analyze(iv)
                except Exception:
                    log.exception("live scoring failed for %s", iv.id)
            if s.get("status") in ("completed", "failed", "abandoned"):
                break
    if iv.status in ("waiting", "live"):
        await finish(iv)


# ---------- API ----------
app = FastAPI(title="Batchready")


@app.get("/api/healthz")
def healthz():
    return {"ok": True, "companies": len(COMPANIES), "mazed": bool(MAZED_KEY and MAZED_AGENT)}


@app.get("/api/search")
def api_search(q: str, k: int = 5):
    return search(q, k)


class StartBody(BaseModel):
    meeting_url: str | None = None
    previous_id: str | None = None  # "interview again": compare with this earlier attempt
    manual: bool = False  # typed transcript, no Mazed call (testing / fallback)
    avatar: bool = False  # realistic Tavus avatar; Grok (via /api/llm) is its brain


@app.post("/api/interviews")
async def start(body: StartBody):
    iv = Iv(id=uuid.uuid4().hex[:10])
    if body.previous_id:
        try:
            prev = _get(body.previous_id)
            r = prev.report or {}
            iv.previous_id = prev.id
            iv.previous = {"idea": prev.idea, "verdict": r.get("verdict"),
                           "scores": {k: (v or {}).get("score") for k, v in (r.get("scores") or prev.scores).items()}}
        except HTTPException:
            pass  # unknown earlier attempt: start fresh
    if body.avatar:
        await start_tavus(iv)
    elif not body.manual:
        if not (MAZED_KEY and MAZED_AGENT):
            raise HTTPException(503, "MAZED_API_KEY / MAZED_AGENT_ID not set; use manual mode")
        payload = {"agent_id": MAZED_AGENT, **({"meeting_url": body.meeting_url} if body.meeting_url else {})}
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.post(f"{MAZED}/sessions", headers={"Authorization": f"Bearer {MAZED_KEY}"}, json=payload)
        if r.status_code >= 400:
            log.error("mazed start failed %s: %s", r.status_code, r.text[:500])
            try:
                msg = r.json()["error"]["message"]
            except Exception:  # Mazed sometimes answers with an HTML error page
                msg = f"the video service answered with status {r.status_code}"
            raise HTTPException(502, f"Could not start the video call: {msg}. Try again, or practice by typing.")
        s = r.json()
        iv.session_id, iv.join_url = s["id"], s.get("join_url")
        act(iv, "partner", "idle", "Waiting for you to click Start call")
        asyncio.create_task(poll_mazed(iv))
    else:
        iv.provider = "manual"
        act(iv, "partner", "idle", "Waiting for your answer")
        iv.transcript.append({"role": "agent", "text": "Hi, I'm your partner for today. You have ten minutes. What are you working on?"})
    IVS[iv.id] = iv
    return iv


def _get(iv_id: str) -> Iv:
    if iv_id in IVS:
        return IVS[iv_id]
    f = REPORTS / f"{re.sub(r'[^a-f0-9]', '', iv_id)}.json"
    if f.exists():
        return Iv.model_validate_json(f.read_text(encoding="utf-8"))
    raise HTTPException(404, "no such interview")


class ClientError(BaseModel):
    where: str
    message: str


@app.post("/api/client-error")
def client_error(body: ClientError):
    log.error("client %s: %s", body.where[:100], body.message[:1000])
    return {"ok": True}


@app.get("/api/history")
def history(ids: str):
    """Summaries of earlier interviews (ids comma-separated, kept in the browser)."""
    out = []
    for i in ids.split(",")[:30]:
        try:
            iv = _get(i.strip())
        except HTTPException:
            continue
        out.append({"id": iv.id, "idea": iv.idea, "status": iv.status, "verdict": (iv.report or {}).get("verdict"),
                    "previous_id": iv.previous_id})
    return out


@app.get("/api/interviews/{iv_id}")
def get_iv(iv_id: str):
    return _get(iv_id)


@app.get("/api/interviews/{iv_id}/events")
async def events(iv_id: str):
    iv = _get(iv_id)
    cond = _changed.setdefault(iv.id, asyncio.Condition())

    async def gen():
        # shortcut: each stream lives at most 25 s and the page reconnects, so a code reload never waits on open boards
        deadline = asyncio.get_running_loop().time() + 25
        yield f"data: {iv.model_dump_json()}\n\n"
        while iv.status not in ("done", "failed") and asyncio.get_running_loop().time() < deadline:
            async with cond:
                try:
                    await asyncio.wait_for(cond.wait(), 10)
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
                    continue
            yield f"data: {iv.model_dump_json()}\n\n"
        yield f"data: {iv.model_dump_json()}\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream")


class Say(BaseModel):
    role: str = "end_user"
    text: str


@app.post("/api/interviews/{iv_id}/say")
async def say(iv_id: str, body: Say):
    """Manual mode: append a transcript line and re-score."""
    iv = _get(iv_id)
    iv.transcript.append({"role": body.role, "text": body.text})
    iv.status = "live"
    await publish(iv)
    if body.role == "end_user":
        tasks = [analyze(iv)]
        if not iv.session_id:  # typed mode: Grok plays the partner and asks the next question
            tasks.append(partner_reply(iv))
        await asyncio.gather(*tasks)
    return iv


PARTNER_PROMPT = """You are a Y Combinator partner in a 10-minute interview. Read the transcript and reply with JSON {"text": your next turn}.
Rules: under 25 words, one question at a time, push on vague answers ("give me a number", "who exactly?").
After the founder's first answer, restate the idea in one sentence and ask "Is that right?".
Cover user, insight, market size, progress, team, hardest problem. Never give advice or a verdict. Never use em dashes.
If the founder asks you to look something up, say the team is on it and it will appear on their board, then continue.
If a RESEARCH line appeared since your last turn, mention its key finding in one short sentence before your next question."""


async def partner_reply(iv: Iv):
    act(iv, "partner", "working", "Thinking of the next question")
    await publish(iv)
    out = await grok_json(PARTNER_PROMPT, _transcript_text(iv))
    act(iv, "partner", "idle", "Waiting for your answer")
    if out.get("text"):
        iv.transcript.append({"role": "agent", "text": out["text"]})
        await publish(iv)


class Frame(BaseModel):
    image: str  # data URL (image/jpeg), a camera snapshot taken by the page


SEE_PROMPT = """You are a YC partner on a video call. This is a snapshot of the founder's camera.
Return {"note": null} unless the founder is clearly holding up or showing something about their startup:
a slide, a document, a phone or laptop screen, a product, a prototype, a sketch. Faces, people, selfies, ceilings,
lights, rooms and backgrounds are always null. Also null if it is the same thing as in PREVIOUS.
Otherwise return {"note": one specific observation a partner would make about it, max 20 words}. Never use em dashes."""


@app.post("/api/interviews/{iv_id}/frame")
async def frame(iv_id: str, body: Frame):
    iv = _get(iv_id)
    if iv.busy_frame or iv.status not in ("waiting", "live") or not body.image.startswith("data:image/") or len(body.image) > 3_000_000:
        return {"note": None, "skipped": True}
    iv.busy_frame = True
    act(iv, "vision", "working", "Looking at your camera")
    await publish(iv)
    try:
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post("https://api.x.ai/v1/chat/completions", headers={"Authorization": f"Bearer {XAI_KEY}"}, json={
                "model": MODEL, "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": SEE_PROMPT}, {"role": "user", "content": [
                    {"type": "text", "text": f"PREVIOUS: {iv.seen[-3:]}"}, {"type": "image_url", "image_url": {"url": body.image}}]}]})
            r.raise_for_status()
            note = json.loads(r.json()["choices"][0]["message"]["content"]).get("note")
        if note:
            iv.seen.append(note)
        act(iv, "vision", "idle", "Noted something you showed" if note else "Nothing new on camera")
        await publish(iv)
        return {"note": note}
    except Exception:
        log.warning("vision failed for %s", iv.id, exc_info=True)
        act(iv, "vision", "failed", "Could not read the camera frame")
        await publish(iv)
        return {"note": None}
    finally:
        iv.busy_frame = False


@app.post("/api/interviews/{iv_id}/end")
async def end(iv_id: str):
    iv = _get(iv_id)
    if iv.provider == "tavus":
        try:
            async with httpx.AsyncClient(timeout=20) as c:
                await c.post(f"{TAVUS}/conversations/{iv.session_id}/end", headers={"x-api-key": TAVUS_KEY})
        except Exception:
            log.warning("tavus end failed for %s", iv.id, exc_info=True)
    elif iv.session_id:
        try:
            async with httpx.AsyncClient(timeout=20) as c:
                await c.post(f"{MAZED}/sessions/{iv.session_id}/end", headers={"Authorization": f"Bearer {MAZED_KEY}"})
        except Exception:
            log.warning("mazed end failed for %s", iv.id, exc_info=True)  # still score what we have
    if iv.status not in ("scoring", "done"):
        asyncio.create_task(finish(iv))
    return {"ok": True}


# ---------- Realistic avatar (Tavus): face, voice and listening by Tavus, brain by Grok ----------
VOICE_PROMPT = """You are a Y Combinator partner running a 10-minute mock interview on a live video call. You speak out loud, so talk naturally.
Rules: under 30 words per turn, one question at a time, push on vague answers ("give me a number", "who exactly?").
After the founder's first answer, restate the idea in one sentence and ask "Is that right?".
Cover user, insight, market size, progress, team, hardest problem. Never give advice or a verdict during the call.
If the founder asks you to look something up, say "I've asked the team to dig into that, it will be on your board in a minute", then continue.
Never write the word RESEARCH. If RESEARCH findings are listed below, mention a new key finding in one short sentence before your next question.
Never use em dashes, emojis, markdown or lists. English only."""


async def start_tavus(iv: Iv):
    if not TAVUS_KEY:
        raise HTTPException(503, "The avatar is not set up yet (TAVUS_API_KEY missing). Use the Mazed call or practice by typing.")
    h = {"x-api-key": TAVUS_KEY}
    pal = {"pal_name": "Batchready Partner", "system_prompt": VOICE_PROMPT, "pipeline_mode": "full",
           "default_face_id": TAVUS_FACE,
           "layers": {"llm": {"model": MODEL, "base_url": f"{PUBLIC_URL}/api/llm/{iv.id}", "api_key": LLM_SECRET,
                              "headers": {"ngrok-skip-browser-warning": "1"}}}}
    async with httpx.AsyncClient(timeout=30, headers=h) as c:
        r = await c.post(f"{TAVUS}/pals", json=pal)
        if r.status_code < 400:
            r = await c.post(f"{TAVUS}/conversations", json={
                "pal_id": r.json()["pal_id"], "conversation_name": f"Batchready {iv.id}",
                "custom_greeting": "Hi, I'm your partner for today. You have ten minutes. What are you working on?",
                "properties": {"max_call_duration": 900, "participant_left_timeout": 30, "languages": ["en"]}})
    if r.status_code >= 400:
        log.error("tavus start failed %s: %s", r.status_code, r.text[:500])
        try:
            msg = r.json().get("error") or r.json().get("message")
        except Exception:
            msg = f"status {r.status_code}"
        raise HTTPException(502, f"Could not start the avatar call: {msg}. Try the Mazed call or practice by typing.")
    s = r.json()
    iv.provider, iv.session_id, iv.join_url = "tavus", s["conversation_id"], s.get("conversation_url") or s.get("room_url")
    iv.transcript.append({"role": "agent", "text": "Hi, I'm your partner for today. You have ten minutes. What are you working on?"})
    act(iv, "partner", "idle", "Waiting for you to join the call")


def _text(content) -> str:
    if isinstance(content, list):  # OpenAI content parts
        return " ".join(p.get("text", "") for p in content if isinstance(p, dict))
    return content or ""


@app.post("/api/llm/{iv_id}/chat/completions")
async def avatar_llm(iv_id: str, request: Request):
    """OpenAI-compatible streaming endpoint that Tavus calls for every avatar turn."""
    if request.headers.get("authorization", "") != f"Bearer {LLM_SECRET}":
        raise HTTPException(401, "bad key")
    iv = _get(iv_id)
    body = await request.json()
    raw = body.get("messages", [])
    if raw and raw[0].get("role") == "system":
        raw = raw[1:]  # Tavus's copy of VOICE_PROMPT; we send our own with fresh research
    msgs = [m for m in raw if m.get("role") != "system"]
    # Tavus sends the whole conversation each turn: rebuild our transcript from it (drafted replies leave no duplicates)
    hist = [{"role": "end_user" if m["role"] == "user" else "agent",
             "text": re.sub(r"<(\w+)>.*?</\1>", "", _text(m.get("content")), flags=re.S).strip()}  # drop Tavus tone notes
            for m in msgs if m.get("role") in ("user", "assistant")]
    hist = [h for h in hist if h["text"]]
    if not hist or hist[0]["role"] != "agent":
        hist.insert(0, iv.transcript[0])
    n, tools = 0, []  # keep research lines at the place they appeared
    for m in iv.transcript:
        if m["role"] in ("agent", "end_user"):
            n += 1
        else:
            tools.append((n, m))
    rebuilt = []
    for i, h in enumerate(hist):
        rebuilt += [m for k, m in tools if k == i]
        rebuilt.append(h)
    rebuilt += [m for k, m in tools if k >= len(hist)]
    new_user = sum(h["role"] == "end_user" for h in hist) > sum(m["role"] == "end_user" for m in iv.transcript)
    iv.transcript = rebuilt
    if new_user:
        iv.status = "live"
        act(iv, "partner", "working", "Speaking")
        asyncio.create_task(analyze(iv))
    await publish(iv)
    research = "\n".join(f"RESEARCH {t['title']}: {t.get('result')}" for t in iv.tasks if t.get("status") == "done")
    payload = {"model": MODEL, "stream": True, "temperature": 0.6,
               "messages": [{"role": "system", "content": VOICE_PROMPT + ("\n\n" + research if research else "")}, *raw]}

    async def gen():
        said = []
        try:
            async with httpx.AsyncClient(timeout=60) as c:
                async with c.stream("POST", "https://api.x.ai/v1/chat/completions", json=payload,
                                    headers={"Authorization": f"Bearer {XAI_KEY}"}) as r:
                    async for line in r.aiter_lines():
                        if not line:
                            continue
                        if line.startswith("data: ") and line != "data: [DONE]":
                            try:
                                said.append(json.loads(line[6:])["choices"][0]["delta"].get("content") or "")
                            except Exception:
                                pass
                        yield line + "\n\n"
        except Exception:
            log.exception("avatar llm failed for %s", iv.id)
        text = "".join(said).strip()
        if text:
            iv.transcript.append({"role": "agent", "text": text})
            act(iv, "partner", "idle", "Listening to you")
            await publish(iv)

    return StreamingResponse(gen(), media_type="text/event-stream")


dist = ROOT / "frontend" / "dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True), name="web")
