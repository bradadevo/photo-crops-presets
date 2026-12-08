"""A web page made into a phone-shaped PDF, or into phone-screen pictures, with the Mac's own WebKit and
Quartz (nothing to download).

Run on its own:
  python -m photo_presets.studio.pdf <in.html> <out.pdf>            one tall page, WIDTH points wide
  python -m photo_presets.studio.pdf <in.html> <out.pdf> --png <dir> and the page as PNG "screens" in dir
WebKit needs an app's run loop, so the server starts this for each export; it quits when done (or after
TIMEOUT seconds).

The pictures are for Photos (an iPhone saves AirDropped pictures straight into Photos, and iCloud Photos
syncs an album): each is one iPhone screen (1290 x 2796, 3x), cut between lines, never through one, with
room at the top for the status bar so it also reads as a lock-screen."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

WIDTH = 430  # points: an iPhone Pro Max's width (a smaller phone zooms it a touch)
SCALE = 3  # pixels per point in the pictures
SCREEN = 932  # points: an iPhone Pro Max's height
TOP, BOTTOM = 64, 36  # points kept clear on each picture (status bar; home bar)
BG = (11, 15, 25)  # #0B0F19
TIMEOUT = 20

# the bottoms of the blocks a page may end after (a heading never ends a page: it stays with what follows)
CUTS_JS = """JSON.stringify({h: document.documentElement.scrollHeight,
  cuts: [...document.querySelectorAll('body > h1, p, .big, li, section > ul')].map(e => e.getBoundingClientRect().bottom + scrollY)})"""


def main() -> int:
    from AppKit import NSApplication, NSApplicationActivationPolicyProhibited
    from Foundation import NSURL, NSMakeRect, NSObject
    from PyObjCTools import AppHelper
    from WebKit import WKPDFConfiguration, WKWebView, WKWebViewConfiguration

    src, out = sys.argv[1], sys.argv[2]
    png_dir = sys.argv[sys.argv.index("--png") + 1] if "--png" in sys.argv else None
    app = NSApplication.sharedApplication()
    app.setActivationPolicy_(NSApplicationActivationPolicyProhibited)  # no Dock icon, no menu bar
    view = WKWebView.alloc().initWithFrame_configuration_(NSMakeRect(0, 0, WIDTH, 900), WKWebViewConfiguration.alloc().init())
    result = {"cuts": [], "h": 900.0}

    def fail(*why):
        print(*why, flush=True)
        os._exit(1)  # (stopping the event loop ends the process with 0: a failure has to say so itself)

    def written(data, err):
        if data is None or not data.writeToFile_atomically_(out, True):
            fail("could not make the PDF:", err)
        try:
            if png_dir:
                for p in screens(out, result["cuts"], result["h"], Path(png_dir), Path(src).stem):
                    print(p, flush=True)
        except Exception as e:  # noqa: BLE001
            fail("could not make the pictures:", e)
        AppHelper.stopEventLoop()

    def measured(found, _err):
        try:
            m = json.loads(found)
        except (TypeError, ValueError):
            m = {"h": 900, "cuts": []}
        h = max(200.0, float(m["h"]))
        result["cuts"], result["h"] = sorted(float(c) for c in m["cuts"]), h
        view.setFrame_(NSMakeRect(0, 0, WIDTH, h))
        cfg = WKPDFConfiguration.alloc().init()
        cfg.setRect_(NSMakeRect(0, 0, WIDTH, h))
        AppHelper.callLater(0.15, lambda: view.createPDFWithConfiguration_completionHandler_(cfg, written))  # let it lay out

    class Nav(NSObject):
        def webView_didFinishNavigation_(self, wv, _nav):
            wv.evaluateJavaScript_completionHandler_(CUTS_JS, measured)

        def webView_didFailNavigation_withError_(self, _wv, _nav, err):
            fail("could not load the page:", err)

        def webView_didFailProvisionalNavigation_withError_(self, _wv, _nav, err):
            fail("could not load the page:", err)

    nav = Nav.alloc().init()
    view.setNavigationDelegate_(nav)
    url = NSURL.fileURLWithPath_(src)
    view.loadFileURL_allowingReadAccessToURL_(url, url.URLByDeletingLastPathComponent())
    AppHelper.callLater(TIMEOUT, lambda: fail("timed out"))  # never left hanging
    AppHelper.runEventLoop()  # ends the process when written() stops it
    return 0


def pages(cuts: list[float], height: float, room: float) -> list[tuple[float, float]]:
    """(top, bottom) of each picture: as much as fits in room, ending after a block, never through one."""
    out, top = [], 0.0
    while top < height - 1:
        fits = [c for c in cuts if top < c <= top + room]
        end = height if height - top <= room else (max(fits) + 6 if fits else top + room)
        out.append((top, min(end, height)))
        top = end
    return out


def screens(pdf: str, cuts: list[float], height: float, folder: Path, stem: str) -> list[Path]:
    """The PDF drawn at SCALE and cut into iPhone screens."""
    import Quartz
    from Foundation import NSURL
    from PIL import Image

    doc = Quartz.CGPDFDocumentCreateWithURL(NSURL.fileURLWithPath_(pdf))
    page = Quartz.CGPDFDocumentGetPage(doc, 1)
    box = Quartz.CGPDFPageGetBoxRect(page, Quartz.kCGPDFMediaBox)
    w, h = int(box.size.width * SCALE), int(box.size.height * SCALE)
    ctx = Quartz.CGBitmapContextCreate(None, w, h, 8, w * 4, Quartz.CGColorSpaceCreateDeviceRGB(), Quartz.kCGImageAlphaPremultipliedLast)
    Quartz.CGContextSetRGBFillColor(ctx, BG[0] / 255, BG[1] / 255, BG[2] / 255, 1)
    Quartz.CGContextFillRect(ctx, Quartz.CGRectMake(0, 0, w, h))
    Quartz.CGContextScaleCTM(ctx, SCALE, SCALE)
    Quartz.CGContextDrawPDFPage(ctx, page)
    img = Quartz.CGBitmapContextCreateImage(ctx)
    data = bytes(Quartz.CGDataProviderCopyData(Quartz.CGImageGetDataProvider(img)))
    full = Image.frombuffer("RGBA", (w, h), data, "raw", "RGBA", Quartz.CGImageGetBytesPerRow(img), 1).convert("RGB")
    folder.mkdir(parents=True, exist_ok=True)
    k = h / height  # pixels per page point
    parts = pages(cuts, height, SCREEN - TOP - BOTTOM)
    out = []
    for n, (a, b) in enumerate(parts, 1):
        shot = Image.new("RGB", (WIDTH * SCALE, SCREEN * SCALE), BG)
        shot.paste(full.crop((0, round(a * k), w, round(b * k))), (0, TOP * SCALE))
        p = folder / f"{stem} {n} of {len(parts)}.png"
        shot.save(p, optimize=True)
        out.append(p)
    return out


if __name__ == "__main__":
    sys.exit(main())
