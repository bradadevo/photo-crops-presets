"""Pregame: the rule engine and the teacher run on every combination of answers (in node) with no gaps
(NaN, undefined), no brand or model names, and the physics right; the server keeps playbooks and never
writes an export over another."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parents[1] / "photo_presets" / "studio" / "web"

SCRIPT = r"""
global.PregameRules = require(process.argv[2]); const R = PregameRules, L = require(process.argv[3]); global.PregameField = require(process.argv[3].replace("pregame-learn.js", "pregame-field.js")); const F = PregameField;
let n = 0, bad = [];
for (const mode of Object.keys(R.MODES)) for (const sport of Object.keys(R.SPORTS)) for (const sensor of ["ff", "apsc"])
for (const aperture of [2.8, 4, 5.6]) for (const focal of [70, 200, 400, 600]) for (const framing of ["single", "group"])
for (const kit of ["light", "dark", "mixed"]) for (const time of Object.keys(R.TIMES)) for (const sky of Object.keys(R.SKIES))
for (const filter of Object.keys(R.FILTERS)) for (const level of ["beginner", "advanced"]) {
  const bp = R.build({ mode, sport, sensor, aperture, focal, framing, kit, time, sky, filter, level }); n++;
  const txt = JSON.stringify(bp) + R.markdown(bp) + R.cheatSheet(bp) + JSON.stringify(L.quiz(bp))
    + JSON.stringify(L.TERMS.map((t) => L.explain(t.id, bp)));
  if (/NaN|undefined|Infinity|(?<![\d.])1 stops\b|Sony|a7 ?IV|a6600|S-Log/i.test(txt)) bad.push([mode, sport, time, sky, filter, level]);
}
// the sport's own optional questions: every combination of answers (none, one, several) on every sport
const subsets = (keys) => keys.reduce((all, k) => all.concat(all.map((x) => [...x, k])), [[]]);
for (const sport of Object.keys(R.SPORTS)) for (const spot of subsets(Object.keys(R.GAME[sport].spot)))
for (const goal of subsets(Object.keys(R.GAME[sport].goal))) for (const age of subsets(Object.keys(R.GAME[sport].age)))
for (const mode of Object.keys(R.MODES)) for (const focal of [70, 200, 400, 600]) for (const time of ["noon", "night"]) {
  const a = { mode, sport, focal, time, sensor: focal === 200 ? "apsc" : "ff", aperture: focal === 600 ? 5.6 : 2.8 };
  if (spot.length) a.spot = spot; if (goal.length) a.goal = goal; if (age.length) a.age = age;
  const bp = R.build(a); n++;
  const txt = JSON.stringify(bp) + R.markdown(bp) + R.cheatSheet(bp);
  if (/NaN|undefined|Infinity|(?<![\d.])1 stops\b|Sony|a7 ?IV|a6600|S-Log/i.test(txt) || !bp.ideal.items.length) bad.push([mode, sport, spot, goal, age]);
}
// what holds the camera, on every mode, sport, lens, filter, time and level
for (const rig of Object.keys(R.RIGS)) for (const mode of Object.keys(R.MODES)) for (const sport of Object.keys(R.SPORTS))
for (const focal of [70, 200, 400, 600]) for (const filter of Object.keys(R.FILTERS)) for (const time of Object.keys(R.TIMES)) for (const level of ["beginner", "advanced"]) {
  const bp = R.build({ rig, mode, sport, focal, filter, time, level }); n++;
  const txt = JSON.stringify(bp) + R.markdown(bp) + R.cheatSheet(bp) + JSON.stringify(L.TERMS.map((t) => L.explain(t.id, bp)));
  if (/NaN|undefined|Infinity|(?<![\d.])1 stops\b|Sony|a7 ?IV|a6600|S-Log|Ronin|DJI/i.test(txt)) bad.push([rig, mode, sport, focal, filter, time]);
}
const gim = R.build({ mode: "video", rig: "gimbal", focal: 400 }), still = R.build({ mode: "stills", rig: "gimbal" });
const rigs = { gimStab: gim.tiers[0].items.find((x) => x.label === "Stabilization").value, gimMode: gim.tiers[1].items.some((x) => x.label === "Gimbal mode"),
  gimWarn: gim.tiers[2].items.some((x) => x.title === "A long lens on a gimbal"), stillRig: JSON.stringify(still).includes("Stabilization"),
  badRig: R.normalize({ rig: "drone" }).rig ?? null, noRig: R.build({ mode: "video" }).summary.includes("Handheld (assumed)"),
  cropIso: R.build({ sensor: "ff", lens: "apsc", time: "night" }).numbers.stills.comfy, ffIso: R.build({ sensor: "ff", time: "night" }).numbers.stills.comfy,
  nightLights: R.build({ time: "night", sky: "lights" }).lights?.grades.filter((g) => g.now).length === 1,
  dayLights: R.build({ time: "noon", sky: "clear" }).lights,
  pick60: ["soccer", "baseball", "track", "basketball"].every((sport) => R.build({ mode: "video", level: "advanced", sport, time: "noon", sky: "clear" }).big[0].v === "4K 60p"),
  overkill: /overkill/.test(JSON.stringify(R.build({ mode: "video", fps: 120 }))) && /overkill/.test(JSON.stringify(R.build({ mode: "video" }))),
  no240: !/1\/240s/.test(JSON.stringify(R.build({ mode: "video", level: "advanced", time: "night", sky: "lights", sport: "soccer" }))),
  fixes: R.build({ mode: "hybrid", time: "night", sky: "lights", filter: "uv" }).fixes.length,
  formats: ["4k", "1080"].flatMap((res) => [24, 30, 60, 120].map((fps) => R.build({ mode: "video", res, fps, time: "night", sky: "lights" }))).every((bp) => /^1\/(60|120)s$/.test(bp.big[1].v) && !/NaN|undefined|1\/125s|1\/240s/.test(JSON.stringify(bp) + R.markdown(bp))),
  field: (() => { let ok = true; for (const sensor of ["ff", "apsc"]) for (const focal of [70, 200, 400, 600]) for (const spot of [null, ["goal"], ["stands"], ["sideline", "goal"]]) for (const goal of [null, ["shots"], ["team"], ["faces", "team"]]) {
    const a = { sport: "soccer", sensor, focal, mode: "stills" }; if (spot) a.spot = spot; if (goal) a.goal = goal;
    const bp = R.build(a), P = F.plan(bp);
    if (!P || P.spots.length !== 6 || !P.spots[0].yours || /NaN|undefined|Infinity/.test(F.svg(P, P.best) + F.lines(P).join("") + R.markdown(bp) + R.cheatSheet(bp))) ok = false;
    if (P.spots.some((x) => x.f < 20 || x.f > focal)) ok = false;  // never zoomed beyond the lens you have
  } return ok && F.plan(R.build({ sport: "basketball" })) === null && F.plan(R.build({ sport: "soccer", spot: ["goal"], goal: ["shots"] })).best === "endline"; })(),
  cropWarn: R.build({ sensor: "ff", lens: "apsc" }).tiers[2].items.some((x) => x.title === "An APS-C lens on a full-frame body") };
for (const sensor of ["ff", "apsc"]) for (const lens of [null, "ff", "apsc"]) for (const mode of Object.keys(R.MODES)) for (const sport of Object.keys(R.SPORTS))
for (const focal of [70, 200, 400, 600]) for (const time of Object.keys(R.TIMES)) {
  const a = { sensor, mode, sport, focal, time }; if (lens) a.lens = lens;
  const bp = R.build(a); n++;
  if (/NaN|undefined|Infinity|(?<![\d.])1 stops\b|Sony|a7 ?IV|a6600|S-Log/i.test(JSON.stringify(bp) + R.markdown(bp) + R.cheatSheet(bp) + JSON.stringify(L.TERMS.map((t) => L.explain(t.id, bp))))) bad.push([sensor, lens, mode, sport, focal, time]);
}
// picked gear: every body with a spread of lenses; names only where gear was picked, formats the body records
const G = require(process.argv[2].replace("pregame-rules.js", "pregame-gear.js")), gbad = [];
const lensPick = ["s70200gm2", "t70180g2", "s200600g", "g135art", "s70350g", "t50400", "g56", "s85f18"];
for (const b of G.BODIES) for (const glass of [null, ...lensPick]) for (const mode of Object.keys(R.MODES)) for (const sport of Object.keys(R.SPORTS))
for (const time of Object.keys(R.TIMES)) for (const fps of [null, 24, 60, 120]) for (const res of [null, "4k", "1080"]) {
  if (mode === "stills" && (fps || res)) continue;
  const a = { cam: b.id, mode, sport, time, level: "advanced" }; if (glass) a.glass = glass; if (fps) a.fps = fps; if (res) a.res = res;
  const bp = R.build(a), V = bp.numbers.video; n++;
  const txt = JSON.stringify(bp) + R.markdown(bp) + R.cheatSheet(bp) + JSON.stringify(L.TERMS.map((t) => L.explain(t.id, bp)));
  if (/NaN|undefined|Infinity|(?<![\d.])1 stops\b|S-Log/.test(txt) || bp.inputs.sensor !== (glass && b.sensor === "ff" && G.lens(glass).cov === "apsc" ? "apsc" : b.sensor)
    || (V && G.formats(b, V.res)[V.fps] == null) || (glass && bp.inputs.aperture !== G.lens(glass).n[1])) gbad.push([b.id, glass, mode, sport, time, fps, res]);
}
const gear = { gbad: gbad.slice(0, 5), a7iv: R.build({ cam: "a7m4", mode: "video", time: "night", sport: "soccer" }).numbers.video.crop,
  a7iii: R.build({ cam: "a7m3", mode: "video", sport: "soccer" }).numbers.video.fmt, a7iiiT: R.build({ cam: "a7m3", mode: "video", sport: "soccer", time: "night" }).numbers.video.tFlicker,
  cap: R.build({ cam: "a9m3", glass: "g70200s", sport: "soccer" }).tiers[1].items.find((x) => x.label === "Drive mode").value,
  ups: R.build({ cam: "a6400", glass: "s70350g", sport: "soccer", time: "night" }).ideal.upgrades.map((u) => u.kind),
  noNames: R.build({ sensor: "apsc", aperture: 5.6, focal: 400, sport: "soccer", time: "night" }).ideal.upgrades.length,
  search: G.search(G.BODIES, "a7iv").map((x) => x.id)[0] };
const kids = R.build({ sport: "soccer", age: "kids", time: "night" }), pros = R.build({ sport: "soccer", age: "adults", time: "night" });
const tags = (a) => R.build(a).ideal.items.map((x) => x.tag);
const extra = { kidsT: kids.numbers.stills.t, prosT: pros.numbers.stills.t, wrongSport: R.normalize({ sport: "soccer", spot: "baseline" }).spot ?? null,
  standsShort: tags({ sport: "soccer", spot: "stands", focal: 200 }), baselineOver: tags({ sport: "basketball", spot: "baseline", focal: 600 }),
  sidelineRight: tags({ sport: "soccer", spot: "sideline", focal: 400 }),
  oldSingle: R.normalize({ sport: "soccer", spot: "stands" }).spot, mixed: R.normalize({ sport: "soccer", spot: ["stands", "baseline", "stands"] }).spot,
  contactT: R.build({ sport: "baseball", goal: ["bases", "contact"] }).numbers.stills.t, basesT: R.build({ sport: "baseball", goal: ["bases"] }).numbers.stills.t,
  twoSpots: tags({ sport: "soccer", spot: ["sideline", "stands"], focal: 200 }), ...rigs };
const soc = R.build({ mode: "stills", sport: "soccer", aperture: 2.8, focal: 400, time: "noon", sky: "clear" });
const gym = R.build({ mode: "stills", sport: "basketball", aperture: 2.8, focal: 70 });
const vid = R.build({ mode: "video", sport: "soccer", aperture: 2.8, time: "noon", sky: "clear", level: "beginner" });
console.log(JSON.stringify({ n, bad: bad.slice(0, 5), socIso: soc.numbers.stills.iso, gymIso: gym.numbers.stills.iso,
  gymT: gym.numbers.stills.t, nd: vid.numbers.video.nd, name: R.name({ sport: "soccer", mode: "hybrid", time: "8am", sky: "overcast" }, "2026-12-08"),
  trade: L.trade(soc, 1 / 800, 2.8).iso / L.trade(soc, 1 / 1600, 2.8).iso, ...extra, ...gear }));
"""


@pytest.mark.skipif(not shutil.which("node"), reason="needs node")
def test_engine_every_combination(tmp_path):
    js = tmp_path / "t.js"
    js.write_text(SCRIPT)
    out = json.loads(subprocess.run(["node", str(js), str(WEB / "pregame-rules.js"), str(WEB / "pregame-learn.js")],
                                    capture_output=True, text=True, check=True).stdout)
    assert out["n"] > 400_000 and out["bad"] == []
    assert out["name"] == "Soccer_Hybrid_8AM_Cloudy_2026-12-08"
    assert out["socIso"] < 400  # bright sun: low ISO even at a fast shutter
    assert 3000 < out["gymIso"] < 6400 and abs(out["gymT"] - 1 / 1000) < 1e-9  # a gym at 1/1000 f/2.8
    assert out["kidsT"] > out["prosT"]  # kids are slower: a slower shutter floor (less ISO at night)
    assert out["wrongSport"] is None  # an answer from another sport is dropped
    assert out["gimStab"].startswith("In-body: Off") and out["gimMode"] and out["gimWarn"]  # a gimbal: its own settings and warnings
    assert out["stillRig"] is False and out["badRig"] is None and out["noRig"]  # optional: unanswered is handheld, and says so
    assert out["cropIso"] < out["ffIso"] and out["cropWarn"]
    assert out["nightLights"] and out["dayLights"] is None and out["no240"] and out["pick60"] and out["overkill"] and out["fixes"] >= 8 and out["formats"] and out["field"]  # an APS-C lens on full frame: crop mode, APS-C limits
    assert out["stillRig"] is False  # stills ignore the support; unknown answers fall back
    assert out["oldSingle"] == ["stands"] and out["mixed"] == ["stands"]  # a saved single answer still reads; strays and repeats go
    assert out["contactT"] < out["basesT"]  # the fastest shot picked sets the shutter
    assert out["twoSpots"].count("short") == 2  # reach at the farthest spot, and one zoom across both
    assert out["standsShort"][0] == "short" and out["baselineOver"][0] == "over" and out["sidelineRight"][0] == "right"
    assert 4.5 < out["nd"] < 5.5  # noon sun, f/2.8, 1/125, ISO 100: about 5 stops of ND
    assert abs(out["trade"] - 0.5) < 1e-6  # a shutter twice as long needs half the ISO
    assert out["gbad"] == []  # every body x lens: no gaps, the sensor and exact aperture carried, a format the body records
    assert out["a7iv"] == 1.5 and out["a7iii"] == "1080p 60p" and abs(out["a7iiiT"] - 1 / 60) < 1e-9  # crops; no 4K 60p; no 1/120
    assert out["cap"].startswith("Hi+ (15 fps)")  # a third-party lens on a fast body
    assert "lens" in out["ups"] and "body" in out["ups"] and out["noNames"] == 0  # named upgrades only for picked gear
    assert out["search"] == "a7m4"


def test_playbooks_and_exports(tmp_path, monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from photo_presets.studio import pregame
    monkeypatch.setattr(pregame, "HOME", tmp_path)
    monkeypatch.setattr(pregame, "LIST_FILE", tmp_path / "pregame.json")
    monkeypatch.setattr(pregame, "OUT", tmp_path / "Sideline Shot Hero")
    sent = []
    monkeypatch.setattr(pregame, "add_to_photos", lambda pics: sent.extend(pics))
    app = FastAPI(); app.include_router(pregame.router)
    c = TestClient(app)
    book = {"id": "pg1", "name": "Soccer_Stills", "answers": {"sport": "soccer"}, "checked": {"format": True}}
    assert c.post("/api/pregame/playbooks", json={"playbook": book}).status_code == 200
    assert c.get("/api/pregame/playbooks").json()["playbooks"][0]["checked"] == {"format": True}
    a = c.post("/api/pregame/export", json={"name": "../../evil", "files": {"md": "# one"}}).json()["files"]["md"]
    b = c.post("/api/pregame/export", json={"name": "../../evil", "files": {"md": "# two"}}).json()["files"]["md"]
    assert Path(a).parent == tmp_path / "Sideline Shot Hero" and a != b  # no path escapes, never written over
    assert c.post("/api/pregame/export", json={"name": "x", "files": {"md": "# x"}, "photos": True}).status_code == 400
    sheet = ("<!doctype html><meta charset=utf-8><body style='background:#0B0F19;color:#fff;font:15px sans-serif'><h1>Pregame</h1><ul>"
             + "<li>a line of the sheet</li>" * 120 + "</ul>")
    out = c.post("/api/pregame/export", json={"name": "Soccer", "files": {"html": sheet}, "pictures": True, "photos": True}).json()["files"]
    assert Path(out["pdf"]).read_bytes().startswith(b"%PDF")
    pics = [Path(p) for p in out["pictures"]]
    assert len(pics) >= 2 and sent == pics  # a long sheet: several screens, all sent to Photos
    from PIL import Image
    assert all(Image.open(p).size == (1290, 2796) for p in pics)  # one iPhone screen each
    assert c.delete("/api/pregame/playbooks/pg1").json()["playbook"]["name"] == "Soccer_Stills"
    assert c.get("/api/pregame/playbooks").json()["playbooks"] == []
