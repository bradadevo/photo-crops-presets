"""The Stops Lab: its depth encoding, its ground geometry and its page script."""

import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from photo_presets.clipcheck import lab

WEB = Path(__file__).resolve().parents[1] / "photo_presets" / "studio" / "web"


def test_depth_round_trip():
    d = np.array([0.5, 1.0, 3.45, 10.0, 80.0, 200.0])
    back = lab.decode_depth(lab.encode_depth(d))
    assert np.all(np.abs(back / d - 1) < 0.015)  # 8 bits of log meters: within 1.5% from 0.5 to 200 m


def test_ground_gets_nearer_down_the_frame():
    """A camera at 1.5 m: the ground at the bottom of the frame is near, at the horizon far (what the Lab
    blurs by), clamped to NEAR..FAR."""
    fpx, hz = 3000.0, 200.0
    rows = np.array([210.0, 400.0, 1300.0])
    d = np.clip(fpx * lab.CAMERA_HEIGHT / (rows - hz), lab.NEAR, lab.FAR)
    assert d[0] == lab.FAR and d[1] > d[2] and abs(d[2] - 4500 / 1100) < 1e-9


@pytest.mark.skipif(not shutil.which("node"), reason="needs node")
def test_page_script_parses():
    assert subprocess.run(["node", "--check", str(WEB / "lab.js")]).returncode == 0
