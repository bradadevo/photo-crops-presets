"""Was the right person sharp in a photo, and why not: everyone's face measured, how far each was from the
camera (from the size of their face), how deep the sharp zone was at this lens, aperture and distance, and
what would have put them all in focus. No AI in the reasoning: the app's own YOLO models find the people
and their faces; the rest is measurement and the optics every photographer learns.

Sharpness is edge width, as for videos (focus.edge_widths): how many pixels an edge takes to go from dark
to light. Each face is compared with the sharpest face in the same photo, so camera, resolution and light
don't matter.

Distance: a face's eye-to-eye and ear-to-ear spacing (about 6 and 14 cm) in pixels, the focal length and the
size of a pixel on the sensor give the distance (distance = focal length x real size / size on the sensor).
A turned head looks narrower, so the nearer of the two answers is used. It is "about": children's faces are
a little smaller than adults', which makes them read slightly farther away, the same for everyone in the
photo, so who was in front of whom holds.

Depth of field (the sharp zone): the standard formulas with a circle of confusion of 0.02 mm on full frame
(scaled for smaller sensors): sharp when the photo is looked at closely on a 24-33 MP sensor. The usual 0.03 mm
is for a small print, and calls faces sharp that look soft at full size (a face 29 cm outside the 0.03 zone
measured twice as soft as the one in focus)."""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import cv2
import numpy as np

from photo_presets.clipcheck.focus import MIN_EDGES, SHARP, SOFT, _trimmed, edge_widths

DETECT_EDGE = 2048  # people found on a copy this wide
EYES_MM, EARS_MM = 60.0, 140.0  # eye-to-eye, ear-to-ear (pose keypoints), about
KEYPOINT_SEEN = 0.4
CONFUSION_FF = 0.02  # mm, full frame (see above)
FF_WIDTH = 36.0  # mm
FACE_MIN = 0.012  # faces narrower than this share of the photo's width are too small to judge (or to matter)
NOTABLE = 0.45  # another face at least this size next to the subject's is someone the viewer looks at
ACTION_SHUTTER = 1 / 1000  # fast enough for running players
NO_MOTION = 1 / 1000  # at this or faster, a running player doesn't blur: softness is focus
STOPS = [1.4, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 14, 16, 18, 20, 22]
SHUTTERS = [8000, 6400, 5000, 4000, 3200, 2500, 2000, 1600, 1250, 1000, 800, 640, 500, 400, 320, 250, 200, 160, 125]
ISOS = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400,
        8000, 10000, 12800, 16000, 20000, 25600]
AREA_TEXT = {
    "Expanded flexible spot": ("Expanded Flexible Spot focuses on what is under the box you placed, and borrows the ring "
                               "of points around it only if your subject slips out of the box. It never tries to fit two "
                               "people in: it picks one distance."),
    "Flexible spot": ("Flexible Spot focuses only on what is under the box you placed. It picks one distance: "
                      "whatever sits in the box."),
    "Zone": ("Zone lets the camera pick within the zone you set, usually the nearest or highest-contrast thing, at "
             "one distance."),
    "Wide": ("Wide lets the camera choose what to focus on anywhere in the frame, usually the nearest face or the "
             "brightest edge, at one distance."),
    "Center": "Center focuses on whatever is in the middle of the frame, at one distance.",
}


@dataclass
class Face:
    box: tuple[float, float, float, float]  # the person (shares of the photo)
    head: tuple[float, float, float]  # x, y, radius (shares of the width)
    width: float | None  # edge width at the face (px); None: too few edges
    eyes_px: float | None
    ears_px: float | None


@dataclass
class PhotoPeople:
    width: int
    height: int
    faces: list[Face] = field(default_factory=list)
    background: float | None = None  # the sharpest patch away from people (edge width, px)
    background_at: tuple[float, float] | None = None
    clipped_on_people: float | None = None  # share of the pure white that is on people (their clothes)


def sample(path: str, gray: np.ndarray | None = None) -> PhotoPeople:
    """The slow part, once per photo: the people, their faces and how sharp each face is."""
    from PIL import Image
    from photo_presets.scene import detector

    img = Image.open(path)
    img = img.convert("RGB")
    if gray is None:
        gray = np.asarray(img.convert("L"))
    h, w = gray.shape
    d = detector()
    seg, pose = d._models()
    small = img.copy()
    small.thumbnail((DETECT_EDGE, DETECT_EDGE))
    s = w / small.width
    arr = np.asarray(small)
    r = seg.predict(arr, conf=0.3, classes=[0], retina_masks=True, verbose=False, device=d._device)[0]
    p = pose.predict(arr, conf=0.25, verbose=False, device=d._device)[0]
    pboxes = p.boxes.xyxy.cpu().numpy() if p.boxes is not None else np.zeros((0, 4))
    kps = p.keypoints.data.cpu().numpy() if p.keypoints is not None else np.zeros((0, 17, 3))
    anyone = np.zeros(arr.shape[:2], bool)
    if r.masks is not None:
        for m in r.masks.data.cpu().numpy() > 0.5:
            anyone |= m
    ys, xs, ws = edge_widths(gray)
    out = PhotoPeople(w, h)
    for box, k in zip(pboxes, kps):
        pts = k[:5][k[:5, 2] > KEYPOINT_SEEN]
        if not len(pts):
            continue
        cx, cy = pts[:, 0].mean() * s, pts[:, 1].mean() * s
        bw = (box[2] - box[0]) * s
        rad = max(float(np.ptp(pts[:, 0])) * s * 0.75, bw * 0.12)
        sel = (np.abs(xs - cx) < rad) & (np.abs(ys - cy) < rad * 1.3)
        seen = lambda a, b: float(np.hypot(*(k[a][:2] - k[b][:2])) * s) if min(k[a][2], k[b][2]) > KEYPOINT_SEEN else None
        out.faces.append(Face(tuple(float(v) for v in (box[0] * s / w, box[1] * s / h, box[2] * s / w, box[3] * s / h)),
                              (float(cx / w), float(cy / h), float(rad / w)), float(_trimmed(ws[sel])) if sel.sum() >= MIN_EDGES else None,
                              seen(1, 2), seen(3, 4)))
    # the sharpest patch away from people (a 6-row grid), and where the pure white is
    near = cv2.dilate(anyone.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
    sh, sw = arr.shape[:2]
    for b in (r.boxes.xyxy.cpu().numpy() if r.boxes is not None else []):  # (hair and hands stick out of the outlines)
        mx, my = 0.08 * (b[2] - b[0]), 0.05 * (b[3] - b[1])
        near[max(0, int(b[1] - my)):int(b[3] + my), max(0, int(b[0] - mx)):int(b[2] + mx)] = True
    sy, sx = (ys / s).astype(int).clip(0, arr.shape[0] - 1), (xs / s).astype(int).clip(0, arr.shape[1] - 1)
    free = ~near[sy, sx]
    rows, cols = 6, max(1, round(6 * w / h))
    ty, tx, fw = (ys[free] * rows // h).clip(0, rows - 1), (xs[free] * cols // w).clip(0, cols - 1), ws[free]
    best = None
    for row in range(rows):
        for col in range(cols):
            sel = fw[(ty == row) & (tx == col)]
            if len(sel) >= MIN_EDGES:
                v = _trimmed(sel)
                if best is None or v < best[0]:
                    best = (v, ((col + 0.5) / cols, (row + 0.5) / rows))
    if best:
        out.background, out.background_at = float(best[0]), best[1]
    white = cv2.resize(gray, (arr.shape[1], arr.shape[0]), interpolation=cv2.INTER_AREA) >= 252
    if white.mean() > 0.005:
        out.clipped_on_people = float((white & anyone).sum() / white.sum())
    return out


# Optics -----------------------------------------------------------------------------------------------

def pixel_mm(camera: dict, width: int, height: int) -> float | None:
    """The size of one of the photo's pixels on the sensor (mm), or None if the camera data can't say.
    A smaller photo with the sensor's shape was made smaller; one with another shape is a crop."""
    f, f35 = camera.get("focal_length"), camera.get("focal_length_35mm")
    if not f:
        return None
    sensor_w = FF_WIDTH * f / f35 if f35 else (FF_WIDTH if (camera.get("make") or "").upper() == "SONY" else None)
    if not sensor_w:
        return None
    native = camera.get("sensor_px")
    if not native:
        return sensor_w / max(width, height)
    nw, nh = native
    long_, short = max(width, height), min(width, height)
    if long_ <= nw and abs(long_ / short - nw / nh) < 0.02:  # same shape: the whole frame, maybe made smaller
        return sensor_w / long_
    return sensor_w / nw  # a crop: pixels kept their size


def confusion(camera: dict) -> float:
    f, f35 = camera.get("focal_length"), camera.get("focal_length_35mm")
    return CONFUSION_FF * (f / f35 if f and f35 else 1)


def distance_m(face: Face, f_mm: float, px_mm: float) -> float | None:
    ds = [f_mm * real / (px * px_mm) / 1000 for px, real in ((face.eyes_px, EYES_MM), (face.ears_px, EARS_MM)) if px]
    return min(ds) if ds else None


def dof(f_mm: float, n: float, c: float, d_m: float) -> tuple[float, float]:
    """Near and far limits of the sharp zone (m) focused at d_m (far is inf past the hyperfocal distance)."""
    hyper = (f_mm * f_mm / (n * c) + f_mm) / 1000
    near = hyper * d_m / (hyper + d_m)
    far = hyper * d_m / (hyper - d_m) if d_m < hyper else math.inf
    return near, far


def aperture_for(f_mm: float, c: float, near: float, far: float, focus: float | None = None) -> float:
    """The f-number that makes the sharp zone reach from near to far (m): focused at `focus`, or at the
    best point between them."""
    if focus is None:
        hyper = 2 / (1 / near - 1 / far)
    elif focus >= far:
        hyper = near * focus / (focus - near)
    else:
        hyper = far * focus / (far - focus)
    return f_mm * f_mm / (c * (hyper * 1000 - f_mm))


def _stop_up(n: float) -> float:
    return next((x for x in STOPS if x >= n - 0.05), STOPS[-1])


def _m(x: float) -> str:
    return f"{x:.1f} m" if x < 10 else f"{x:.0f} m"


def _gap(x: float) -> str:
    return f"{x * 100:.0f} cm" if x < 1 else f"{x:.1f} m"


def _shutter(t: float) -> str:
    return f"1/{min(SHUTTERS, key=lambda d: abs(1 / d - t))}" if t < 1 else f"{t:g} s"


def exposure_for(n_new: float, cam: dict) -> str:
    """The same exposure at aperture n_new: the shutter slower first (as long as it still freezes running
    players), then the ISO up."""
    n, t, iso = cam.get("aperture"), cam.get("shutter"), cam.get("iso")
    if not (n and t and iso):
        return f"f/{n_new:g}"
    need = (n_new / n) ** 2  # this much more light
    t_new = min(t * need, max(t, ACTION_SHUTTER))
    iso_new = iso * need * t / t_new
    iso_txt = min(ISOS, key=lambda x: abs(math.log2(x / iso_new)))
    return f"f/{n_new:g}, {_shutter(t_new)}, ISO {iso_txt}"


# The story --------------------------------------------------------------------------------------------

def _who(face: Face, faces: list[Face]) -> str:
    x = face.head[0]
    others = [f.head[0] for f in faces if f is not face]
    if not others:
        return "your subject"
    if all(x > o for o in others):
        return "the player on the right"
    if all(x < o for o in others):
        return "the player on the left"
    return "the player in the middle"


def analyze(pp: PhotoPeople, camera: dict, pick: dict | None = None) -> dict:
    """Who is sharp, who isn't and why, and what would have got them all sharp."""
    faces = [f for f in pp.faces if f.width and f.head[2] * 2 >= FACE_MIN]
    empty = {"finding": "", "story": [], "advice": [], "habits": [], "people": [], "missed": 0.0}
    if not faces:
        return empty
    if pick and "x" in pick:  # the person you picked: whose box holds the point (the smallest, if several)
        inside = [f for f in faces if f.box[0] <= pick["x"] <= f.box[2] and f.box[1] <= pick["y"] <= f.box[3]]
        subject = min(inside, key=lambda f: (f.box[2] - f.box[0]) * (f.box[3] - f.box[1])) if inside else None
    else:
        subject = None
    sharpest = min(faces, key=lambda f: f.width)
    subject = subject or sharpest
    big = max(f.head[2] for f in faces)
    shown = [f for f in faces if f is subject or f.head[2] >= NOTABLE * big]
    f_mm, n, t = camera.get("focal_length"), camera.get("aperture"), camera.get("shutter")
    px = pixel_mm(camera, pp.width, pp.height)
    c = confusion(camera)
    dist = {id(f): distance_m(f, f_mm, px) if f_mm and px else None for f in shown}

    def state(f: Face) -> tuple[str, float]:
        ratio = f.width / sharpest.width
        return ("sharp" if ratio < SHARP else "slightly_soft" if ratio < SOFT else "soft"), ratio

    people = []
    for f in sorted(shown, key=lambda f: f.head[0]):
        st, ratio = state(f)
        people.append({"box": list(f.box), "head": list(f.head), "state": st, "ratio": round(ratio, 2),
                       "subject": f is subject, "distance": round(dist[id(f)], 2) if dist[id(f)] else None,
                       "who": _who(f, shown)})
    story, advice, habits = [], [], []
    sub_d = dist[id(subject)]
    zone = dof(f_mm, n, c, dist[id(sharpest)]) if f_mm and n and dist[id(sharpest)] else None
    soft = [f for f in shown if f is not subject and state(f)[0] != "sharp"]
    sub_state, sub_ratio = state(subject)
    who_sharp = _who(sharpest, shown)
    motion_free = t and t <= NO_MOTION

    # 1. What happened
    if sub_state != "sharp":
        finding = (f"Your subject ({_who(subject, shown)}, the person you picked) is soft, {sub_ratio:.1f}x wider edges than "
                   f"{who_sharp}, who is the sharpest face: the focus went to {who_sharp}.")
    elif soft:
        names = " and ".join(_who(f, shown) for f in soft)
        finding = (f"Focus: only {_who(subject, shown)} is truly sharp; {names} "
                   f"{'is' if len(soft) == 1 else 'are'} soft. That's depth of field, not a mistake by the camera.")
    elif len(shown) > 1:
        finding = f"Focus: every face that matters is sharp ({len(shown)} people)."
    else:
        finding = "Focus: your subject's face is sharp."
    if pp.background and sharpest.width > pp.background * SOFT:
        finding = (f"No face is sharp. The sharpest thing is the background ({_where(pp.background_at)}), "
                   f"its edges {sharpest.width / pp.background:.1f}x crisper than the best face: the focus landed "
                   "past (or in front of) the players.")

    # 2. Why: depth of field, with this photo's numbers
    if zone and (soft or sub_state != "sharp"):
        near, far = zone
        depth = far - near
        lines = [f"At {f_mm:.0f} mm and f/{n:g}, focused on {who_sharp} about {_m(dist[id(sharpest)])} away, the sharp "
                 f"zone runs from about {_m(near)} to {_m(far) if far != math.inf else 'infinity'}: "
                 f"{_gap(depth)} deep. Anything nearer or farther than that slice goes soft, and the creamy "
                 "background shows how fast it falls off."]
        for f in [x for x in shown if x is not sharpest and state(x)[0] != "sharp"]:
            d = dist[id(f)]
            if not d:
                continue
            gap = abs(d - dist[id(sharpest)])
            where = "in front of" if d < near else "behind" if d > far else "inside"
            if where == "inside":
                lines.append(f"{_cap(_who(f, shown))} was about {_m(d)} away, inside the sharp zone by the numbers, yet "
                             f"soft ({state(f)[1]:.1f}x wider edges)"
                             + (": with this fast a shutter that points to a head turning or a hand in the way."
                                if motion_free else f": at {_shutter(t)} that's likely motion blur."))
            else:
                lines.append(f"{_cap(_who(f, shown))} was about {_m(d)} away, {_gap(gap)} "
                             f"{'closer' if d < dist[id(sharpest)] else 'farther'} than {who_sharp}: "
                             f"{_gap(near - d if d < near else d - far)} {where} the sharp zone. Even players running side "
                             "by side are rarely the same distance from you, and at this distance a few steps is enough.")
        if motion_free:
            lines.append(f"It isn't motion blur or shake: at {_shutter(t)} a running player moves less than a "
                         "millimetre while the shutter is open.")
        story.append({"title": "Shallow depth of field", "text": lines})
    elif soft and not zone:
        story.append({"title": "Shallow depth of field", "text": [
            f"{_cap(' and '.join(_who(f, shown) for f in soft))} looks {'bigger' if soft[0].head[2] > sharpest.head[2] else 'smaller'} "
            f"in the frame than {who_sharp}, so {'nearer to' if soft[0].head[2] > sharpest.head[2] else 'farther from'} you: "
            "outside the thin slice the lens had sharp. (This photo doesn't say its focal length, so the slice can't be measured.)"]})

    # 3. How the focus mode played into it
    mode, area = camera.get("focus_mode") or "", camera.get("focus_area") or ""
    if (soft or sub_state != "sharp") and (mode or area):
        lines = []
        if area in AREA_TEXT:
            lines.append(AREA_TEXT[area])
        if mode == "AF-C":
            lines.append(f"In AF-C (continuous) the camera kept refocusing as {who_sharp} ran, right up to the shot, "
                         "and ignored everyone else: which is why that face is crisp.")
        elif mode == "AF-S":
            lines.append("In AF-S the focus was set once at the half-press and stayed: a player who moved after that is soft.")
        elif mode.startswith("Manual") or mode == "MF":
            lines.append("On manual focus it stayed wherever it was set.")
        others = [_who(f, shown) for f in soft if f is not sharpest] or [_who(subject, shown)]
        lines.append(f"So the camera did its job: {who_sharp} is sharp. {_cap(' and '.join(others))} "
                     f"{'is' if len(others) == 1 else 'are'} soft because one focus distance can only cover so much depth "
                     "at this aperture.")
        area_name = {"Expanded flexible spot": "Expanded Flexible Spot", "Flexible spot": "Flexible Spot"}.get(area, area)
        story.append({"title": f"How {mode + ' ' if mode else ''}{area_name or 'your focus area'} worked here",
                      "text": lines})

    # 4. Next time: get them all sharp
    if zone and soft and all(dist[id(f)] for f in shown):
        ds = [dist[id(f)] for f in shown]
        lo, hi = min(ds), max(ds)
        between = _stop_up(aperture_for(f_mm, c, lo, hi))
        keep = _stop_up(aperture_for(f_mm, c, lo, hi, dist[id(sharpest)]))
        mid = 2 * lo * hi / (lo + hi)
        tips = []
        if between <= 22:
            tips.append(f"Stop down to about f/{between:g} and focus between them (about {_m(mid)}, a little "
                        f"nearer the front player than the back one: the sharp zone reaches farther behind the focus "
                        f"than in front of it). Same light: {exposure_for(between, camera)}.")
            advice.append(("Aperture", f"f/{between:g} when two players at different distances must both be sharp",
                           f"At f/{n:g} the sharp zone was {_gap(zone[1] - zone[0])} deep; f/{between:g} covers the "
                           f"{_gap(hi - lo)} between them."))
        if keep <= 22 and keep > between:
            tips.append(f"Keeping the focus on {who_sharp} instead, it takes about f/{keep:g}: the sharp zone has to "
                        f"stretch all the way to the other player, so focusing between them buys you "
                        f"{2 * math.log2(keep / between):.1f} stops.")
        tips.append("Or wait for them to line up: when both faces are the same distance from you (level, side by "
                    f"side, square to you), one focus distance holds both and you keep f/{n:g} and the blurred background.")
        tips.append(f"Or keep it as it is, on purpose: one sharp face with a soft player beside it leads the eye "
                    f"straight to {who_sharp}. It's a strong sports look when that player is the story.")
        story.append({"title": "How to get them all sharp next time", "text": tips})
        habits.append("Before the burst, ask who has to be sharp: one player (keep the aperture wide) or a group "
                      "(stop down, or wait until they're level).")
        habits.append("Zoom in on the back of the camera between plays: check the faces you care about, not just the one "
                      "the focus box was on.")
    if sub_state != "sharp" and pick:
        advice.append(("Focus area", "Put the box on the player who matters, and use Tracking or Face/Eye AF set to Human",
                       "The camera focuses on what's in the box; a face in front or behind takes it otherwise."))
    if pp.clipped_on_people and pp.clipped_on_people >= 0.7:  # what blew out is the players' white kit
        advice.append(("Exposure", "About -2/3 stop for white kit in sun; Zebras on at 100+, and darken until the shirts "
                       "stop flashing", f"{pp.clipped_on_people:.0%} of the pure white is on the players' clothes: the "
                       "camera metered the whole scene, and white shirts sit far above it."))
        habits.append("With white jerseys in sun, expose for the shirts, not the grass: the faces still come out fine, and "
                      "the folds and logos keep their detail.")
    return {"finding": finding, "story": story, "advice": advice, "habits": habits, "people": people,
            "missed": 0.0 if sub_state == "sharp" else 1.0, "zone": [round(x, 2) if x != math.inf else None for x in zone] if zone else None,
            "sharpest_box": list(sharpest.box)}


def _cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def _where(at) -> str:
    from photo_presets.clipcheck.advice import where
    return f"the {where(*at)}" if at else "somewhere"
