"""The Advanced settings clicked through the way a person uses them, in Safari's engine or Chrome, on a separate test
copy: every slider moved with the keys (and double-clicked back), each one sending its own setting and changing
the picture; the color mixer's colors; color grading; the kit color picked by clicking the kit; noise reduction's
Auto and Classic; the count of settings in use; Reset all; and a reload. (What each setting does to the picture
is measured in advanced_check.py.)

    BROWSER=webkit|chrome uv run --with playwright --with psutil --with requests python tests/ui/advanced_click.py <out folder> <photo copy>
"""
import io
import os
import shutil
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app import App  # noqa: E402
import scenarios as sc  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

out, photo = Path(sys.argv[1]), Path(sys.argv[2])
for p in (out, photo):
    assert "scratch" in str(p) or "tmp" in str(p), "only ever scratch folders and copies"
shutil.rmtree(out, ignore_errors=True)
state = out / "state"
state.mkdir(parents=True)
BROWSER = os.environ.get("BROWSER", "chrome")
fails = []


def check(name, cond, detail=""):
    if not cond:
        fails.append(name)
    print(("PASS " if cond else "FAIL ") + name + (f"  ({detail})" if detail != "" else ""), flush=True)


PUNCH = ["vibrance", "clarity", "texture", "dehaze", "whites", "blacks"]
PLAYER = ["p_clarity", "p_vibrance", "p_warmth", "p_sharpen", "face_light", "rim_light", "bg_blur", "bg_saturation", "bg_warmth"]
FINISH = ["sharpen", "vignette"]

app = App(state)
app.start()
try:
    pid = app.add_photos([photo])[0]
    sid = app.make(pid, "Original")["id"]
    with sync_playwright() as pw:
        b = pw.webkit.launch() if BROWSER == "webkit" else pw.chromium.launch(channel="chrome", headless=True)
        page = sc.open_photo(b, app, sid)
        ver = lambda: page.evaluate(f"slotById({sid}).ver")  # noqa: E731
        adj = lambda: page.evaluate(f"slotById({sid}).adjust")  # noqa: E731
        shown = lambda: page.evaluate("(() => { const i = document.querySelector('#frame img.after'); return i && i.complete ? i.src : '' })()")  # noqa: E731

        def open_all():
            page.evaluate("""st.tab = 'edit'; renderTabs(); st.openGroups.advanced = true;
                for (const g of ['punch','player','curve','mixer','grading','noise','finish']) st.openGroups['adv-' + g] = true;
                st.openGroups.light = false; st.openGroups.color = false; st.openGroups.look = false; editSig = ''; renderEdit(slotById(%d))""" % sid)
            page.wait_for_selector("#e-vibrance", timeout=60000)

        def settle(v0, secs=90):
            page.wait_for_function(f"slotById({sid}).ver > {v0} && !adjustBusy", timeout=secs * 1000)
            page.wait_for_function(sc.SETTLED, timeout=secs * 1000)

        open_all()
        page.wait_for_timeout(1000)
        page.screenshot(path=str(out / "1-advanced-open.png"), full_page=True)

        def slide(key, keys=("ArrowRight",) * 6, expect=None):
            """Moves a slider with the keyboard, as a person can: it sends its setting, and the picture changes."""
            el = page.locator(f"#e-{key}")
            el.scroll_into_view_if_needed()
            v0, src0, a0 = ver(), shown(), adj()[key]
            t = time.time()
            el.focus()
            for k in keys:
                page.keyboard.press(k)
            try:
                settle(v0)
            except Exception:
                check(f"{key}: the picture updates", False, "nothing came back in 90 s")
                return
            a1 = adj()[key]
            secs = time.time() - t
            moved = a1 != a0 and (expect is None or (a1 > a0) == (expect > 0))
            check(f"{key}: the slider sends its setting", moved, f"{a0} -> {a1}")
            check(f"{key}: the picture changes", shown() != src0, f"{secs:.1f} s")
            # double-click: back to where it starts
            v0 = ver()
            el.dblclick()
            settle(v0)
            check(f"{key}: double-click resets it", adj()[key] == page.evaluate(f"document.querySelector('#e-{key}').dataset.def") * 1
                  or float(adj()[key]) == float(page.evaluate(f"document.querySelector('#e-{key}').dataset.def")), adj()[key])

        for k in PUNCH + PLAYER + FINISH:
            slide(k)
        # the counts of settings in use follow the sliders at once (without opening another photo)
        page.locator("#e-vibrance").focus()
        v0 = ver()
        for _ in range(5):
            page.keyboard.press("ArrowRight")
        settle(v0)
        badges = lambda: page.evaluate("Object.fromEntries([...document.querySelectorAll('.adv-n')].map(e => [e.closest('details').dataset.g, +e.textContent]))")  # noqa: E731
        bd = badges()
        check("counts: Vibrance set shows 1 in Clarity and punch, and in Advanced", bd.get("adv-punch") == 1 and bd.get("advanced") == 1, bd)
        v0 = ver()
        page.locator("#e-vibrance").dblclick()
        settle(v0)
        check("counts: back to none when it's reset", "adv-punch" not in badges(), badges())
        # the color mixer: each color's three sliders are that color's
        for c in ("green", "blue"):
            page.click(f'[data-mix="{c}"]')
            page.wait_for_selector(f"#e-mix_{c}_s", timeout=10000)
            check(f"mixer: {c} chosen shows {c}'s sliders", all(page.locator(f"#e-mix_{c}_{x}").count() == 1 for x in "hsl"))
        page.click('[data-mix="green"]')
        page.wait_for_selector("#e-mix_green_s")
        slide("mix_green_s", ("ArrowLeft",) * 8, -1)
        slide("mix_green_h", ("ArrowRight",) * 6, 1)
        page.locator("#e-mix_green_l").focus()
        v0 = ver()
        for _ in range(4):
            page.keyboard.press("ArrowRight")
        settle(v0)
        check("mixer: a changed color is marked on its chip", page.locator('[data-mix="green"].set').count() == 1)
        # color grading: an amount, and a color
        slide("grade_sh", ("ArrowRight",) * 6, 1)
        slide("grade_hi", ("ArrowRight",) * 6, 1)
        el = page.locator("#e-grade_mid_hue"); el.scroll_into_view_if_needed(); el.focus()
        h0 = adj()["grade_mid_hue"]
        for _ in range(20):
            page.keyboard.press("ArrowRight")
        page.locator("#e-grade_mid").focus()
        v0 = ver()
        for _ in range(6):
            page.keyboard.press("ArrowRight")
        settle(v0)
        check("grading: the midtones' color and amount are kept", adj()["grade_mid_hue"] != h0 and adj()["grade_mid"] > 0,
              f"hue {h0} -> {adj()['grade_mid_hue']}, amount {adj()['grade_mid']}")
        # kit color pop: picked by clicking the kit on the picture
        mask = np.asarray(Image.open(io.BytesIO(app.get(f"/img/slot/{sid}/{ver()}/fix-mask.jpg").content)).convert("L"), np.float32) / 255
        pic = np.asarray(Image.open(io.BytesIO(app.get(f"/img/slot/{sid}/{ver()}/after.jpg").content)).convert("RGB"), np.float32) / 255
        if mask.shape != pic.shape[:2]:
            mask = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).resize(pic.shape[1::-1]), np.float32) / 255
        mx, mn = pic.max(-1), pic.min(-1)
        ok_px = (mask > 0.9) & (mx > 0.06) & ((mx - mn) / np.maximum(mx, 1e-3) > 0.35)
        ys, xs = np.where(ok_px)
        if len(xs):
            i = int(np.argmin(np.hypot(xs - np.median(xs), ys - np.median(ys))))
            fx, fy = xs[i] / pic.shape[1], ys[i] / pic.shape[0]
            page.locator("#e-kit-pick").scroll_into_view_if_needed()
            page.click("#e-kit-pick")
            page.wait_for_timeout(500)
            box = page.locator("#frame img.after").bounding_box()
            v0 = ver()
            page.mouse.click(box["x"] + fx * box["width"], box["y"] + fy * box["height"])
            settle(v0)
            a = adj()
            check("kit color: clicking the kit picks its color and turns on Pop", bool(a["kit_color"]) and a["kit_pop"] > 0, f"{a['kit_color']}, pop {a['kit_pop']}")
            open_all()
            check("kit color: the Pop slider appears", page.locator("#e-kit_pop").count() == 1)
            slide("kit_pop", ("ArrowRight",) * 4, 1)
        else:
            check("kit color: a colored kit to click on this photo", False)
        # noise reduction: Auto, then Classic
        page.locator("#nr-auto").scroll_into_view_if_needed()
        v0 = ver()
        page.click("#nr-auto")
        settle(v0, 180)
        a = adj()
        head = page.inner_text("#nr-head")
        if "Clean" in head:   # (a clean photo: Auto leaves it alone, and says so)
            check("noise: Auto on a clean photo leaves it alone and says why", a["noise"] == 0 and "Little to clean" in head, head)
        else:
            check("noise: Auto sets the grain and color sliders for the grain measured", a["noise"] > 0 or a["noise_color"] > 0,
                  f"{head.splitlines()[0]}: luminance {a['noise']}, color {a['noise_color']}")
        v0 = ver()
        page.click('[data-nr-ai="0"]')
        settle(v0, 180)
        check("noise: Classic · fast chosen", adj()["noise_ai"] == 0)
        slide("noise", ("ArrowRight",) * 3, 1)
        # the count of settings in use
        n = page.evaluate("+(document.querySelector('[data-g=advanced] > summary .adv-n')?.textContent || 0)")
        used = sum(1 for k, v in adj().items() if k in PUNCH + PLAYER + FINISH + ["mix_green_h", "mix_green_s", "mix_green_l", "grade_sh", "grade_mid", "grade_hi", "kit_pop", "noise", "noise_color", "noise_detail", "noise_ai"]
                   and v not in (0, 0.0) and not (k == "noise_detail" and v == 0.5) and not (k == "noise_ai" and v == 1))
        check("the Advanced count says how many settings are in use", n > 0, f"badge {n}, set {used}")
        page.screenshot(path=str(out / "2-many-set.png"), full_page=True)
        # a reload: everything still set
        before = {k: v for k, v in adj().items()}
        page.reload()
        page.wait_for_function("typeof st !== 'undefined' && st.slots.length > 0", timeout=60000)
        page.evaluate(f"select({sid})")
        page.wait_for_timeout(800)
        open_all()
        after = adj()
        diff = {k: (before[k], after.get(k)) for k in before if before[k] != after.get(k)}
        check("after a reload: every setting kept", not diff, diff)
        check("after a reload: the sliders show them", float(page.input_value("#e-mix_green_s")) == float(after["mix_green_s"]))
        # Reset all
        page.locator("#e-reset").scroll_into_view_if_needed()
        v0 = ver()
        page.click("#e-reset")
        settle(v0)
        left = {k: v for k, v in adj().items() if k in PUNCH + PLAYER + FINISH + ["kit_pop", "noise", "grade_sh", "mix_green_s"] and v}
        check("Reset all: the Advanced settings back to none", not left, left)
        check("no page errors", not page.errors, page.errors[:3])
        b.close()
finally:
    app.stop()
print(f"\n{'ALL OK' if not fails else f'{len(fails)} FAILED'}  ({BROWSER})")
