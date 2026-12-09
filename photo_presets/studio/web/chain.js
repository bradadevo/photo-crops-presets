/* The chain, said the same everywhere (docs/plans/looks-clarity.md):
     As shot (the photo file, never changed)  →  Your edit (your light, color, crop, removals)  →  Looks
   Each look says what it was made from, and when Your edit changed after it was made ("Update"). */

const YOUR_EDIT = "Your edit";
/* a picture's name as shown: the photo's own picture to edit is "Your edit" (the server calls it "Original") */
const nameOf = (s) => !s ? "" : s.look === "Original" ? YOUR_EDIT : s.look;
const isEdit = (s) => !!s && s.look === "Original";
/* this photo's edit (the one looks are made from), if it has anything in it */
const editOf = (pid) => st.slots.find((s) => s.photo === pid && isEdit(s) && s.state === "done" && s.edited) || null;
const staleSlots = (pid) => st.slots.filter((s) => s.state === "done" && s.stale && (pid == null || s.photo === pid));

/* what's in an edit, in a few words: "Exposure −0.60 ev · Warmth +0.50 · cropped · 1 thing removed" */
function editSummary(s) {
  if (!s) return "";
  const out = [];
  const names = {};
  if (typeof SLIDERS !== "undefined") for (const rows of Object.values(SLIDERS)) for (const [k, label, , , , unit] of rows) names[k] = [label, unit];
  if (typeof ADVANCED !== "undefined") for (const [, , rows] of ADVANCED) for (const [k, label, , , , unit] of rows || []) names[k] = [label, unit];
  const a = s.adjust || {}, def = typeof ADJ_DEFAULT !== "undefined" ? ADJ_DEFAULT : {};
  for (const [k, v] of Object.entries(a)) {
    if (!names[k] || typeof v !== "number" || Math.abs(v - (def[k] ?? 0)) < 1e-6) continue;
    const [label, unit] = names[k];
    out.push(`${label} ${typeof fmtVal === "function" ? fmtVal(k, v, unit) : v}`.replace(/(^|\s)-(\d)/, "$1−$2"));
  }
  const e = s.edits || {};
  if (e.crop || e.angle) out.push("cropped");
  if (e.removals?.length) out.push(`${plural(e.removals.length, "thing")} removed`);
  if (e.areas?.length) out.push(`${plural(e.areas.length, "part")} adjusted`);
  if (e.background) out.push("new background");
  return out.join(" · ");
}

/* the line at the top of the Edit panel: what you're changing, what it's made from, and that it's saved */
let savedAt = 0, savedTimer = null;
function markSaved() {
  savedAt = Date.now();
  const el = $("#e-saved");
  if (el) { el.textContent = "Saved ✓"; el.classList.add("now"); }
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => $("#e-saved")?.classList.remove("now"), 1600);
}
function editingHead(cur, photo) {
  const name = esc(photo?.name || "");
  const saved = `<span class="e-saved${Date.now() - savedAt < 1600 ? " now" : ""}" id="e-saved" title="Every change is saved by itself, at once">${savedAt ? "Saved ✓" : "Saves by itself"}</span>`;
  if (isEdit(cur)) {
    return `<div class="e-what"><span class="e-k">Editing</span><b>${YOUR_EDIT}</b><span class="e-of">of ${name}</span>${saved}</div>
      <p class="e-says">${cur.edited ? "Your changes to the photo. Looks you make can go on top of them." : "The photo, ready for your changes. Nothing is changed yet."}
        <span class="faint">${name} itself is never changed.</span></p>`;
  }
  const base = cur.from_edit ? editOf(cur.photo) : null;
  return `<div class="e-what"><span class="e-k">Editing</span><b>${esc(cur.look)}</b><span class="e-of">of ${name}</span>${saved}</div>
    <p class="e-says">Made from <b>${cur.from_edit ? YOUR_EDIT : "As shot"}</b>.${cur.from_edit ? ` <button class="linkish" id="e-go-edit">Change ${YOUR_EDIT}</button>` : ""}
      These sliders change <b>${esc(cur.look)}</b> only.</p>
    ${cur.stale ? `<div class="e-stale">${YOUR_EDIT} changed after this look was made. <button class="btn small primary" data-update="${cur.id}">Update ${esc(cur.look)}</button></div>` : ""}
    ${cur.from_edit && !cur.stale && base ? `<details class="e-under"><summary>What's under this look</summary><p>${esc(editSummary(base) || "Your edit")}</p></details>` : ""}`;
}
function bindEditingHead(pane, cur) {
  $("#e-go-edit", pane)?.addEventListener("click", () => {
    const e = st.slots.find((s) => s.photo === cur.photo && isEdit(s) && s.state === "done");
    if (e) { select(e.id); st.tab = "edit"; render(); } else editPhoto(cur.photo);
  });
  $$("[data-update]", pane).forEach((b) => b.addEventListener("click", () => updateLooks([+b.dataset.update])));
}

/* Update: looks made from an older Your edit, made again on it as it is now (their own sliders and edits kept) */
async function updateLooks(ids) {
  if (!ids.length) return;
  const t = toast(ids.length === 1 ? `Updating ${nameOf(slotById(ids[0]))} with ${YOUR_EDIT}…` : `Updating ${ids.length} looks with ${YOUR_EDIT}…`,
    { sticky: true, spin: true, small: "Their own sliders and edits are kept" });
  try {
    for (const id of ids) {
      const s = await api(`/api/slots/${id}/update`, {});
      const i = st.slots.findIndex((x) => x.id === id);
      if (i >= 0) st.slots[i] = s;
      viewerSig = ""; editSig = ""; render();
    }
    t.done(ids.length === 1 ? "Updated" : `${ids.length} looks updated`, `They're on ${YOUR_EDIT} as it is now`);
  } catch (e) { t.fail(e.message || "Couldn't update"); }
  refresh();
}

/* Start over: Your edit back to the photo as shot (undo puts it back) */
async function startOver(cur) {
  const before = snapshot(cur);
  const s = await api(`/api/slots/${cur.id}/edit`, { adjust: {}, edits: {} });
  pushHist({ type: "slot", sid: cur.id, before, after: snapshot(s) });
  st.areaSel = null; st.textSel = null; updateSlot(s);
  toast(`${YOUR_EDIT} is back to the photo as shot`, { action: { label: "Undo", run: () => undo() } });
}

/* the strip's first tile: As shot, the photo file itself (locked) */
function paintAsShot() {
  const strip = $("#strip");
  if (!strip) return;
  let t = $("#as-shot");
  const p = st.photos.find((x) => x.id === st.activePhoto);
  if (!p) { t?.remove(); return; }
  if (!t) {
    t = document.createElement("button");
    t.id = "as-shot"; t.className = "tile as-shot"; t.setAttribute("role", "option");
    t.innerHTML = `<img alt="" draggable="false"><span class="lock">${icon("lock")}</span><span class="name">As shot</span><span class="from">your file</span>`;
    t.onclick = () => { st.current = null; st.tool = null; st.survey = []; st.view = "single"; render(); };
    strip.before(t);
    paintIcons(t);
  }
  const src = `/img/photo/${p.id}/view.jpg`;
  if (t.querySelector("img").getAttribute("src") !== src) t.querySelector("img").src = src;
  t.title = `${p.name}: your photo as shot. It is never changed.`;
  t.classList.toggle("on", st.current == null && st.view !== "grid");
}

/* the 3 steps, under the photo, until the first export (then under ⓘ) */
function stepsLine() {
  if (store.get("stepsDone", false)) return "";
  const pid = st.activePhoto;
  const edited = !!editOf(pid), looks = st.slots.some((s) => s.photo === pid && !isEdit(s) && s.state === "done");
  const now = looks ? 3 : edited || st.slots.some((s) => s.photo === pid && isEdit(s)) ? 2 : 1;
  const step = (n, html) => `<span class="${n === now ? "now" : n < now ? "done" : ""}"><b>${n < now ? "✓" : n}</b>${html}</span>`;
  return `<div class="steps-line" id="steps-line" aria-label="The steps">
    ${step(1, "Edit <small>(optional)</small>")}<i>→</i>${step(2, "Add looks")}<i>→</i>${step(3, "Export <small>any time</small>")}</div>`;
}

/* Drag a style from Styles onto the looks at the bottom (or onto the photo): it's made for this photo, from what
   "Make looks from" says (Your edit or As shot), in the framing chosen. One at a time, as many as you like. */
const STYLE_TYPE = "application/x-vs-style";
function styleDragStart(e, name) {
  e.dataTransfer.setData(STYLE_TYPE, name);
  e.dataTransfer.setData("text/plain", name);
  e.dataTransfer.effectAllowed = "copy";
  tryOff?.();
  const from = editOf(st.activePhoto) && st.fromEdits ? YOUR_EDIT : "As shot";
  document.body.classList.add("style-drag");
  const wrap = $("#strip-wrap");
  if (wrap) wrap.dataset.drop = `Drop to make ${name === "Original" ? YOUR_EDIT : name} (from ${from})`;
}
function styleDragEnd() {
  document.body.classList.remove("style-drag");
  $$(".drop-on").forEach((x) => x.classList.remove("drop-on"));
}
function styleDropZone(e) {
  const t = e.target.closest?.("#strip-wrap, #frame, #viewer");
  return t ? (t.id === "viewer" ? $("#frame") || t : t) : null;
}
document.addEventListener("dragover", (e) => {
  if (![...(e.dataTransfer?.types || [])].includes(STYLE_TYPE)) return;
  const z = styleDropZone(e);
  $$(".drop-on").forEach((x) => { if (x !== z) x.classList.remove("drop-on"); });
  if (z) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; z.classList.add("drop-on"); }
  else e.dataTransfer.dropEffect = "none";
});
async function styleDrop(e) {
  const name = e.dataTransfer.getData(STYLE_TYPE);
  const z = styleDropZone(e);
  styleDragEnd();
  if (!name || !z || !st.activePhoto) return;
  if (name === "Original") { editPhoto(st.activePhoto); return; }
  const keep = st.scope;
  st.scope = "one";   // (dropped: this photo, the one you see)
  try { await make({ looks: [name] }); } finally { st.scope = keep; }
  toast(`Making ${name}`, { small: `From ${editOf(st.activePhoto) && st.fromEdits ? YOUR_EDIT : "As shot"} · it's in the strip below` });
}
