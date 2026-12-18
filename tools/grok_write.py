"""Ask Grok to write files from a brief: python tools/grok_write.py <brief.md> <context files...>
Grok returns JSON {"files": {"path": "content"}}; each path is written relative to the repo root."""
import json, os, sys, pathlib, httpx
root = pathlib.Path(__file__).resolve().parent.parent
for line in (root / ".env").read_text(encoding="utf-8").splitlines():
    if "=" in line: k, v = line.split("=", 1); os.environ.setdefault(k.strip(), v.strip())
brief = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
ctx = "\n\n".join(f"=== {p} ===\n{pathlib.Path(p).read_text(encoding='utf-8')[:20000]}" for p in sys.argv[2:])
r = httpx.post("https://api.x.ai/v1/chat/completions", timeout=300, headers={"Authorization": f"Bearer {os.environ['GROK_KEY']}"}, json={
    "model": os.getenv("GROK_WRITER_MODEL", "grok-4.7"), "response_format": {"type": "json_object"},
    "messages": [{"role": "system", "content": 'You write project files. Reply with JSON {"files": {"relative/path": "full file content"}} and nothing else.'},
                 {"role": "user", "content": f"BRIEF:\n{brief}\n\nCONTEXT:\n{ctx}"}]})
r.raise_for_status()
raw = json.loads(r.json()["choices"][0]["message"]["content"])
files = raw.get("files") or {k: v for k, v in raw.items() if isinstance(v, str) and "/" in k or k.endswith((".html", ".md", ".py"))}
if not files: print("no files in reply; keys:", list(raw)[:10])
for rel, content in files.items():
    p = (root / rel).resolve()
    assert root in p.parents, f"refusing to write outside repo: {rel}"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content.replace("\u2014", ", "), encoding="utf-8")  # org rule: no em dashes
    print("wrote", rel, len(content), "chars")
