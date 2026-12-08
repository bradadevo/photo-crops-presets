"""Noise reduction: the grain is measured right, luminance and color noise are reduced apart, Detail
keeps real texture, and on a finished look the noise is taken out as the look carried it."""
import numpy as np
import pytest

from photo_presets import denoise, pipeline


def _scene(h=384, w=512, seed=0):
    """A clean picture with flat areas, soft shading, color patches and sharp edges."""
    y, x = np.mgrid[:h, :w].astype(np.float32)
    img = np.stack([0.25 + 0.5 * x / w, 0.3 + 0.3 * y / h, 0.55 - 0.3 * x / w], -1)
    img[100:250, 120:300] = (0.8, 0.25, 0.2)
    img[180:330, 330:470] = (0.15, 0.3, 0.75)
    img[::32, :] *= 0.4  # (thin dark lines: detail to keep)
    return img.astype(np.float32)


def _noisy(img, s, seed=1):
    rng = np.random.default_rng(seed)
    return np.clip(img + rng.normal(0, s / 255, img.shape).astype(np.float32), 0, 1)


def test_the_grain_is_measured_right():
    clean = _scene()
    assert denoise.sigma(clean) < 1.0
    for s in (3, 6, 12):
        assert 0.75 * s <= denoise.sigma(_noisy(clean, s)) <= 1.3 * s


def test_luminance_and_color_noise_are_reduced_apart():
    clean = _scene()
    noisy = _noisy(clean, 8)
    base = denoise.clean(noisy, ai=False)
    both = denoise.compose(noisy, base, 1.0, 1.0, 0.0)
    assert denoise.sigma(both) < 0.5 * denoise.sigma(noisy)
    assert denoise.chroma_sigma(both) < 0.5 * denoise.chroma_sigma(noisy)
    color_only = denoise.compose(noisy, base, 0.0, 1.0, 0.0)
    assert denoise.sigma(color_only) > 0.75 * denoise.sigma(noisy)  # (the grain is left)
    assert denoise.chroma_sigma(color_only) < 0.6 * denoise.chroma_sigma(noisy)
    assert np.array_equal(denoise.compose(noisy, base, 0.0, 0.0, 0.5), noisy)


def test_detail_keeps_real_texture():
    clean = _scene()
    noisy = _noisy(clean, 8)
    base = denoise.clean(noisy, ai=False)
    lines = (np.arange(clean.shape[0]) % 32 == 0)
    err = lambda a: float(np.abs(a[lines] - clean[lines]).mean())
    low, high = denoise.compose(noisy, base, 1, 1, 0.0), denoise.compose(noisy, base, 1, 1, 1.0)
    assert denoise.sigma(high) > denoise.sigma(low)  # (more texture kept: some grain with it)
    assert err(high) <= err(noisy)


def test_on_a_look_the_noise_goes_as_the_look_carried_it():
    clean = _scene()
    noisy = _noisy(clean, 8)
    adj = {**pipeline.ADJUST, "noise": 1.0, "noise_color": 1.0, "noise_detail": 0.3}
    def look(a):
        a = np.clip((a - 0.5) * 1.3 + 0.52, 0, 1) ** 0.9
        lum = (a * [0.299, 0.587, 0.114]).sum(-1, keepdims=True)
        return np.clip(lum + (a - lum) * 1.4, 0, 1).astype(np.float32)
    truth = look(denoise.reduce(noisy, adj))  # (the ideal order: the noise first, then the look)
    got = denoise.through_look(noisy, look(noisy), adj)
    psnr = lambda a, b: 10 * np.log10(1 / np.mean((a - b) ** 2))
    assert psnr(got, truth) > 35 and psnr(look(noisy), truth) < 32
    assert np.allclose(denoise.through_look(noisy, noisy, adj), denoise.reduce(noisy, adj), atol=1e-5)


def test_a_looks_own_texture_is_never_removed():
    clean = _scene()
    rng = np.random.default_rng(5)
    painted = np.clip(clean + rng.normal(0, 0.04, clean.shape[:2])[..., None].astype(np.float32), 0, 1)  # (texture the look added)
    adj = {**pipeline.ADJUST, "noise": 1.0, "noise_color": 1.0}
    out = denoise.through_look(clean, painted, adj)
    assert float(np.abs(out - painted).mean()) < 0.004


def test_the_pipeline_uses_it_and_old_edits_keep_their_color_cleanup():
    clean = _scene()
    noisy = _noisy(clean, 8)
    done, _ = pipeline.finish(noisy, noisy, {"adjust": {"noise": 1.0}}, None)
    assert denoise.sigma(done) < 0.6 * denoise.sigma(noisy)
    assert denoise.chroma_sigma(done) < 0.6 * denoise.chroma_sigma(noisy)
    assert pipeline.adjustments({"adjust": {"noise": 0.6}})["noise_color"] == 0.6
    assert pipeline.adjustments({"adjust": {"noise": 0.6, "noise_color": 0.0}})["noise_color"] == 0.0


def test_suggest_matches_the_grain():
    clean = _scene()
    quiet, loud = denoise.suggest(_noisy(clean, 2)), denoise.suggest(_noisy(clean, 12))
    assert loud["noise"] > quiet["noise"] and loud["grain"] in ("heavy", "very heavy")


@pytest.mark.skipif(not denoise.model_ready(), reason="the AI model isn't downloaded here")
def test_the_ai_removes_heavy_grain(monkeypatch):
    monkeypatch.setattr(denoise, "USE_AI", True)
    noisy = _noisy(_scene(256, 256), 12)
    out = denoise.compose(noisy, denoise.clean(noisy, ai=True), 1, 1, 0)
    assert denoise.sigma(out) < 0.3 * denoise.sigma(noisy)
