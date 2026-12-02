"""The Mute tab: video noise reduction (the picture's grain; the sound is copied untouched), one clip or many.

Add clips (they stay where they are; nothing is changed), look at any moment before and after (the whole
frame, or at 100%), set Luminance, Color and Detail and the method (AI · full detail, AI · faster, or
Motion only), try 3 seconds, then mute: each clip becomes a new file in a "Muted" folder next to it.
Nothing is muted until you ask; a restart never starts anything. See photo_presets/mute.py for how.
"""

from __future__ import annotations

import io
import json
import os
import threading
import time
from pathlib import Path

import numpy as np
from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi.responses import Response
from PIL import Image

from photo_presets import denoise, mute as engine

router = APIRouter()

_STATE = Path(os.environ["ALLPROPHOTO_STATE"]) if os.environ.get("ALLPROPHOTO_STATE") else None
HOME = _STATE or Path("~/.config/photo-crops-presets").expanduser()
LIST_FILE = HOME / "mute.json"
ADDED = HOME / "mute-added"  # clips dropped on the page (a copy: the page can't see where they came from)
FALLBACK_OUT = (_STATE / "Muted") if _STATE else Path("~/Movies/Muted").expanduser()  # (when the clip's own folder can't be written)
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".mts", ".mxf", ".avi", ".mkv"}
SAMPLE_SECONDS = 3.0
JPEG_HEADERS = {"Cache-Control": "no-store"}


def _find(paths: list[str]) -> list[str]:
    out = []
    for p in map(Path, paths):
        if p.is_dir():
            out += sorted(str(f) for f in p.iterdir() if f.is_file() and not f.name.startswith(".") and f.suffix.lower() in VIDEO_EXT
                          and " muted" not in f.stem)
        elif p.is_file() and p.suffix.lower() in VIDEO_EXT:
            out.append(str(p))
    return list(dict.fromkeys(out))


class Clips:
    """The clips in the tab, their settings and what was made from them; kept across restarts."""

    def __init__(self):
        self.lock = threading.RLock()
        self.items: dict[int, dict] = {}
        self.next = 1
        self.loaded = False
        self.queue: list[tuple[int, bool, float]] = []  # (id, sample?, from)
        self.wake = threading.Event()
        self.cancel: set[int] = set()

    def load(self):
        with self.lock:
            if self.loaded:
                return
            self.loaded = True
            try:
                saved = json.loads(LIST_FILE.read_text())
            except (OSError, ValueError):
                saved = []
            for e in saved:
                if Path(e["path"]).exists():
                    self._put(e["path"], e.get("id"), e.get("settings"), e.get("made"))
            threading.Thread(target=self._work, daemon=True).start()

    def save(self):
        with self.lock:
            data = [{"id": i, "path": e["path"], "settings": e.get("settings"), "made": e.get("made", [])}
                    for i, e in self.items.items()]
        HOME.mkdir(parents=True, exist_ok=True)
        tmp = LIST_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=1))
        tmp.replace(LIST_FILE)

    def _put(self, path: str, fid: int | None = None, settings=None, made=None) -> int:
        fid = fid or self.next
        self.next = max(self.next, fid + 1)
        self.items[fid] = {"id": fid, "path": path, "added": time.time(), "settings": settings, "made": made or [],
                           "state": "new", "job": None}
        return fid

    def add(self, paths: list[str]) -> list[int]:
        self.load()
        with self.lock:
            have = {e["path"]: i for i, e in self.items.items()}
            ids = [have.get(p) or self._put(p) for p in _find(paths)]
        self.save()
        return ids

    def get(self, fid: int) -> dict:
        self.load()
        e = self.items.get(fid)
        if not e:
            raise HTTPException(404, "That clip is no longer in the list")
        return e

    # muting, one clip at a time ---------------------------------------------------------------

    def start(self, ids: list[int], sample: bool = False, at: float = 0.0) -> list[int]:
        started = []
        with self.lock:
            for fid in ids:
                e = self.items.get(fid)
                if not e or e["state"] in ("wait", "now"):
                    continue
                e["state"], e["job"] = "wait", {"sample": sample, "done": 0, "total": 0, "at": at}
                e.pop("error", None)
                self.queue.append((fid, sample, at))
                started.append(fid)
        self.wake.set()
        return started

    def stop(self, ids: list[int] | None = None) -> list[int]:
        with self.lock:
            hit = [i for i, e in self.items.items() if e["state"] in ("wait", "now") and (not ids or i in ids)]
            for i in hit:
                if self.items[i]["state"] == "wait":
                    self.items[i]["state"], self.items[i]["job"] = "new", None
                else:
                    self.cancel.add(i)
            self.queue = [q for q in self.queue if q[0] not in hit]
        return hit

    def _work(self):
        while True:
            self.wake.wait()
            with self.lock:
                if not self.queue:
                    self.wake.clear()
                    continue
                fid, sample, at = self.queue.pop(0)
                e = self.items.get(fid)
                if not e or e["state"] != "wait":
                    continue
                e["state"] = "now"
                e["job"].update(started=time.time())
                self.cancel.discard(fid)
            try:
                c = clip(e)
                s = settings(e)
                fmt = s.get("format", "hevc")
                dest = engine.output_path(c, fmt, sample, _out_folder(e))
                job = e["job"]
                job["total"] = c.frames if not sample else int(round(min(SAMPLE_SECONDS, c.duration) * c.fps))
                job["dest"] = str(dest)
                start = max(0.0, min(at, c.duration - SAMPLE_SECONDS)) if sample else 0.0

                def tick(done, total):
                    job["done"], job["total"] = done, total
                engine.run(c, s, dest, grain(e), tick, lambda: fid in self.cancel, start,
                           SAMPLE_SECONDS if sample else None)
                with self.lock:
                    e["made"] = [m for m in e.get("made", []) if Path(m["path"]).exists()] + [
                        {"path": str(dest), "name": dest.name, "sample": sample, "at": time.time(), "settings": s,
                         "took": round(time.time() - job["started"])}]
                    e["state"], e["job"] = "new", None
                self.save()
            except InterruptedError:
                with self.lock:
                    e["state"], e["job"] = "new", None
            except Exception as x:  # (one clip that fails never stops the others)
                with self.lock:
                    e["state"], e["job"], e["error"] = "new", None, f"{type(x).__name__}: {x}"[:300]
            finally:
                self.cancel.discard(fid)


C = Clips()


def clip(e: dict) -> engine.Clip:
    if "clip" not in e:
        e["clip"] = engine.probe(e["path"])
    return e["clip"]


def grain(e: dict) -> float:
    return measured(e)["sigma"]


def measured(e: dict) -> dict:
    if "measured" not in e:
        e["measured"] = engine.measure(clip(e))
    return e["measured"]


def settings(e: dict) -> dict:
    """The clip's settings: yours, or suggested from the grain measured in it."""
    if e.get("settings"):
        return {**engine.DEFAULTS, **e["settings"]}
    m = measured(e)
    return {**engine.DEFAULTS, "noise": m["noise"], "noise_color": m["noise_color"], "noise_detail": m["noise_detail"]}


def _out_folder(e: dict) -> Path:
    """The Muted folder next to the clip; for a dropped copy or a folder that can't be written (a camera
    card that's locked, a shared drive), ~/Movies/Muted."""
    src = Path(e["path"])
    if ADDED in src.parents:
        return FALLBACK_OUT
    folder = src.parent / "Muted"
    try:
        folder.mkdir(exist_ok=True)
        probe = folder / ".write-test"
        probe.touch(); probe.unlink()
        return folder
    except OSError:
        return FALLBACK_OUT


def _row(e: dict) -> dict:
    out = {"id": e["id"], "name": Path(e["path"]).name, "path": e["path"], "state": e["state"], "error": e.get("error")}
    try:
        c = clip(e)
        out.update(width=c.width, height=c.height, fps=round(c.fps, 3), duration=round(c.duration, 2), frames=c.frames)
    except Exception as x:
        out.update(state="failed", error=f"Couldn't read this clip: {x}"[:200])
        return out
    j = e.get("job")
    if j:
        started = j.get("started")
        pct = j["done"] / j["total"] if j.get("total") else 0
        left = None
        if started and j["done"] >= 3:
            left = (time.time() - started) / j["done"] * (j["total"] - j["done"])
        out["job"] = {"sample": j["sample"], "done": j["done"], "total": j["total"], "pct": round(pct, 3),
                      "left": round(left) if left is not None else None, "dest": j.get("dest")}
    made = [m for m in e.get("made", []) if Path(m["path"]).exists()]
    if made:
        out["made"] = made[-1]
        out["muted"] = any(not m["sample"] for m in made)
    return out


def _estimates(c: engine.Clip) -> dict:
    sample = engine.Clip(**{**c.__dict__, "frames": int(round(min(SAMPLE_SECONDS, c.duration) * c.fps))})
    return {m: {"clip": round(engine.seconds(c, m)), "sample": round(engine.seconds(sample, m)),
                "preview": round(denoise.seconds(c.width, c.height, True) if m == "ai" else
                                 denoise.seconds(c.width // 2, c.height // 2, True) if m == "ai_fast" and c.width * c.height > 2.5e6
                                 else denoise.seconds(c.width, c.height, True) if m == "ai_fast" else 1)}
            for m in engine.METHODS}


# The page's calls ---------------------------------------------------------------------------------

@router.get("/api/mute/state")
def state():
    C.load()
    with C.lock:
        rows = [_row(e) for e in sorted(C.items.values(), key=lambda x: x["added"])]
    return {"files": rows}


@router.get("/api/mute/file/{fid}")
def detail(fid: int):
    e = C.get(fid)
    out = _row(e)
    if out["state"] == "failed":
        return out
    c = clip(e)
    m = measured(e)
    out.update(settings=settings(e), mine=bool(e.get("settings")), measured=m, estimates=_estimates(c),
               facts=[f"{c.width}×{c.height}", f"{c.fps:.3g} fps", f"{c.duration:.1f} s", f"{c.bits}-bit {c.codec.upper()}",
                      f"{c.bitrate:.0f} Mb/s" if c.bitrate else "", "sound" if c.audio else "no sound"],
               made_all=[m for m in e.get("made", []) if Path(m["path"]).exists()], ai_ready=denoise.model_ready(),
               out_folder=str(_out_folder(e)))
    return out


@router.put("/api/mute/file/{fid}/settings")
async def set_settings(fid: int, req: Request):
    e = C.get(fid)
    body = await req.json()
    s = {k: body[k] for k in ("noise", "noise_color", "noise_detail", "method", "format") if k in body}
    for k in ("noise", "noise_color", "noise_detail"):
        if k in s:
            s[k] = float(np.clip(float(s[k]), 0, 1))
    if s.get("method") not in (None, *engine.METHODS) or s.get("format") not in (None, *engine.FORMATS):
        raise HTTPException(400, "Unknown method or format")
    with C.lock:
        e["settings"] = {**settings(e), **s} if s else None
    C.save()
    return {"settings": settings(e), "mine": bool(e.get("settings"))}


@router.post("/api/mute/settings_all")
async def settings_all(req: Request):
    """These settings on every clip in the list."""
    s = (await req.json()).get("settings") or {}
    C.load()
    with C.lock:
        for e in C.items.values():
            e["settings"] = {**engine.DEFAULTS, **{k: s[k] for k in ("noise", "noise_color", "noise_detail", "method", "format") if k in s}}
    C.save()
    return {"count": len(C.items)}


@router.post("/api/mute/run")
async def run(req: Request):
    """{ids, sample, at}: mute these clips (a 3-second sample from `at`, when sample)."""
    body = await req.json()
    C.load()
    ids = body.get("ids") or [i for i, e in sorted(C.items.items(), key=lambda x: x[1]["added"]) if e["state"] == "new"]
    return {"started": C.start(ids, bool(body.get("sample")), float(body.get("at") or 0))}


@router.post("/api/mute/stop")
async def stop(req: Request):
    return {"stopped": C.stop((await req.json()).get("ids") or None)}


@router.post("/api/mute/open")
async def open_made(req: Request):
    """Plays a file Mute made (only those: never any other path)."""
    import subprocess
    path = (await req.json()).get("path") or ""
    C.load()
    with C.lock:
        ours = {m["path"] for e in C.items.values() for m in e.get("made", [])}
    if path not in ours or not Path(path).is_file():
        raise HTTPException(404, "That file isn't there any more")
    subprocess.run(["open", path])
    return {"ok": True}


@router.post("/api/mute/add")
async def add(req: Request):
    paths = [str(Path(p).expanduser()) for p in (await req.json()).get("paths") or [] if isinstance(p, str)]
    return {"added": C.add([p for p in paths if Path(p).exists()])}


@router.post("/api/mute/choose")
async def choose(req: Request):
    """The Mac's own dialog: clips or a folder."""
    from photo_presets.studio.check import _osascript
    kind = (await req.json()).get("kind", "files")
    if kind == "folder":
        out = _osascript('POSIX path of (choose folder with prompt "Choose a folder of clips to mute")')
    else:
        out = _osascript('set fs to choose file with prompt "Choose clips to mute" of type {"public.movie"} with multiple selections allowed\n'
                         'set out to ""\nrepeat with f in fs\nset out to out & POSIX path of f & linefeed\nend repeat\nreturn out')
    paths = [p.strip() for p in out.splitlines() if p.strip()]
    return {"added": C.add(paths) if paths else []}


@router.post("/api/mute/upload")
async def upload(files: list[UploadFile] = File(...)):
    folder = ADDED / time.strftime("%Y-%m-%d %H.%M.%S")
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    for f in files:
        name = Path(f.filename or "clip.mp4").name
        dest, n = folder / name, 2
        while dest.exists():
            dest, n = folder / f"{Path(name).stem} ({n}){Path(name).suffix}", n + 1
        with open(dest, "wb") as out:
            while chunk := await f.read(8 << 20):
                out.write(chunk)
        paths.append(str(dest))
    return {"added": C.add(paths)}


@router.delete("/api/mute/file/{fid}")
def remove(fid: int):
    """Out of the list (the clip and anything made from it stay where they are)."""
    e = C.get(fid)
    C.stop([fid])
    with C.lock:
        C.items.pop(fid, None)
    C.save()
    return {"entry": {"id": fid, "path": e["path"], "settings": e.get("settings"), "made": e.get("made", [])}}


@router.post("/api/mute/restore")
async def restore(req: Request):
    entry = (await req.json()).get("entry") or {}
    if not entry.get("path") or not Path(entry["path"]).exists():
        raise HTTPException(404, "That clip is no longer there")
    C.load()
    with C.lock:
        fid = C._put(entry["path"], entry.get("id") if entry.get("id") not in C.items else None, entry.get("settings"), entry.get("made"))
    C.save()
    return {"id": fid}


def _jpeg(a: np.ndarray, edge: int | None = None, quality: int = 90) -> bytes:
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
    if edge and max(im.size) > edge:
        im.thumbnail((edge, edge), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=quality)
    return buf.getvalue()


_thumbs: dict = {}


@router.get("/img/mute/{fid}/thumb.jpg")
def thumb(fid: int):
    e = C.get(fid)
    if fid not in _thumbs:
        c = clip(e)
        f = next(engine.frames(c, min(1.0, c.duration / 2), 1), None)
        if f is None:
            raise HTTPException(404)
        _thumbs[fid] = _jpeg(f, 360, 80)
    return Response(_thumbs[fid], media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})


@router.get("/api/mute/file/{fid}/ready")
def preview_ready(fid: int, t: float = 0.0, method: str = "ai"):
    """Whether the moment's preview is made (else the page says how long it takes)."""
    e = C.get(fid)
    return {"ready": engine.PREVIEWS.ready(clip(e), t, {"method": method})}


@router.get("/img/mute/{fid}/frame.jpg")
def frame(fid: int, t: float = 0.0, side: str = "after", view: str = "fit", x: float = 0.5, y: float = 0.5,
          s: str = "", w: int = 1280, h: int = 720):
    """The frame at t, before or after (s: the settings to show; the clip's own when left out): the whole
    frame (view=fit), or a piece at 100% (view=full: w x h px around x, y)."""
    e = C.get(fid)
    c = clip(e)
    st = {**settings(e), **(json.loads(s) if s else {})}
    before, after = engine.PREVIEWS.frame(c, t, st, grain(e))
    img = before if side == "before" else after
    if view == "full":
        w, h = min(w, c.width), min(h, c.height)
        cx, cy = int(x * c.width), int(y * c.height)
        x0, y0 = max(0, min(c.width - w, cx - w // 2)), max(0, min(c.height - h, cy - h // 2))
        return Response(_jpeg(img[y0:y0 + h, x0:x0 + w], None, 94), media_type="image/jpeg", headers=JPEG_HEADERS)
    return Response(_jpeg(img, 1920, 90), media_type="image/jpeg", headers=JPEG_HEADERS)
