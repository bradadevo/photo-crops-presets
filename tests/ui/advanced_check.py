"""Every Advanced setting checked on real photos, through the app itself (a separate test copy): each one alone,
sent the way the sliders send it, then the picture measured where it should change and where it shouldn't
(the player and the background from the app's own cut-out). Then: the exported full-size file against the
preview, the settings after a restart, and Use on all.

    uv run --with playwright --with psutil --with requests python tests/ui/advanced_check.py <out folder> <photo copies...>

Name the copies by scenario (e.g. 5-night-iso12800.jpg); "night" in a name also checks noise reduction there,
"no-player" expects the player settings to be skipped with a note. It never touches your own photos or looks.
"""
from __future__ import annotations

import io
import json
import shutil
import sys
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app import App  # noqa: E402

out = Path(sys.argv[1])
photos = [Path(p) for p in sys.argv[2:]]
for p in [out, *photos]:
    assert "scratch" in str(p) or "tmp" in str(p), "only ever scratch folders and copies"
state = out / "state"
shutil.rmtree(out, ignore_errors=True)
(out / "export").mkdir(parents=True)
state.mkdir()

RESULTS: list[dict] = []
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from photo_presets.pipeline import ADJUST as pipeline_default  # noqa: E402


def check(scenario: str, name: str, ok: bool, detail: str = "") -> bool:
    RESULTS.append({"scenario": scenario, "check": name, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + f"[{scenario}] {name}" + (f"  ({detail})" if detail else ""), flush=True)
    return ok


# measuring ----------------------------------------------------------------------------------------

def arr(data: bytes) -> np.ndarray:
    return np.asarray(Image.open(io.BytesIO(data)).convert("RGB"), np.float32) / 255


def lum(a):
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def sat(a):
    return a.max(-1) - a.min(-1)


def hue(a):
    h = cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2HSV_FULL)[..., 0].astype(np.float32)
    return h * 360 / 256


def detail(a, sigma):
    L = lum(a)
    return np.abs(L - cv2.GaussianBlur(L, (0, 0), sigma))


def mean(x, m):
    return float(x[m].mean()) if m.sum() else float("nan")


class Pic:
    """A picture and its parts: the player (the cut-out), the background, the edge band."""

    def __init__(self, a, mask):
        self.a, self.m = a, mask
        self.player, self.bg = mask > 0.6, mask < 0.1
        if self.player.sum() < 500:
            self.player = np.zeros_like(self.player)
        k = np.ones((max(3, a.shape[1] // 150),) * 2, np.uint8)
        hard = (mask > 0.5).astype(np.uint8)
        self.edge = (cv2.dilate(hard, k) - cv2.erode(hard, k)).astype(bool)
        self.inner = cv2.erode(hard, k, iterations=2).astype(bool)
        self.far = cv2.dilate(hard, k, iterations=6) == 0
        self.all = np.ones(mask.shape, bool)


def change(b: Pic, n: np.ndarray, region) -> float:
    """How much the picture changed there (mean, 0-1)."""
    return mean(np.abs(n - b.a).mean(-1), region)


# the settings: (key, value, what should happen) ------------------------------------------------------
# each test gets the untouched picture b (a Pic) and the new one n (an array) and says ok, detail

def more(fn, region="all", by=0.002, less=False):
    def t(b, n):
        r = getattr(b, region)
        x, y = mean(fn(b.a), r), mean(fn(n), r)
        return ((y < x - by) if less else (y > x + by)), f"{region}: {x:.4f} -> {y:.4f}"
    return t


def only(region, other, inner_test, ratio=0.35):
    """inner_test holds, and the other part changed far less than this one."""
    def t(b, n):
        ok, d = inner_test(b, n)
        c_in, c_out = change(b, n, getattr(b, region)), change(b, n, getattr(b, other))
        return ok and c_out < ratio * c_in, f"{d}; changed {region} {c_in:.4f} vs {other} {c_out:.4f}"
    return t


def tones(lo, hi, less=False, by=0.004):
    """Whites and Blacks: the tones they act on (the brightest, the darkest) move; a photo without them is skipped."""
    def t(b, n):
        L = lum(b.a)
        r = (L >= lo) & (L <= hi)
        if r.mean() < 0.005:
            return None, f"hardly any tones {lo}-{hi} here ({r.mean() * 100:.2f}%)"
        d = mean(lum(n) - L, r)
        return ((d < -by) if less else (d > by)), f"tones {lo}-{hi} ({r.mean() * 100:.1f}% of the picture) {d:+.4f}"
    return t


def hsv_s(a):
    return sat(a) / np.maximum(a.max(-1), 0.02)


def vibrance(b, n):   # dull colors gain more, for their color, than already rich ones
    s0, s1 = hsv_s(b.a), hsv_s(n)
    dull, vivid = (s0 > 0.05) & (s0 < 0.25), s0 > 0.6
    g_dull = mean(s1 / np.maximum(s0, 1e-3), dull) - 1
    g_viv = (mean(s1 / np.maximum(s0, 1e-3), vivid) - 1) if vivid.sum() > 500 else 0.0
    return g_dull > 0.05 and g_dull > g_viv, f"dull colors {g_dull * 100:+.0f}%, rich colors {g_viv * 100:+.0f}%"


def haze(a):
    return cv2.GaussianBlur(a.min(-1), (0, 0), a.shape[1] / 80)


def dehaze(b, n):     # the haze (a bright veil over the darks: the dark channel) taken out, colors richer
    h0, h1, s0, s1 = haze(b.a).mean(), haze(n).mean(), sat(b.a).mean(), sat(n).mean()
    return h1 < h0 - 0.01 and s1 > s0, f"haze {h0:.4f} -> {h1:.4f}, color {s0:.4f} -> {s1:.4f}"


def warm(region):
    return more(lambda a: a[..., 0] - a[..., 2], region)


def edge_glow(b, n):
    dl = lum(n) - lum(b.a)
    e, f = mean(dl, b.edge), mean(dl, b.far)
    return e > 0.004 and e > 2 * max(f, 0), f"edge +{e:.4f}, far background +{f:.4f}"


def face_light(b, n):
    dl = lum(n) - lum(b.a)
    p, g = mean(dl, b.player), mean(dl, b.bg)
    changed = dl > 0.01
    return p > 0.002 and p > 3 * max(g, 0) and changed.mean() < b.player.mean() + 0.02, \
        f"player +{p:.4f}, background +{g:.4f}, {changed.mean() * 100:.1f}% of the picture brighter"


def vignette(darker):
    def t(b, n):
        h, w = b.m.shape
        yy, xx = np.mgrid[0:h, 0:w]
        r = np.hypot((xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2))
        corner, middle = r > 1.1, r < 0.3
        dl = lum(n) - lum(b.a)
        c, m = mean(dl, corner), mean(dl, middle)
        ok = (c < -0.01 and abs(m) < abs(c) / 3) if darker else (c > 0.01 and abs(m) < abs(c) / 3)
        return ok, f"corners {c:+.4f}, middle {m:+.4f}"
    return t


def channel_up(ch):
    def t(b, n):
        d = (n - b.a).mean((0, 1))
        others = [d[i] for i in range(3) if i != ch]
        return d[ch] > 0.01 and d[ch] > 2 * max(max(others), 0), f"R,G,B change {d[0]:+.4f} {d[1]:+.4f} {d[2]:+.4f}"
    return t


def graded(lo, hi, blue):
    def t(b, n):
        L = lum(b.a)
        r = (L >= lo) & (L < hi)
        if r.sum() < 500:
            return None, "too few pixels in that tone range"
        d = (n - b.a)
        k = mean(d[..., 2] - d[..., 0], r) if blue else mean(d[..., 0] - d[..., 2], r)
        return k > 0.004, f"{'blue' if blue else 'warm'} shift {k:+.4f} in tones {lo}-{hi} ({r.mean() * 100:.0f}% of the picture)"
    return t


MIX_HUES = {"red": 0, "orange": 30, "yellow": 58, "green": 115, "aqua": 180, "blue": 222, "purple": 272, "magenta": 318}


def mix(color, what):
    def t(b, n):
        h0, s0 = hue(b.a), sat(b.a)
        dist = np.abs((h0 - MIX_HUES[color] + 180) % 360 - 180)
        r = (dist < 15) & (s0 > 0.12) & (lum(b.a) > 0.08)
        far = (dist > 90) & (s0 > 0.12)
        if r.sum() < 0.003 * r.size:
            return None, f"hardly any {color} in this photo ({r.mean() * 100:.2f}%)"
        if what == "h":
            dh = mean(((hue(n) - h0 + 180) % 360 - 180), r)
            ok, d = dh > 2, f"{color} hue {dh:+.1f}°"
        elif what == "s":
            ds = mean(sat(n) - s0, r)
            ok, d = ds < -0.02, f"{color} saturation {ds:+.4f} (asked for less)"
        else:
            dl = mean(lum(n) - lum(b.a), r)
            ok, d = dl > 0.01, f"{color} brightness {dl:+.4f}"
        c_far = mean(np.abs(n - b.a).mean(-1), far) if far.sum() > 500 else 0.0
        c_in = mean(np.abs(n - b.a).mean(-1), r)
        return ok and c_far < 0.35 * c_in, f"{d}; other colors changed {c_far:.4f} vs {c_in:.4f}"
    return t


def kit_color(b):
    """The kit's own color, as a click on it picks: the player's commonest colored hue (not skin), its median."""
    h, s = hue(b.a), hsv_s(b.a)
    skin = ((h < 50) | (h > 345)) & (s < 0.6)
    pick = b.player & (s > 0.2) & ~skin & (lum(b.a) > 0.04)
    if pick.sum() < 500:
        return None
    hist = np.bincount((h[pick] / 15).astype(int) % 24, minlength=24)
    k = int(hist.argmax())
    sel = pick & ((h / 15).astype(int) % 24 == k)
    c = np.median(b.a[sel], 0)
    return "#" + "".join(f"{int(v * 255):02x}" for v in c)


def kit_pop(b, n, color):
    rgb = np.array([[[int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]]], np.float32)
    kh = hue(rgb)[0, 0]
    h0, s0 = hue(b.a), hsv_s(b.a)
    dist = np.abs((h0 - kh + 180) % 360 - 180)
    lit = lum(b.a) > 0.1   # (the dark pixels' color is mostly the JPEG's noise)
    near, far = (dist < 12) & (s0 > 0.15) & lit, (dist > 70) & (s0 > 0.15) & lit
    g_near = mean(hsv_s(n) - s0, near)
    g_far = mean(np.abs(hsv_s(n) - s0), far) if far.sum() > 500 else 0.0
    return g_near > 0.03 and g_far < 0.3 * g_near, f"kit hue saturation {g_near:+.4f}, other colors {g_far:.4f} ({near.mean() * 100:.1f}% kit)"


LIFT = "0,0;128,175;255,255"
FINE = lambda a: detail(a, 1.0)  # noqa: E731
MID = lambda a: detail(a, max(4.0, a.shape[1] / 120))  # noqa: E731

SETTINGS = [
    # Clarity and punch
    ("vibrance", 0.8, vibrance),
    ("vibrance", -0.8, more(sat, less=True)),
    ("clarity", 0.8, more(MID)),
    ("clarity", -0.8, more(MID, less=True)),
    ("texture", 0.8, more(FINE, by=0.0005)),
    ("texture", -0.8, more(FINE, less=True, by=0.0005)),
    ("dehaze", 0.8, dehaze),
    ("dehaze", -0.8, more(haze, by=0.01)),
    ("whites", 0.8, tones(0.7, 0.97)),
    ("whites", -0.8, tones(0.7, 1.0, less=True)),
    ("blacks", -0.8, tones(0.03, 0.25, less=True, by=0.002)),
    ("blacks", 0.8, tones(0.0, 0.25, by=0.002)),
    # Player and background (the cut-out)
    ("p_clarity", 0.8, only("player", "bg", more(MID, "player"))),
    ("p_vibrance", 0.8, only("player", "bg", more(sat, "player", by=0.002))),
    ("p_warmth", 0.8, only("player", "bg", warm("player"))),
    ("p_warmth", -0.8, only("player", "bg", more(lambda a: a[..., 0] - a[..., 2], "player", less=True))),
    ("p_sharpen", 0.8, only("player", "bg", more(FINE, "player", by=0.0003))),
    ("face_light", 0.8, face_light),
    ("rim_light", 0.8, edge_glow),
    ("bg_blur", 0.8, only("bg", "inner", more(FINE, "bg", less=True, by=0.0005))),
    ("bg_saturation", -0.8, only("bg", "player", more(sat, "bg", less=True))),
    ("bg_saturation", 0.8, only("bg", "player", more(sat, "bg"))),
    ("bg_warmth", 0.8, only("bg", "player", warm("bg"))),
    # Tone curve: the whole photo, the players, the background; and each color
    ("curve_all_rgb", LIFT, more(lum, by=0.02)),
    ("curve_player_rgb", LIFT, only("player", "bg", more(lum, "player", by=0.02))),
    ("curve_bg_rgb", LIFT, only("bg", "player", more(lum, "bg", by=0.02))),
    ("curve_all_r", LIFT, channel_up(0)),
    ("curve_all_g", LIFT, channel_up(1)),
    ("curve_all_b", LIFT, channel_up(2)),
    # Color mixer: each color's hue, saturation and lightness
    *[(f"mix_{c}_{x}", -0.8 if x == "s" else 0.8, mix(c, x)) for c in MIX_HUES for x in "hsl"],
    # Color grading
    ("grade_sh", 0.8, graded(0.02, 0.25, blue=True)),     # (hue 210: blue)
    ("grade_mid", 0.8, graded(0.3, 0.65, blue=False)),    # (hue 30: amber)
    ("grade_hi", 0.8, graded(0.7, 0.98, blue=False)),     # (hue 40: gold)
    # Finishing
    ("sharpen", 0.8, more(FINE, by=0.0005)),
    ("vignette", -0.8, vignette(True)),
    ("vignette", 0.8, vignette(False)),
]
CUTOUT_KEYS = {"p_clarity", "p_vibrance", "p_warmth", "p_sharpen", "rim_light", "bg_blur", "bg_saturation",
               "bg_warmth", "curve_player_rgb", "curve_bg_rgb"}


def grain(a):
    """The fine grain on smooth areas (where there's no real detail to keep)."""
    smooth = detail(a, 6) < 0.02
    return mean(detail(a, 1.0), smooth)


def chroma_noise(a):
    ycc = cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2YCrCb).astype(np.float32) / 255
    c = ycc[..., 1:]
    return float(np.abs(c - cv2.GaussianBlur(c, (0, 0), 2)).mean())


# the app ------------------------------------------------------------------------------------------------

app = App(state)
app.start()
try:
    pids = app.add_photos(photos)
    check("all", "every photo added (JPEG, RAW, HEIC)", len(pids) == len(photos), f"{len(pids)} of {len(photos)}")
    names = {s["id"]: s["name"] for s in app.state_now()["photos"]}

    def picture(sid):
        s = next(x for x in app.state_now()["slots"] if x["id"] == sid)
        return arr(app.get(f"/img/slot/{sid}/{s['ver']}/after.jpg").content), s

    def adjust(sid, adj):
        t = time.time()
        s = app.post(f"/api/slots/{sid}/adjust", adj)
        return s, time.time() - t

    slots = {}
    for pid in pids:
        name = names[pid]
        made = app.make(pid, "Original")
        if not check(name, "opens for editing", made["state"] == "done", made.get("error") or ""):
            continue
        slots[pid] = made["id"]

    times = []
    for pid, sid in slots.items():
        name = names[pid]
        base_a, _ = picture(sid)
        # (the cut-out as the app sees it; asked for once, through a player setting)
        adjust(sid, {"bg_saturation": -0.01})
        s = next(x for x in app.state_now()["slots"] if x["id"] == sid)
        m3 = arr(app.get(f"/img/slot/{sid}/{s['ver']}/fix-mask.jpg").content)
        # (no cut-out: the view is the photo itself, in color; a cut-out is gray)
        mask = m3[..., 0] if np.abs(m3[..., 0] - m3[..., 2]).mean() < 0.02 else np.zeros(m3.shape[:2], np.float32)
        if mask.shape != base_a.shape[:2]:
            mask = cv2.resize(mask, base_a.shape[1::-1], interpolation=cv2.INTER_LINEAR)
        adjust(sid, {})
        base_a, _ = picture(sid)
        b = Pic(base_a, mask)
        no_player = "no-player" in name
        has_player = b.player.sum() > 0
        print(f"--- {name}: {base_a.shape[1]}x{base_a.shape[0]} preview, player {b.player.mean() * 100:.1f}% of it", flush=True)
        if no_player:
            check(name, "no player found in a photo with nobody in it", not has_player, f"player {b.player.mean() * 100:.2f}%")
        else:
            check(name, "the player is found (cut-out)", has_player, f"player {b.player.mean() * 100:.1f}%")
        for key, val, test in SETTINGS:
            s, secs = adjust(sid, {key: val})
            times.append((secs, name, key))
            label = f"{key} {val if isinstance(val, (int, float)) else 'lifted'}"
            if s.get("adjust", {}).get(key) != val:
                check(name, label, False, f"not kept: {s.get('adjust', {}).get(key)!r}")
                continue
            n, _ = picture(sid)
            if key in CUTOUT_KEYS and not has_player:
                nl = s.get("notes") or []
                notes = " ".join(nl)
                check(name, label + " (no player: skipped, and says so once)",
                      "cut-out" in notes and change(b, n, b.all) < 0.003 and len(nl) == len(set(nl)), "; ".join(nl) or "no note")
                continue
            if key == "face_light" and "no faces found" in " ".join(s.get("notes") or []):
                check(name, label + " (no faces found: skipped, and says so)", change(b, n, b.all) < 0.003)
                continue
            ok, d = test(b, n)
            if ok is None:
                print(f"SKIP [{name}] {label}  ({d})", flush=True)
                continue
            check(name, label, ok, d + f"; {secs:.1f} s")
        # kit color pop: the player's own kit color, picked
        if has_player:
            hexc = kit_color(b)
            if hexc:
                s, _ = adjust(sid, {"kit_color": hexc, "kit_pop": 0.8})
                n, _ = picture(sid)
                ok, d = kit_pop(b, n, hexc)
                check(name, f"kit_pop 0.8 on {hexc}", ok, d)
        # noise reduction: the grainy photos (AI and classic), and that it is gentle on a clean one
        if "night" in name or name.startswith("1-"):
            for ai in (1, 0):
                for key in ("noise", "noise_color"):
                    s, secs = adjust(sid, {key: 0.8, "noise_ai": ai})
                    n, _ = picture(sid)
                    how = "AI" if ai else "classic"
                    if key == "noise" and "night" not in name:   # (a clean daylight photo: gentle, never worse)
                        g0, g1 = grain(b.a), grain(n)
                        check(name, f"noise 0.8 ({how}) on a clean photo: gentle", g1 <= g0 * 1.02 and change(b, n, b.all) < 0.01,
                              f"grain {g0:.4f} -> {g1:.4f}, changed {change(b, n, b.all):.4f}")
                    elif key == "noise":
                        g0, g1 = grain(b.a), grain(n)
                        check(name, f"noise 0.8 ({how})", g1 < g0 * 0.9, f"grain {g0:.4f} -> {g1:.4f}; {secs:.1f} s")
                    else:
                        c0, c1 = chroma_noise(b.a), chroma_noise(n)
                        check(name, f"noise_color 0.8 ({how})", c1 < c0 * 0.95, f"color noise {c0:.5f} -> {c1:.5f}; {secs:.1f} s")
        adjust(sid, {})
        n, _ = picture(sid)
        check(name, "Reset all brings back the untouched picture", change(b, n, b.all) < 0.002, f"{change(b, n, b.all):.4f}")

    times.sort(reverse=True)
    print("slowest settings:", [(round(t, 1), n, k) for t, n, k in times[:6]], flush=True)
    check("all", "every setting answers within 5 s", times[0][0] < 5, f"slowest {times[0][0]:.1f} s ({times[0][1]}, {times[0][2]})")

    # the exported file looks like the preview (a combined edit, at full size) --------------------------------
    combo = {"vibrance": 0.4, "clarity": 0.4, "whites": -0.3, "blacks": -0.3, "p_warmth": 0.4, "p_sharpen": 0.5,
             "bg_saturation": -0.5, "bg_blur": 0.4, "rim_light": 0.4, "curve_all_rgb": "0,0;64,58;192,205;255,255",
             "mix_green_s": -0.5, "grade_sh": 0.4, "sharpen": 0.3, "vignette": -0.4}
    for pid, sid in slots.items():
        name = names[pid]
        if not any(name.startswith(k) for k in ("1-", "5-", "7a-", "7b-", "8a-")):
            continue
        extra = {"noise": 0.6, "noise_color": 0.6} if "night" in name else {}
        adjust(sid, {})
        base_a, _ = picture(sid)
        adjust(sid, {**combo, **extra})
        prev, s = picture(sid)
        dest = out / "export" / name.split(".")[0]
        task = app.post("/api/export", {"ids": [sid], "how": "files", "kind": "jpeg", "sizes": ["full"], "folder": str(dest)})
        t0 = time.time()
        while True:
            tk = next((t for t in app.state_now()["tasks"] if t["id"] == task["id"]), None)
            if tk and tk["state"] != "running":
                break
            time.sleep(1)
        files = sorted(dest.rglob("*.jp*g"))
        if not check(name, "exports", tk["state"] == "done" and files, tk.get("message", "")):
            continue
        full = Image.open(files[0]).convert("RGB")
        ex = np.asarray(full.resize(prev.shape[1::-1], Image.LANCZOS), np.float32) / 255
        d_ex = float(np.abs(ex - prev).mean())
        d_edit = float(np.abs(prev - base_a).mean())
        check(name, "the exported file matches the preview", d_ex < 0.4 * d_edit,
              f"export vs preview {d_ex:.4f}, the edit itself {d_edit:.4f}; {full.width}x{full.height}, {time.time() - t0:.0f} s")
        bm = Pic(base_a, cv2.resize(arr(app.get(f"/img/slot/{sid}/{s['ver']}/fix-mask.jpg").content)[..., 0], base_a.shape[1::-1]))
        if bm.bg.sum():
            d_prev, d_exp = mean(sat(prev) - sat(base_a), bm.bg), mean(sat(ex) - sat(base_a), bm.bg)
            check(name, "export: the background as much less colorful as in the preview", d_exp < 0 and abs(d_exp - d_prev) < 0.3 * abs(d_prev),
                  f"background color {d_prev:+.4f} in the preview, {d_exp:+.4f} in the export")
        if extra:
            check(name, "export: less grain, as in the preview", grain(ex) < grain(base_a) * 0.9, f"{grain(base_a):.4f} -> {grain(ex):.4f}")
        (out / "export" / f"{name.split('.')[0]}-preview.jpg").write_bytes(app.get(f"/img/slot/{sid}/{s['ver']}/after.jpg").content)

    # after a restart: the settings and the picture are kept ----------------------------------------------
    before = {sid: picture(sid) for sid in slots.values()}
    app.stop()
    app.start("server-2.log")
    for pid, sid in slots.items():
        name = names[pid]
        s = next((x for x in app.state_now()["slots"] if x["id"] == sid), None)
        if not check(name, "after a restart: still there", s is not None):
            continue
        for _ in range(240):
            s = next(x for x in app.state_now()["slots"] if x["id"] == sid)
            if s["state"] == "done":
                break
            time.sleep(0.5)
        a0, s0 = before[sid]
        a1, s1 = picture(sid)
        kept = {k: v for k, v in s1["adjust"].items() if v != s0["adjust"].get(k)}
        check(name, "after a restart: the settings are kept", not kept, f"changed: {kept}" if kept else "")
        d = float(np.abs(a1 - a0).mean()) if a1.shape == a0.shape else 1.0
        where = ""
        if d >= 0.004 and a1.shape == a0.shape:
            bm = Pic(a0, cv2.resize(arr(app.get(f"/img/slot/{sid}/{s1['ver']}/fix-mask.jpg").content)[..., 0], a0.shape[1::-1]))
            where = "; ".join(f"{r} {change(Pic(a0, bm.m), a1, getattr(bm, r)):.4f}" for r in ("player", "bg", "edge", "far"))
            Image.fromarray((a0 * 255).astype(np.uint8)).save(out / f"{name.split('.')[0]}-restart-before.png")
            Image.fromarray((a1 * 255).astype(np.uint8)).save(out / f"{name.split('.')[0]}-restart-after.png")
            where += f"; settings {s1['adjust'] and {k: v for k, v in s1['adjust'].items() if v != pipeline_default.get(k)}}"
        check(name, "after a restart: the picture as it shows (a JPEG of it)", d < 0.015, f"{d:.4f} {where}")
        # (a slider moved: worked out again from what was kept, it must be exactly the picture from before)
        app.post(f"/api/slots/{sid}/adjust", {**s1["adjust"], "vibrance": s1["adjust"].get("vibrance", 0) + 0.05})
        app.post(f"/api/slots/{sid}/adjust", s1["adjust"])
        a2, _ = picture(sid)
        d2 = float(np.abs(a2 - a0).mean()) if a2.shape == a0.shape else 1.0
        check(name, "after a restart: a slider moved gives exactly the picture from before", d2 < 0.002, f"{d2:.4f}")

    # Use on all: the sliders go to every other photo -------------------------------------------------------
    first_pid, first_sid = next(iter(slots.items()))
    if len(slots) < 2:
        raise SystemExit("(one photo: Use on all needs two)")
    a = {"vibrance": 0.3, "p_warmth": 0.4, "vignette": -0.3, "curve_all_rgb": LIFT, "mix_green_s": -0.4}
    adjust(first_sid, a)
    made = app.post(f"/api/slots/{first_sid}/use_on_all")["slots"]
    made = [m if isinstance(m, int) else m["id"] for m in made]
    for _ in range(1200):
        ss = [x for x in app.state_now()["slots"] if x["id"] in made]
        if all(x["state"] in ("done", "failed") for x in ss):
            break
        time.sleep(0.5)
    wrong = [(names[x["photo"]], {k: x["adjust"].get(k) for k in a}) for x in ss if any(x["adjust"].get(k) != v for k, v in a.items())]
    check("all", f"Use on all: the {len(a)} settings on all {len(made)} other photos", len(made) == len(slots) - 1 and not wrong,
          f"not carried: {wrong[:3]}" if wrong else "")
    errs = [ln for ln in (state / "server.log").read_text().splitlines() + (state / "server-2.log").read_text().splitlines()
            if "Traceback" in ln or " 500 " in ln]
    check("all", "no server errors", not errs, "; ".join(errs[:3]))
finally:
    app.stop()
    (out / "results.json").write_text(json.dumps(RESULTS, indent=1))
    bad = [r for r in RESULTS if not r["ok"]]
    print(f"\n{len(RESULTS) - len(bad)} passed, {len(bad)} failed  (results: {out / 'results.json'})")
