"""Culling's Finish page clicked through in Chrome on a separate test copy, on a scratch folder of photo
COPIES: only No edits and AI touch-up are offered, and crops are changed right on the thumbnails
(drag to move, corner to resize, click to place, scroll, undo, open big), kept after a reload and used
by the export.

    uv run --with playwright --with psutil --with requests python tests/ui/inline_crop_click.py <event copy> <out folder>
"""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from app import App
from playwright.sync_api import sync_playwright

event, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
state = out / "state"; state.mkdir(exist_ok=True)
assert "scratch" in str(event) or "tmp" in str(event), "only ever a scratch copy"
res = []
def ok(what, cond, more=""):
    res.append(bool(cond)); print(("OK   " if cond else "FAIL ") + what + (f": {more}" if more else ""), flush=True)

app = App(state); app.start()
try:
    sid = app.post("/api/cull/shoots", {"folders": [str(event)]})["id"]
    while not next(s for s in app.get("/api/cull/state").json()["shoots"] if s["id"] == sid)["pass1"]:
        time.sleep(1)
    n = len(list(event.glob("*.JPG")))
    app.post(f"/api/cull/shoots/{sid}/mark", {"items": [{"id": i, "flag": "keep"} for i in range(n)]})
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", headless=True)
        page = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.add_init_script("localStorage.setItem('app.cull.revealed', JSON.stringify({%d: 1})); localStorage.setItem('app.cull.looks', JSON.stringify(['A','C']))" % sid)
        page.goto(app.base); page.wait_for_timeout(1200)
        page.click('.modes button[data-mode="cull"]'); page.wait_for_timeout(2500)
        def finish():
            page.click("#cu-fin"); page.wait_for_timeout(1200)
            page.click('[data-what="crop"]'); page.wait_for_timeout(400)
            page.click('[data-where="instagram"]'); page.wait_for_timeout(600)
        finish()
        looks = page.eval_on_selector_all(".cu-look b", "es => es.map(e => e.textContent)")
        ok("only No edits and AI touch-up offered", looks == ["No edits", "AI touch-up"], looks)
        ok("an old Natural/Punchy choice falls back to No edits", page.evaluate("[...cuFin().looks].join()") == "O")
        box = lambda i: page.evaluate(f"(() => {{ const c = document.querySelector('[data-box=\"{i}\"]'); return [parseFloat(c.style.left), parseFloat(c.style.top), parseFloat(c.style.width), parseFloat(c.style.height)]; }})()")
        saved = lambda i: page.evaluate(f"(cuP({i}).crop || {{}}).instagram || null")
        cell = page.locator('[data-cc="0"] .im'); cell.evaluate("e => e.scrollIntoView({block: 'center'})"); page.wait_for_timeout(300)  # (not under the Make bar)
        r = cell.bounding_box(); b0 = box(0)
        page.screenshot(path=str(out / "1-before.png"))
        # move: drag the box 30 px right
        cx, cy = r["x"] + r["width"] * (b0[0] + b0[2] / 2) / 100, r["y"] + r["height"] * (b0[1] + b0[3] / 2) / 100
        page.mouse.move(cx, cy); page.mouse.down(); page.mouse.move(cx + 15, cy, steps=4); page.mouse.move(cx + 30, cy, steps=4); page.mouse.up()
        page.wait_for_timeout(1200)
        b1 = box(0); s = saved(0)
        ok("drag moves the crop", b1[0] > b0[0] + 3 and abs(b1[2] - b0[2]) < 0.5, f"{b0} -> {b1}")
        ok("the moved crop is saved as yours", s and abs(s[0] * 100 - b1[0]) < 0.5, s)
        lab = page.inner_text('[data-cc="0"] .cu-lab')
        ok("its label says your crop", "Your crop" in lab, lab)
        top = page.inner_text(".cu-sum")
        ok("the counts at the top follow", "Your crop" in top, top.replace("\n", " "))
        # resize: drag the corner handle up-left (smaller), the same shape
        page.hover('[data-box="0"]'); h = page.locator('[data-box="0"] .h').bounding_box()
        hx, hy = h["x"] + h["width"] / 2, h["y"] + h["height"] / 2
        page.mouse.move(hx, hy); page.mouse.down(); page.mouse.move(hx - 20, hy - 20, steps=6); page.mouse.up(); page.wait_for_timeout(1200)
        b2 = box(0); s2 = saved(0)
        ratio = lambda bb: (bb[2] * r["width"]) / (bb[3] * r["height"])
        ok("the corner resizes it, same shape", b2[2] < b1[2] - 2 and abs(ratio(b2) - ratio(b1)) < 0.02, f"{b1} -> {b2}")
        ok("the new size is saved", s2 and abs((s2[2] - s2[0]) * 100 - b2[2]) < 0.5)
        # click on the photo: the crop goes there
        page.mouse.click(r["x"] + r["width"] * 0.85, r["y"] + r["height"] * 0.5); page.wait_for_timeout(1200)
        b3 = box(0)
        ok("a click on the photo puts the crop there", abs(b3[0] + b3[2] / 2 - 85) < 1 or b3[0] + b3[2] >= 99.5, b3)
        # scroll on it: bigger
        page.mouse.move(r["x"] + r["width"] * (b3[0] + b3[2] / 2) / 100, r["y"] + r["height"] * (b3[1] + b3[3] / 2) / 100)
        for _ in range(4):
            page.mouse.wheel(0, 100); page.wait_for_timeout(60)
        page.wait_for_timeout(1200); b4 = box(0)
        ok("scrolling on it resizes it", b4[2] > b3[2] + 1, f"{b3} -> {b4}")
        page.screenshot(path=str(out / "2-after.png"))
        # undo once: the scroll comes back off
        page.keyboard.press("Meta+z"); page.wait_for_timeout(1200)
        ok("undo takes the last change back", abs(box(0)[2] - b3[2]) < 0.5, box(0))
        ok("the page didn't jump away from the crops", page.evaluate("document.querySelector('.cu-fin').scrollTop") > 0)
        # kept after a reload
        want = saved(0)
        page.reload(); page.wait_for_timeout(1500); page.click('.modes button[data-mode="cull"]'); page.wait_for_timeout(2000); finish()
        moved_name, moved_box = page.evaluate("cuP(0).name"), saved(0)
        ok("the crop is kept after a reload", saved(0) and all(abs(a - c) < 1e-3 for a, c in zip(saved(0), want)), saved(0))
        # the magnifier opens it big
        page.hover('[data-cc="1"]'); page.click('[data-big="1"]'); page.wait_for_timeout(1500)
        ok("the magnifier opens it big with its crop", page.evaluate("cu.view") == "one" and page.locator("#cu-crop").count() == 1)
        page.click("#cu-adjust-done"); page.wait_for_timeout(1200)
        # make them: just the crop
        page.click("#fin-go")
        page.wait_for_selector(".cu-done", timeout=300000)
        ok("no page errors", not errs, errs[:3])
    made = sorted(p.name for p in event.parent.rglob("*.jpg") if "Culled" in str(p.parent))
    ok("files made as crop-only", made and all(m.endswith("_crop-only.jpg") for m in made), made)
    import numpy as np
    from PIL import Image, ImageOps
    src = event / moved_name
    f0 = next(p for p in event.parent.rglob("*_crop-only.jpg") if p.name.startswith(src.stem))
    got = Image.open(f0).convert("RGB")
    ok("made at Instagram size", got.size == (1080, 1350), got.size)
    full = ImageOps.exif_transpose(Image.open(src)).convert("RGB"); W, H = full.size
    def region(bx):
        return np.asarray(full.crop((round(bx[0] * W), round(bx[1] * H), round(bx[2] * W), round(bx[3] * H))).resize(got.size), np.float32)
    g = np.asarray(got, np.float32)
    d_moved = np.abs(g - region(moved_box)).mean()
    other = [max(0.0, moved_box[0] - 0.3), moved_box[1], max(0.0, moved_box[0] - 0.3) + moved_box[2] - moved_box[0], moved_box[3]]
    d_other = np.abs(g - region(other)).mean()
    ok("the file is the moved crop", d_moved < 6 and d_moved < d_other / 2, f"{d_moved:.1f} vs {d_other:.1f} elsewhere")
finally:
    app.stop()
print("ALL OK" if all(res) else "SOMETHING FAILED")
