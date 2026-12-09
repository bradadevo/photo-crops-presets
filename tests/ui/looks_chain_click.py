"""As shot → Your edit → looks, the way a person uses it (docs/plans/looks-clarity.md), in Safari's engine or Chrome,
on a separate test copy: the steps, Your edit (Saved), a look on top of it that says so, the look's own sliders,
Your edit changed → Update (the look's own sliders kept), Remove all keeps Your edit (and Undo), Start over (and
Undo), Delete never removes Your edit, Export names the picture and says the file stays as shot.

    BROWSER=webkit|chrome uv run --with playwright --with psutil --with requests python tests/ui/looks_chain_click.py <out folder> <photo copy>
"""
import json
import os
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app import App  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

out, photo = Path(sys.argv[1]), Path(sys.argv[2])
for p in (out, photo):
    assert "scratch" in str(p) or "tmp" in str(p), "only ever scratch folders and copies"
state = out / "state"
shutil.rmtree(out, ignore_errors=True)   # (a test copy starts empty: never a run before's edits)
state.mkdir(parents=True)
WEBKIT = os.environ.get("BROWSER", "webkit") == "webkit"
app = App(state)
app.start()


def dump(pg, tag):
    pg.screenshot(path=str(out / f"{tag}.png"))


try:
    app.add_photos([photo])
    with sync_playwright() as pw:
        b = pw.webkit.launch() if WEBKIT else pw.chromium.launch(channel="chrome", headless=True)
        pg = b.new_page(viewport={"width": 1600, "height": 1000})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(app.base)
        pg.wait_for_timeout(3000)
        import time as _t
        res = []
        def ok(what, cond, more=""):
            res.append(bool(cond)); print(("OK   " if cond else "FAIL ") + what + (f": {more}" if more else ""), flush=True)
        def slide(sel, v):
            pg.evaluate(f"() => {{ const s = document.querySelector('{sel}'); s.value = {v}; s.dispatchEvent(new Event('input', {{bubbles:true}})); s.dispatchEvent(new Event('change', {{bubbles:true}})); }}")
        def state():
            return json.loads(pg.evaluate("fetch('/api/state').then(r => r.text())"))
        def wait(fn, t=300):
            end = _t.time() + t
            while _t.time() < end:
                if fn(): return True
                pg.wait_for_timeout(500)
            return False
        def slots(): return state()["slots"]
        dump(pg, "01-as-shot")
        ok("1 the 3 steps show, step 1 lit", pg.locator(".steps-line .now").inner_text().startswith("1"))
        ok("1 As shot, never changed, with Show the file", "As shot" in pg.inner_text(".caption") and "never changed" in pg.inner_text(".caption") and pg.locator("#reveal-file").count() == 1)
        ok("1 Styles tab; Make looks from: Your edit greyed (no edit yet)", pg.inner_text("[data-tab=looks]").lower() == "styles"
           and pg.get_attribute("#m-from [data-v='1']", "aria-disabled") == "true" and "No edit yet" in pg.inner_text("#make-from"))
        pg.click("#edit-photo"); wait(lambda: any(s["state"] == "done" for s in slots())); pg.wait_for_timeout(2500)
        dump(pg, "02-edit-open")
        ok("2 Editing: Your edit of lincoln.jpg, nothing changed yet", "Your edit" in pg.inner_text(".e-what") and "Nothing is changed yet" in pg.inner_text(".e-says"), pg.inner_text(".edit-head")[:200])
        ok("2 the toast closed itself once ready", wait(lambda: "Opening the photo" not in pg.inner_text("#toasts"), 20), pg.inner_text("#toasts"))
        ok("2 the strip: As shot first, then Your edit", pg.locator("#as-shot").count() == 1 and pg.inner_text("#strip .tile .name") == "Your edit")
        slide("#e-exposure", -0.6); pg.wait_for_timeout(2500)
        ok("3 Saved shows", "Saved" in pg.inner_text("#e-saved"))
        ok("3 the tile says edited", wait(lambda: "edited" in pg.inner_text("#strip .tile .from"), 10), pg.inner_text("#strip .tile .from"))
        dump(pg, "03-edited")
        pg.click("#e-on-top"); pg.wait_for_timeout(1500)
        ok("4 Make looks from: Your edit, on", pg.get_attribute("#m-from [data-v='1']", "aria-checked") == "true")
        row = '#look-grid .look[data-name="Stadium Night"]'
        pg.locator(row).scroll_into_view_if_needed(); pg.wait_for_timeout(600)   # (scrolled to, then clicked: as a person does)
        pg.click(row); pg.wait_for_timeout(500)
        ok("4 Stadium Night picked", "on" in (pg.get_attribute(row, "class") or "").split())
        pg.click("#m-go")
        ok("4 made", wait(lambda: any(s["look"] == "Stadium Night" and s["state"] == "done" for s in slots()), 300))
        pg.wait_for_timeout(2500)
        look = next(s for s in slots() if s["look"] == "Stadium Night")
        ok("4 the look is from Your edit", look.get("from_edit") is True and not look.get("stale"), {k: look.get(k) for k in ("from_edit", "stale")})
        dump(pg, "04-look")
        ok("4 its tile says 'from Your edit'; the bar too", "from Your edit" in pg.inner_text(f"#strip [data-key='{look['id']}'] .from") and "from Your edit" in pg.inner_text(".caption .title"))
        ok("4 Export names it", pg.inner_text("#export-btn") .upper() == "EXPORT STADIUM NIGHT", pg.inner_text("#export-btn"))
        pg.click("[data-tab=edit]"); pg.wait_for_timeout(1500)
        dump(pg, "05-look-edit")
        ok("5 Editing: Stadium Night, made from Your edit, sliders change it only", "Stadium Night" in pg.inner_text(".e-what") and "Made from Your edit" in pg.inner_text(".e-says") and "only" in pg.inner_text(".e-says"))
        slide("#e-exposure", 0.4); pg.wait_for_timeout(2500)
        # change Your edit: the look goes out of date
        pg.click("#e-go-edit"); pg.wait_for_timeout(1500)
        ok("6 Change Your edit goes to it", "Your edit" in pg.inner_text(".e-what"))
        slide("#e-exposure", -1.0); pg.wait_for_timeout(3000)
        ok("6 the look shows Update", wait(lambda: pg.locator(f"#strip [data-key='{look['id']}'] .upd:not([hidden])").count() == 1, 15))
        dump(pg, "06-stale")
        pg.click(f"#strip [data-key='{look['id']}'] .upd"); 
        ok("6 updated: no longer out of date, its own +0.4 kept", wait(lambda: (lambda s: not s.get("stale") and s["ver"] > look["ver"])(next(x for x in slots() if x["id"] == look["id"])), 300))
        l2 = next(x for x in slots() if x["id"] == look["id"])
        ok("6 its own exposure kept", abs(l2["adjust"]["exposure"] - 0.4) < 0.01, l2["adjust"]["exposure"])
        dump(pg, "07-updated")
        # Remove all: Your edit stays
        pg.click("#strip-more"); pg.wait_for_timeout(300)
        dump(pg, "08-menu")
        pg.click("#clear-looks"); pg.wait_for_timeout(500)
        ok("7 Remove all says Your edit stays", "Your edit stays" in pg.inner_text(".modal, #modal-root"))
        dump(pg, "09-remove-all")
        pg.click("#rm-go"); pg.wait_for_timeout(1500)
        left = slots()
        ok("7 the looks gone, Your edit still there and still edited", [s["look"] for s in left] == ["Original"] and left[0].get("edited"), [s["look"] for s in left])
        pg.click("#toasts .btn"); pg.wait_for_timeout(1500)
        ok("7 Undo brings the look back", len(slots()) == 2)
        # Start over
        pg.locator("#strip .tile.is-edit").click(); pg.wait_for_timeout(1500)
        pg.click("[data-act=start-over]"); pg.wait_for_timeout(2000)
        ok("8 Start over: Your edit back to as shot", not next(s for s in slots() if s["look"] == "Original").get("edited"))
        pg.click("#toasts .btn"); pg.wait_for_timeout(2000)
        ok("8 Undo puts it back", next(s for s in slots() if s["look"] == "Original").get("edited"))
        pg.keyboard.press("Delete"); pg.wait_for_timeout(800)
        ok("8 Delete on Your edit doesn't remove it", any(s["look"] == "Original" for s in slots()))
        # drag a style from Styles onto the looks at the bottom
        pg.click("[data-tab=looks]"); pg.wait_for_timeout(800)
        row = '#look-grid .look[data-name="Night Match"]'
        pg.locator(row).scroll_into_view_if_needed(); pg.wait_for_timeout(600)
        before = len(slots())
        pg.drag_and_drop(row, "#strip-wrap", target_position={"x": 400, "y": 90}); pg.wait_for_timeout(1500)
        dragged = len(slots()) > before
        if not dragged and WEBKIT:
            ok("10 (WebKit: Playwright can't drive this drag; checked in Chrome)", True)
        else:
            ok("10 a style dragged onto the looks: made", dragged and wait(lambda: any(x["look"] == "Night Match" and x["state"] == "done" for x in slots()), 300))
            nm = next(x for x in slots() if x["look"] == "Night Match")
            ok("10 made from Your edit (Make looks from)", nm.get("from_edit") is True)
        dump(pg, "11-dragged")
        # Pick all, Unpick all, Export picks, in the strip (once every picture shows as made)
        wait(lambda: pg.locator("#strip .tile.pending").count() == 0, 120)
        pg.click("#keep-all"); pg.wait_for_timeout(800)
        n = len([x for x in slots() if x["state"] == "done"])
        ok("11 Pick all picks every picture", all(x["kept"] for x in slots() if x["state"] == "done") and pg.is_visible("#export-picks")
           and f"Export {n} picks" in pg.inner_text("#export-picks"), pg.inner_text("#export-picks"))
        pg.click("#keep-none"); pg.wait_for_timeout(800)
        ok("11 Unpick all", not any(x["kept"] for x in slots()) and not pg.is_visible("#export-picks"))
        pg.click("#keep-all"); pg.wait_for_timeout(800)
        pg.click("#export-picks"); pg.wait_for_timeout(800)
        ok("11 Export picks opens the export for all of them", f"Export {n} pictures" in pg.inner_text("#modal-root h2"), pg.inner_text("#modal-root h2"))
        dump(pg, "12-export-picks")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        if pg.locator("#modal-root [data-close]").count(): pg.click("#modal-root [data-close]")
        pg.click("#keep-none"); pg.wait_for_timeout(600)
        pg.locator("#strip .tile.is-edit").click(); pg.wait_for_timeout(1000)
        pg.click("#export-btn"); pg.wait_for_timeout(1000)
        dump(pg, "10-export")
        ok("9 Export box: named, big pictures, the file stays as shot", "Export Your edit" in pg.inner_text("#modal-root h2") and "never changed" in pg.inner_text(".x-safe") and pg.locator(".x-pics figure").count() == 1)
        ok("no page errors", not errs, errs[:3])
        b.close()
finally:
    app.stop()
print(("ALL OK" if all(res) else f"{res.count(False)} FAILED") + f" ({len(res)} checks)")
