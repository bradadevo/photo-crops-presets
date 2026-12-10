"""The Sideline Shot Hero tab (internally "pregame"): camera settings, warnings and a checklist for a game, worked out in the page
(web/pregame-rules.js, web/pregame-learn.js). The server only keeps the saved playbooks and writes the exports
(Markdown, JSON and a phone-friendly cheat sheet, as a web page, a PDF and phone-screen pictures) to a folder you
can find. The pictures go to the iPhone's Photos: AirDropped (an iPhone saves pictures straight into Photos), or
added to a Shot Hero album in Photos on this Mac (iCloud Photos brings it to the phone)."""

from __future__ import annotations

import json
import os
import asyncio
import re
import subprocess
import sys
import threading
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

router = APIRouter()
_STATE = Path(os.environ["ALLPROPHOTO_STATE"]) if os.environ.get("ALLPROPHOTO_STATE") else None
HOME = _STATE or Path("~/.config/photo-crops-presets").expanduser()
LIST_FILE = HOME / "pregame.json"
OUT = (_STATE / "Sideline Shot Hero") if _STATE else Path("~/Documents/Sideline Shot Hero").expanduser()
ALBUM = "Shot Hero"  # the album in Photos
_lock = threading.Lock()


def _load() -> list[dict]:
    try:
        data = json.loads(LIST_FILE.read_text())
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def _save(books: list[dict]) -> None:
    HOME.mkdir(parents=True, exist_ok=True)
    tmp = LIST_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(books, indent=1))
    tmp.replace(LIST_FILE)


def safe_name(name: str) -> str:
    """A file name from a playbook name: letters, digits, - _ . and spaces only (never a path)."""
    clean = re.sub(r"[^\w\-. ]+", "", str(name or "")).strip(" .")[:120]
    return clean or "Shot Hero"


def _free(path: Path) -> Path:
    """The path, or 'name (2).ext', 'name (3).ext'… if it is taken: an export never writes over another."""
    if not path.exists():
        return path
    for k in range(2, 1000):
        p = path.with_name(f"{path.stem} ({k}){path.suffix}")
        if not p.exists():
            return p
    raise HTTPException(409, "Too many exports with this name")


@router.get("/api/pregame/playbooks")
def playbooks():
    with _lock:
        return {"playbooks": _load()}


def _env() -> dict:
    return dict(os.environ, PYTHONPATH=os.pathsep.join(p for p in sys.path if p))


def make_pdf(html: Path, pdf: Path, pictures: Path | None = None) -> list[Path]:
    """The cheat sheet as a phone-shaped PDF and, with pictures (a folder), as phone-screen PNGs too
    (studio/pdf.py: the Mac's WebKit and Quartz, under a second). Returns the pictures."""
    cmd = [sys.executable, "-m", "photo_presets.studio.pdf", str(html), str(pdf)] + (["--png", str(pictures)] if pictures else [])
    out = subprocess.run(cmd, env=_env(), capture_output=True, text=True, timeout=40)
    if out.returncode != 0 or not pdf.exists():
        raise HTTPException(500, f"Couldn't make the cheat sheet: {(out.stdout + out.stderr).strip()[-200:] or 'no reason given'}")
    return [Path(line) for line in out.stdout.splitlines() if line.endswith(".png") and Path(line).exists()]


def add_to_photos(pictures: list[Path]) -> None:
    """Into the Shot Hero album in Photos (made if missing): iCloud Photos takes it to the iPhone."""
    files = ", ".join(f'POSIX file "{p}"' for p in pictures)
    script = f"""tell application "Photos"
  if not (exists album "{ALBUM}") then make new album named "{ALBUM}"
  import {{{files}}} into album "{ALBUM}" skip check duplicates true
end tell"""
    out = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, timeout=120)
    if out.returncode != 0:
        raise HTTPException(500, f"Photos didn't take them: {out.stderr.strip()[-200:] or 'no reason given'}")


@router.post("/api/pregame/playbooks")
async def save_playbook(req: Request):
    """Save (or update, by id) a playbook: {id, name, answers, checked, saved}."""
    body = (await req.json()).get("playbook") or {}
    if not body.get("id") or not isinstance(body.get("answers"), dict):
        raise HTTPException(400, "A playbook needs an id and its answers")
    book = {"id": str(body["id"])[:64], "name": str(body.get("name") or "Shot Hero")[:120], "answers": body["answers"],
            "checked": body.get("checked") if isinstance(body.get("checked"), dict) else {},
            # your own settings, {setting key: value}, on top of the recommendation
            "mine": {str(k)[:64]: str(v)[:120] for k, v in body["mine"].items()} if isinstance(body.get("mine"), dict) else {},
            "saved": body.get("saved"), "date": str(body.get("date") or "")[:10]}
    with _lock:
        books = [b for b in _load() if b.get("id") != book["id"]]
        books.insert(0, book)
        _save(books)
    return {"ok": True, "playbook": book}


@router.delete("/api/pregame/playbooks/{pid}")
def delete_playbook(pid: str):
    with _lock:
        books = _load()
        gone = [b for b in books if b.get("id") == pid]
        _save([b for b in books if b.get("id") != pid])
    return {"ok": True, "playbook": gone[0] if gone else None}


@router.post("/api/pregame/export")
async def export(req: Request):
    """Writes the exports the page made, {name, files: {md, json, html}}, into ~/Documents/Sideline Shot Hero, and then:
    pdf (the cheat sheet as a PDF too), pictures (and as phone-screen PNGs), photos (the pictures into the
    Shot Hero album in Photos), open (the cheat sheet in the browser), reveal (in Finder), airdrop (the
    pictures, else the PDF, else the page)."""
    body = await req.json()
    name = safe_name(body.get("name"))
    files = body.get("files") or {}
    OUT.mkdir(parents=True, exist_ok=True)
    written = {}
    for ext in ("md", "json", "html"):
        if isinstance(files.get(ext), str):
            p = _free(OUT / f"{name}{' cheat sheet' if ext == 'html' else ''}.{ext}")
            p.write_text(files[ext], encoding="utf-8")
            written[ext] = str(p)
    if not written:
        raise HTTPException(400, "Nothing to export")
    pics: list[Path] = []
    if (body.get("pdf") or body.get("pictures")) and written.get("html"):
        html = Path(written["html"])
        pdf = _free(html.with_suffix(".pdf"))
        folder = _free(html.with_suffix("")) if body.get("pictures") else None  # "<name> cheat sheet/" with 1 of n.png…
        pics = await asyncio.to_thread(make_pdf, html, pdf, folder)
        written["pdf"] = str(pdf)
        if pics:
            written["pictures"] = [str(p) for p in pics]
    if body.get("photos"):
        if not pics:
            raise HTTPException(400, "Photos takes the cheat sheet's pictures")
        await asyncio.to_thread(add_to_photos, pics)
    if body.get("open") and written.get("html"):
        subprocess.run(["open", written["html"]])
    elif body.get("reveal"):
        subprocess.run(["open", "-R", written.get("pdf") or next(v for v in written.values() if isinstance(v, str))])
    if body.get("airdrop"):
        send = [str(p) for p in pics] or [written.get("pdf") or written.get("html") or next(iter(written.values()))]
        subprocess.Popen([sys.executable, "-m", "photo_presets.studio.share", "airdrop", *send], env=_env())
    return {"ok": True, "files": written, "folder": str(OUT)}
