/* The Mute tab: video noise reduction. Clips on the left; the picture before and after (whole frame or at
   100%) in the middle; how much and how on the right. Nothing is muted until you click Mute or Try 3 seconds;
   each clip becomes a new file in a "Muted" folder next to it (the original is never changed, the sound is
   copied as it is). See photo_presets/mute.py. */
const mu = { files: [], sel: null, detail: null, picked: new Set(), timer: null, t: null, view: "fit", fx: 0.5, fy: 0.45,
  split: 50, s: null, imgTimer: null, loadingKey: "" };
const MU_METHODS = [["ai", "AI · full detail", "The AI denoiser on every pixel of every frame, after the neighbouring frames are lined up and averaged in. The cleanest result; the slowest"],
  ["ai_fast", "AI · faster", "The same, with the AI at half size on 4K and the finest detail from the lined-up frames. About a third of the time"],
  ["motion", "Motion only", "No AI: the neighbouring frames lined up and averaged in, and color noise smoothed. Quick; leaves a little fine grain"]];
const MU_FORMATS = [["hevc", "HEVC 10-bit", "Compact, plays everywhere, keeps 10-bit gradients"], ["prores", "ProRes 422 HQ", "Best for editing in Final Cut: big files"]];

const muDur = (sec) => sec == null ? "" : sec < 90 ? `about ${Math.max(1, Math.round(sec / 5) * 5 || 1)} s` : sec < 5400 ? `about ${Math.round(sec / 60)} min`
  : `about ${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min`;
const muFile = (id) => mu.files.find((f) => f.id === id);

async function muRefresh() {
  const data = await fetch("/api/mute/state").then((r) => r.json()).catch(() => null);
  if (!data) return;
  const before = JSON.stringify(mu.files);
  mu.files = data.files;
  if (mu.sel && !muFile(mu.sel)) mu.sel = null;
  if (!mu.sel && mu.files.length) mu.sel = mu.files[0].id;
  [...mu.picked].forEach((id) => { if (!muFile(id)) mu.picked.delete(id); });
  if (JSON.stringify(mu.files) !== before) {
    renderMuFiles();
    const f = muFile(mu.sel);
    if (f && mu.detail?.id === f.id && (mu.detail.state !== f.state || (mu.detail.made?.path !== f.made?.path))) await muLoad(f.id, true);
    else if (f && mu.detail?.id === f.id) { Object.assign(mu.detail, { job: f.job, state: f.state, error: f.error }); renderMuRun(); }
  }
}
function muPoll() {
  clearTimeout(mu.timer);
  if (st.mode !== "mute") return;
  const busy = mu.files.some((f) => f.state === "wait" || f.state === "now");
  mu.timer = setTimeout(async () => { await muRefresh(); muPoll(); }, busy ? 1000 : 4000);
}

async function muLoad(id, keep = false) {
  mu.sel = id;
  const d = await api(`/api/mute/file/${id}`).catch(() => null);
  if (!d || mu.sel !== id) return;
  const same = mu.detail?.id === id;
  mu.detail = d;
  if (!same || !keep) { mu.s = { ...d.settings }; if (!same) { mu.t = d.duration ? Math.min(d.duration / 3, d.duration - 0.1) : 0; mu.view = "fit"; } }
  renderMuFiles(); renderMuMain(); renderMuSide();
}

function renderMute() {
  const box = $("#mute");
  if (!box.dataset.built) {
    box.dataset.built = "1";
    box.innerHTML = `<aside class="ck-files"><div class="ck-head"><h2>Mute <span class="count" id="mu-count"></span></h2>
        <button class="icon-btn" id="mu-help" title="What Mute does">${icon("info")}</button>
        <div class="menu-wrap"><button class="icon-btn" id="mu-add" title="Add clips to mute" aria-haspopup="menu">${icon("plus")}</button>
          <div class="menu" id="mu-add-menu" role="menu" hidden><button role="menuitem" data-mu-add="files">Add clips…<small>They stay where they are</small></button>
            <button role="menuitem" data-mu-add="folder">Add a folder…<small>Every clip in it</small></button></div></div></div>
        <div class="ck-list" id="mu-list"></div>
        <div class="ck-foot" id="mu-foot"></div></aside>
      <section class="ck-main mu-main" id="mu-main"></section>
      <aside class="ck-side mu-side" id="mu-side"></aside>`;
    paintIcons(box);
    $("#mu-add").onclick = (e) => { e.stopPropagation(); $("#mu-add-menu").hidden = !$("#mu-add-menu").hidden; };
    box.querySelectorAll("[data-mu-add]").forEach((b) => b.onclick = () => { $("#mu-add-menu").hidden = true; muChoose(b.dataset.muAdd); });
    document.addEventListener("click", (e) => { if (!e.target.closest("#mu-add, #mu-add-menu")) $("#mu-add-menu") && ($("#mu-add-menu").hidden = true); });
    $("#mu-help").onclick = () => { mu.detail = null; mu.sel = null; renderMuFiles(); renderMuMain(); renderMuSide(); };
  }
  muRefresh().then(() => { renderMuFiles(); if (mu.sel) muLoad(mu.sel, true); else { renderMuMain(); renderMuSide(); } muPoll(); });
}

async function muChoose(kind) {
  const r = await api("/api/mute/choose", { kind });
  muAdded(r.added);
}
async function muUpload(files) {
  const ok = files.filter((f) => /^video\//.test(f.type) || /\.(mp4|mov|m4v|mts|mxf|avi|mkv)$/i.test(f.name));
  if (!ok.length) { toast("Those aren't video clips", { small: "Mute cleans the noise in videos (MP4, MOV…). For photos: Looks → Advanced → Noise reduction" }); return; }
  const fd = new FormData(); ok.forEach((f) => fd.append("files", f, f.name));
  const t = toast(`Adding ${plural(ok.length, "clip")}…`, { sticky: true, spin: true, small: "Big clips take a moment to copy in; Add… keeps them where they are" });
  try { const r = await api("/api/mute/upload", fd); t.close(); muAdded(r.added); } catch { t.close(); }
}
async function muAdded(ids) {
  if (!ids?.length) return;
  await muRefresh();
  await muLoad(ids[0]);
  muPoll();
  toast(`Added ${plural(ids.length, "clip")}`, { small: "Nothing is muted until you click Mute (or Try 3 seconds)" });
}

// The list ------------------------------------------------------------------------------------------
function muStatus(f) {
  if (f.state === "failed") return `<span class="bad-t">Couldn't read it</span>`;
  if (f.state === "wait") return `<span class="faint">Waiting${f.job?.sample ? " · 3-second try" : ""}</span>`;
  if (f.state === "now") return `<span class="spin sm"></span> ${f.job?.sample ? "Trying 3 s" : "Muting"} · ${Math.round((f.job?.pct || 0) * 100)}%${f.job?.left != null ? ` · ${muDur(f.job.left).replace("about ", "")} left` : ""}`;
  if (f.error) return `<span class="bad-t">Stopped: ${esc(f.error.slice(0, 60))}</span>`;
  if (f.muted) return `<span class="good-t">${icon("check")} Muted</span>`;
  if (f.made) return `<span class="faint">3-second try made</span>`;
  return `<span class="faint">Not muted · ${f.duration ? `${f.duration.toFixed(0)} s, ${f.height}p` : ""}</span>`;
}
function renderMuFiles() {
  const list = $("#mu-list");
  if (!list) return;
  $("#mu-count").textContent = mu.files.length || "";
  list.innerHTML = mu.files.length ? mu.files.map((f) => `<div class="ck-row${f.id === mu.sel ? " on" : ""}" data-mu="${f.id}" title="${esc(f.path)}">
      <label class="ck-tick" title="Tick clips to mute several at once"><input type="checkbox" data-mu-pick="${f.id}" ${mu.picked.has(f.id) ? "checked" : ""}></label>
      <div class="ck-thumb"><img src="/img/mute/${f.id}/thumb.jpg" alt="" loading="lazy" onerror="this.remove()"><span class="kind">${icon("film")}</span></div>
      <div class="ck-txt"><b>${esc(f.name)}</b><small>${muStatus(f)}</small></div>
      <button class="ck-x" data-mu-x="${f.id}" title="Take it out of this list. The clip, and anything made from it, stay where they are" aria-label="Take ${esc(f.name)} out of the list">${icon("x")}</button></div>`).join("")
    : `<div class="ck-empty"><p><b>No clips yet</b></p><p>Add the videos whose grain you want to mute.</p>
       <button class="btn primary" data-mu-add2="files">${icon("plus")} Add clips…</button><button class="btn ghost" data-mu-add2="folder">Add a folder…</button><p class="faint">or drop them here</p></div>`;
  paintIcons(list);
  list.querySelectorAll("[data-mu-add2]").forEach((b) => b.onclick = () => muChoose(b.dataset.muAdd2));
  list.querySelectorAll("[data-mu-x]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); muRemove(+b.dataset.muX); });
  list.querySelectorAll("[data-mu]").forEach((row) => row.onclick = (e) => { if (e.target.closest(".ck-tick, .ck-x")) return; muLoad(+row.dataset.mu); });
  list.querySelectorAll("[data-mu-pick]").forEach((c) => c.onchange = () => { c.checked ? mu.picked.add(+c.dataset.muPick) : mu.picked.delete(+c.dataset.muPick); renderMuFoot(); });
  renderMuFoot();
}
function renderMuFoot() {
  const foot = $("#mu-foot");
  if (!foot) return;
  const idle = mu.files.filter((f) => f.state === "new");
  const ticked = idle.filter((f) => mu.picked.has(f.id));
  const go = ticked.length ? ticked : idle.filter((f) => !f.muted);
  const busy = mu.files.some((f) => f.state === "wait" || f.state === "now");
  foot.innerHTML = mu.files.length ? `
    ${go.length ? `<button class="btn primary" id="mu-all" title="Each with its own settings, one after the other">${icon("check")} ${ticked.length ? `Mute (${ticked.length})` : `Mute all (${go.length})`}</button>` : ""}
    ${busy ? `<button class="btn" id="mu-stop" title="Stop muting (what's waiting, and the clip under way: its unfinished file is removed)">Stop</button>` : ""}
    <small class="faint">${ticked.length ? `${plural(ticked.length, "clip")} ticked` : "Tick clips to mute some of them together"}</small>` : "";
  paintIcons(foot);
  $("#mu-all")?.addEventListener("click", () => muRun(go.map((f) => f.id), false));
  $("#mu-stop")?.addEventListener("click", async () => { const r = await api("/api/mute/stop", {}); await muRefresh(); toast(r.stopped.length ? `Stopped ${plural(r.stopped.length, "clip")}` : "Nothing to stop", { small: "Nothing half-made is left behind" }); });
}
async function muRemove(id) {
  const f = muFile(id);
  if (!f) return;
  const r = await api(`/api/mute/file/${id}`, undefined, { method: "DELETE" }).catch(() => null);
  if (!r) return;
  await muRefresh(); if (mu.sel) muLoad(mu.sel); else { mu.detail = null; renderMuMain(); renderMuSide(); }
  toast(`${f.name} taken out of the list`, { small: "The clip and anything made from it stay where they are",
    action: { label: "Undo", run: async () => { await api("/api/mute/restore", { entry: r.entry }); await muRefresh(); muLoad(id); } } });
}
async function muRun(ids, sample) {
  const d = mu.detail;
  if (d && ids.includes(d.id)) await muSaveSettings();
  const r = await api("/api/mute/run", { ids, sample, at: sample ? Math.max(0, mu.t - 1) : 0 }).catch(() => null);
  if (!r?.started?.length) return;
  await muRefresh(); muPoll();
  toast(sample ? "Trying 3 seconds" : `Muting ${plural(r.started.length, "clip")}`,
    { small: sample ? "From this moment: a short file to play, before muting it all" : "One after the other. You can keep working; the original clips are never changed" });
}

// The picture -------------------------------------------------------------------------------------
function muHello(main) {
  main.innerHTML = `<div class="ck-hello mu-hello">${icon("film")}<h1>Mute the noise in your videos</h1>
    <p>Grain and color speckle from high ISO, cleaned by AI, frame by frame. Not the sound: that's copied as it is.</p>
    <ol class="mu-steps"><li><b>Add clips</b> with + or drop them here. They stay where they are.</li>
      <li><b>Look</b> at any moment before and after, the whole frame or at 100% (click the picture).</li>
      <li><b>Set it</b>: Luminance (grain), Color (speckle) and Detail (texture kept). Auto is set from the grain measured in each clip.</li>
      <li><b>Try 3 seconds</b>, then <b>Mute</b>: a new file in a "Muted" folder next to each clip. Your original is never changed.</li></ol>
    <p class="faint">How: the frames before and after are lined up by motion tracking and averaged in, so most grain goes without blurring and without flicker; then the AI denoiser (trained on real camera noise) cleans the rest. It's thorough, so it takes time: start a batch and keep working, or leave it overnight.</p>
    <div class="ck-go"><button class="btn primary" data-mu-add3="files">${icon("plus")} Add clips…</button><button class="btn" data-mu-add3="folder">Add a folder…</button></div></div>`;
  paintIcons(main);
  main.querySelectorAll("[data-mu-add3]").forEach((b) => b.onclick = () => muChoose(b.dataset.muAdd3));
}
const muSettingsParam = () => encodeURIComponent(JSON.stringify(mu.s || {}));
function muUrl(side) {
  const d = mu.detail;
  const v = mu.view === "full" ? `&view=full&x=${mu.fx.toFixed(4)}&y=${mu.fy.toFixed(4)}&w=1600&h=900` : "";
  return `/img/mute/${d.id}/frame.jpg?t=${mu.t.toFixed(3)}&side=${side}${v}&s=${side === "after" ? muSettingsParam() : ""}`;
}
function renderMuMain() {
  const main = $("#mu-main"), d = mu.detail;
  if (!main) return;
  if (!d) return muHello(main);
  if (d.state === "failed") { main.innerHTML = `<div class="ck-hello">${icon("info")}<h1>${esc(d.name)}</h1><p>${esc(d.error || "")}</p></div>`; paintIcons(main); return; }
  const m = d.measured || {};
  main.innerHTML = `<div class="mu-top"><div><h2>${esc(d.name)}</h2><p class="ck-facts">${d.facts.filter(Boolean).map(esc).join(" · ")}</p></div>
      <span class="mu-grain g-${(m.grain || "clean").replace(" ", "-")}" title="The grain measured in the clip (about 1 is clean, 4 visible, 8 heavy): ${m.sigma ?? "?"}">${m.grain === "clean" ? "Little" : esc(m.grain ? m.grain[0].toUpperCase() + m.grain.slice(1) : "")} grain</span></div>
    <div class="mu-pic${mu.view === "full" ? " full" : ""}" id="mu-pic" style="--split:${mu.split}%">
      <img class="after" id="mu-after" alt="After" draggable="false"><div class="mu-before"><img id="mu-before" alt="Before" draggable="false"></div>
      <div class="handle"><span>${icon("compare")}</span></div><span class="tag l">Before</span><span class="tag r">Muted</span>
      <div class="mu-wait" id="mu-wait" hidden><div class="spin"></div><span id="mu-wait-t">Making the preview…</span></div></div>
    <div class="mu-bar"><div class="seg small"><button data-mu-view="fit" class="${mu.view === "fit" ? "on" : ""}">Whole frame</button><button data-mu-view="full" class="${mu.view === "full" ? "on" : ""}" title="The real pixels: click the picture to choose where">100%</button></div>
      <input type="range" id="mu-time" min="0" max="${Math.max(0.01, d.duration - 0.05).toFixed(2)}" step="${(1 / (d.fps || 30)).toFixed(4)}" value="${mu.t}" title="The moment to look at">
      <output id="mu-clock">${muClock(mu.t)}</output></div>
    <p class="faint mu-hint">${mu.view === "fit" ? "Drag the line to compare. Click the picture to see that spot at 100%." : "At 100%: the clip's own pixels. Click again to look somewhere else, or go back to the whole frame."}</p>
    <div id="mu-made"></div>`;
  paintIcons(main);
  muBindPic(); muShow(); muMade();
}
const muClock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
function muBindPic() {
  const pic = $("#mu-pic"), d = mu.detail;
  let dragging = false, moved = false;
  pic.onpointerdown = (e) => {
    dragging = true; moved = false; pic.setPointerCapture(e.pointerId);
    const r = pic.getBoundingClientRect(), hx = r.left + r.width * mu.split / 100;
    if (Math.abs(e.clientX - hx) > 24 && !e.target.closest(".handle")) dragging = "click";
  };
  pic.onpointermove = (e) => {
    if (dragging !== true) return;
    moved = true;
    const r = pic.getBoundingClientRect();
    mu.split = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100));
    pic.style.setProperty("--split", `${mu.split}%`);
  };
  pic.onpointerup = (e) => {
    const was = dragging; dragging = false;
    if (was !== "click" || moved) return;
    const r = pic.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    if (mu.view === "fit") { mu.fx = px; mu.fy = py; }
    else {  // (a click at 100% moves the view toward that spot)
      const w = Math.min(1600, d.width) / d.width, h = Math.min(900, d.height) / d.height;
      mu.fx = Math.max(0, Math.min(1, mu.fx + (px - 0.5) * w)); mu.fy = Math.max(0, Math.min(1, mu.fy + (py - 0.5) * h));
    }
    mu.view = "full"; renderMuMain();
  };
  $$("[data-mu-view]").forEach((b) => b.onclick = () => { mu.view = b.dataset.muView; renderMuMain(); });
  const tr = $("#mu-time");
  tr.oninput = () => { $("#mu-clock").textContent = muClock(+tr.value); };
  tr.onchange = () => { mu.t = +tr.value; muShow(); };
}
/* The before and after pictures: the first look at a moment takes a while (the frames around it are lined
   up and the AI runs), then the sliders only mix: instant. */
async function muShow(onlyAfter = false) {
  const d = mu.detail, a = $("#mu-after"), b = $("#mu-before");
  if (!d || !a) return;
  const key = `${d.id}:${mu.t.toFixed(3)}:${mu.s.method}`;
  const ready = await api(`/api/mute/file/${d.id}/ready?t=${mu.t.toFixed(3)}&method=${mu.s.method}`, undefined, { quiet: true }).catch(() => ({ ready: true }));
  const wait = $("#mu-wait");
  if (!ready.ready && wait) {
    const est = d.estimates?.[mu.s.method]?.preview;
    $("#mu-wait-t").textContent = `Making the preview of this moment · ${muDur((est || 5) + 2)}`;
    wait.hidden = false;
  }
  mu.loadingKey = key;
  const load = (img, url) => new Promise((res) => { const im = new Image(); im.onload = () => { if (img.isConnected) img.src = url; res(true); }; im.onerror = () => res(false); im.src = url; });
  const jobs = [load(a, muUrl("after"))];
  if (!onlyAfter) jobs.push(load(b, muUrl("before")));
  await Promise.all(jobs);
  if (mu.loadingKey === key && wait?.isConnected) wait.hidden = true;
}
function muMade() {
  const box = $("#mu-made"), d = mu.detail;
  if (!box) return;
  const made = (d.made_all || []).slice().reverse();
  box.innerHTML = made.length ? `<h4>Made from this clip</h4>${made.map((m) => `<div class="mu-made-row">${icon(m.sample ? "film" : "check")}<span><b>${esc(m.name)}</b>
      <small class="faint">${m.sample ? "3-second try" : "The whole clip"} · ${esc(MU_METHODS.find((x) => x[0] === m.settings?.method)?.[1] || "")} · took ${muDur(m.took).replace("about ", "")}</small></span>
      <button class="btn small" data-mu-open="${esc(m.path)}">Play</button><button class="btn small ghost" data-mu-reveal="${esc(m.path)}">Show in Finder</button></div>`).join("")}` : "";
  paintIcons(box);
  box.querySelectorAll("[data-mu-reveal]").forEach((b) => b.onclick = () => api("/api/reveal", { path: b.dataset.muReveal }));
  box.querySelectorAll("[data-mu-open]").forEach((b) => b.onclick = () => api("/api/mute/open", { path: b.dataset.muOpen }));
}

// How much, and how -----------------------------------------------------------------------------------
function renderMuSide() {
  const side = $("#mu-side"), d = mu.detail;
  if (!side) return;
  if (!d || d.state === "failed") { side.innerHTML = ""; return; }
  const s = mu.s, est = d.estimates || {};
  const row = (k, label, tip) => `<div class="slider"><label for="mu-${k}" title="${esc(tip)} · double-click the slider to go back to Auto">${label}</label>
    <output for="mu-${k}">${Math.round(s[k] * 100)}</output><input type="range" id="mu-${k}" data-mu-k="${k}" min="0" max="1" step="0.05" value="${s[k]}"></div>`;
  side.innerHTML = `<h3>Mute the noise</h3>
    <p class="faint">${d.mine ? "Your settings for this clip." : `Auto: set for the ${d.measured?.grain === "clean" ? "little" : esc(d.measured?.grain || "")} grain measured in this clip.`}</p>
    <label class="sub-label">How</label>
    <div class="mu-methods" role="radiogroup">${MU_METHODS.map(([k, l, tip]) => {
      const same = k === "ai_fast" && d.width * d.height <= 2.5e6;  // (the half-size AI is for 4K: on HD it's the full one)
      return `<button role="radio" aria-checked="${s.method === k}" class="mu-method${s.method === k ? " on" : ""}" data-mu-method="${k}" title="${esc(tip)}" ${same ? "disabled" : ""}>
      <b>${l}</b><small>${same ? "Same as full detail on HD clips" : `This clip: ${muDur(est[k]?.clip)}`}</small></button>`; }).join("")}</div>
    ${d.ai_ready ? "" : `<p class="notes">The AI model (72 MB, free) downloads the first time it's used.</p>`}
    ${row("noise", "Luminance", "How much grain (the speckle in brightness) goes")}
    ${row("noise_color", "Color", "How much color noise (red, green and blue speckle, blotches in the dark) goes")}
    ${row("noise_detail", "Detail", "How much real texture is kept: skin, hair, grass, fabric. Higher keeps more, with a little grain")}
    <div class="inline"><button class="btn small" id="mu-auto" ${off(!d.mine, "These are already the Auto settings")} title="Back to the settings for the grain measured in this clip">${icon("wand")} Auto</button>
      ${mu.files.length > 1 ? `<button class="btn small" id="mu-useall" title="These settings, and how, on every clip in the list">${icon("copy")} Use on all ${mu.files.length}</button>` : ""}</div>
    <label class="sub-label">Save as</label>
    <div class="seg full small">${MU_FORMATS.map(([k, l, tip]) => `<button data-mu-fmt="${k}" class="${s.format === k ? "on" : ""}" title="${esc(tip)}">${l}</button>`).join("")}</div>
    <div id="mu-run"></div>
    <p class="faint mu-note">The sound is copied as it is, and so are the frame rate, colors and the recording date. Goes to <b title="${esc(d.out_folder)}">${esc(d.out_folder.split("/").slice(-2).join("/"))}</b>. Your clip is never changed.</p>`;
  paintIcons(side);
  side.querySelectorAll("[data-mu-k]").forEach((r) => {
    r.oninput = () => { mu.s[r.dataset.muK] = +r.value; r.previousElementSibling.textContent = Math.round(r.value * 100); clearTimeout(mu.imgTimer); mu.imgTimer = setTimeout(() => muShow(true), 120); };
    r.onchange = () => muSaveSettings();
    r.ondblclick = () => { const a = d.measured || {}; mu.s[r.dataset.muK] = a[r.dataset.muK] ?? 0.5; muSaveSettings().then(() => { renderMuSide(); muShow(true); }); };
  });
  side.querySelectorAll("[data-mu-method]").forEach((b) => b.onclick = async () => { mu.s.method = b.dataset.muMethod; await muSaveSettings(); renderMuSide(); muShow(); });
  side.querySelectorAll("[data-mu-fmt]").forEach((b) => b.onclick = async () => { mu.s.format = b.dataset.muFmt; await muSaveSettings(); renderMuSide(); });
  $("#mu-auto")?.addEventListener("click", async () => { await api(`/api/mute/file/${d.id}/settings`, {}, { method: "PUT" }); await muLoad(d.id); muShow(true); });
  $("#mu-useall")?.addEventListener("click", async () => {
    await muSaveSettings();
    const r = await api("/api/mute/settings_all", { settings: mu.s });
    toast(`Used on all ${r.count} clips`, { small: "Each clip can still be changed on its own" });
    await muLoad(d.id, true);
  });
  renderMuRun();
}
function renderMuRun() {
  const box = $("#mu-run"), d = mu.detail;
  if (!box || !d) return;
  const est = d.estimates?.[mu.s.method] || {};
  const j = d.job;
  if (d.state === "wait" || d.state === "now") {
    box.innerHTML = `<div class="mu-progress"><div class="bar"><i style="width:${Math.round((j?.pct || 0) * 100)}%"></i></div>
      <p>${d.state === "wait" ? "Waiting its turn" : `${j?.sample ? "Trying 3 seconds" : "Muting"} · frame ${j?.done || 0} of ${j?.total || "…"}${j?.left != null ? ` · ${muDur(j.left)} left` : ""}`}</p>
      <button class="btn" id="mu-stop-one">Stop</button></div>`;
    $("#mu-stop-one").onclick = async () => { await api("/api/mute/stop", { ids: [d.id] }); await muRefresh(); };
    return;
  }
  box.innerHTML = `${d.error ? `<p class="bad-t">The last try stopped: ${esc(d.error)}</p>` : ""}
    <button class="btn wide" id="mu-try" title="3 seconds from the moment shown, to play before muting it all">${icon("film")} Try 3 seconds · ${muDur(est.sample)}</button>
    <button class="btn primary wide" id="mu-go">${icon("check")} Mute this clip · ${muDur(est.clip)}</button>`;
  paintIcons(box);
  $("#mu-try").onclick = () => muRun([d.id], true);
  $("#mu-go").onclick = () => muRun([d.id], false);
}
async function muSaveSettings() {
  const d = mu.detail;
  if (!d) return;
  const r = await api(`/api/mute/file/${d.id}/settings`, mu.s, { method: "PUT" }).catch(() => null);
  if (r) { d.settings = r.settings; d.mine = r.mine; }
}
