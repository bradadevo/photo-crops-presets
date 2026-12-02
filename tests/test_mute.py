"""Mute (video noise reduction): lined-up neighbouring frames take the grain away without smearing what
moves, the result keeps every frame, the 10-bit picture, the colors and the sound, it goes in a Muted
folder next to the clip (never over it), and nothing starts until asked."""
import hashlib
import subprocess
import time

import numpy as np
import pytest

from photo_presets import denoise, mute


def _clip(path, n=24, w=320, h=192, noise=10.0, audio=True, seed=0):
    """A small clip: a pattern sliding right 2 px a frame, with fresh grain in every frame, and a tone."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[:h, :w].astype(np.float32)
    clean = []
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{w}x{h}", "-r", "30", "-i", "-"]
    if audio:
        cmd += ["-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "aac", "-shortest"]
    cmd += ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-color_primaries", "bt709",
            "-color_trc", "bt709", "-colorspace", "bt709", str(path)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(n):
        xx = x - 2 * i
        img = np.stack([0.5 + 0.3 * np.sin(xx / 9), 0.45 + 0.25 * np.cos(y / 13), 0.4 + 0.2 * np.sin((xx + y) / 17)], -1)
        img[(xx.astype(int) // 40) % 2 == 0] *= 0.7
        clean.append(img.astype(np.float32))
        noisy = np.clip(img + rng.normal(0, noise / 255, img.shape), 0, 1)
        p.stdin.write((noisy * 65535).astype(np.uint16).tobytes())
    p.stdin.close(); p.wait()
    return clean


def _psnr(a, b):
    return 10 * np.log10(1 / np.mean((a - b) ** 2))


def test_lining_up_the_neighbours_takes_the_grain_without_smearing(tmp_path):
    src = tmp_path / "clip.mov"
    clean = _clip(src)
    c = mute.probe(str(src))
    fr = list(mute.frames(c, 0, 5))
    noise = denoise.sigma(fr[2])
    fuser = mute.Fuser(c.width, c.height, noise)
    grays = [mute._gray_small(f, fuser.scale) for f in fr]
    fused = fuser.fuse(fr, grays, 2)
    assert _psnr(fused, clean[2]) > _psnr(fr[2], clean[2]) + 3  # (much closer to the clean frame)
    # (no smear: the moving stripes' edges stay as sharp as the clean frame's)
    edge = lambda a: float(np.abs(np.diff(a.mean(-1), axis=1)).mean())
    assert edge(fused) > 0.8 * edge(clean[2])


def test_a_muted_clip_keeps_every_frame_the_colors_10_bits_and_the_sound(tmp_path):
    src = tmp_path / "clip.mov"
    clean = _clip(src)
    before = hashlib.sha1(src.read_bytes()).hexdigest()
    c = mute.probe(str(src))
    dest = mute.output_path(c, "hevc")
    assert dest.parent.name == "Muted" and dest.name == "clip muted.mp4"
    out = mute.run(c, {**mute.DEFAULTS, "method": "motion", "noise": 1, "noise_color": 1}, dest, denoise.sigma(next(mute.frames(c, 0, 1))))
    o = mute.probe(str(out))
    assert o.frames == c.frames and o.codec == "hevc" and o.bits == 10 and o.audio
    assert o.colors.get("color_space") == "bt709"
    got = list(mute.frames(o, 0, c.frames))
    noisy = list(mute.frames(c, 0, c.frames))
    assert np.mean([_psnr(g, k) for g, k in zip(got[2:-2], clean[2:-2])]) > np.mean([_psnr(n, k) for n, k in zip(noisy[2:-2], clean[2:-2])]) + 3
    assert hashlib.sha1(src.read_bytes()).hexdigest() == before  # (the original is never changed)
    assert mute.output_path(c, "hevc").name == "clip muted 2.mp4"  # (never over an earlier one)
    assert not list(dest.parent.glob("*.part*"))


def test_stopping_leaves_nothing_half_made(tmp_path):
    src = tmp_path / "clip.mov"
    _clip(src, n=30)
    c = mute.probe(str(src))
    dest = mute.output_path(c, "prores")
    seen = []
    with pytest.raises(InterruptedError):
        mute.run(c, {**mute.DEFAULTS, "method": "motion"}, dest, 8.0, progress=lambda d, t: seen.append(d), stop=lambda: len(seen) >= 5)
    assert not dest.exists() and not list(dest.parent.glob("*"))


def test_a_sample_is_three_seconds_from_where_you_look(tmp_path):
    src = tmp_path / "clip.mov"
    _clip(src, n=150, w=160, h=96, audio=False)
    c = mute.probe(str(src))
    out = mute.run(c, {**mute.DEFAULTS, "method": "motion"}, mute.output_path(c, "hevc", sample=True), 8.0, start=1.0, length=3.0)
    assert "sample" in out.name and abs(mute.probe(str(out)).frames - 90) <= 1


def test_the_tab_adds_without_muting_and_mutes_when_asked(tmp_path, monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from photo_presets.studio import mute as tab
    for name, val in [("HOME", tmp_path), ("LIST_FILE", tmp_path / "mute.json"), ("ADDED", tmp_path / "added"),
                      ("FALLBACK_OUT", tmp_path / "fallback"), ("C", tab.Clips())]:
        monkeypatch.setattr(tab, name, val)
    clips = tmp_path / "clips"; clips.mkdir()
    _clip(clips / "a.mov", n=12); _clip(clips / "b.mov", n=12, seed=3)
    app = FastAPI(); app.include_router(tab.router)
    c = TestClient(app)
    ids = c.post("/api/mute/add", json={"paths": [str(clips)]}).json()["added"]
    time.sleep(0.5)
    rows = c.get("/api/mute/state").json()["files"]
    assert len(ids) == 2 and all(r["state"] == "new" for r in rows)  # (adding never starts it)
    d = c.get(f"/api/mute/file/{ids[0]}").json()
    assert d["measured"]["sigma"] > 3 and set(d["estimates"]) == {"ai", "ai_fast", "motion"} and d["settings"]["noise"] > 0
    assert c.put(f"/api/mute/file/{ids[0]}/settings", json={"method": "motion", "noise": 0.9}).json()["mine"]
    assert c.get(f"/img/mute/{ids[0]}/frame.jpg?side=after&t=0.2").status_code == 200
    assert c.get(f"/img/mute/{ids[0]}/frame.jpg?side=before&t=0.2&view=full&x=0.5&y=0.5&w=100&h=60").status_code == 200
    c.post("/api/mute/run", json={"ids": [ids[0]]})
    for _ in range(200):
        r = c.get("/api/mute/state").json()["files"][0]
        if r["state"] == "new" and r.get("made"):
            break
        time.sleep(0.1)
    assert r.get("muted") and (clips / "Muted" / "a muted.mp4").exists()
    assert c.get("/api/mute/state").json()["files"][1]["state"] == "new"  # (the other one wasn't asked for)
    # after a restart: the list and what was made are kept; nothing starts
    monkeypatch.setattr(tab, "C", tab.Clips())
    rows = c.get("/api/mute/state").json()["files"]
    assert [r["state"] for r in rows] == ["new", "new"] and rows[0].get("muted")
    # taking it out of the list leaves the files
    c.delete(f"/api/mute/file/{ids[0]}")
    assert (clips / "a.mov").exists() and (clips / "Muted" / "a muted.mp4").exists()
