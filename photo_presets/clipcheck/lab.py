"""The Stops Lab's scene: a photo, who is in it, and how far everything was from the camera, in meters, so the
page can redraw the photo at other settings (exposure, depth of field, motion blur, grain) with real optics.

No depth model is downloaded: the distances come from geometry.
- People: from the size of their face (photofocus.distance_m: eye and ear spacing, focal length, pixel size).
- The ground: a camera at about eye height (CAMERA_HEIGHT) looks down at the field, so a point on the ground
  further down the frame is nearer: distance = focal length in pixels x camera height / rows below the horizon.
  The horizon comes from the people: their feet are on the ground at their distance, or (feet out of frame)
  their eyes are about EYE_HEIGHT up.
- Above the horizon (trees, stands, sky): FAR.
The page treats each person as standing at one distance, which is how depth of field treats them too."""

from __future__ import annotations

import io

import cv2
import numpy as np
from PIL import Image

from photo_presets.clipcheck import photofocus

EDGE = 2048  # the Lab works on the photo at this long edge
CAMERA_HEIGHT = 1.5  # m: a photographer standing (kneeling is about 1.0)
EYE_HEIGHT = 1.4  # m: between a child's and an adult's
FAR = 80.0  # m: beyond the field
NEAR = 0.8  # m
DEPTH_LO, DEPTH_HI = 0.5, 200.0  # depth is stored as log(d) between these, in 0-255


def encode_depth(d: np.ndarray) -> np.ndarray:
    v = np.log(np.clip(d, DEPTH_LO, DEPTH_HI) / DEPTH_LO) / np.log(DEPTH_HI / DEPTH_LO)
    return np.round(v * 255).astype(np.uint8)


def decode_depth(v: np.ndarray) -> np.ndarray:
    return DEPTH_LO * (DEPTH_HI / DEPTH_LO) ** (v.astype(np.float64) / 255)


def build(rgb: np.ndarray, camera: dict, full: tuple[int, int]) -> dict:
    """The scene from the photo (rgb at EDGE) and its camera data; full is the original (width, height)."""
    from photo_presets.scene import detector

    h, w = rgb.shape[:2]
    scale = full[0] / w  # original pixels per Lab pixel
    d = detector()
    seg, pose = d._models()
    r = seg.predict(rgb, conf=0.3, classes=[0], retina_masks=True, verbose=False, device=d._device)[0]
    p = pose.predict(rgb, conf=0.25, verbose=False, device=d._device)[0]
    pboxes = p.boxes.xyxy.cpu().numpy() if p.boxes is not None else np.zeros((0, 4))
    kps = p.keypoints.data.cpu().numpy() if p.keypoints is not None else np.zeros((0, 17, 3))
    f_mm = camera.get("focal_length")
    px_full = photofocus.pixel_mm(camera, *full)
    px = px_full * scale if px_full else None  # mm on the sensor per Lab pixel
    fpx = f_mm / px if f_mm and px else None  # the focal length in Lab pixels

    people = []
    masks = r.masks.data.cpu().numpy() > 0.5 if r.masks is not None else np.zeros((0, h, w), bool)
    boxes = r.boxes.xyxy.cpu().numpy() if r.boxes is not None else np.zeros((0, 4))
    order = np.argsort([-(m.sum()) for m in masks])[:12]  # the biggest first (at most 12)
    for k in order:
        box, mask = boxes[k], masks[k]
        if mask.sum() < 0.002 * h * w:
            continue
        # the pose model's person on this one: their face gives the distance
        best, face, dist = 0.0, None, None
        for pb, kp in zip(pboxes, kps):
            ix = max(0, min(box[2], pb[2]) - max(box[0], pb[0])) * max(0, min(box[3], pb[3]) - max(box[1], pb[1]))
            union = (box[2] - box[0]) * (box[3] - box[1]) + (pb[2] - pb[0]) * (pb[3] - pb[1]) - ix
            iou = ix / max(1.0, union)
            if iou > best and iou > 0.5:
                pts = kp[:5][kp[:5, 2] > photofocus.KEYPOINT_SEEN]
                if len(pts):
                    seen = lambda a, b: float(np.hypot(*(kp[a][:2] - kp[b][:2])) * scale) if min(kp[a][2], kp[b][2]) > photofocus.KEYPOINT_SEEN else None
                    f = photofocus.Face((0, 0, 0, 0), (0, 0, 0), None, seen(1, 2), seen(3, 4))
                    best, face = iou, (float(pts[:, 0].mean()), float(pts[:, 1].mean()))
                    dist = photofocus.distance_m(f, f_mm, px_full) if f_mm and px_full else None
        people.append({"mask": mask, "box": [float(box[0] / w), float(box[1] / h), float(box[2] / w), float(box[3] / h)],
                       "face": [face[0] / w, face[1] / h] if face else None, "d": dist,
                       "feet": bool(box[3] < 0.97 * h)})

    # the horizon, from where the people stand
    horizon = []
    if fpx:
        for q in people:
            if not q["d"]:
                continue
            if q["feet"]:
                horizon.append(q["box"][3] * h - fpx * CAMERA_HEIGHT / q["d"])
            elif q["face"]:
                horizon.append(q["face"][1] * h - fpx * (CAMERA_HEIGHT - EYE_HEIGHT) / q["d"])
    hz = float(np.median(horizon)) if horizon else 0.35 * h
    rows = np.arange(h, dtype=np.float64)
    below = rows - hz
    ground = np.where(below > 1, (fpx or 2000) * CAMERA_HEIGHT / np.maximum(below, 1), FAR)
    ground = np.clip(ground, NEAR, FAR)
    depth = np.repeat(ground[:, None], w, axis=1)
    # people without a face to measure stand where their feet touch the ground (or with the others)
    known = [q["d"] for q in people if q["d"]]
    for q in people:
        if not q["d"]:
            q["d"] = float(ground[min(h - 1, int(q["box"][3] * h))]) if q["feet"] else (float(np.median(known)) if known else 10.0)
    ids = np.zeros((h, w), np.uint8)
    for i in sorted(range(len(people)), key=lambda k: -people[k]["d"]):  # far first, near last: the near one on top
        m = people[i]["mask"]
        depth[m] = people[i]["d"]
        ids[m] = i + 1
    for q in people:
        q.pop("mask")
    return {"depth": encode_depth(depth), "ids": ids, "people": people, "horizon": hz / h, "pixel_mm": px, "f_px": fpx}


def png(a: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(a).save(buf, "PNG", optimize=True)
    return buf.getvalue()
