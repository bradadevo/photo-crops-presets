"""The Stops Lab: a photo from the Evaluate tab redrawn live at other settings, to see what a stop, an aperture or
a shutter speed does. The server prepares the scene once (clipcheck/lab.py: the photo at 2048 px, who is in it,
how far everything was, in meters) and the page draws it on the graphics card (web/lab.js)."""

from __future__ import annotations

import asyncio
import json
import math
import threading

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from photo_presets.clipcheck import fixes, lab, photofocus
from photo_presets.studio import check

router = APIRouter()
_lock = threading.Lock()  # (one scene at a time: the models are shared with the rest of the app)


def _dir(e: dict):
    return check.CACHE / "lab" / check._key(e["path"])


def prepare(e: dict) -> dict:
    out = _dir(e)
    meta_file = out / "meta.json"
    if meta_file.exists():
        try:
            return json.loads(meta_file.read_text())
        except ValueError:
            pass
    r = e.get("result")
    if not r or r.kind != "photo":
        raise HTTPException(400, "The Stops Lab works on a photo that has been evaluated")
    cam = r.camera
    with _lock:
        rgb = fixes.load_rgb(e["path"], lab.EDGE)
        scene = lab.build(rgb, cam, (r.info.width, r.info.height))
    out.mkdir(parents=True, exist_ok=True)
    (out / "photo.jpg").write_bytes(check._jpeg(rgb, 92))
    (out / "depth.png").write_bytes(lab.png(scene["depth"]))
    (out / "ids.png").write_bytes(lab.png(scene["ids"]))
    n, t, iso = cam.get("aperture"), cam.get("shutter"), cam.get("iso")
    f35, f = cam.get("focal_length_35mm"), cam.get("focal_length")
    faces = sorted([q for q in scene["people"] if q["face"]], key=lambda q: q["d"])
    # where the original was focused: the sharpest face, as Evaluate found it (else the nearest face)
    a = check._focus(e) or {}
    sharp = next((p for p in a.get("people", []) if p["state"] == "sharp" and p.get("distance")), None)
    focus = sharp["distance"] if sharp else (faces[0]["d"] if faces else 10.0)
    meta = {"w": rgb.shape[1], "h": rgb.shape[0], "full": [r.info.width, r.info.height], "name": e["path"].rsplit("/", 1)[-1],
            "f_mm": f, "pixel_mm": scene["pixel_mm"], "f_px": scene["f_px"],
            "sensor": "apsc" if f and f35 and f35 / f > 1.3 else "ff", "crop": round(f35 / f, 2) if f and f35 else 1.0,
            "lens_max": cam.get("lens_max_aperture") or n, "exif": {"t": t, "n": n, "iso": iso},
            "ev": round(math.log2(n * n / t) - math.log2(iso / 100), 2) if n and t and iso else 12.0,
            "focus": focus, "horizon": scene["horizon"], "people": scene["people"],
            "depth": {"lo": lab.DEPTH_LO, "hi": lab.DEPTH_HI}, "measured": bool(scene["pixel_mm"])}
    meta_file.write_text(json.dumps(meta))
    return meta


@router.post("/api/lab/{fid}")
async def open_lab(fid: int):
    e = check.F.get(fid)
    if e["kind"] != "photo":
        raise HTTPException(400, "The Stops Lab works on photos")
    if e["state"] != "done":
        raise HTTPException(400, "Evaluate this photo first: the Lab uses what Evaluate measured")
    meta = await asyncio.to_thread(prepare, e)
    return {**meta, "id": fid}


@router.get("/img/lab/{fid}/{name}")
def lab_file(fid: int, name: str):
    if name not in ("photo.jpg", "depth.png", "ids.png"):
        raise HTTPException(404)
    p = _dir(check.F.get(fid)) / name
    if not p.exists():
        raise HTTPException(404, "Open the Lab first")
    return Response(p.read_bytes(), media_type="image/jpeg" if name.endswith("jpg") else "image/png",
                    headers={"Cache-Control": "private, max-age=86400"})
