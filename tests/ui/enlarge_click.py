"""The Culling tab's AI detail enlarger, clicked through in Chrome on a separate test copy, on a scratch
folder of photo COPIES: crops exported at "Same size as the camera photo" with "Enlarge them with AI
detail" (big crops too: drawn in bands), the labels, the time it says, the export note and the files.

    uv run --with playwright --with psutil --with requests python tests/ui/enlarge_click.py <event copy> <out folder>
"""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from app import App
from PIL import Image
from playwright.sync_api import sync_playwright

event, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
state = out / "state"; state.mkdir(exist_ok=True)
assert "scratch" in str(event) or "tmp" in str(event), "only ever a scratch copy"
env_ok = []
def ok(what, cond, more=""):
    env_ok.append(bool(cond)); print(("OK   " if cond else "FAIL ") + what + (f": {more}" if more else ""), flush=True)

app = App(state); app.start()
try:
    sid = app.post("/api/cull/shoots", {"folders": [str(event)]})["id"]
    while not next(s for s in app.get("/api/cull/state").json()["shoots"] if s["id"] == sid)["pass1"]:
        time.sleep(1)
    n = len(list(event.glob("*.JPG")))
    # tight crops for camera size (the photo's own shape): 2.9 MP (3.3x) and 8.2 MP (2x; plain before, over 4 MP)
    boxes = [[0.35, 0.35, 0.65, 0.65], [0.25, 0.25, 0.75, 0.75]]
    app.post(f"/api/cull/shoots/{sid}/mark", {"items": [{"id": i, "flag": "keep", "crop": {"original": boxes[i % 2]}} for i in range(n)]})
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", headless=True)
        page = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.add_init_script("localStorage.setItem('app.cull.revealed', JSON.stringify({%d: 1}))" % sid)
        page.goto(app.base); page.wait_for_timeout(1200)
        page.click('.modes button[data-mode="cull"]'); page.wait_for_timeout(2500)
        page.click("#cu-fin"); page.wait_for_timeout(1500)
        page.click('[data-what="crop"]'); page.wait_for_timeout(500)
        page.click("#fin-more"); page.wait_for_timeout(500)
        page.click('[data-where="original"]'); page.wait_for_timeout(800)
        fits = page.inner_text(".cu-fits")
        ok("the choice says AI detail, with a time", "Enlarge them with AI detail" in fits and "about" in fits, fits.replace("\n", " | "))
        ok("no 'softer' wording left", "softer" not in fits.lower() or "Widen" in fits)
        page.click('input[name="fin-fit"][value="enlarge"]'); page.wait_for_timeout(800)
        labels = page.eval_on_selector_all(".cu-crops .cu-lab", "es => es.map(e => e.textContent)")
        ok("each crop says AI-enlarged", labels and all("AI-enlarged" in l for l in labels), labels)
        base = app.memory()
        page.screenshot(path=str(out / "1-finish.png"))
        app.mark(); t = time.time()
        page.click("#fin-go")
        page.wait_for_function("(() => { const s = document.querySelector('.ai-used'); return !!s })()", timeout=900000)
        took = time.time() - t
        note = page.inner_text(".ai-used")
        ok("the export note says the AI enlarger sharpened both", "AI detail enlarger sharpened 2 files" in note and "plain" not in note, note)
        page.screenshot(path=str(out / "2-done.png"))
        ok("the whole export stayed under 9 GB (a 16 GB Mac)", app.peak < 9, f"app {base:.1f} GB idle, peak {app.peak:.1f} GB, {took:.0f} s")
        ok("no page errors", not errs, errs[:3])
    made = sorted(p for p in event.parent.rglob("*.jpg") if "Culled" in str(p.parent))
    src = Image.open(next(event.glob("*.JPG"))).size
    ok("files made at camera size", made and all(Image.open(p).size in (src, src[::-1]) for p in made), [p.name for p in made])
finally:
    app.stop()
print("ALL OK" if all(env_ok) else "SOMETHING FAILED")
