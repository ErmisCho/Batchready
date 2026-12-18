import time

import pytest
from fastapi.testclient import TestClient

import app as appmod
from app import _pick, search


async def fake_grok(system, user, model=None):
    if "next turn" in system:
        return {"text": "So you build delivery notes for construction. Is that right?"}
    if "post-interview" in system:
        return {
            "verdict": "borderline",
            "headline": "Clear idea, thin proof.",
            "scores": {c: {"score": 3, "evidence": None, "note": "ok"} for c in appmod.CRITERIA},
            "improvements": [
                {"title": "Name the user", "detail": "Say who pays. Then say how many." , "inspired_by": None},
                {"title": "Show a number", "detail": "Quote revenue or users. Make it recent." , "inspired_by": None},
                {"title": "Name the insight", "detail": "State what others miss. Tie it to the product." , "inspired_by": None},
            ],
            "one_liner": "Delivery notes for construction crews",
            "next_question": "Who pays you this month?",
            "quality": "should-be-overwritten",
        }
    if "next turn" in system or "your next turn" in system:
        return {"text": "So you build delivery notes for construction. Is that right?"}
    return {
        "idea": "Delivery notes for construction sites",
        "scores": {"clarity": {"score": 3, "evidence": "we build delivery notes", "note": "stated"}},
        "similar": [{"name": "Not A Real Co", "why": "nope"}, {"name": "stripe", "why": "payments"}],
        "tasks": [],
    }


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(appmod, "grok_json", fake_grok)
    appmod.IVS.clear()
    return TestClient(appmod.app)


def test_search_ranks_and_caps():
    hits = search("delivery note construction site materials", k=5)
    assert len(hits) <= 5
    assert hits
    for h in hits:
        assert {"name", "batch", "one_liner"} <= set(h)
    top = " ".join(f"{h['name']} {h['one_liner']}".lower() for h in hits[:3])
    unrelated = search("quantum violin orchestra recital", k=5)
    assert len(unrelated) <= 5
    # a delivery-note query should outrank an unrelated one on construction terms
    delivery = search("delivery note construction", k=8)
    other = search("unrelated saxophone lesson booking", k=8)
    def score_blob(rows):
        blob = " ".join(f"{r['name']} {r['one_liner']}".lower() for r in rows)
        return sum(w in blob for w in ("deliver", "construct", "note", "site", "material"))
    assert score_blob(delivery) >= score_blob(other)
    assert any("construct" in (h["one_liner"] or "").lower() or "deliver" in (h["one_liner"] or "").lower() or "construct" in h["name"].lower() or "deliver" in h["name"].lower() for h in delivery[:5]) or len(delivery) <= 5


def test_pick_filters_case_and_cap():
    cands = [{"name": f"Co{i}", "batch": "W24", "one_liner": "x"} for i in range(8)]
    picks = [{"name": "co1", "why": "a"}, {"name": "Missing", "why": "b"}, {"name": "CO2"}, {"name": "", "why": "z"}]
    picks += [{"name": f"co{i}", "why": "y"} for i in range(3, 8)]
    out = _pick(cands, picks)
    assert len(out) <= 5
    assert all(r["name"].lower() in {c["name"].lower() for c in cands} for r in out)
    assert out[0]["name"] == "Co1"
    assert "Missing" not in [r["name"] for r in out]
    assert _pick(cands, None) == []
    assert _pick(cands, [{"why": "no name"}]) == []


def test_manual_interview_flow(client):
    r = client.post("/api/interviews", json={"manual": True})
    assert r.status_code == 200
    iv = r.json()
    assert iv["transcript"][0]["role"] == "agent"
    assert "partner" in iv["transcript"][0]["text"].lower() or "working on" in iv["transcript"][0]["text"].lower()
    say = client.post(f"/api/interviews/{iv['id']}/say", json={"role": "end_user", "text": "We build delivery notes for construction crews."})
    assert say.status_code == 200
    body = say.json()
    texts = [m["text"] for m in body["transcript"]]
    assert "We build delivery notes for construction crews." in texts
    assert body["idea"]
    assert body["scores"]
    assert any(m["role"] == "agent" and m["text"] != iv["transcript"][0]["text"] for m in body["transcript"])
    # similar names must come from candidates only; fake named a missing company
    assert all(s["name"].lower() != "not a real co" for s in body["similar"])


def test_end_final_report(client):
    iv = client.post("/api/interviews", json={"manual": True}).json()
    client.post(f"/api/interviews/{iv['id']}/say", json={"role": "end_user", "text": "We sell delivery notes to contractors."})
    end = client.post(f"/api/interviews/{iv['id']}/end")
    assert end.status_code == 200
    deadline = time.time() + 5
    status = None
    while time.time() < deadline:
        status = client.get(f"/api/interviews/{iv['id']}").json()
        if status["status"] == "done":
            break
        time.sleep(0.05)
    assert status["status"] == "done"
    assert status["report"]["quality"] == "final"


def test_frame_rejects_non_image(client):
    iv = client.post("/api/interviews", json={"manual": True}).json()
    bad = client.post(f"/api/interviews/{iv['id']}/frame", json={"image": "data:text/plain;base64,aGk="})
    assert bad.status_code == 200
    assert bad.json().get("skipped") is True


def test_interview_again_and_history(client):
    first = client.post("/api/interviews", json={"manual": True}).json()
    client.post(f"/api/interviews/{first['id']}/say", json={"role": "end_user", "text": "We build delivery notes."})
    client.post(f"/api/interviews/{first['id']}/end")
    for _ in range(50):
        if client.get(f"/api/interviews/{first['id']}").json()["status"] == "done":
            break
        time.sleep(0.1)
    again = client.post("/api/interviews", json={"manual": True, "previous_id": first["id"]}).json()
    assert again["previous_id"] == first["id"]
    assert again["previous"]["verdict"] == "borderline"
    hist = client.get(f"/api/history?ids={first['id']},{again['id']},nope").json()
    assert [h["id"] for h in hist] == [first["id"], again["id"]]
    assert client.post("/api/client-error", json={"where": "test", "message": "boom"}).json()["ok"]
