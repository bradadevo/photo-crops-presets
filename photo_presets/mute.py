"""Mute: video noise reduction (the picture's grain and color noise; the sound is copied untouched).

How a frame is cleaned (the way AI video denoisers work, with what runs well on a Mac):
1. Its neighbours (two before, two after) are lined up with it by motion tracking (optical flow) and
   averaged in where they agree with it. Grain is different in every frame and the picture isn't, so
   most of the grain goes, nothing gets blurred, and there's no frame-to-frame flicker. Where something
   moved too much to line up (a kicked ball, a hand), that frame is left out there.
2. The AI denoiser (SCUNet, trained on real camera noise; denoise.py) cleans what's left, color
   blotches included. "AI · faster" runs it at half size on 4K and takes the finest detail from the
   lined-up frames; "AI · full detail" runs it on every pixel; "Classic" uses no AI.
3. Luminance, Color and Detail mix it back as for photos (denoise.compose).

The result is a new file in a "Muted" folder next to the original (never changed): 10-bit HEVC
(compact) or ProRes 422 HQ (for editing), the same frame rate, color tags, sound and recording date.
"""

from __future__ import annotations

import json
import subprocess
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

from photo_presets import denoise

RADIUS = 2  # neighbours each side (5 frames)
FINE_KEEP = 0.7  # (AI · faster: how much of the lined-up frames' finest detail is kept over the half-size AI)
FLOW_WIDTH = 1280  # motion is tracked on a picture this wide (quick; still precise to a fraction of a 4K pixel)
METHODS = ("ai", "ai_fast", "motion")
FORMATS = ("hevc", "prores")
DEFAULTS = {"noise": 0.8, "noise_color": 0.8, "noise_detail": 0.5, "method": "ai", "format": "hevc"}
SECONDS_PER_MP = {"ai": 1 / 0.5, "ai_fast": 1 / 0.5 / 4 + 0.15, "motion": 0.0}  # (the AI, measured on an M5; an M2 takes about twice)
FUSE_SECONDS_PER_MP = 0.08  # (lining up and mixing: alongside the AI, so only "motion" waits for it)


@dataclass
class Clip:
    path: str
    width: int
    height: int
    fps: float
    rate: str  # the exact frame rate ("60000/1001")
    frames: int
    duration: float
    codec: str = ""
    bitrate: float = 0.0  # Mb/s
    bits: int = 8
    audio: bool = False
    created: str = ""
    colors: dict = field(default_factory=dict)


def probe(path: str) -> Clip:
    info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", path],
                                     capture_output=True, text=True, timeout=30).stdout or "{}")
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    if v is None:
        raise ValueError("no video in this file")
    rate = v.get("avg_frame_rate") or v.get("r_frame_rate") or "30/1"
    num, _, den = rate.partition("/")
    fps = float(num) / float(den or 1) if float(den or 1) else 30.0
    dur = float(info["format"].get("duration") or v.get("duration") or 0)
    frames = int(v.get("nb_frames") or 0) or int(round(dur * fps))
    bits = int(v.get("bits_per_raw_sample") or (10 if "10" in v.get("pix_fmt", "") else 8))
    tags = info["format"].get("tags") or {}
    return Clip(path, int(v["width"]), int(v["height"]), fps, rate, frames, dur, v.get("codec_name", ""),
                float(info["format"].get("bit_rate") or 0) / 1e6, bits,
                any(s.get("codec_type") == "audio" for s in info.get("streams", [])), tags.get("creation_time", ""),
                {k: v.get(k) for k in ("color_space", "color_transfer", "color_primaries", "color_range") if v.get(k)})


def _matrix(c: Clip) -> str:
    return "bt709" if (c.colors.get("color_space") or "bt709") in ("bt709", "unknown") or c.height >= 720 else "bt601"


def frames(c: Clip, start: float = 0.0, count: int | None = None, stop=None):
    """The clip's frames from `start` s, as floats 0-1 (RGB, full 16-bit precision from 10-bit video)."""
    cmd = ["ffmpeg", "-v", "error"] + (["-ss", f"{start:.4f}"] if start > 0 else []) + ["-i", c.path, "-map", "0:v:0"]
    if count is not None:
        cmd += ["-frames:v", str(count)]
    m = _matrix(c)
    cmd += ["-vf", f"scale=in_color_matrix={m}:out_color_matrix={m}:flags=accurate_rnd+full_chroma_int",
            "-f", "rawvideo", "-pix_fmt", "rgb48le", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    size = c.width * c.height * 6
    try:
        while True:
            if stop is not None and stop():
                break
            buf = p.stdout.read(size)
            if len(buf) < size:
                break
            yield np.frombuffer(buf, np.uint16).reshape(c.height, c.width, 3).astype(np.float32) / 65535
    finally:
        p.stdout.close()
        p.kill()
        p.wait()


# 1. Lining up the neighbours ------------------------------------------------------------------------

def _gray_small(img: np.ndarray, scale: float) -> np.ndarray:
    g = (img[..., 0] * 0.299 + img[..., 1] * 0.587 + img[..., 2] * 0.114)
    if scale < 1:
        g = cv2.resize(g, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    return np.clip(g * 255 + 0.5, 0, 255).astype(np.uint8)


class Fuser:
    """Averages each frame with its lined-up neighbours where they agree with it."""

    def __init__(self, width: int, height: int, noise: float, strength: float = 1.0):
        self.scale = min(1.0, FLOW_WIDTH / width)
        self.size = (width, height)
        self.noise = max(0.6, noise) / 255  # (the grain, 0-1 scale)
        self.strength = strength
        self.dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        w, h = width, height
        self.grid = np.dstack(np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)))

    def fuse(self, window: list[np.ndarray], grays: list[np.ndarray], c: int) -> np.ndarray:
        center = window[c]
        total = center.copy()
        weight = np.ones(center.shape[:2], np.float32)
        tol = (2.2 + 2.5 * self.strength) * self.noise  # (how far a neighbour may differ and still be the same thing)
        for i, frame in enumerate(window):
            if i == c or frame is None:
                continue
            flow = self.dis.calc(grays[c], grays[i], None)
            if self.scale < 1:
                flow = cv2.resize(flow, self.size, interpolation=cv2.INTER_LINEAR) / self.scale
            maps = self.grid + flow
            warped = cv2.remap(frame, maps[..., 0], maps[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            # agreement, judged on small areas (grain alone never counts as disagreement)
            diff = np.abs(warped - center).mean(-1)
            diff = cv2.resize(cv2.resize(diff, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA), self.size,
                              interpolation=cv2.INTER_LINEAR)
            diff = cv2.blur(diff, (5, 5))
            w = np.exp(-(diff / tol) ** 2) * (0.85 if abs(i - c) > 1 else 1.0)
            total += warped * w[..., None]
            weight += w
        return total / weight[..., None]


# 2. The AI on what's left ---------------------------------------------------------------------------

def spatial(fused: np.ndarray, method: str, stop=None) -> np.ndarray:
    """The clean frame from the lined-up one: by the AI (on every pixel, or at half size on 4K and the
    finest detail from the lined-up frames), or the classic filter."""
    if method == "motion" or not denoise.USE_AI:  # (the lined-up frames are the clean picture; color is cleaned in compose)
        return fused
    h, w = fused.shape[:2]
    if method == "ai_fast" and w * h > 2.5e6:
        small = cv2.resize(fused, (w // 2, h // 2), interpolation=cv2.INTER_AREA)
        clean = denoise.ai_clean(small, stop=stop)
        up = cv2.resize(clean, (w, h), interpolation=cv2.INTER_CUBIC)
        fine = fused - cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)  # (the finest detail, already much cleaner)
        return np.clip(up + fine * FINE_KEEP, 0, 1)
    return denoise.ai_clean(fused, stop=stop)


# Measuring and previewing ---------------------------------------------------------------------------

def measure(c: Clip, at: float | None = None) -> dict:
    """The grain in the clip (a frame a third of the way in) and settings suggested for it."""
    t = at if at is not None else min(max(0.0, c.duration / 3), max(0.0, c.duration - 0.2))
    f = next(frames(c, t, 1), None)
    if f is None:
        f = next(frames(c, 0, 1))
    sug = denoise.suggest(f)
    return {**sug, "noise": max(0.3, sug["noise"]), "noise_color": max(0.4, sug["noise_color"])}


def seconds(c: Clip, method: str) -> float:
    """About how long muting takes."""
    mp = c.width * c.height / 1e6
    ai = SECONDS_PER_MP["ai"] * mp if method == "ai" or (method == "ai_fast" and mp <= 2.5) else SECONDS_PER_MP.get(method, 0) * mp
    return 5 + c.frames * max(ai, FUSE_SECONDS_PER_MP * mp)


class Previews:
    """A frame and its neighbours around a time, kept so the sliders only mix (instant after the first)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.items: dict = {}
        self.making: dict = {}  # (a moment being made: the second ask waits for it, never makes it twice)

    def frame(self, c: Clip, t: float, s: dict, noise: float) -> tuple[np.ndarray, np.ndarray]:
        """(before, after) at full size for the frame nearest t."""
        t = max(0.0, min(t, c.duration - 1.0 / c.fps))
        start = max(0.0, t - RADIUS / c.fps)
        key = (c.path, round(start, 3), s.get("method"))
        with self.lock:
            kept = self.items.get(key)
            one = self.making.setdefault(key, threading.Lock())
        if kept is None:
            with one:
                with self.lock:
                    kept = self.items.get(key)
                if kept is None:
                    kept = self._make(c, t, start, s, noise)
                    with self.lock:
                        if len(self.items) > 3:
                            self.items.pop(next(iter(self.items)))
                        self.items[key] = kept
                        self.making.pop(key, None)
        src, base, n = kept
        return src, denoise.compose(src, base, float(s["noise"]), float(s["noise_color"]), float(s["noise_detail"]), noise=n)

    def _make(self, c: Clip, t: float, start: float, s: dict, noise: float):
        """The frame at t and its clean picture (the neighbours lined up, then the method's clean-up)."""
        window = list(frames(c, start, 2 * RADIUS + 1))
        ci = min(len(window) - 1, int(round((t - start) * c.fps)))
        fuser = Fuser(c.width, c.height, noise)
        grays = [_gray_small(f, fuser.scale) for f in window]
        fused = fuser.fuse(window, grays, ci)
        return window[ci], spatial(fused, s.get("method", "ai")), noise

    def ready(self, c: Clip, t: float, s: dict) -> bool:
        start = max(0.0, max(0.0, min(t, c.duration - 1.0 / c.fps)) - RADIUS / c.fps)
        with self.lock:
            return (c.path, round(start, 3), s.get("method")) in self.items


PREVIEWS = Previews()


# Muting a whole clip --------------------------------------------------------------------------------

def output_path(c: Clip, fmt: str, sample: bool = False, folder: Path | None = None) -> Path:
    src = Path(c.path)
    ext = ".mov" if fmt == "prores" else ".mp4"
    base = (folder or src.parent / "Muted") / f"{src.stem} muted{' sample' if sample else ''}{ext}"
    out, n = base, 2
    while out.exists():
        out, n = base.with_name(f"{base.stem} {n}{ext}"), n + 1
    return out


def _encoder(c: Clip, fmt: str) -> list[str]:
    m = _matrix(c)
    tags = ["-colorspace", m, "-color_primaries", c.colors.get("color_primaries") or m,
            "-color_trc", c.colors.get("color_transfer") or m, "-color_range", "tv"]
    if fmt == "prores":
        return ["-c:v", "prores_videotoolbox", "-profile:v", "hq", "-pix_fmt", "p210le", *tags]
    rate = max(20.0, min(150.0, (c.bitrate or 50) * 0.8))  # (cleaner video needs fewer bits; 10-bit keeps the gradients smooth)
    return ["-c:v", "hevc_videotoolbox", "-profile:v", "main10", "-pix_fmt", "p010le", "-b:v", f"{rate:.0f}M",
            "-tag:v", "hvc1", *tags]


def run(c: Clip, s: dict, dest: Path, noise: float, progress=None, stop=None, start: float = 0.0,
        length: float | None = None) -> Path:
    """Mutes the clip (or `length` s of it from `start`, a sample) into dest. progress(done, total)."""
    fmt = s.get("format", "hevc")
    total = c.frames if length is None else min(c.frames, int(round(length * c.fps)))
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.stem + ".part" + dest.suffix)
    m = _matrix(c)
    enc = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{c.width}x{c.height}",
           "-r", c.rate, "-i", "-"]
    enc += (["-ss", f"{start:.4f}"] if start > 0 else []) + (["-t", f"{total / c.fps:.4f}"] if length else []) + ["-i", c.path]
    enc += ["-map", "0:v:0", "-map", "1:a?", "-c:a", "copy", "-map_metadata", "1",
            "-vf", f"scale=in_color_matrix={m}:out_color_matrix={m}:out_range=tv:flags=accurate_rnd+full_chroma_int",
            *_encoder(c, fmt), "-movflags", "+faststart", "-shortest", str(tmp)]
    p = subprocess.Popen(enc, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    fuser = Fuser(c.width, c.height, noise)  # (as the preview: what you saw is what you get)
    done = 0
    err = b""
    import queue
    lined: queue.Queue = queue.Queue(maxsize=2)  # (frames lined up and averaged, waiting for the AI)
    failed: list = []
    halt = threading.Event()
    quit_ = lambda: halt.is_set() or (stop is not None and stop())

    def line_up():  # (on the processor, while the graphics chip runs the AI on the frame before)
        try:
            it = frames(c, start, total + RADIUS, quit_)
            window, grays, center, n = [], [], 0, 0
            for _ in range(RADIUS + 1):
                f = next(it, None)
                if f is None:
                    break
                window.append(f); grays.append(_gray_small(f, fuser.scale))
            while n < total and center < len(window):
                if quit_():
                    break
                lo = max(0, center - RADIUS)
                lined.put((window[center], fuser.fuse(window[lo:center + RADIUS + 1], grays[lo:center + RADIUS + 1], center - lo)))
                n += 1
                f = next(it, None)
                if f is not None:
                    window.append(f); grays.append(_gray_small(f, fuser.scale))
                center += 1
                if center > RADIUS:
                    window.pop(0); grays.pop(0); center -= 1
        except BaseException as x:
            failed.append(x)
        finally:
            lined.put(None)

    reader = threading.Thread(target=line_up, daemon=True)
    try:
        reader.start()
        while True:
            item = lined.get()
            if item is None:
                break
            if stop is not None and stop():
                raise InterruptedError
            src, fused = item
            base = spatial(fused, s.get("method", "ai"), stop)
            out = denoise.compose(src, base, float(s["noise"]), float(s["noise_color"]), float(s["noise_detail"]),
                                  noise=fuser.noise * 255)
            p.stdin.write((np.clip(out, 0, 1) * 65535 + 0.5).astype(np.uint16).tobytes())
            done += 1
            if progress:
                progress(done, total)
        if failed:
            raise failed[0]
        if stop is not None and stop():
            raise InterruptedError
        p.stdin.close()
        err = p.stderr.read()
        if p.wait() != 0:
            raise RuntimeError(err.decode(errors="replace")[-300:] or "the encoder stopped")
        tmp.replace(dest)
        return dest
    except BaseException:
        halt.set()
        while reader.is_alive():  # (let the reader finish its frame and see the stop)
            try:
                lined.get(timeout=0.2)
            except Exception:
                pass
        try:
            p.stdin.close()
        except Exception:
            pass
        p.kill()
        p.wait()
        tmp.unlink(missing_ok=True)
        raise
