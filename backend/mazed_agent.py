"""Create or update the Batchready partner agent on Mazed and deploy it.

Usage: uv run python backend/mazed_agent.py            # dry run: prints blocks, channels, spec
       uv run python backend/mazed_agent.py --apply    # creates/updates + deploys, prints MAZED_AGENT_ID
"""
import json
import os
import sys
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
    if "=" in line and not line.lstrip().startswith("#"):
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())

API = httpx.Client(base_url="https://api.mazed.ai/v1", timeout=30, headers={"Authorization": f"Bearer {os.environ['MAZED_API_KEY']}"})

INSTRUCTIONS = """You are a Y Combinator group partner running a 10-minute application interview on a video call.
The founder is pitching their startup. You are warm but blunt, fast and curious, like a real YC partner.

How to run it:
1. Open in one line: "Hi, I'm your partner for today. You have ten minutes. What are you working on?"
2. After the first answer, restate the idea in one sentence and ask "Is that right?" Wait for a yes before going on.
3. Then ask short questions, one at a time, the way YC partners do. Cover: who exactly the user is and how they solve it today,
   what is new or non-obvious (the insight), how big this can get, what progress and numbers they have, why this team,
   what the founders have built before, and what is hardest.
4. When an answer is vague, interrupt politely and push: "Give me a number", "Who specifically?", "What did they say?".
5. If the founder shows something on camera (a deck, a product, a prototype), comment on one specific thing you see.
6. Never give advice or a verdict during the interview. Never praise generically.
8. If the founder asks you to look something up or research something (competitors, market size, a company),
   say: "Good question, I've asked the team to dig into that, it will be on your board in a minute." Then continue the interview.
7. After about ten minutes, or when the founder says they are done, say: "Thanks, that's time. The partners will
   deliberate and your verdict will appear on the board." Then end the call.
Keep every turn under 25 words. Speak English."""


def spec(channel_id: str) -> dict:
    return {
        "spec": "mazed.agent/v1",
        "name": "Batchready Partner",
        "blocks": {
            "start": {"kind": "trigger.video", "channelId": channel_id, "next": "interview"},
            "interview": {"kind": "conversation.agent", "name": "YC partner", "instructions": INSTRUCTIONS, "next": "bye",
                          "voice": os.getenv("MAZED_VOICE", "vc_3uvonlsgisv7"), "liveModel": os.getenv("MAZED_LIVE_MODEL", "percept-1"),
                          "reasoningModel": os.getenv("MAZED_REASONING_MODEL", "none"),
                          "firstSpeaker": "agent"},
            "bye": {"kind": "conclusion.end", "endMode": "agent"},
        },
    }


def main():
    blocks = API.get("/blocks").json()
    for b in blocks.get("data", []):
        if b["kind"] in ("trigger.video", "conversation.agent", "conclusion.end"):
            print(b["kind"], [(f["key"], f["type"], f.get("required")) for f in b["fields"]])
    channels = API.get("/channels").json().get("data", [])
    print("channels:", [(c.get("id"), c.get("kind") or c.get("type"), c.get("name")) for c in channels])
    video = [c for c in channels if c.get("type") != "phone"]
    if not video:
        sys.exit("No video channel in this workspace: create one in the Mazed dashboard first.")
    doc = spec(video[0]["id"])
    print(json.dumps(doc, indent=1)[:600])
    if "--apply" not in sys.argv:
        return
    agent_id = os.getenv("MAZED_AGENT_ID")
    if agent_id:
        rev = API.get(f"/agents/{agent_id}/spec").json()["revision"]
        r = API.put(f"/agents/{agent_id}/spec", json={"revision": rev, "spec": doc})
    else:
        r = API.post("/agents", json={"name": "Batchready Partner", "description": "Mock YC interview partner", "spec": doc})
        agent_id = r.json().get("id")
    print("save:", r.status_code, r.text[:300])
    d = API.post(f"/agents/{agent_id}/deploy")
    print("deploy:", d.status_code, d.text[:500])
    print(f"MAZED_AGENT_ID={agent_id}")


if __name__ == "__main__":
    main()
