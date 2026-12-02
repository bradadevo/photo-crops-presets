"""Noise reduction, for photos (the Looks tab's Noise reduction) and videos (the Mute tab).

Two ways to get a clean picture, then one way to mix it back:

- AI: SCUNet (Apache-2.0, trained on real camera noise; free, on the Mac's graphics chip). It removes
  heavy high-ISO grain and color speckle while keeping edges, letters and eyes, far beyond a smoothing
  filter. About 0.4 megapixels a second on an M-series Mac: a 24 MP photo in about a minute.
- Classic: non-local means on brightness and an edge-aware smoothing of color. Seconds, no download.

The clean picture is then mixed with the photo in YCbCr, so the two kinds of noise are handled apart:
  Luminance (0-1)  how much grain (brightness noise) goes,
  Color (0-1)      how much color noise (blotches, red/green speckle) goes,
  Detail (0-1)     how much real texture is kept: the part the cleaning took out is put back where the
                   picture has edges and structure (and a little everywhere, so skin and fabric never
                   look plastic).
The clean picture is made once per photo (and size) and kept, so the sliders are instant.

On a finished look (photo_presets.pipeline.finish) the noise is taken out of the original photo and then
carried through the look: a local linear model (a color guided filter) says how the look changed each
small area's brightness and color, and the same change is applied to the noise before it's taken away.
A look's own texture (paint, grain, halftone) is never removed: only what follows the photo's noise.
"""

from __future__ import annotations

import hashlib
import os
import threading
from collections import OrderedDict

import cv2
import numpy as np

MODEL = "scunet_color_real_psnr.pth"  # Apache-2.0 (github.com/cszn/SCUNet), real-noise trained
MODEL_URL = "https://github.com/cszn/KAIR/releases/download/v1.0/" + MODEL
MODEL_SHA1_PREFIX = None  # (checked by loading it: spandrel says if it isn't SCUNet)
USE_AI = os.environ.get("VSDP_AI_DENOISE", "1") != "0"  # (tests switch it off)
TILE, PAD = 448, 32  # AI tiles: 448 px, overlapped 32 px each side (512 px in: the model's own step is 64)
MP_PER_SECOND = 0.5  # how fast the AI goes on this Mac (an M2 is about half as fast)
CALIBRATE = 1.5  # (measured: known noise of 2, 5 and 10 added to a clean 4K frame read 1.42, 3.37, 6.52)
KEPT_BYTES = 900 * 2 ** 20
KEEP_UP_TO = 12_000_000  # pixels: clean pictures up to this size are kept (previews, zoom); bigger are exports
STRIP_PIXELS, STRIP_ROWS = 6_000_000, 384  # (bigger pictures are mixed a strip of rows at a time: same result, less memory)  # clean pictures kept in memory (the sliders reuse them)

DEFAULTS = {"noise": 0.0, "noise_color": 0.0, "noise_detail": 0.5, "noise_ai": 1.0}

_model = None
_model_lock = threading.Lock()
_kept: OrderedDict = OrderedDict()
_kept_lock = threading.Lock()


# Measuring ------------------------------------------------------------------------------------------

def sigma(img: np.ndarray) -> float:
    """The grain: the standard deviation of the noise in brightness, on a 0-255 scale (about 1 is clean,
    3 visible, 6+ heavy). Measured where the picture is flat, so edges and texture don't count."""
    y = _luma(img)
    if y.dtype != np.float32:
        y = y.astype(np.float32)
    y = y * 255 if y.max() <= 1.0 else y
    h, w = y.shape
    if max(h, w) > 2400:  # (a middle piece, at full resolution: the grain is a pixel-level thing)
        cy, cx, r = h // 2, w // 2, 1200
        y = y[max(0, cy - r):cy + r, max(0, cx - r):cx + r]
    # (a second difference: grain survives it, smooth shading doesn't)
    lap = cv2.filter2D(y, -1, np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], np.float32))
    detail = cv2.blur(np.abs(cv2.Sobel(cv2.GaussianBlur(y, (0, 0), 2), cv2.CV_32F, 1, 1)), (9, 9))
    flat = detail < np.percentile(detail, 40)
    vals = np.abs(lap[flat]) if flat.any() else np.abs(lap)
    return float(np.median(vals) * 1.4826 / 6.0 * CALIBRATE)  # (the kernel's gain on white noise is 6)


def chroma_sigma(img: np.ndarray) -> float:
    """The color noise, on the same scale as sigma()."""
    ycc = cv2.cvtColor(_float(img), cv2.COLOR_RGB2YCrCb)
    h, w = ycc.shape[:2]
    if max(h, w) > 2400:
        cy, cx, r = h // 2, w // 2, 1200
        ycc = ycc[max(0, cy - r):cy + r, max(0, cx - r):cx + r]
    k = np.array([[1, -2, 1], [-2, 4, -2], [1, -2, 1]], np.float32)
    return float(np.mean([np.median(np.abs(cv2.filter2D(ycc[..., c] * 255, -1, k))) * 1.4826 / 6.0 * CALIBRATE
                          for c in (1, 2)]))


def describe(s: float) -> str:
    return "very heavy" if s >= 12 else "heavy" if s >= 7 else "visible" if s >= 3.5 else "light" if s >= 2 else "clean"


def suggest(img: np.ndarray) -> dict:
    """Settings for this picture: more for more grain, Detail kept higher on clean pictures."""
    s, c = sigma(img), chroma_sigma(img)
    lum = float(np.clip((s - 1.2) / 9.0, 0.0, 0.9))
    col = float(np.clip((c - 0.8) / 4.5, 0.2 if lum > 0.1 else 0.0, 1.0))
    det = float(np.clip(0.65 - lum * 0.3, 0.35, 0.65))
    return {"noise": round(lum * 20) / 20, "noise_color": round(col * 20) / 20, "noise_detail": round(det * 20) / 20,
            "sigma": round(s, 2), "chroma": round(c, 2), "grain": describe(s)}


# The clean picture ----------------------------------------------------------------------------------

def _device() -> str:
    import torch
    return "mps" if torch.backends.mps.is_available() else "cpu"


def model_ready() -> bool:
    from photo_crops.people import CACHE_DIR
    return (CACHE_DIR / MODEL).exists()


def _load():
    global _model
    with _model_lock:
        if _model is None:
            import spandrel
            from photo_crops.people import CACHE_DIR
            path = CACHE_DIR / MODEL
            if not path.exists():
                import urllib.request
                CACHE_DIR.mkdir(parents=True, exist_ok=True)
                tmp = path.with_suffix(".part")
                urllib.request.urlretrieve(MODEL_URL, tmp)
                tmp.rename(path)
            d = spandrel.ModelLoader().load_from_file(str(path))
            if d.architecture.name != "SCUNet":
                raise RuntimeError(f"{MODEL} isn't the denoise model")
            _model = d.model.to(_device()).eval()
    return _model


def ai_clean(img: np.ndarray, progress=None, stop=None, half: bool | None = None) -> np.ndarray:
    """The picture (floats 0-1, RGB) cleaned by the AI, in overlapping tiles (no seams). Half precision
    on the graphics chip: 1.7x quicker, within 1/255 of full precision."""
    import torch
    m, dev = _load(), _device()
    half = dev == "mps" if half is None else half
    img = _float(img)
    h, w = img.shape[:2]
    th, tw = _tile(h), _tile(w)
    # (every tile the same size, fitted to the picture: mirrored out where a tile reaches past the edge)
    H, W = -(-h // th) * th, -(-w // tw) * tw
    out = np.empty((h, w, 3), np.float32)
    tiles = [(y, x) for y in range(0, h, th) for x in range(0, w, tw)]
    with _model_lock, torch.no_grad():
        mm = m.half() if half else m.float()
        for i, (y, x) in enumerate(tiles):
            if stop is not None and stop():
                raise InterruptedError
            t = torch.from_numpy(_piece(img, y - PAD, x - PAD, th + 2 * PAD, tw + 2 * PAD)).permute(2, 0, 1)[None].to(dev)
            r = mm(t.half() if half else t)[0, :, PAD:PAD + th, PAD:PAD + tw].permute(1, 2, 0).clamp(0, 1).float().cpu().numpy()
            ye, xe = min(h, y + th), min(w, x + tw)
            out[y:ye, x:xe] = r[:ye - y, :xe - x]
            if progress:
                progress((i + 1) / len(tiles))
    if dev == "mps":  # (the graphics chip's working memory handed back: a 16 GB Mac needs it for the rest)
        torch.mps.empty_cache()
    return out


def _piece(img: np.ndarray, y: int, x: int, h: int, w: int) -> np.ndarray:
    """An h x w piece of the picture from (y, x), mirrored out where it reaches past the edges."""
    H, W = img.shape[:2]
    y0, x0, y1, x1 = max(0, y), max(0, x), min(H, y + h), min(W, x + w)
    p = img[y0:y1, x0:x1]
    top, left, bottom, right = y0 - y, x0 - x, y + h - y1, x + w - x1
    if top or left or bottom or right:
        p = cv2.copyMakeBorder(p, top, bottom, left, right, cv2.BORDER_REFLECT_101)
    return np.ascontiguousarray(p)


def _tile(n: int) -> int:
    """A tile size for a side of n px: about TILE, as few as fit, and tile + overlap a multiple of 64."""
    k = -(-n // TILE)
    size = -(-n // k)
    return -(-(size + 2 * PAD) // 64) * 64 - 2 * PAD


def classic_clean(img: np.ndarray) -> np.ndarray:
    """The picture cleaned without the AI: non-local means on brightness (strength from the grain
    measured), and color smoothed along the brightness edges."""
    img = _float(img)
    s = max(0.8, sigma(img))
    ycc = cv2.cvtColor(img, cv2.COLOR_RGB2YCrCb)
    y8 = np.clip(ycc[..., 0] * 255 + 0.5, 0, 255).astype(np.uint8)
    yd = cv2.fastNlMeansDenoising(y8, None, h=float(np.clip(s * 1.15, 1.0, 30.0)), templateWindowSize=5,
                                  searchWindowSize=15).astype(np.float32) / 255
    # (keep the fine shading NLM rounds to 8 bits: the original where it hardly differs)
    ycc[..., 0] = yd + np.clip(ycc[..., 0] - yd, -0.5 / 255, 0.5 / 255)
    return np.clip(cv2.cvtColor(ycc, cv2.COLOR_YCrCb2RGB), 0, 1)


def clean(img: np.ndarray, ai: bool = True, progress=None, stop=None) -> np.ndarray:
    """The clean picture for these pixels, made once and kept (by its content, so any copy of the
    same pixels finds it)."""
    img = _float(img)
    use_ai = ai and USE_AI
    key = (_fingerprint(img), use_ai)
    with _kept_lock:
        if key in _kept:
            _kept.move_to_end(key)
            return _kept[key]
    out = ai_clean(img, progress, stop) if use_ai else classic_clean(img)
    if img.shape[0] * img.shape[1] > KEEP_UP_TO:
        return out  # (a full-size export: made once, not kept, so a 16 GB Mac has the memory for the rest)
    with _kept_lock:
        _kept[key] = out
        while sum(a.nbytes for a in _kept.values()) > KEPT_BYTES and len(_kept) > 1:
            _kept.popitem(last=False)
    return out


def is_kept(img: np.ndarray, ai: bool = True) -> bool:
    with _kept_lock:
        return (_fingerprint(_float(img)), ai and USE_AI) in _kept


def seconds(width: int, height: int, ai: bool = True) -> float:
    """About how long the clean picture takes at this size."""
    mp = width * height / 1e6
    return mp / MP_PER_SECOND + 1.0 if ai and USE_AI else 0.25 * mp + 0.3


# Mixing it back -------------------------------------------------------------------------------------

def compose(src: np.ndarray, base: np.ndarray, lum: float, color: float, detail: float,
            noise: float | None = None) -> np.ndarray:
    """The picture with its grain and color noise reduced by these amounts (0-1), from the clean
    picture `base`; `detail` puts real texture back. noise: the grain measured (0-255 scale).
    A big picture is done in strips (the same result, a fraction of the memory)."""
    src, base = _float(src), _float(base)
    if lum <= 0 and color <= 0:
        return src
    s = (noise if noise is not None else max(0.8, sigma(src))) / 255
    h, w = src.shape[:2]
    r = max(2, int(round(min(h, w) / 600 * (1 + 2 * color))))
    if h * w <= STRIP_PIXELS:
        return _compose(src, base, lum, color, detail, s, r)
    out = np.empty_like(src)
    m = 3 * r + 16  # (overlap: the widest filter reaches this far)
    for y0 in range(0, h, STRIP_ROWS):
        y1 = min(h, y0 + STRIP_ROWS)
        a0, a1 = max(0, y0 - m), min(h, y1 + m)
        out[y0:y1] = _compose(src[a0:a1], base[a0:a1], lum, color, detail, s, r)[y0 - a0:y1 - a0]
    return out


def _compose(src, base, lum, color, detail, s, r) -> np.ndarray:
    y = cv2.cvtColor(src, cv2.COLOR_RGB2YCrCb)
    b = cv2.cvtColor(base, cv2.COLOR_RGB2YCrCb)
    out = y.copy()
    if lum > 0:
        yb = b[..., 0]
        resid = y[..., 0] - yb  # (the grain, and whatever fine detail went with it)
        # where the picture has structure: edges stand well above the grain
        g = cv2.GaussianBlur(yb, (0, 0), 0.8)
        mag = np.sqrt(cv2.Sobel(g, cv2.CV_32F, 1, 0) ** 2 + cv2.Sobel(g, cv2.CV_32F, 0, 1) ** 2) / 8
        edge = np.clip((mag / (3.0 * s + 1e-6) - 1.0) / 3.0, 0.0, 1.0)
        edge = cv2.GaussianBlur(edge, (0, 0), 1.0)
        keep = detail * (0.18 + 0.62 * edge)  # (a little grain everywhere: never plastic)
        out[..., 0] = y[..., 0] - lum * (1 - keep) * resid
    if color > 0:
        guide = b[..., 0]
        for c in (1, 2):  # (blotches too big for the AI: smoothed along the brightness edges)
            smooth = _guided(guide, b[..., c], r, (0.02 + 0.03 * color) ** 2)
            out[..., c] = y[..., c] + color * (smooth - y[..., c])
    return np.clip(cv2.cvtColor(out, cv2.COLOR_YCrCb2RGB), 0, 1)


def settings_of(adj: dict) -> tuple[float, float, float, bool]:
    return (float(adj.get("noise", 0) or 0), float(adj.get("noise_color", 0) or 0),
            float(adj.get("noise_detail", DEFAULTS["noise_detail"])), float(adj.get("noise_ai", 1)) >= 0.5)


def reduce(img: np.ndarray, adj: dict, progress=None) -> np.ndarray:
    """A picture with its noise reduced by the settings (the Looks tab's keys)."""
    lum, col, det, ai = settings_of(adj)
    if lum <= 0 and col <= 0:
        return _float(img)
    img = _float(img)
    return compose(img, clean(img, ai, progress), lum, col, det)


def through_look(before: np.ndarray, out: np.ndarray, adj: dict, progress=None) -> np.ndarray:
    """`out` (the look made from `before`, same size) with the noise of `before` taken away as the look
    carried it: the noise is reduced on the photo, and the difference goes through a local model of the
    look (out ≈ A·before + b in each small area) before it's subtracted."""
    lum, col, det, ai = settings_of(adj)
    if lum <= 0 and col <= 0:
        return out
    before, out = _float(before), _float(out)
    if before.shape != out.shape:
        return out
    removed = reduce(before, adj, progress)
    np.subtract(before, removed, out=removed)  # (what's taken away, in the same memory)
    if np.array_equal(before, out):
        return np.clip(out - removed, 0, 1)
    A, k = _color_gains(before, out)
    h, w = out.shape[:2]
    res = np.empty_like(out)
    xs = ((np.arange(w, dtype=np.float32) + 0.5) * (A.shape[1] / w) - 0.5)
    for y0 in range(0, h, STRIP_ROWS):  # (the per-pixel color model, a strip at a time: 1/20 of the memory)
        y1 = min(h, y0 + STRIP_ROWS)
        ys = ((np.arange(y0, y1, dtype=np.float32) + 0.5) * (A.shape[0] / h) - 0.5)
        mx, my = np.meshgrid(xs, ys)
        rows = np.stack([cv2.remap(np.ascontiguousarray(A[..., i]), mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                         for i in range(9)], -1).reshape(y1 - y0, w, 3, 3)
        res[y0:y1] = out[y0:y1] - np.einsum("hwij,hwj->hwi", rows, removed[y0:y1], optimize=True)
    return np.clip(res, 0, 1).astype(np.float32)


def _color_gains(I: np.ndarray, p: np.ndarray) -> tuple[np.ndarray, int]:
    """The 3x3 color matrix A with p ≈ A·I + b around each point (a color guided filter), worked out at
    a quarter of the size (smooth anyway, and 16x quicker): (h/s x w/s x 9 values, s)."""
    h, w = I.shape[:2]
    s = 4 if min(h, w) >= 800 else 2 if min(h, w) >= 300 else 1
    Is = cv2.resize(I, (w // s, h // s), interpolation=cv2.INTER_AREA) if s > 1 else I
    ps = cv2.resize(p, (w // s, h // s), interpolation=cv2.INTER_AREA) if s > 1 else p
    r = max(2, int(round(min(h, w) / 400 / s)))
    box = lambda a: cv2.boxFilter(a, -1, (2 * r + 1, 2 * r + 1))
    mI = box(Is)
    mp = box(ps)
    # covariance of I (3x3) and of I with p (3x3), per pixel
    cov = np.empty(Is.shape[:2] + (3, 3), np.float32)
    cip = np.empty(Is.shape[:2] + (3, 3), np.float32)
    for i in range(3):
        for j in range(i, 3):
            v = box(Is[..., i] * Is[..., j]) - mI[..., i] * mI[..., j]
            cov[..., i, j] = cov[..., j, i] = v
        for j in range(3):
            cip[..., j, i] = box(Is[..., i] * ps[..., j]) - mI[..., i] * mp[..., j]  # (row: output channel)
    eps = 1e-5
    cov += np.eye(3, dtype=np.float32) * eps
    A = np.einsum("hwij,hwjk->hwik", cip, np.linalg.inv(cov), optimize=True)
    A = np.clip(A, -4, 4)
    A = np.stack([box(A[..., i, j]) for i in range(3) for j in range(3)], -1)
    return A.astype(np.float32), s  # (h/s x w/s x 9: enlarged where it's used)


# Helpers --------------------------------------------------------------------------------------------

def _guided(I: np.ndarray, p: np.ndarray, r: int, eps: float) -> np.ndarray:
    box = lambda a: cv2.boxFilter(a, -1, (2 * r + 1, 2 * r + 1))
    mI, mp = box(I), box(p)
    a = (box(I * p) - mI * mp) / (box(I * I) - mI * mI + eps)
    b = mp - a * mI
    return box(a) * I + box(b)


def _float(img: np.ndarray) -> np.ndarray:
    if img.dtype == np.uint8:
        return img.astype(np.float32) / 255
    if img.dtype == np.uint16:
        return img.astype(np.float32) / 65535
    return np.ascontiguousarray(img[..., :3], dtype=np.float32)


def _luma(img: np.ndarray) -> np.ndarray:
    f = img.astype(np.float32)
    return f[..., 0] * 0.299 + f[..., 1] * 0.587 + f[..., 2] * 0.114


def _fingerprint(img: np.ndarray) -> str:
    small = img[::max(1, img.shape[0] // 97), ::max(1, img.shape[1] // 89)]
    return hashlib.sha1(np.ascontiguousarray(small).tobytes() + str(img.shape).encode()).hexdigest()
