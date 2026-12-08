"""The Mute tab (video noise reduction) clicked through in Chrome on a separate test copy, on a scratch folder
of COPIES of clips: adding starts nothing, the before/after picture (whole frame and 100%), the sliders, the
method, Try 3 seconds with the AI, Use on all + Mute all, Stop (nothing half-made left), the x and Undo.

    uv run --with playwright --with psutil --with requests python tests/ui/mute_click.py <folder of clip copies> <out folder>

The folder: test4k.mov (4K, noisy) and IMG_6932.mp4 (720p, real noise, with sound).
"""
import io, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app import App
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from photo_presets import denoise, mute

src, out = Path(sys.argv[1]), Path(sys.argv[2])
assert "scratch" in str(src) or "tmp" in str(src), "only ever a scratch copy"
out.mkdir(parents=True, exist_ok=True)
state = out / "state"; state.mkdir(exist_ok=True)
before = {p.name: p.stat().st_size for p in src.iterdir() if p.is_file()}
app = App(state); app.start()
ok = True
def check(name, cond, detail=""):
    global ok
    ok &= bool(cond); print(("PASS " if cond else "FAIL ") + name, detail, flush=True)
def files():
    return {f["name"]: f for f in app.get("/api/mute/state").json()["files"]}
def wait(cond, timeout=900):
    t = time.time()
    while time.time() - t < timeout:
        fs = files()
        if cond(fs):
            return fs
        time.sleep(1)
    return None
def grain_of(url):
    return denoise.sigma(np.asarray(Image.open(io.BytesIO(app.get(url).content)).convert("RGB")))

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", headless=True)
        page = b.new_page(viewport={"width": 1440, "height": 900})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(app.base); page.wait_for_timeout(1200)
        check("there's a Mute tab", page.locator('.modes button[data-mode="mute"]').inner_text().strip().lower() == "mute")
        page.click('.modes button[data-mode="mute"]'); page.wait_for_timeout(1500)
        hello = page.locator("#mu-main").inner_text()
        check("its first page says it's the picture's noise, not the sound", "Not the sound" in hello and "Try 3 seconds" in hello)
        page.screenshot(path=str(out / "1-hello.png"))
        app.post("/api/mute/add", {"paths": [str(src)]})
        page.evaluate("muRefresh().then(() => muLoad(mu.files[0].id))"); page.wait_for_timeout(3000)
        fs = files()
        check("adding starts nothing", len(fs) == 2 and all(f["state"] == "new" for f in fs.values()), {n: f["state"] for n, f in fs.items()})
        # the noisy 4K clip: the AI preview, before and after
        kid = fs["test4k.mov"]["id"]
        page.click(f'.ck-row[data-mu="{kid}"]'); page.wait_for_timeout(1500)
        print("   4K wait note:", page.locator("#mu-wait-t").inner_text() if page.locator("#mu-wait").is_visible() else "(none)", flush=True)
        t = time.time()
        page.wait_for_function("document.querySelector('#mu-after')?.naturalWidth > 0 && document.querySelector('#mu-before')?.naturalWidth > 0 && document.querySelector('#mu-wait').hidden", timeout=300000)
        print(f"   the 4K preview (the AI on that moment) took {time.time() - t:.1f} s", flush=True)
        check("the 4K clip reads as heavy grain", "heavy" in page.locator(".mu-grain").inner_text().lower(), page.locator(".mu-grain").inner_text())
        box = page.locator("#mu-pic").bounding_box()
        page.mouse.click(box["x"] + box["width"] * 0.62, box["y"] + box["height"] * 0.5); page.wait_for_timeout(500)
        page.wait_for_function("document.querySelector('#mu-after')?.src.includes('view=full') && document.querySelector('#mu-after').complete", timeout=120000)
        page.wait_for_timeout(1500)
        page.screenshot(path=str(out / "2a-4k-100.png"))
        aft = page.evaluate("document.querySelector('#mu-after').src"); bef = page.evaluate("document.querySelector('#mu-before').src")
        ga, gb = grain_of(aft.replace(app.base, "")), grain_of(bef.replace(app.base, ""))
        check("at 100% the muted picture has much less grain", ga < 0.45 * gb, f"{gb:.2f} -> {ga:.2f}")
        # the phone clip: the picture, before and after
        lid = fs["IMG_6932.mp4"]["id"]
        page.click(f'.ck-row[data-mu="{lid}"]'); page.wait_for_timeout(2000)
        side = page.locator("#mu-side").inner_text()
        check("AI · full detail is the method, with this clip's time", "AI · full detail" in side and "This clip: about" in side)
        check("on an HD clip, AI · faster says it's the same", "Same as full detail on HD clips" in side)
        grain_pill = page.locator(".mu-grain").inner_text()
        print("   grain:", grain_pill, "| facts:", page.locator(".ck-facts").inner_text(), flush=True)
        t = time.time()
        page.wait_for_function("document.querySelector('#mu-after')?.naturalWidth > 0 && document.querySelector('#mu-before')?.naturalWidth > 0", timeout=240000)
        page.wait_for_timeout(500)
        print(f"   the first preview (the AI on this moment) took {time.time() - t:.1f} s", flush=True)
        check("the wait note goes once it's made", page.locator("#mu-wait").is_hidden())
        page.screenshot(path=str(out / "2-fit.png"))
        # the line
        box = page.locator("#mu-pic").bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2); page.mouse.down()
        page.mouse.move(box["x"] + box["width"] * 0.25, box["y"] + box["height"] / 2, steps=6); page.mouse.up()
        check("dragging the line moves it", abs(page.evaluate("mu.split") - 25) < 3, page.evaluate("mu.split"))
        # 100%
        page.mouse.click(box["x"] + box["width"] * 0.6, box["y"] + box["height"] * 0.4); page.wait_for_timeout(500)
        page.wait_for_function("document.querySelector('#mu-after')?.src.includes('view=full')", timeout=120000)
        check("clicking the picture shows that spot at 100%", page.evaluate("mu.view") == "full")
        page.wait_for_timeout(1000)
        page.screenshot(path=str(out / "3-100.png"))
        # a slider: instant now
        old = page.evaluate("document.querySelector('#mu-after').src")
        t = time.time()
        page.evaluate("""(() => { const r = document.querySelector('#mu-noise_detail'); r.value = 0.9; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); })()""")
        page.wait_for_function(f"document.querySelector('#mu-after').src !== {old!r}", timeout=60000)
        check("a slider shows its change quickly", time.time() - t < 4, f"{time.time() - t:.1f} s")
        page.wait_for_timeout(800)
        check("the setting is kept for the clip", abs(app.get(f"/api/mute/file/{lid}").json()["settings"]["noise_detail"] - 0.9) < 1e-6)
        # Try 3 seconds with the AI
        page.click("#mu-try"); page.wait_for_timeout(1500)
        check("Try 3 seconds starts, with progress", page.locator(".mu-progress").count() == 1)
        page.screenshot(path=str(out / "4-trying.png"))
        t = time.time()
        fs = wait(lambda fs: fs["IMG_6932.mp4"]["state"] == "new" and fs["IMG_6932.mp4"].get("made"), 900)
        took = time.time() - t
        made = fs and fs["IMG_6932.mp4"]["made"]
        check("the 3-second try is made, with the AI", made and made["sample"] and Path(made["path"]).exists(), f"{took:.0f} s")
        if made:
            o = mute.probe(made["path"])
            check("3 seconds, 10-bit HEVC, with the sound", abs(o.duration - 3) < 0.2 and o.bits == 10 and o.audio, (o.duration, o.bits, o.audio))
            check("in a Muted folder next to the clip", Path(made["path"]).parent == src / "Muted", made["path"])
        page.wait_for_timeout(2000)
        check("Made from this clip lists it, with Play and Show in Finder", "3-second try" in page.locator("#mu-made").inner_text()
              and page.locator("[data-mu-open]").count() >= 1)
        page.screenshot(path=str(out / "5-made.png"))
        # Motion only, Use on all, Mute all
        page.click('[data-mu-method="motion"]'); page.wait_for_timeout(800)
        check("Motion only is picked", app.get(f"/api/mute/file/{lid}").json()["settings"]["method"] == "motion")
        page.click("#mu-useall"); page.wait_for_timeout(1000)
        check("Use on all puts it on both", all(app.get(f"/api/mute/file/{f['id']}").json()["settings"]["method"] == "motion" for f in files().values()))
        page.click("#mu-all"); page.wait_for_timeout(1500)
        fs = wait(lambda fs: all(f["state"] == "new" and f.get("muted") for f in fs.values()), 900)
        check("Mute all mutes both clips", fs is not None, {n: (f["state"], f.get("muted")) for n, f in files().items()})
        muted = sorted(p.name for p in (src / "Muted").iterdir())
        print("   Muted folder:", muted, flush=True)
        # Stop: the 4K clip with the AI, stopped part way
        kid = files()["test4k.mov"]["id"]
        import requests
        requests.put(app.base + f"/api/mute/file/{kid}/settings", json={"method": "ai"}, timeout=30)
        page.click(f'.ck-row[data-mu="{kid}"]'); page.wait_for_timeout(1500)
        page.click("#mu-go"); page.wait_for_timeout(1000)
        wait(lambda fs: fs["test4k.mov"]["state"] == "now", 60)
        page.wait_for_timeout(8000)
        page.click("#mu-stop-one"); page.wait_for_timeout(500)
        fs = wait(lambda fs: fs["test4k.mov"]["state"] == "new", 120)
        left = [p.name for p in (src / "Muted").iterdir() if ".part" in p.name]
        check("Stop stops it and leaves nothing half-made", fs is not None and not left and
              len([p for p in (src / "Muted").iterdir() if p.name.startswith("test4k muted")]) == 1, left)
        # the x and Undo
        n = len(files())
        page.hover(f'.ck-row[data-mu="{kid}"]'); page.click(f'.ck-row[data-mu="{kid}"] .ck-x'); page.wait_for_timeout(1200)
        check("the x takes a clip out of the list", len(files()) == n - 1)
        page.locator(".toast button", has_text="Undo").first.click(); page.wait_for_timeout(1500)
        check("Undo puts it back", len(files()) == n)
        check("no page errors", not errors, errors[:3])
        b.close()
    after = {p.name: p.stat().st_size for p in src.iterdir() if p.is_file()}
    check("the clip copies are untouched", before == after)
finally:
    app.stop()
print("ALL OK" if ok else "SOME FAILED")
