"""Noise reduction (Looks → Advanced → Noise reduction) clicked through in Chrome on a separate test copy,
with a COPY of a high-ISO photo: the grain measured, Auto, AI and Classic, the sliders, Check at 100%
(before: the same edit without noise reduction), undo, and a full-size export (its time and memory).

    uv run --with playwright --with psutil --with requests python tests/ui/noise_click.py <noisy photo copy> <out folder>
"""
import sys, time, io
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from app import App
import scenarios as sc
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from photo_presets import denoise

photo, out = Path(sys.argv[1]), Path(sys.argv[2])
assert "scratch" in str(photo) or "tmp" in str(photo), "only ever a copy"
out.mkdir(parents=True, exist_ok=True)
state = out / "state"; state.mkdir(exist_ok=True)
size0 = photo.stat().st_size
app = App(state); app.start()
errs = []; ok = True
def check(name, cond, detail=""):
    global ok
    ok &= bool(cond); print(("PASS " if cond else "FAIL ") + name, detail, flush=True)
def grain(path):
    return denoise.sigma(np.asarray(Image.open(io.BytesIO(app.get(path).content)).convert("RGB")))
try:
    pids = app.add_photos([photo])
    sid = app.make(pids[0], "Original")["id"]
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", headless=True)
        page = sc.open_photo(b, app, sid)
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.set_viewport_size({"width": 1440, "height": 900})
        page.evaluate(f"""st.tab = 'edit'; renderTabs(); st.openGroups.advanced = true; st.openGroups['adv-noise'] = true;
            st.openGroups.light = false; st.openGroups.color = false; st.openGroups.look = false; editSig = ''; renderEdit(slotById({sid}))""")
        page.wait_for_selector("#nr-head", timeout=60000)
        page.wait_for_function("!document.querySelector('#nr-head').innerText.includes('Measuring')", timeout=60000)
        head = page.locator("#nr-head").inner_text()
        check("the grain is measured on the photo's own pixels, with its ISO", "grain" in head.lower() and "ISO" in head, head.replace("\n", " | "))
        check("the fold has AI, Classic, Luminance, Color, Detail, Auto and Check at 100%",
              all(page.locator(s).count() == 1 for s in ['[data-nr-ai="1"]', '[data-nr-ai="0"]', 'input[data-k="noise"]',
                  'input[data-k="noise_color"]', 'input[data-k="noise_detail"]', "#nr-auto", "#nr-check"]))
        page.locator("#nr-head").scroll_into_view_if_needed()
        page.screenshot(path=str(out / "1-fold.png"))
        # Auto
        ver = page.evaluate(f"slotById({sid}).ver")
        t = time.time()
        page.click("#nr-auto")
        page.wait_for_timeout(600)
        print("   toasts:", page.locator(".toast").all_inner_texts(), flush=True)
        page.wait_for_function(f"slotById({sid}).ver > {ver} && slotById({sid}).adjust.noise > 0", timeout=120000)
        print(f"   Auto (the first AI clean of the preview) took {time.time() - t:.1f} s", flush=True)
        a = page.evaluate(f"slotById({sid}).adjust")
        check("Auto sets luminance and color for the grain", a["noise"] >= 0.5 and a["noise_color"] >= 0.5 and a["noise_ai"] == 1,
              {k: a[k] for k in ("noise", "noise_color", "noise_detail", "noise_ai")})
        # a slider again: instant now
        ver = page.evaluate(f"slotById({sid}).ver")
        t = time.time()
        page.evaluate("""(() => { const r = document.querySelector('input[data-k="noise_detail"]'); r.value = 0.8; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); })()""")
        page.wait_for_function(f"slotById({sid}).ver > {ver}", timeout=60000)
        took = time.time() - t
        check("after that a noise slider is quick", took < 3, f"{took:.2f} s")
        check("Detail took the value", abs(page.evaluate(f"slotById({sid}).adjust.noise_detail") - 0.8) < 1e-6)
        # Classic and back
        page.click('[data-nr-ai="0"]'); page.wait_for_function(f"slotById({sid}).adjust.noise_ai === 0", timeout=60000)
        check("Classic switches the method", page.locator('[data-nr-ai="0"].on').count() == 1)
        page.click('[data-nr-ai="1"]'); page.wait_for_function(f"slotById({sid}).adjust.noise_ai === 1", timeout=60000)
        # Check at 100%
        page.click("#nr-check"); page.wait_for_timeout(800)
        check("Check at 100% zooms in with before and after", page.evaluate("st.zoom.on && st.compare && st.nrCheck"))
        tags = page.locator("#frame .tag.l").inner_text() + " / " + page.locator("#frame .tag.r").inner_text()
        check("labelled without and with noise reduction", "Without noise reduction" in tags and "With noise reduction" in tags, tags)
        t = time.time()
        page.wait_for_function("document.querySelector('#frame img.after').src.includes('/img/zoom/') && document.querySelector('#frame img.before').src.includes('/plain.jpg')", timeout=240000)
        print(f"   100% pictures in {time.time() - t:.1f} s", flush=True)
        page.wait_for_timeout(800)
        page.screenshot(path=str(out / "2-check-100.png"))
        ver = page.evaluate(f"slotById({sid}).ver")
        g_after, g_plain = grain(f"/img/zoom/{sid}/{ver}/after.jpg"), grain(f"/img/zoom/{sid}/{ver}/plain.jpg")
        check("at 100% the grain is much lower with it than without", g_after < 0.45 * g_plain, f"{g_plain:.2f} -> {g_after:.2f}")
        page.click("#nr-check"); page.wait_for_timeout(600)
        check("clicking it again goes back to the whole picture", not page.evaluate("st.zoom.on || st.nrCheck"))
        # undo
        page.keyboard.press("Meta+z"); page.wait_for_timeout(2500)
        check("⌘Z undoes", page.evaluate(f"slotById({sid}).adjust.noise_ai") == 0, page.evaluate(f"slotById({sid}).adjust.noise_ai"))
        page.keyboard.press("Meta+Shift+z"); page.wait_for_timeout(2500)
        check("no page errors", not errs, errs[:3])
        b.close()
    # full-size export: the AI on every pixel
    dest = out / "export"
    app.mark()
    t = time.time()
    task = app.post("/api/export", {"ids": [sid], "how": "files", "kind": "jpeg", "folder": str(dest)})
    while True:
        tk = next((x for x in app.state_now().get("tasks", []) if x["id"] == task["id"]), None)
        if tk is None or tk.get("state") in ("done", "failed"):
            break
        time.sleep(2)
    files = list(dest.rglob("*.jp*g"))
    print(f"   export took {time.time() - t:.0f} s, peak memory {app.peak:.1f} GB", flush=True)
    check("the full-size export is made", files, tk)
    if files:
        im = np.asarray(Image.open(files[0]).convert("RGB"))
        check("full size", max(im.shape) >= 6000, im.shape)
        g = denoise.sigma(im)
        check("and clean at full size", g < 3.5, f"grain {g:.2f} (the RAW as developed: about 7)")
        Image.fromarray(im[1800 - 300:1800 + 300, 4080 - 300:4080 + 300]).save(out / "3-export-crop.png")
    check("memory stayed under 10 GB (16 GB Macs)", app.peak < 10, f"{app.peak:.1f} GB")
    check("the photo copy is untouched", photo.stat().st_size == size0)
finally:
    app.stop()
print("ALL OK" if ok else "SOME FAILED")
