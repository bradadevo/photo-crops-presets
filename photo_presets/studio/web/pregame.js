/* VS Digital Pro Studio: the Sideline Shot Hero tab (internally "pregame"). Seven questions (and three optional ones about this sport's game), then a Gameday Blueprint ordered by priority: exposure
   and motion, autofocus and drive, warnings, and a day-before checklist, and last the ideal setup (their kit against this game). Every piece of jargon can be tapped for
   an explanation with this game's numbers (pregame-learn.js); the triangle panel trades stops live; a short quiz
   at the end makes it stick. Playbooks are saved on this Mac (the server's pregame.json); exports go to
   ~/Documents/Sideline Shot Hero. Loaded after app.js, pregame-rules.js and pregame-learn.js. */

const PGR = PregameRules, PGL = PregameLearn;
const pg = { view: "home", step: 0, answers: {}, name: "", nameEdited: false, id: null, checked: {}, mine: {},
  books: [], learn: null, tri: null, quiz: {}, glossary: false, dirty: false };

const PG_STEPS = [
  { title: "What are you capturing?", why: "Stills and video want different shutter speeds: stills freeze, video flows. Hybrid gets a recall-slot plan to switch in half a second.",
    groups: [{ key: "mode", options: PGR.MODES, icons: { stills: "image", video: "film", hybrid: "layers" } }] },
  { title: "Which sport?", why: "Each sport has its own speed, distance and chaos: that sets the shutter floor, the focus area and how stubborn the tracking should be.",
    groups: [{ key: "sport", options: PGR.SPORTS }] },
  { title: (a) => `Your ${PGR.SPORTS[a.sport].label.toLowerCase()} game`, optional: true,
    why: "Optional, and each one sharpens the settings: where you stand sets the distance (the reach and the sharp zone), what you want to capture sets how fast the shutter must be (a bat at contact needs more than the bench), and younger players move slower, so the shutter can too. Pick as many as apply in each (the fastest shot and players set the shutter, your farthest spot the reach), or skip any of them.",
    groups: ["spot", "goal", "age"].map((key) => ({ key, game: true, label: PGR.GAME_QS[key] })) },
  { title: "Your camera and lens", why: "Tap the closest answers, or find your exact camera and lens: either works. Your exact gear adds what it really records, its burst speed and the upgrades worth having. The widest aperture is how much light your lens gathers: f/2.8 is two stops (4x the light) more than f/5.6.",
    groups: [{ key: "sensor", label: "Camera", finder: "cam", options: { ff: { label: "Full-Frame Hybrid Body", sub: "Cleaner at high ISO" }, apsc: { label: "APS-C Hybrid Body", sub: "1.5x reach from the same lens" } } },
      { key: "aperture", label: "Widest aperture", finder: "glass", finderLabel: "Lens", options: PGR.APERTURES },
      { key: "focal", label: "Longest focal length", options: PGR.FOCALS },
      { key: "lens", label: "Lenses made for (optional)", optional: true, options: PGR.LENSES },
      { key: "res", label: "Video resolution (optional)", optional: true, options: PGR.RES },
      { key: "fps", label: "Video frame rate (optional: skip and Shot Hero picks)", optional: true, options: PGR.FPS }] },
  { title: "What's the shot?", why: "One player wants a wide aperture and a melted background; a play with several players needs a deeper sharp zone. Jersey color decides which way to nudge the exposure.",
    groups: [{ key: "framing", label: "Framing", options: PGR.FRAMING }, { key: "kit", label: "Team colors", options: PGR.KITS }] },
  { title: "When, and what's the light?", why: "Light sets everything else: noon sun is about 128 times brighter than stadium lights (7 stops). The last hour and a half before sunset, into the lights, is the hardest light in sports.",
    groups: [{ key: "time", label: "Time", options: PGR.TIMES }, { key: "sky", label: "Sky", options: PGR.SKIES }] },
  { title: (a) => a.mode === "stills" ? "Any filter on the lens?" : "Filter, and what holds the camera",
    why: "Filters cost light and add their own traps: a variable ND shows an X at full strength, a polarizer eats 1.5–2 stops, and any filter can ghost under stadium lights. For video, what holds the camera decides the stabilization settings: a gimbal wants the camera's own turned down, a tripod wants it off.",
    groups: [{ key: "filter", label: "Filter", options: PGR.FILTERS }, { key: "rig", label: "How will you hold it for video? (optional)", optional: true, options: PGR.RIGS }] },
  { title: "How hands-on do you want to be?", why: "Beginners get Auto ISO as a safety net and fewer things to set. Advanced gets fixed ISO numbers, back-button focus, recall banks and picture profiles.",
    groups: [{ key: "level", options: PGR.LEVELS }] },
];

function renderPregame() {
  const box = $("#pregame");
  if (!box.dataset.built) {
    box.dataset.built = "1";
    box.innerHTML = `<aside class="pg-books"><div class="ck-head"><h2>Playbooks <span class="count" id="pg-count"></span></h2>
        <button class="icon-btn" id="pg-new" title="A new gameplan: seven questions">${icon("plus")}</button></div>
        <div class="pg-list" id="pg-list"></div>
        <button class="pg-labcard" id="pg-labgo" title="One of your photos, redrawn live at other settings and light">${icon("level")}<span><b>Stops Lab</b><small>See stops, aperture and light change a real photo</small></span></button>
        <div class="pg-foot"><button class="btn ghost sm" id="pg-gloss">${icon("info")} Glossary</button>
          <button class="btn ghost sm" id="pg-folder" title="Your exports: Markdown, JSON and cheat sheets">${icon("folder")} Exports</button></div></aside>
      <section class="pg-main" id="pg-main"></section>
      <aside class="pg-learn" id="pg-learn" hidden></aside>`;
    paintIcons(box);
    $("#pg-new").onclick = () => pgNew();
    $("#pg-labgo").onclick = () => pgLab(pg.view === "blueprint" ? PGR.build(pg.answers) : null);
    $("#pg-gloss").onclick = () => { pg.glossary = true; pg.learn = null; renderPgLearn(); };
    $("#pg-folder").onclick = () => api("/api/reveal", { path: "~/Documents/Sideline Shot Hero" });
    box.addEventListener("click", (e) => {
      const t = e.target.closest("[data-term]");
      if (t) { e.preventDefault(); pg.glossary = pg.glossary && !!t.closest("#pg-learn"); pg.learn = t.dataset.term; renderPgLearn(); }
    });
    document.addEventListener("click", (e) => { if (!e.target.closest("#pg-exp, #pg-exp-menu") && $("#pg-exp-menu")) $("#pg-exp-menu").hidden = true; });
    document.addEventListener("keydown", (e) => {
      if (st.mode !== "pregame" || e.key !== "Escape" || $("#pg-learn").hidden) return;
      pg.learn = null; pg.glossary = false; renderPgLearn();
    });
  }
  pgLoadBooks();
  renderPgMain();
  renderPgLearn();
}

async function pgLoadBooks() {
  const r = await api("/api/pregame/playbooks", undefined, { quiet: true }).catch(() => null);
  pg.books = r?.playbooks || [];
  renderPgBooks();
  if (pg.view === "home") renderPgMain();  // (the front page offers to pick up the latest one)
}

function renderPgBooks() {
  const list = $("#pg-list");
  if (!list) return;
  $("#pg-count").textContent = pg.books.length || "";
  list.innerHTML = pg.books.length ? pg.books.map((b) => `<div class="pg-book${b.id === pg.id ? " on" : ""}" data-id="${esc(b.id)}">
      <button class="pg-open" title="Open this playbook"><b>${esc(b.name)}</b><small>${esc(PGR.build(b.answers).summary)}</small></button>
      <div class="pg-acts"><button class="icon-btn sm" data-act="dup" title="Duplicate: a copy to change for another game">${icon("copy")}</button>
        <button class="icon-btn sm" data-act="del" title="Delete this playbook (Undo in the note)">${icon("trash")}</button></div></div>`).join("")
    : `<p class="faint pg-none">Saved gameplans show here. Answer seven questions, then <b>Save</b>.</p>`;
  paintIcons(list);
  list.querySelectorAll(".pg-book").forEach((el) => {
    const b = pg.books.find((x) => x.id === el.dataset.id);
    el.querySelector(".pg-open").onclick = () => pgOpen(b);
    el.querySelector('[data-act="dup"]').onclick = () => pgOpen({ ...b, id: null, name: b.name + " copy", checked: {} }, true);
    el.querySelector('[data-act="del"]').onclick = () => pgDelete(b);
  });
}

function pgNew() {
  Object.assign(pg, { view: "wizard", step: 0, answers: {}, name: "", nameEdited: false, id: null, checked: {}, mine: {}, quiz: {}, tri: null, dirty: false, back: null, example: false });
  renderPgBooks(); renderPgMain();
}

/** Clear every answer and go back to question 1, with Undo (a saved playbook stays saved). */
function pgStartOver(label = "Answers cleared") {
  const keep = JSON.parse(JSON.stringify({ view: pg.view, step: pg.step, answers: pg.answers, name: pg.name, nameEdited: pg.nameEdited, id: pg.id, checked: pg.checked, mine: pg.mine, dirty: pg.dirty }));
  pgNew();
  toast(label, { small: "Back to question 1 with nothing answered" + (keep.id ? ": your saved playbook is untouched" : ""),
    action: { label: "Undo", run: () => { Object.assign(pg, keep, { quiz: {}, tri: null }); renderPgBooks(); renderPgMain(); } } });
}

function pgOpen(b, copy = false) {
  Object.assign(pg, { example: false, view: "blueprint", answers: PGR.normalize(b.answers), name: b.name, nameEdited: true, id: b.id, checked: { ...(b.checked || {}) }, mine: { ...(b.mine || {}) },
    quiz: {}, tri: null, dirty: copy });
  renderPgBooks(); renderPgMain();
  if (copy) toast("A copy to change", { small: "Edit the answers, rename it, then Save" });
}

async function pgDelete(b) {
  await api(`/api/pregame/playbooks/${encodeURIComponent(b.id)}`, undefined, { method: "DELETE" });
  if (pg.id === b.id) pg.id = null;
  await pgLoadBooks();
  toast(`Deleted ${b.name}`, { action: { label: "Undo", run: async () => { await api("/api/pregame/playbooks", { playbook: b }); pgLoadBooks(); } } });
}

async function pgSave() {
  const name = ($("#pg-name")?.value || "").trim() || PGR.name(pg.answers);
  pg.name = name;
  pg.id = pg.id || `pg${Date.now().toString(36)}`;
  await api("/api/pregame/playbooks", { playbook: { id: pg.id, name, answers: pg.answers, checked: pg.checked, mine: pg.mine, saved: new Date().toISOString() } });
  pg.dirty = false; pg.example = false;
  await pgLoadBooks();
  renderPgMain();
  toast(`Saved ${name}`, { small: "In Playbooks on the left: open it again on game day" });
}

// The wizard --------------------------------------------------------------------------------------
function pgVisible(group) {
  const a = PGR.normalize(pg.answers);
  if ((group.key === "rig" || group.key === "res" || group.key === "fps") && a.mode === "stills") return null;
  if (group.game) return Object.entries(PGR.GAME[a.sport][group.key]);
  if (group.key === "time") {  // outdoors: daytime (an exact hour on the slider) or night; indoors: the gym
    if (!PGR.SPORTS[a.sport].outdoor) return Object.entries(group.options).filter(([k]) => k === "indoor");
    return [["day", { label: "Daytime", sub: "Pick the kick-off hour, sunrise to sunset" }], ["night", group.options.night]];
  }
  if (group.key === "sky") {
    if (a.time === "indoor" || a.time === "night") return null;
    return Object.entries(group.options).filter(([k]) => k !== "lights");
  }
  const GB = PGG && pg.answers.cam ? PGG.body(pg.answers.cam) : null, GL = PGG && pg.answers.glass ? PGG.lens(pg.answers.glass) : null;
  if ((group.key === "res" || group.key === "fps") && GB) {  // what this body records: crops said, the impossible greyed out
    const res = pg.answers.res || "4k", other = res === "4k" ? "1080" : "4k", nm = PGG.short(GB);
    return Object.entries(group.options).map(([k, o]) => {
      const f = group.key === "fps" ? PGG.formats(GB, res)?.[k] : null, g = group.key === "fps" ? PGG.formats(GB, other)?.[k] : null;
      if (group.key === "res") { const top = Math.max(...Object.keys(PGG.formats(GB, k) || {}).map(Number)); return [k, { ...o, sub: `Up to ${top}p on your ${nm}` }]; }
      if (f != null) return [k, { ...o, sub: f > 1.05 ? `${f}x crop at ${res === "4k" ? "4K" : "1080p"} on your ${nm}` : `Full width on your ${nm}` }];
      if (g != null) return [k, { ...o, sub: `${other === "4k" ? "4K" : "1080p"} only on your ${nm}` }];
      return [k, { ...o, sub: `Not on your ${nm}`, off: true }];
    });
  }
  if (group.key === "filter" && (a.time === "night" || a.time === "indoor" || a.time === "6pm")) {  // under lights: say so on each choice
    const dark = a.time !== "6pm";
    const sub = dark ? { none: "Recommended under lights", vnd: "Not recommended at night", cpl: "Not recommended at night", uv: "Off under lights: it ghosts the lamps" }
      : { none: "Simplest for a game into the dark", vnd: "For the daylight part: off at sunset", cpl: "For the daylight part: off at sunset", uv: "Off once the lights take over" };
    return Object.entries(group.options).map(([k, o]) => [k, { ...o, sub: sub[k] || o.sub }]);
  }
  return Object.entries(group.options);
}

const PGG = typeof PregameGear !== "undefined" ? PregameGear : null;
/** Picked gear keeps the quick answers it rolls up to (so every question stays answered). */
function pgRebucket() {
  const l = PGG && pg.answers.glass ? PGG.lens(pg.answers.glass) : null, b = PGG && pg.answers.cam ? PGG.body(pg.answers.cam) : null;
  if (pg.answers.glass && !l) delete pg.answers.glass;
  if (pg.answers.cam && !b) delete pg.answers.cam;
  if (l) Object.assign(pg.answers, PGG.bucket(l));
  if (b) pg.answers.sensor = b.sensor;
  delete pg.answers.focalMin;
}
/** The gear a quick-answer card stands for, when it was picked by name. */
function pgFromGear(key, k) {
  if (!PGG) return "";
  const b = pg.answers.cam && PGG.body(pg.answers.cam), l = pg.answers.glass && PGG.lens(pg.answers.glass);
  if (key === "sensor" && b && b.sensor === k) return PGG.short(b);
  if (l && ["aperture", "focal", "lens"].includes(key) && String(PGG.bucket(l)[key]) === String(k)) return PGG.short(l);
  return "";
}
const PG_FIND = {
  cam: { label: "Find your camera", hint: "Try a7 IV, a6400, ZV…", list: () => PGG.BODIES,
    group: (b) => b.sensor === "ff" ? "Full-Frame Hybrid Body" : "APS-C Hybrid Body",
    order: ["Full-Frame Hybrid Body", "APS-C Hybrid Body"],
    tags: (b) => [b.e >= 20 ? `${b.e} fps` : `${Math.max(b.e || 0, b.mech || 0) || "—"} fps`, PGG.formats(b, "4k")?.[60] === 1 ? "4K 60 full" : PGG.formats(b, "4k")?.[60] ? "4K 60 crop" : "4K 30", b.cine ? "Video-first" : b.read === "global" ? "Global shutter" : b.read === "fast" ? "Stacked" : "", b.used ? "Used" : ""].filter(Boolean),
    sub: (b) => `${b.mp} MP · ${b.year} · ${PGG.TIERS[b.tier]}${PGG.BODY_NOTES[b.id] ? " · " + PGG.BODY_NOTES[b.id] : ""}` },
  glass: { label: "Find your lens", hint: "Try 70-200, Tamron 180, Sigma 135…", list: () => PGG.LENSES,
    group: (l) => `${l.maker} · ${l.prime ? "Primes" : "Zooms"}`,
    order: ["Sony · Zooms", "Sony · Primes", "Tamron · Zooms", "Sigma · Zooms", "Sigma · Primes"],
    tags: (l) => [PGG.range(l), PGG.apTxt(l), l.cov === "apsc" ? "APS-C" : "", l.ois ? "Stabilized" : ""].filter(Boolean),
    sub: (l) => `${(l.g / 1000).toFixed(2)} kg · ${l.year} · ${PGG.TIERS[l.tier]}${l.note ? " · " + l.note : ""}` },
};
function pgFinder(kind) {
  const F = PG_FIND[kind], id = pg.answers[kind], x = id && (kind === "cam" ? PGG.body(id) : PGG.lens(id));
  return `<div class="pg-find" data-kind="${kind}">
    <label class="pg-find-box${x ? " has" : ""}">${icon("search")}
      <input type="text" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-label="${F.label}"
        placeholder="${x ? "" : `${F.label} (optional): ${F.hint}`}" value="">
      ${x ? `<span class="pg-find-chip">${esc(kind === "cam" ? PGG.short(x) : x.name)}<button type="button" data-unpick="${kind}" title="Use the quick answers instead">${icon("x")}</button></span>` : ""}</label>
    <div class="pg-find-list" role="listbox" hidden></div></div>`;
}
function pgFindList(kind, q, box) {
  const F = PG_FIND[kind], all = PGG.search(F.list(), q), picked = pg.answers[kind];
  // the group someone already tapped comes first: a model rolls up into it
  const lead = kind === "cam" && pg.answers.sensor ? (pg.answers.sensor === "ff" ? "Full-Frame Hybrid Body" : "APS-C Hybrid Body") : null;
  const order = [...F.order].sort((a, z) => (z === lead) - (a === lead));
  let n = 0;
  const html = order.map((g) => {
    const items = all.filter((x) => F.group(x) === g).sort((a, z) => q.trim() ? 0 : (z.year || 0) - (a.year || 0));  // typed: best match first
    if (!items.length) return "";
    return `<div class="pg-find-g">${esc(g)}<span>${items.length}</span></div>` + items.map((x) => `<button type="button" role="option" class="pg-find-o${x.id === picked ? " on" : ""}" data-id="${x.id}" data-n="${n++}">
      <b>${esc(PGG.short(x))}</b><span class="pg-find-tags">${F.tags(x).map((t) => `<i>${esc(t)}</i>`).join("")}</span><small>${esc(F.sub(x))}</small></button>`).join("");
  }).join("");
  box.innerHTML = html || `<p class="pg-find-none">Nothing matches “${esc(q)}”. Tap the closest quick answer below: it works just as well.</p>`;
  return n;
}
function pgWireFinders(main) {
  main.querySelectorAll(".pg-find").forEach((el) => {
    const kind = el.dataset.kind, input = el.querySelector("input"), list = el.querySelector(".pg-find-list");
    let at = -1;
    const open = () => { pgFindList(kind, input.value, list); list.hidden = false; input.setAttribute("aria-expanded", "true"); at = -1; };
    const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); };
    const mark = () => list.querySelectorAll(".pg-find-o").forEach((o) => { o.classList.toggle("at", +o.dataset.n === at); if (+o.dataset.n === at) o.scrollIntoView({ block: "nearest" }); });
    const pick = (id) => {
      pg.answers[kind] = id;
      if (kind === "glass") { const l = PGG.lens(id); if (pg.answers.sensor === "ff" && l.cov === "apsc") toast?.("An APS-C lens on a full-frame body: the blueprint works it out in crop mode."); }
      pgRebucket(); pg.dirty = true; renderPgMain();
      if (kind === "cam" && !pg.answers.glass) main.querySelector('.pg-find[data-kind="glass"] input')?.focus();  // a camera, then straight on to the lens
    };
    input.addEventListener("focus", open);
    input.addEventListener("input", () => { open(); if (input.value.trim()) { at = 0; mark(); } });
    input.addEventListener("keydown", (e) => {
      const n = list.querySelectorAll(".pg-find-o").length;
      if (e.key === "ArrowDown") { e.preventDefault(); if (list.hidden) open(); at = Math.min(n - 1, at + 1); mark(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, at - 1); mark(); }
      else if (e.key === "Enter") { e.preventDefault(); const o = list.querySelector(`.pg-find-o[data-n="${Math.max(0, at)}"]`); if (o) pick(o.dataset.id); }
      else if (e.key === "Escape") { close(); input.blur(); }
    });
    list.addEventListener("mousedown", (e) => { const o = e.target.closest(".pg-find-o"); if (o) { e.preventDefault(); pick(o.dataset.id); } });
    input.addEventListener("blur", () => setTimeout(close, 120));
    el.querySelector("[data-unpick]")?.addEventListener("click", (e) => { e.preventDefault(); delete pg.answers[kind]; pg.dirty = true; renderPgMain(); });
  });
}

function renderPgMain() {
  const main = $("#pg-main");
  if (!main) return;
  if (pg.view === "home") return renderPgHome(main);
  if (pg.view === "wizard") return renderPgWizard(main);
  if (pg.view === "review") return renderPgReview(main);
  renderPgBlueprint(main);
}

/** The answer a required row still needs (none chosen, or one that no longer fits), per step. */
// The time question: a daytime answer is an exact hour (with that day's sunrise and sunset); the rules file it in a bucket
const PG_DAY = ["8am", "noon", "4pm", "6pm"], PG_HOUR = { "8am": 9, noon: 12, "4pm": 16, "6pm": 18 };
const PG_PART = { "8am": "Low morning sun: flare and long shadows", noon: "The sun high overhead: the harshest contrast", "4pm": "Afternoon: warmer, lower sun",
  "6pm": "Golden hour, then dusk and the lights: the hardest light" };
function pgVal(key) { const v = pg.answers[key]; return key === "time" && PG_DAY.includes(v) ? "day" : v; }
/** Today's sunrise and sunset where the game is: your location if you shared it, otherwise your time zone's. */
function pgSun() {
  const d = new Date(), tz = -d.getTimezoneOffset() / 60, std = -new Date(d.getFullYear(), 0, 1).getTimezoneOffset() / 60;
  const p = pg.answers.place || { lat: 39, lon: std * 15 };
  return PGR.sunTimes(d, p.lat, p.lon, tz);
}
function pgSetHour(h, sun = pg.answers.sun || pgSun()) {
  h = Math.min(sun.set, Math.max(sun.rise, Math.round(h * 4) / 4));
  Object.assign(pg.answers, { hour: h, sun, time: PGR.timeOf(h, sun) });
  pg.dirty = true;
}
function pgHourPicker() {
  const sun = pg.answers.sun || pgSun(), h = pg.answers.hour ?? Math.min(sun.set, Math.max(sun.rise, PG_HOUR[pg.answers.time] ?? 12));
  const pct = (x) => ((x - sun.rise) / (sun.set - sun.rise) * 100).toFixed(1);
  return `<div class="pg-hour"><div class="pg-hour-top"><b id="pg-hour-v">${PGR.clock(h)}</b><span id="pg-hour-say">${esc(PG_PART[PGR.timeOf(h, sun)])}</span></div>
    <div class="pg-hour-track" style="--gold:${pct(sun.set - 1.5)}%"><input type="range" id="pg-hour" min="${sun.rise}" max="${sun.set}" step="0.25" value="${h}" aria-label="Kick-off time"></div>
    <div class="pg-hour-ends"><span>${icon("sun")} Sunrise ${PGR.clock(sun.rise)}</span><span>Golden hour ${PGR.clock(sun.set - 1.5)}</span><span>Sunset ${PGR.clock(sun.set)}</span></div>
    <p class="faint">Sun times for today ${pg.answers.place ? "at your location" : "in your time zone"}. ${pg.answers.place ? "" : `<button class="pg-link" id="pg-here">Use my location</button> for exact times.`} After sunset, pick Night.</p></div>`;
}

function pgMissing(k) {
  const st0 = PG_STEPS[k];
  if (st0.optional) return [];
  return st0.groups.map((g) => ({ g, opts: pgVisible(g) })).filter(({ g, opts }) => opts && !g.optional && !opts.some(([v]) => String(v) === String(pgVal(g.key))));
}
/** The first question with a required row unanswered (or the length when all are done). */
function pgFirstOpen() {
  for (let k = 0; k < PG_STEPS.length; k++) {
    for (const { g, opts } of pgMissing(k)) if (opts.length === 1) pg.answers[g.key] = isNaN(+opts[0][0]) ? opts[0][0] : +opts[0][0];  // the only choice
    if (pgMissing(k).length) return k;
  }
  return PG_STEPS.length;
}

// The front page: what Pregame does, shown with a real blueprint (a youth night game, worked out live), and one
// clear way in. The example is the hardest light there is, because that's the game people come here to fix.
const PG_EXAMPLE = { mode: "stills", sport: "soccer", sensor: "ff", aperture: 2.8, focal: 200, framing: "single", kit: "light", time: "night",
  filter: "none", level: "beginner", spot: ["goal"], age: ["kids"] };
function pgStart() { pgNew(); }
function pgExample() {
  Object.assign(pg, { view: "blueprint", answers: { ...PG_EXAMPLE }, name: "Example: youth soccer under the lights", nameEdited: true, id: null, checked: {}, mine: {}, quiz: {}, tri: null, dirty: false, example: true });
  renderPgBooks(); renderPgMain(); $("#pg-main").scrollTop = 0;
}
function renderPgHome(main) {
  const bp = PGR.build(PG_EXAMPLE), F = typeof PregameField !== "undefined" ? PregameField.plan(bp) : null;
  const big = bp.big, last = pg.books[0];
  const feats = [
    ["target", "Exact settings, in order", `Shutter, aperture, ISO, focus and drive for your game, most important first. Tonight's example: ${big.map((b) => b.v.replace("Auto ≈ ", "ISO ")).join(" · ")}.`],
    ["layout", "Where to stand", "An overhead map of the field with the best spots, and a triangle from each one to the action it catches."],
    ["sun", "No bands, no flicker", "Under stadium LEDs: the five settings to set before the first frame, so dark bands never happen."],
    ["info", "If your photos look like this", "Dark, blurry, grainy, orange skin, blown-out jerseys: what caused it and the one change that fixes it."],
    ["level", "Every word explained", "Tap stops, ISO or zebras for a plain explanation that uses your game's numbers, not a textbook's."],
    ["photos", "On your phone at the field", "A cheat sheet sized for your phone, straight into Photos: AirDrop or a Shot Hero album."]];
  main.innerHTML = `<div class="pg-home">
    <section class="pgh-hero">
      <div class="pgh-copy">
        <p class="pgh-eye">${icon("star")} Sideline Shot Hero · before the game</p>
        <h1>Pregame: <span>dial in your camera.</span></h1>
        <p class="pgh-tag-line">Go from zero to hero on game day.</p>
        <p class="pgh-lede">Seven quick questions about the game. Back comes every camera setting, where to stand, and what to do if photos come out dark, blurry or banded. Explained in plain words, with your numbers.</p>
        <div class="pgh-cta">
          <button class="btn primary pgh-go" id="pgh-go">Build my Gameday Blueprint ${icon("right")}</button>
          <button class="btn ghost" id="pgh-ex">See an example</button></div>
        <p class="pgh-proof"><span>${icon("check")} About 2 minutes</span><span>${icon("check")} Any full-frame or APS-C hybrid body</span><span>${icon("check")} Built from real night games</span></p>
        ${last ? `<button class="pgh-resume" id="pgh-resume">${icon("undo")} Pick up <b>${esc(last.name)}</b></button>` : ""}
      </div>
      <div class="pgh-art" aria-hidden="true">
        ${F ? `<div class="pgh-field">${PregameField.svg(F, F.best, false)}<span class="pgh-tag t1">${icon("target")} Best spot: beside the goal</span></div>` : ""}
        <div class="pgh-phone"><div class="pgh-notch"></div>
          <p class="pgh-ph-top">Soccer · Under the lights</p>
          <p class="pgh-ph-title">Gameday Blueprint</p>
          <div class="pgh-ph-big">${big.map((b) => `<div><small>${esc(b.k)}</small><b>${esc(b.v.replace("Auto ≈ ", "≈"))}</b>${b.k === "ISO" ? "<i>Auto</i>" : ""}</div>`).join("")}</div>
          <ul class="pgh-ph-list">${(bp.lights?.prevent || []).slice(0, 3).map((x) => `<li>${icon("check")} ${esc(x.set.replace(/: /, " · "))}</li>`).join("")}</ul>
          <p class="pgh-ph-warn">${icon("info")} ${esc(bp.fixes[0].look)}? The fix is in your blueprint.</p></div>
        <span class="pgh-tag t2">${icon("sun")} No bands under LEDs</span>
      </div>
    </section>
    <section class="pgh-sec"><h2>What you get</h2>
      <div class="pgh-feats">${feats.map(([ic, t, d]) => `<div class="pgh-feat">${icon(ic)}<b>${esc(t)}</b><p>${esc(d)}</p></div>`).join("")}</div></section>
    <section class="pgh-sec"><h2>How it works</h2>
      <ol class="pgh-steps">
        <li><span>1</span><b>Answer seven questions</b><p>The sport, the light, your camera and lens (pick your exact model, or the closest match), and where you can stand.</p></li>
        <li><span>2</span><b>Read your blueprint</b><p>Settings first, then warnings and a day-before checklist. Tap any word you don't know.</p></li>
        <li><span>3</span><b>Take it to the field</b><p>Send the cheat sheet to your phone's Photos and save the playbook for the next game: one change and it's ready.</p></li></ol></section>
    <section class="pgh-band"><div><b>The light changes every game. Your settings should too.</b><p>Two minutes now saves a night of blurry, grainy photos.</p></div>
      <button class="btn primary pgh-go" id="pgh-go2">Build my Gameday Blueprint ${icon("right")}</button></section>
  </div>`;
  paintIcons(main);
  $("#pgh-go").onclick = pgStart; $("#pgh-go2").onclick = pgStart; $("#pgh-ex").onclick = pgExample;
  $("#pgh-resume")?.addEventListener("click", () => pgOpen(last));
}

/** Every answer on one page: a returning shooter changes the one thing that's different today and goes. */
function renderPgReview(main) {
  pgRebucket();
  const a = PGR.normalize(pg.answers), open = pgFirstOpen();
  const rows = PG_STEPS.map((st0, k) => {
    const groups = st0.groups.map((g) => ({ g, opts: pgVisible(g) })).filter((x) => x.opts);
    const parts = groups.map(({ g, opts }) => {
      const gear = g.finder && pg.answers[g.finder] && PGG ? (g.finder === "cam" ? PGG.short(PGG.body(pg.answers.cam)) : PGG.lens(pg.answers.glass).name) : null;
      if (gear) return { txt: gear, on: true };
      if (g.finder === "glass" || (g.key === "focal" && pg.answers.glass) || (g.key === "lens" && pg.answers.glass)) {
        if (pg.answers.glass) return null;  // (the lens's name says its aperture and range)
      }
      if (g.key === "time" && pgVal("time") === "day") return { txt: `Daytime, ${a.hour != null ? PGR.clock(a.hour) : PGR.TIMES[a.time].label}`, on: true };
      const vals = g.game ? (a[g.key] || []) : pg.answers[g.key] != null ? [String(pg.answers[g.key])] : [];
      const labels = vals.map((v) => opts.find(([k2]) => String(k2) === String(v))?.[1]?.label).filter(Boolean);
      if (labels.length) return { txt: labels.join(" + "), on: true };
      if (!(g.optional || st0.optional)) return { txt: "Needs an answer", need: true };
      // skipped: say what Pregame assumes instead, where it assumes something
      return g.key === "rig" ? { txt: "Handheld (assumed)", skip: true } : g.key === "fps" ? { txt: "Video format: Shot Hero's pick", skip: true } : null;
    }).filter(Boolean);
    if (!parts.length) parts.push({ txt: "Skipped (optional)", skip: true });
    const title = typeof st0.title === "function" ? st0.title(a) : st0.title;
    return `<button class="pg-rev-row${parts.some((x) => x.need) ? " need" : ""}" data-rstep="${k}"><span class="pg-rev-n">${k + 1}</span>
      <span class="pg-rev-q">${esc(title)}</span><span class="pg-rev-a">${parts.map((x) => `<i class="${x.need ? "need" : x.skip ? "skip" : ""}">${esc(x.txt)}</i>`).join("")}</span>
      <span class="pg-rev-go">Change ${icon("right")}</span></button>`;
  }).join("");
  main.innerHTML = `<div class="pg-wiz pg-rev">
    <h1>Your answers</h1>
    <p class="pg-why">${icon("info")}<span>Tap any answer to change it; everything else stays as it is. A new game is usually one change: the time, the light or the field.</span></p>
    <div class="pg-rev-list">${rows}</div>
    <div class="pg-nav"><button class="btn ghost" id="pg-clear" title="Clear every answer and start again from question 1">${icon("x")} Clear answers</button><span style="flex:1"></span>
      ${open < PG_STEPS.length ? `<span class="pg-need">Question ${open + 1} needs an answer</span>` : ""}
      <button class="btn primary" id="pg-rbuild" ${open < PG_STEPS.length ? "disabled" : ""}>${icon("check")} Build my Gameday Blueprint</button></div></div>`;
  paintIcons(main);
  main.querySelectorAll("[data-rstep]").forEach((b) => b.onclick = () => { pg.view = "wizard"; pg.step = +b.dataset.rstep; pg.back = "review"; renderPgMain(); });
  $("#pg-clear").onclick = () => pgStartOver();
  $("#pg-rbuild").onclick = () => pgBuild();
}

function renderPgWizard(main) {
  pgRebucket();
  const s = PG_STEPS[pg.step], a = PGR.normalize(pg.answers), last = pg.step === PG_STEPS.length - 1;
  const open = pgFirstOpen(), missing = pgMissing(pg.step), raw = pg.answers;
  const groups = s.groups.map((g) => ({ g, opts: pgVisible(g) })).filter((x) => x.opts);
  const chosen = (g, k) => g.game ? (a[g.key] || []).includes(k) : raw[g.key] != null && String(pgVal(g.key)) === String(k);
  main.innerHTML = `<div class="pg-wiz">
    <div class="pg-prog"><button class="pg-home-btn" id="pg-home" title="Sideline Shot Hero home">${icon("left")}</button>${PG_STEPS.map((_, k) => `<button class="${k === pg.step ? "on" : k < open ? "done" : ""}" data-step="${k}" ${k > open ? "disabled" : ""} title="${k > open ? "Answer the questions before this one first" : `Question ${k + 1}`}">${k + 1}</button>`).join("")}<span class="faint">Question ${pg.step + 1} of ${PG_STEPS.length}</span></div>
    <h1>${esc(typeof s.title === "function" ? s.title(a) : s.title)}${s.optional ? ` <span class="pg-opt-tag">Optional</span>` : ""}</h1>
    <p class="pg-why">${icon("info")}<span>${pgLinked(s.why)}</span></p>
    ${groups.map(({ g, opts }) => `<div class="pg-group">${g.finderLabel && PGG ? `<h3>${esc(g.finderLabel)}</h3>${pgFinder(g.finder)}` : ""}${g.label ? `<h3>${esc(g.label)}</h3>` : ""}${g.finder && !g.finderLabel && PGG ? pgFinder(g.finder) : ""}
      <div class="pg-opts${opts.length > 4 ? " many" : ""}">${opts.map(([k, o]) => `<button class="pg-opt${chosen(g, k) ? " on" : ""}${o.off ? " off" : ""}" data-key="${g.key}" data-val="${esc(k)}"${g.optional ? ' data-opt="1"' : ""}${o.off ? " disabled" : ""}>
        ${g.icons?.[k] ? icon(g.icons[k]) : ""}<b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}${pgFromGear(g.key, k) ? `<em class="pg-from">${icon("check")} Your ${esc(pgFromGear(g.key, k))}</em>` : ""}</button>`).join("")}</div>${g.key === "time" && pgVal("time") === "day" ? pgHourPicker() : ""}</div>`).join("")}
    ${a.sport === "basketball" && groups.some(({ g }) => g.key === "time") ? `<p class="faint">Basketball is indoors: the light is the gym's.</p>` : ""}
    <div class="pg-nav"><button class="btn ghost" id="pg-back" ${pg.step === 0 ? "hidden" : ""}>${icon("left")} Back</button>
      <button class="btn ghost" id="pg-clear" title="Clear every answer and start again from question 1">${icon("x")} Clear answers</button><span style="flex:1"></span>
      ${missing.length ? `<span class="pg-need">Pick ${missing.length > 1 ? "one in each row" : "one"} to go on</span>` : ""}
      ${open === PG_STEPS.length && !last ? `<button class="btn ghost" id="pg-jump">See the blueprint</button>` : ""}
      ${pg.back !== "review" && open === PG_STEPS.length ? `<button class="btn ghost" id="pg-torev" title="Every answer on one page">All answers</button>` : ""}
      <button class="btn primary" id="pg-next" ${missing.length ? "disabled" : ""}>${pg.back === "review" ? `${icon("check")} Back to your answers` : last ? `${icon("check")} Build my Gameday Blueprint` : s.optional && !groups.some(({ g }) => raw[g.key] != null) ? `Skip ${icon("right")}` : `Next ${icon("right")}`}</button></div></div>`;
  paintIcons(main);
  pgWireFinders(main);
  main.querySelectorAll(".pg-opt").forEach((b) => b.onclick = () => {
    const v = b.dataset.val, key = b.dataset.key;
    if (key === "sensor" && pg.answers.cam && PGG.body(pg.answers.cam)?.sensor !== v) delete pg.answers.cam;
    if (["aperture", "focal", "lens"].includes(key) && pg.answers.glass && String(PGG.bucket(PGG.lens(pg.answers.glass))[key]) !== v) delete pg.answers.glass;
    if (s.optional) {  // as many as apply: a tap adds or removes one
      const now = new Set(PGR.normalize(pg.answers)[key] || []);
      now.has(v) ? now.delete(v) : now.add(v);
      if (now.size) pg.answers[key] = [...now]; else delete pg.answers[key];
    } else if (b.dataset.opt && String(pg.answers[key]) === v) delete pg.answers[key];  // an optional answer: tap again to clear
    else if (key === "time" && v === "day") { if (pgVal("time") !== "day" || pg.answers.hour == null) pgSetHour(PG_HOUR[pg.answers.time] ?? 12, pgSun()); }
    else { pg.answers[key] = isNaN(+v) ? v : +v; if (key === "time") { delete pg.answers.hour; delete pg.answers.sun; } }
    pg.dirty = true;
    // one question on the page: go on by itself (but not daytime: the hour and the sky come next, on this page)
    const done = groups.length === 1 && !s.optional && !(key === "time" && v === "day");
    if (done && pg.back === "review") { pgBackToReview(); return; }
    if (done && !last) { pg.step++; renderPgMain(); } else renderPgMain();
  });
  main.querySelectorAll("[data-step]").forEach((b) => b.onclick = () => { pg.step = +b.dataset.step; renderPgMain(); });
  const hr = $("#pg-hour");
  if (hr) {
    hr.oninput = () => { const sun = pg.answers.sun || pgSun(), h = +hr.value; $("#pg-hour-v").textContent = PGR.clock(h); $("#pg-hour-say").textContent = PG_PART[PGR.timeOf(h, sun)]; };
    hr.onchange = () => { pgSetHour(+hr.value); renderPgMain(); };
  }
  $("#pg-here")?.addEventListener("click", () => {
    if (!navigator.geolocation) return toast("This browser can't share a location", { small: "The time zone's sun times are close enough" });
    navigator.geolocation.getCurrentPosition((p) => {
      pg.answers.place = { lat: Math.round(p.coords.latitude * 10) / 10, lon: Math.round(p.coords.longitude * 10) / 10 };  // (about 10 km: enough for the sun)
      pgSetHour(pg.answers.hour ?? 12, pgSun()); renderPgMain();
    }, () => toast("No location", { small: "The time zone's sun times are used instead: within about 20 minutes" }), { timeout: 8000, maximumAge: 36e5 });
  });
  $("#pg-clear").onclick = () => pgStartOver();
  $("#pg-home").onclick = () => { pg.view = "home"; renderPgMain(); };
  $("#pg-back").onclick = () => { pg.step = Math.max(0, pg.step - 1); renderPgMain(); };
  $("#pg-jump")?.addEventListener("click", () => pgBuild());
  $("#pg-next").onclick = () => missing.length ? null : pg.back === "review" ? pgBackToReview() : last ? pgBuild() : (pg.step++, renderPgMain());
  $("#pg-torev")?.addEventListener("click", () => pgBackToReview());
}

function pgBackToReview() { pg.view = "review"; pg.back = null; renderPgMain(); }

function pgBuild() {
  pg.back = null;
  const open = pgFirstOpen();
  if (open < PG_STEPS.length) { pg.step = open; renderPgMain(); return; }  // (never a blueprint from answers nobody gave)
  pg.answers = PGR.normalize(pg.answers);
  pgRebucket();
  pg.answeredOnce = true;
  if (!pg.nameEdited) pg.name = PGR.name(pg.answers);
  pg.view = "blueprint"; pg.quiz = {}; pg.tri = null;
  renderPgMain();
  $("#pg-main").scrollTop = 0;
}

// The blueprint ------------------------------------------------------------------------------------
/** Text with its jargon made tappable (each term once per line). */
function pgLinked(text) {
  let out = "", at = 0;
  for (const m of PGL.termsIn(text)) {
    // (punctuation right after a term stays on its line: a button is a break point otherwise)
    const tail = /^[.,:;!?)]+/.exec(text.slice(m.index + m.length))?.[0] || "";
    const btn = `<button class="pg-term" data-term="${m.id}" title="What's this?">${esc(text.slice(m.index, m.index + m.length))}</button>`;
    out += esc(text.slice(at, m.index)) + (tail ? `<span class="pg-nw">${btn}${esc(tail)}</span>` : btn);
    at = m.index + m.length + tail.length;
  }
  return out + esc(text.slice(at));
}

const PG_TIER_LINE = { 1: "The numbers that decide whether the moment comes out sharp and well exposed.", 2: "How the camera finds your player and holds on.",
  3: "What can go wrong in this light, with this kit, and the fix.", 4: "Tick them off as you go: the ticks are saved with the playbook." };
const PG_LEVEL = { critical: "Critical", warn: "Heads up", tip: "Pro tip" };

/** "Not f/5.6: the zone grows…" as what not to do: the thing in bold, then why. */
function pgDont(t) {
  const m = /^Not (.+?): (.+)$/s.exec(t);
  if (!m) return pgLinked(t.replace(/^Not /, ""));
  const thing = m[1].replace(/^([a-z])(?!\/)/, (c) => c.toUpperCase());
  return `<strong>${esc(thing)}.</strong> ${pgLinked(m[2].replace(/^([a-z])/, (c) => c.toUpperCase()))}`;
}

function renderPgBlueprint(main) {
  const bp = PGR.build(pg.answers, pg.mine);
  const open = pg.whyAll ? " open" : "";
  const card = (x) => {
    const rec = x.rec || x.value, c = x.mine ? PGL.cost(bp, x, x.value) : null, editing = pg.editKey === x.key;
    const picks = [rec, ...x.choices.filter((v) => v !== rec)];
    return `<details class="pg-set n-${x.need}${x.mine ? " is-mine" : ""}" data-key="${x.key}"${open || pg.openKey === x.key ? " open" : ""}><summary><span class="k">${esc(x.label)}<em class="pg-need n-${x.need}" title="${esc(PGR.NEEDS[x.need].line)}">${PGR.NEEDS[x.need].label}</em></span><span class="v">${esc(x.value)}${x.mine ? `<b class="pg-yours">Yours</b>` : ""}</span><i class="pg-chev" data-i="chev"></i></summary>
    <div class="pg-body">
    ${x.mine ? `<div class="pg-mine lv-${c.level}"><div class="pg-vs"><span><small>Yours</small><b>${esc(x.value)}</b></span><span><small>Shot Hero recommends</small><b>${esc(rec)}</b></span></div><p>${icon(c.level === "ok" ? "check" : "info")}<span>${pgLinked(c.text)}</span></p><button class="pg-link" data-reset="${x.key}">Use ours instead</button></div>` : ""}
    <p>${x.mine ? `<b>Why we recommend ${esc(rec)}:</b> ` : ""}${pgLinked(x.why)}</p>
    ${x.not || x.ties ? `<div class="pg-teach"><div class="do"><b>${icon("check")} How to shoot it</b><span><strong>${esc(rec)}.</strong> ${x.ties ? pgLinked(x.ties) : ""}</span></div>${x.not ? `<div class="no"><b>${icon("x")} What not to do</b><span>${pgDont(x.not)}</span></div>` : ""}</div>` : ""}
    <div class="pg-edit">${editing ? `<p class="pg-edit-h">Your ${esc(x.label.replace(/ \(.*\)$/, "").toLowerCase())}</p>
      ${picks.length > 1 ? `<div class="pg-choices">${picks.map((v) => `<button data-pick="${x.key}" data-v="${esc(v)}" class="${v === x.value ? "on" : ""}">${esc(v)}${v === rec ? "<small>Recommended</small>" : ""}</button>`).join("")}</div>` : ""}
      <form class="pg-own" data-own="${x.key}"><input maxlength="120" placeholder="${picks.length > 1 ? "Or type your own" : "Type your own setting"}" value="${x.mine && !x.choices.includes(x.value) ? esc(x.value) : ""}" aria-label="Your own ${esc(x.label)}"><button class="btn sm">Save mine</button><button type="button" class="btn ghost sm" data-cancel>Cancel</button></form>`
      : `<button class="btn ghost sm" data-change="${x.key}">${icon("edit")} ${x.mine ? "Change yours" : "Change it"}</button>`}</div></div></details>`;
  };
  const alert = (x) => `<details class="pg-alert is-${x.level}"${open || (x.level === "critical" ? " open" : "")}><summary><span class="lv">${PG_LEVEL[x.level]}</span><b>${esc(x.title)}</b><i class="pg-chev" data-i="chev"></i></summary><div class="pg-body"><p>${pgLinked(x.text)}</p></div></details>`;
  const head = (n, title, line, badge, cls = "") => `<header class="pg-th"><span class="n ${cls}">${n}</span><div><h2>${esc(title)}</h2><p>${esc(line)}</p></div>${badge ? `<em>${esc(badge)}</em>` : ""}</header>`;
  const tierHtml = bp.tiers.map((t) => `<section class="pg-tier t${t.id}">${head(t.id, t.title, PG_TIER_LINE[t.id] || "", t.badge)}
    ${t.items ? `<div class="${t.items[0]?.level ? "pg-alerts" : "pg-sets"}">${t.items.map((x) => x.level ? alert(x) : card(x)).join("")}</div>` : ""}
    ${t.checklist ? `<div class="pg-checks">${t.checklist.map((g) => `<div class="pg-cl"><h3>${esc(g.title)}</h3><ul class="pg-check">${g.items.map((c) => `<li><label><input type="checkbox" data-c="${c.id}" ${pg.checked[c.id] ? "checked" : ""}><span>${pgLinked(c.text)}</span></label></li>`).join("")}</ul></div>`).join("")}</div>` : ""}
  </section>`);
  const field = typeof PregameField !== "undefined" ? PregameField.plan(bp) : null;
  if (field) {
    const sel = field.spots.some((x) => x.id === pg.spotSel) ? pg.spotSel : field.best;
    const at = bp.tiers.findIndex((t) => t.id === 2);
    tierHtml.splice(at + 1, 0, `<section class="pg-tier pg-field">${head(`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 22.6s7.6-6.7 7.6-12.8a7.6 7.6 0 0 0-15.2 0c0 6.1 7.6 12.8 7.6 12.8z"/><circle cx="12" cy="9.8" r="2.9" fill="#4ade80"/></svg>`, "Where to stand", `From each spot, a triangle to the action it's for: the soft one is the area you follow the play through, the bright one inside it what your ${field.long}mm lens frames there.${field.mine ? " Your spots are bright; the others are worth it if you can move." : ""}`, "Aerial view", "pin")}
      <div class="pf-wrap"><div class="pf-main"><div class="pf-field" id="pf-field">${PregameField.svg(field, sel)}</div>
        <div class="pf-legend"><span><i class="lg-dot"></i>Where you stand</span><span><i class="lg-area"></i>The area you follow the play through</span><span><i class="lg-lens"></i>What your lens frames at a time (zoomed to fit one player)</span></div>
        <p class="pf-note">Hover or tap a spot. Teams change ends at half time: spot 5 becomes the attacking end. Pick the side of the field that puts the sun behind you.</p></div>
        <div class="pf-side"><div class="pf-list">${field.spots.map((x) => `<button class="pf-item${x.id === sel ? " on" : ""}${x.yours ? "" : " dim"}" data-spot="${x.id}" style="--c:${x.color}"><span class="pf-dot">${x.n}</span><span><b>${esc(x.name)}</b><small>${esc(x.action)}</small></span><em class="pf-rank r-${x.rank.split(" ")[0].toLowerCase()}">${esc(x.rank)}</em></button>`).join("")}</div>
          <div id="pf-det">${PregameField.detail(field, field.spots.find((x) => x.id === sel), esc)}</div></div></div></section>`);
  }
  const tiers = tierHtml.join("");
  const ex = pg.example && !pg.dirty;
  main.innerHTML = `<div class="pg-bp">
    ${ex ? `<div class="pg-exbar">${icon("star")}<span><b>This is an example:</b> youth soccer under the lights, a full-frame body and a 70-200mm f/2.8. Yours is worked out for your game and your gear.</span><button class="btn primary" id="pg-exgo">Make mine ${icon("right")}</button></div>` : ""}
    <header class="pg-head">
      <div class="pg-title"><input id="pg-name" value="${esc(pg.name || bp.name)}" spellcheck="false" aria-label="Playbook name" title="Rename it: suggested as Sport_Mode_Time_Weather_Date">
        <p>${esc(bp.summary)}</p></div>
      <div class="pg-acts">
        <button class="btn ghost" id="pg-over" title="A blank gameplan: clear every answer and start from question 1">${icon("plus")} Start over</button>
        <button class="btn ghost" id="pg-edit">${icon("left")} Edit answers</button>
        <button class="btn pg-send" id="pg-send" title="The cheat sheet as pictures, into your iPhone's Photos">${icon("photos")} Send to iPhone</button>
        <button class="btn primary" id="pg-save">${icon("save")} ${pg.id && !pg.dirty ? "Saved" : "Save"}</button></div></header>
    <div class="pg-big">${bp.big.map((b) => `<div class="${b.mine ? "mine" : ""}"><small>${esc(b.k)}${b.mine ? ` <em>Yours</em>` : ""}</small><b>${esc(b.v)}</b>${b.mine ? `<span>We recommend ${esc(b.rec)}</span>` : ""}</div>`).join("")}</div>
    ${bp.mine ? `<div class="pg-minebar">${icon("edit")}<span><b>${bp.mine} setting${bp.mine === 1 ? " is" : "s are"} yours.</b> Each one shows ours next to it, and what it costs.</span><button class="pg-link" id="pg-reset-all">Back to all of ours</button></div>` : ""}
    <div class="pg-bar"><p class="pg-hint">${icon("info")} Tap a setting to see why it was chosen. Tap a <span class="pg-term-eg">yellow term</span> for its meaning with your numbers.</p>
      <label class="pg-switch"><input type="checkbox" id="pg-whyall" ${pg.whyAll ? "checked" : ""}><span></span> Show every why</label></div>
    ${tiers}
    ${bp.lights ? `<section class="pg-tier pg-lights">${head("☾", "Under the lights", `Settings that prevent banding and flicker, then a 30-second check of how good the lights are. This plan expects ${bp.lights.expect.toLowerCase()} lights.`, "At the field", "moon")}
      <div class="pg-prevent"><h3>${icon("check")} No bands, no flicker</h3><p class="pg-prevent-when">${esc(bp.lights.when)}</p>
        <div class="pg-prev-grid">${bp.lights.prevent.map((x) => `<div class="pg-prev"><b>${pgLinked(x.set)}</b><span class="stops">Prevents: ${esc(x.stops.toLowerCase())}</span><p>${pgLinked(x.how)}</p></div>`).join("")}</div></div>
      <h3 class="pg-sub">Then grade the lights</h3>
      <ol class="pg-steps">${bp.lights.steps.map((x, k) => `<li><span>${k + 1}</span><div><b>${esc(x.title)}</b><p>${pgLinked(x.text)}</p></div></li>`).join("")}</ol>
      <div class="pg-grades"><div class="pg-gh"><span>The camera picks</span><span>Lights</span><span>What to do</span></div>
        ${bp.lights.grades.map((g) => `<div class="pg-grade${g.now ? " now" : ""}"><b>${esc(g.reading)}</b><span><i class="g-${g.id}"></i>${esc(g.label)}${g.now ? ` <em>expected</em>` : ""}<small>${esc(g.like)}</small></span><p>${pgLinked(g.plan)}</p></div>`).join("")}</div></section>` : ""}
    <section class="pg-tier pg-fixes">${head("?", "If your photos look like this", "What you see on the back of the camera, why it happens, and the fix.", "", "q")}
      <div class="pg-alerts">${bp.fixes.map((x) => `<details class="pg-alert is-fix"${open}><summary><span class="lv">You see</span><b>${esc(x.look)}</b><i class="pg-chev" data-i="chev"></i></summary><div class="pg-body"><p><b class="why">Why:</b> ${pgLinked(x.why)}</p><p class="fix"><b>Fix:</b> ${pgLinked(x.fix)}</p></div></details>`).join("")}</div></section>
    <section class="pg-tier pg-ideal">${head("★", "The ideal setup for this game", "Your kit, your spot and the light, against what this game really needs.", "", "star")}
      <p class="pg-verdict">${pgLinked(bp.ideal.verdict)}</p>
      <div class="pg-alerts">${bp.ideal.items.map((x) => `<details class="pg-alert is-${x.tag}"${open}><summary><span class="lv">${esc(x.label)}</span><b>${esc(x.title)}</b><i class="pg-chev" data-i="chev"></i></summary><div class="pg-body"><p>${pgLinked(x.text)}</p></div></details>`).join("")}</div>
      ${["spot", "goal", "age"].some((k) => bp.inputs[k]) ? "" : `<p class="faint">Worked out from a typical ${esc(PGR.SPORTS[bp.inputs.sport].label.toLowerCase())} game. <button class="pg-link" id="pg-game">Answer the three game questions</button> (where you stand, the shot, who's playing) and it's worked out for yours.</p>`}</section>
    <section class="pg-tier pg-practice">${head("✎", "Practice", "Try your numbers on the exposure triangle and on a real photo, then test yourself.", "", "pen")}
      ${bp.numbers.stills ? pgTriangle(bp) : ""}
      ${pgQuiz(bp)}</section>
    <p class="faint pg-after">After the game, drop your best and your worst frames on <button class="pg-link" id="pg-eval">Evaluate</button>: it measures who was sharp, why not, and what to change, the other half of this loop.</p>
  </div>`;
  paintIcons(main);
  const pickSpot = (id, keep) => {
    const field = PregameField.plan(PGR.build(pg.answers)); if (!field) return;
    if (keep) pg.spotSel = id;
    const sel = id || pg.spotSel || field.best;
    $("#pf-field").innerHTML = PregameField.svg(field, sel);
    $("#pf-det").innerHTML = PregameField.detail(field, field.spots.find((x) => x.id === sel), esc);
    main.querySelectorAll(".pf-item").forEach((b) => b.classList.toggle("on", b.dataset.spot === sel));
  };
  main.querySelector(".pf-wrap")?.addEventListener("click", (e) => { const t = e.target.closest("[data-spot]"); if (t) pickSpot(t.dataset.spot, true); });
  main.querySelector(".pf-wrap")?.addEventListener("keydown", (e) => { const t = e.target.closest("[data-spot]"); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickSpot(t.dataset.spot, true); } });
  main.querySelector(".pf-wrap")?.addEventListener("mouseover", (e) => { const t = e.target.closest("[data-spot]"); if (t && t.dataset.spot !== main.querySelector(".pf-item.on")?.dataset.spot) pickSpot(t.dataset.spot, false); });
  main.querySelector(".pf-wrap")?.addEventListener("mouseleave", () => pickSpot(null, false));
  $("#pg-whyall").onchange = (e) => { pg.whyAll = e.target.checked; main.querySelectorAll("details.pg-set, details.pg-alert").forEach((d) => { d.open = pg.whyAll || d.classList.contains("is-critical"); }); };
  $("#pg-over").onclick = () => pgStartOver("Started over");
  $("#pg-edit").onclick = () => { pg.view = "review"; renderPgMain(); };
  $("#pg-exgo")?.addEventListener("click", () => pgStart());
  $("#pg-save").onclick = pgSave;
  $("#pg-name").oninput = (e) => { pg.name = e.target.value; pg.nameEdited = true; pg.dirty = true; $("#pg-save").innerHTML = `${icon("save")} Save`; paintIcons($("#pg-save")); };
  $("#pg-send").onclick = () => pgSend(bp);
  main.querySelectorAll("[data-c]").forEach((c) => c.onchange = () => {
    pg.checked[c.dataset.c] = c.checked;
    if (pg.id && !pg.dirty) api("/api/pregame/playbooks", { playbook: { id: pg.id, name: pg.name, answers: pg.answers, checked: pg.checked, mine: pg.mine, saved: new Date().toISOString() } }, { quiet: true });
  });
  $("#pg-eval").onclick = () => { st.mode = "check"; render(); };
  $("#pg-game")?.addEventListener("click", () => { pg.view = "wizard"; pg.step = PG_STEPS.findIndex((x) => x.optional); renderPgMain(); });
  main.querySelectorAll("[data-change]").forEach((b) => b.onclick = () => { pg.editKey = b.dataset.change; pg.openKey = pg.editKey; pgKeepScroll(); });
  main.querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => pgSetMine(bp, b.dataset.pick, b.dataset.v));
  main.querySelectorAll("[data-reset]").forEach((b) => b.onclick = () => pgSetMine(bp, b.dataset.reset, null));
  main.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => { pg.editKey = null; pgKeepScroll(); });
  main.querySelectorAll("[data-own]").forEach((f) => f.onsubmit = (e) => { e.preventDefault(); const v = f.querySelector("input").value.trim(); if (v) pgSetMine(bp, f.dataset.own, v); });
  main.querySelector("[data-own] input")?.focus({ preventScroll: true });
  $("#pg-reset-all")?.addEventListener("click", () => {
    const was = pg.mine; pg.mine = {}; pgMineSaved(); pgKeepScroll();
    toast("Back to all of Shot Hero's settings", { action: { label: "Undo", run: () => { pg.mine = was; pgMineSaved(); pgKeepScroll(); } } });
  });
// Your own settings: one value per setting key, on top of the recommendation; saved with the playbook ---------------
  pgWireTriangle(bp);
  pgWireQuiz(bp);
}

function pgSetMine(bp, key, value) {
  const x = bp.tiers.flatMap((t) => t.items || []).find((y) => y.key === key);
  if (!x) return;
  const rec = x.rec || x.value;
  if (value == null || value === rec) delete pg.mine[key]; else pg.mine[key] = value;
  pg.editKey = null; pg.openKey = key;
  pgMineSaved();
  pgKeepScroll();
  const after = PGR.build(pg.answers, pg.mine).tiers.flatMap((t) => t.items || []).find((y) => y.key === key);
  if (!after.mine) toast(`${x.label}: back to ours`, { small: rec });
  else { const c = PGL.cost(PGR.build(pg.answers, pg.mine), after, after.value); toast(`Yours: ${after.value}`, { bad: c.level === "bad", small: c.text + (pg.id ? "" : " Save the playbook to keep it.") }); }
}
/** A saved playbook keeps your settings as you change them; an unsaved one waits for Save. */
function pgMineSaved() {
  if (pg.id && !pg.dirty) api("/api/pregame/playbooks", { playbook: { id: pg.id, name: pg.name, answers: pg.answers, checked: pg.checked, mine: pg.mine, saved: new Date().toISOString() } }, { quiet: true });
  else pg.dirty = true;
}
function pgKeepScroll() { const m = $("#pg-main"), y = m.scrollTop; renderPgMain(); m.scrollTop = y; }

/** Send to iPhone: two clear ways into the iPhone's Photos, each with its steps; the other formats under Other ways. */
function pgSend(bp) {
  const m = modal(`<header><h2>${icon("photos")} Send the cheat sheet to your iPhone</h2><button class="icon-btn" data-close aria-label="Close" style="margin-left:auto">${icon("x")}</button></header>
    <div class="body pg-send-body">
      <p class="pg-send-lead">It goes as pictures, one phone screen each, so it opens in <b>Photos</b>, works with no signal at the field, and you swipe through it like pages.</p>
      <button class="pg-way" data-x="airdrop"><span class="pg-way-h">${icon("airdrop")} AirDrop to your iPhone <em>Fastest</em></span>
        <ol><li><span>Unlock your iPhone and keep it close (Wi-Fi and Bluetooth on).</span></li><li><span>Click here. An AirDrop window opens: click your iPhone.</span></li><li><span>On the iPhone the pictures land straight in <b>Photos</b>.</span></li></ol></button>
      <button class="pg-way" data-x="photos"><span class="pg-way-h">${icon("photos")} Put them in a Shot Hero album</span>
        <ol><li><span>Click here: Photos on this Mac adds them to an album called Shot Hero.</span></li><li><span>iCloud Photos brings it to your iPhone, usually in under a minute.</span></li><li><span>On the iPhone: <b>Photos > Albums > Shot Hero</b>.</span></li></ol></button>
      <details class="more"><summary>Other ways to take it <i data-i="chev"></i></summary><div class="inner pg-send-other">
        <button class="btn ghost" data-x="pdf">Save it as a PDF (any phone opens it: text or email it)</button>
        <button class="btn ghost" data-x="sheet">Open it in the browser (to print it)</button>
        <button class="btn ghost" data-x="md">Markdown and JSON, into ~/Documents/Sideline Shot Hero</button></div></details>
    </div>`);
  m.classList.add("pg-send-modal");
  m.querySelectorAll("[data-x]").forEach((b) => b.onclick = () => { closeModal(); pgExport(bp, b.dataset.x); });
}

async function pgExport(bp, how) {
  const name = ($("#pg-name")?.value || "").trim() || bp.name;
  const files = how === "md" ? { md: PGR.markdown(bp, name, pg.checked), json: JSON.stringify({ name, answers: pg.answers, checked: pg.checked, mine: pg.mine, blueprint: bp }, null, 2) }
    : { html: PGR.cheatSheet(bp, name, pg.checked) };
  const wait = how === "md" || how === "sheet" ? null : toast(how === "pdf" ? "Making the PDF" : "Making the pictures", { sticky: true, spin: true });
  let r;
  try {
    r = await api("/api/pregame/export", { name, files, pdf: how === "pdf", pictures: how === "photos" || how === "airdrop", photos: how === "photos",
      open: how === "sheet", airdrop: how === "airdrop", reveal: how === "md" || how === "pdf" });
  } finally { wait?.close(); }
  const n = r.files.pictures?.length || 0, pics = `${n} picture${n === 1 ? "" : "s"}`;
  const say = {
    photos: [`Added to Photos: ${pics} in the Shot Hero album`, "On the iPhone: Photos > Albums > Shot Hero, once iCloud Photos syncs (usually under a minute). Swipe through them like pages."],
    airdrop: ["AirDrop is open: pick your iPhone", `${pics}, one phone screen each: the iPhone saves them straight into Photos`],
    pdf: ["PDF saved", "Shown in Finder: text it, email it, or drop it in any phone's files"],
    sheet: ["Cheat sheet opened in your browser", r.folder], md: ["Exported", r.folder] }[how];
  toast(say[0], { small: say[1] });
}

// The triangle, with your numbers ------------------------------------------------------------------
function pgTriangle(bp) {
  const s = bp.numbers.stills;
  pg.tri = pg.tri || { t: s.t, n: s.n, phase: "start" };
  const shutters = PGR.SHUTTERS.filter((d) => d >= 250).map((d) => 1 / d);
  const stops = PGR.STOPS.filter((n) => n >= bp.inputs.aperture - 0.01 && n <= 16);
  return `<section class="pg-tri"><h2>${icon("target")} Your numbers on the <button class="pg-term" data-term="triangle">exposure triangle</button></h2>
    <p class="faint">Move the shutter or the aperture: ISO makes up the difference, one <button class="pg-term" data-term="stop">stop</button> for every doubling. Watch what each choice costs.</p>
    <div class="pg-tri-row">
      <label>Shutter <select id="pg-t">${shutters.map((t) => `<option value="${t}" ${Math.abs(t - pg.tri.t) < 1e-9 ? "selected" : ""}>${PGR.sh(t)}</option>`).join("")}</select></label>
      <label>Aperture <select id="pg-n">${stops.map((n) => `<option value="${n}" ${n === pg.tri.n ? "selected" : ""}>${PGR.fn(n)}</option>`).join("")}</select></label>
      ${bp.light.end !== bp.light.start ? `<div class="seg small" id="pg-ph"><button data-ph="start" class="${pg.tri.phase === "start" ? "on" : ""}">Kick-off light</button><button data-ph="end" class="${pg.tri.phase === "end" ? "on" : ""}">Under the lights</button></div>` : ""}
      <button class="btn ghost sm" id="pg-tri-reset">Back to the blueprint's</button>
      <button class="btn sm" id="pg-lab" title="Your own photo redrawn at these settings: exposure, blur, the sharp zone and grain">${icon("level")} See it on a real photo</button></div>
    <div class="pg-tri-out" id="pg-tri-out"></div></section>`;
}

function pgWireTriangle(bp) {
  if (!bp.numbers.stills || !$("#pg-tri-out")) return;
  const paint = () => {
    const x = PGL.trade(bp, pg.tri.t, pg.tri.n, pg.tri.phase), s = bp.numbers.stills;
    const dt = Math.log2(s.t / pg.tri.t), dn = 2 * Math.log2(pg.tri.n / s.n);
    const moved = Math.abs(dt) > 0.05 || Math.abs(dn) > 0.05;
    $("#pg-tri-out").innerHTML = `
      <div class="${x.grainOk ? "ok" : "bad"}"><small>ISO needed</small><b>${esc(x.isoText)}</b><span>${esc(x.grain)}</span></div>
      <div class="${x.freezeOk ? "ok" : "bad"}"><small>Motion</small><b>${esc(PGR.sh(pg.tri.t))}</b><span>${esc(x.freeze)}</span></div>
      <div class="ok"><small>Sharp zone at ${s.f}mm, ${s.d} m</small><b>${esc(x.zone)}</b><span>${pg.tri.n > bp.inputs.aperture ? "deeper: more of a group sharp" : "thinnest: one player, background melted"}</span></div>
      <p class="pg-tri-say">${moved ? esc(`You moved the shutter ${pgStops(dt)} and the aperture ${pgStops(dn)}: ISO goes ${pgStops(dt + dn, true)} to keep the same brightness.`) : "These are the blueprint's numbers. Try a shutter one step slower or a smaller aperture."}</p>`;
  };
  $("#pg-t").onchange = (e) => { pg.tri.t = +e.target.value; paint(); };
  $("#pg-n").onchange = (e) => { pg.tri.n = +e.target.value; paint(); };
  $$("#pg-ph [data-ph]").forEach((b) => b.onclick = () => { pg.tri.phase = b.dataset.ph; $$("#pg-ph [data-ph]").forEach((x) => x.classList.toggle("on", x === b)); paint(); });
  $("#pg-tri-reset").onclick = () => { pg.tri = null; renderPgMain(); };
  $("#pg-lab").onclick = () => pgLab(bp);
  paint();
}
function pgStops(x, iso = false) {
  const a = Math.abs(x);
  if (a < 0.05) return iso ? "nowhere" : "not at all";
  const n = a >= 0.9 ? `${(Math.round(a * 3) / 3).toFixed(a % 1 < 0.05 || a % 1 > 0.95 ? 0 : 1)} stop${Math.round(a) === 1 && a < 1.2 ? "" : "s"}` : `${Math.round(a * 3)}/3 stop`;
  return iso ? `${x > 0 ? "up" : "down"} ${n}` : `${n} ${x > 0 ? "darker" : "brighter"}`;
}

// Test yourself ------------------------------------------------------------------------------------
function pgQuiz(bp) {
  const qs = PGL.quiz(bp);
  if (!qs.length) return "";
  return `<section class="pg-quiz"><h2>${icon("check")} Test yourself <small class="faint">ten questions from this blueprint</small></h2>
    ${qs.map((q, k) => { const a = pg.quiz[k]; return `<div class="pg-q"><p><b>${k + 1}.</b> ${pgLinked(q.q)}</p>
      <div class="pg-qopts">${q.options.map((o, j) => `<button data-q="${k}" data-a="${j}" class="${a == null ? "" : j === q.answer ? "right" : j === a ? "wrong" : "dim"}" ${a != null ? "disabled" : ""}>${esc(o)}</button>`).join("")}</div>
      ${a != null ? `<p class="pg-qwhy ${a === q.answer ? "right" : "wrong"}">${a === q.answer ? "Right. " : "Not quite. "}${pgLinked(q.why)}</p>` : ""}</div>`; }).join("")}
    ${Object.keys(pg.quiz).length === qs.length ? `<p class="pg-score">${qs.filter((q, k) => pg.quiz[k] === q.answer).length} of ${qs.length}. <button class="pg-link" id="pg-requiz">Try again</button></p>` : ""}</section>`;
}
function pgWireQuiz() {
  $$("#pg-main [data-q]").forEach((b) => b.onclick = () => { pg.quiz[+b.dataset.q] = +b.dataset.a; pgRepaint(); });
  $("#pg-requiz")?.addEventListener("click", () => { pg.quiz = {}; pgRepaint(); });
}
function pgRepaint() { const m = $("#pg-main"), y = m.scrollTop; renderPgMain(); m.scrollTop = y; }

// The coach panel: one term, or the whole glossary --------------------------------------------------
function renderPgLearn() {
  const box = $("#pg-learn");
  if (!box) return;
  const bp = pg.view === "blueprint" || pg.answeredOnce ? PGR.build(pg.answers) : PGR.build(PGR.DEFAULTS);
  if (!pg.learn && !pg.glossary) { box.hidden = true; $("#pregame").classList.remove("learning"); return; }
  box.hidden = false; $("#pregame").classList.add("learning");
  if (pg.glossary && !pg.learn) {
    box.innerHTML = `<header><h2>Glossary</h2><button class="icon-btn" id="pg-lx" title="Close (Esc)">${icon("x")}</button></header>
      <p class="faint">Every idea behind the settings, in plain words. Tap one.</p>
      <div class="pg-gl">${PGL.TERMS.map((t) => `<button data-term="${t.id}"><b>${esc(t.title)}</b><small>${esc(t.what.split(". ")[0])}.</small></button>`).join("")}</div>`;
  } else {
    const x = PGL.explain(pg.learn, bp);
    box.innerHTML = `<header>${pg.glossary ? `<button class="icon-btn" id="pg-lback" title="Back to the glossary">${icon("left")}</button>` : ""}<h2>${esc(x.title)}</h2><button class="icon-btn" id="pg-lx" title="Close (Esc)">${icon("x")}</button></header>
      <p class="pg-lwhat">${pgLinked(x.what)}</p>
      <div class="pg-lcard pic"><small>Picture it</small><p>${esc(x.picture)}</p></div>
      ${x.yours ? `<div class="pg-lcard you"><small>In this game</small><p>${pgLinked(x.yours)}</p></div>` : ""}
      ${x.tryIt ? `<div class="pg-lcard try"><small>Try it</small><p>${esc(x.tryIt)}</p></div>` : ""}
      <button class="btn ghost sm" id="pg-lall">${icon("info")} All terms</button>`;
  }
  paintIcons(box);
  $("#pg-lx").onclick = () => { pg.learn = null; pg.glossary = false; renderPgLearn(); };
  $("#pg-lback")?.addEventListener("click", () => { pg.learn = null; renderPgLearn(); });
  $("#pg-lall")?.addEventListener("click", () => { pg.learn = null; pg.glossary = true; renderPgLearn(); });
}

// The Stops Lab, from a blueprint: one of your evaluated photos at this game's settings and light ------------
async function pgLab(bp) {
  const r = await api("/api/check/state", undefined, { quiet: true }).catch(() => null);
  const photos = (r?.files || []).filter((f) => f.kind === "photo" && f.state === "done");
  // from a blueprint with stills numbers: its settings and light; otherwise the photo as it was shot
  const preset = bp?.numbers.stills ? { t: pg.tri?.t || bp.numbers.stills.t, n: pg.tri?.n || bp.numbers.stills.n, ev: pg.tri?.phase === "end" ? bp.light.end : bp.light.start } : null;
  if (!photos.length) {
    const m0 = modal(`<header><h2>Pick a photo for the Lab</h2></header><div class="body"><p style="margin-top:0">The Lab redraws one of your own photos at other light and settings. Pick a game photo with players in it, taken with the camera (not a phone or an edited export: the Lab reads the camera's settings from it).</p>
      <p class="faint">It's evaluated first (about 10 seconds), then the Lab opens.</p></div>
      <footer><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="lab-pick">Choose a photo…</button></footer>`);
    m0.querySelector("#lab-pick").onclick = async () => {
      closeModal();
      const r0 = await api("/api/check/choose", { kind: "files" }).catch(() => null);
      const id = r0?.added?.[0];
      if (!id) return;
      await api("/api/check/assess", { ids: [id] }).catch(() => null);
      const wait = toast("Evaluating your photo for the Lab", { sticky: true, spin: true, small: "Finding the players and the focus" });
      for (let k = 0; k < 120; k++) {
        const st0 = await api("/api/check/state", undefined, { quiet: true }).catch(() => null);
        const f = st0?.files.find((x) => x.id === id);
        if (f?.state === "done") { wait.close(); return f.kind === "photo" ? openLab(id, preset) : toast("That's a video: the Lab works on photos", { bad: true }); }
        if (!f || f.state === "error" || f.state === "new") { wait.close(); toast("That photo couldn't be evaluated", { bad: true, small: "Try another, straight from the camera" }); return; }
        await new Promise((ok) => setTimeout(ok, 1000));
      }
      wait.close();
    };
    return;
  }
  if (photos.length === 1) return openLab(photos[0].id, preset);
  const m = modal(`<header><h2>Which photo?</h2></header><div class="body"><p class="faint" style="margin-top:0">${preset ? "It's redrawn at this blueprint's settings and light." : "Change the light, the shutter, the aperture and the ISO, and watch the photo change."}</p>
    <div class="pg-pick">${photos.map((f) => `<button data-id="${f.id}"><img src="/img/check/${f.id}/thumb.jpg" alt=""><span>${esc(f.name)}</span></button>`).join("")}</div></div>
    <footer><button class="btn ghost" data-close>Cancel</button></footer>`);
  m.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => { closeModal(); openLab(+b.dataset.id, preset); });
}
