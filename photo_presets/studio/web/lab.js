/* VS Digital Pro Studio: the Stops Lab. One of your evaluated photos, redrawn live on the graphics card at other
   settings: what a stop of light, an aperture or a shutter speed actually does to it. The server measured the
   scene once (lab.py: who is in it and how far everything was, in meters); here:
   - exposure: the light of the scene (EV) x shutter x ISO / aperture², against the original's, in stops; pure
     white clips and zebras stripe it;
   - depth of field: each pixel's blur circle from the thin-lens formula at its distance, minus the blur the
     original already had (the Lab can blur, never sharpen: places that would be sharper than the original are
     hatched in the focus view);
   - motion: each player smeared by speed x shutter / distance x focal length (across the frame, or toward you);
     or panning: the players held still and the background streaked;
   - grain: ISO above the original's adds noise in proportion (a smaller sensor more).
   Loaded after app.js and pregame-learn.js (for the term explanations). */

const LAB_SHUTTERS = [30, 40, 50, 60, 80, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000];
const LAB_STOPS = [1.4, 1.6, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 14, 16, 18, 20, 22];
const LAB_ISOS = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 16000, 20000, 25600, 32000, 40000, 51200];
const LAB_SPEEDS = [[0, "Standing"], [1.5, "Walking"], [3, "Jogging"], [5, "Running"], [8, "Sprinting"]];
const LAB_COC = { ff: 0.02, apsc: 0.013 };  // mm: sharp when looked at closely (as Evaluate and Pregame judge it)

const lab = { meta: null, gl: null, state: null, depth: null, ids: null, small: null, raf: 0, coach: null, challenge: null };

function labScenarios(m, preset) {
  // brightest to darkest: the day running out. Field lights and the gym are checked against real youth games
  // (EV 5.6-6.6 under field lights, 7.3-7.7 in a gym); a lit high-school stadium is often a stop brighter.
  const s = [{ id: "noon", label: "Noon sun", short: "Noon", ev: 15 }, { id: "late", label: "Late afternoon sun", short: "Late sun", ev: 14 },
    { id: "overcast", label: "Overcast", short: "Overcast", ev: 12.5 }, { id: "dusk", label: "Dusk, before the lights", short: "Dusk", ev: 10 },
    { id: "gym", label: "Gym", short: "Gym", ev: 7.5 }, { id: "stadium", label: "Field lights at night", short: "Lights", ev: 6.5 }];
  s.unshift({ id: "own", label: "This photo's own light", short: "As shot", ev: m.ev, own: true });
  if (preset?.ev != null) s.unshift({ id: "pregame", label: "Your Shot Hero light", short: "Shot Hero", ev: preset.ev, own: true });
  return s;
}
const labNear = (list, x) => list.reduce((a, b) => Math.abs(Math.log2(b / x)) < Math.abs(Math.log2(a / x)) ? b : a);
const labSh = (t) => t >= 1 ? `${t}s` : `1/${labNear(LAB_SHUTTERS, 1 / t)}s`;

async function openLab(fid, preset = null) {
  const wait = toast("Getting the Stops Lab ready", { sticky: true, spin: true, small: "Finding the players and how far everything was (a few seconds, once per photo)" });
  let m;
  try { m = await api(`/api/lab/${fid}`, {}); } catch { wait.close(); return; }
  wait.close();
  if (!m.f_mm) { toast("This photo doesn't say its focal length", { bad: true, small: "The Lab needs it to work out distances and blur" }); return; }
  lab.meta = m;
  const scen = labScenarios(m, preset);
  const own = m.exif;
  lab.state = { t: preset?.t || own.t, n: preset?.n || own.n, iso: own.iso, auto: !!preset, autoMax: 12800,
    scen: scen[0].id, scens: scen, speed: 3, dir: "across", pan: false, focus: m.focus, zebras: false, zone: false, inspect: false, original: false, split: null };
  if (lab.state.auto) lab.state.iso = labAutoIso();
  labBuild();
  await labLoad(fid);
  labRender();
}

function labBuild() {
  let box = $("#lab");
  if (!box) { box = document.createElement("div"); box.id = "lab"; box.className = "lab"; document.body.appendChild(box); }
  const m = lab.meta, s = lab.state;
  box.hidden = false;
  box.innerHTML = `<header class="lab-top"><div><h1>Stops Lab</h1><span class="faint">${esc(m.name)} · shot at ${labSh(m.exif.t)}, f/${m.exif.n}, ISO ${m.exif.iso}, ${m.f_mm}mm${m.crop > 1.2 ? " (APS-C)" : ""}</span></div>
      <span style="flex:1"></span><span class="faint lab-hint">Click the photo to focus there · hold <kbd>Space</kbd> for the original</span>
      <button class="icon-btn" id="lab-x" title="Close (Esc)">${icon("x")}</button></header>
    <div class="lab-body">
      <div class="lab-stage"><div class="lab-scroll${s.inspect ? " inspect" : ""}" id="lab-scroll"><div class="lab-frame"><canvas id="lab-canvas" width="${m.w}" height="${m.h}"></canvas>
          <div class="lab-split" id="lab-split" hidden><span class="l">Original</span><i></i><span class="r">Your settings</span></div></div></div>
        <div class="lab-ruler" id="lab-ruler"></div>
        <div class="lab-viewbar">
          <label class="lab-chk"><input type="checkbox" id="lab-zebra" ${s.zebras ? "checked" : ""}> <button class="pg-term" data-term="zebras">Zebras</button></label>
          <label class="lab-chk"><input type="checkbox" id="lab-zone" ${s.zone ? "checked" : ""}> Show the <button class="pg-term" data-term="zone">sharp zone</button></label>
          <label class="lab-chk"><input type="checkbox" id="lab-inspect" ${s.inspect ? "checked" : ""}> Inspect (1 pixel = 1 pixel)</label>
          <label class="pg-switch"><input type="checkbox" id="lab-cmp" ${s.split != null ? "checked" : ""}><span></span> Before / after</label>
          <span style="flex:1"></span><button class="btn ghost sm" id="lab-orig" title="Hold to see the original photo">Hold: original</button></div></div>
      <aside class="lab-side" id="lab-side"></aside>
    </div>`;
  paintIcons(box);
  $("#lab-x").onclick = closeLab;
  $("#lab-zebra").onchange = (e) => { s.zebras = e.target.checked; labRender(); };
  $("#lab-zone").onchange = (e) => { s.zone = e.target.checked; labRender(); };
  const splitAt = (x) => { s.split = Math.max(0.02, Math.min(0.98, x)); const el = $("#lab-split"); el.hidden = false; el.style.left = `${s.split * 100}%`; labRender(); };
  $("#lab-cmp").onchange = (e) => { if (e.target.checked) splitAt(0.5); else { s.split = null; $("#lab-split").hidden = true; labRender(); } };
  $("#lab-split").onpointerdown = (e) => {
    e.preventDefault(); e.stopPropagation();
    const r = $("#lab-canvas").getBoundingClientRect(), mv = (ev) => splitAt((ev.clientX - r.left) / r.width);
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  };
  if (s.split != null) splitAt(s.split);
  $("#lab-inspect").onchange = (e) => { s.inspect = e.target.checked; $("#lab-scroll").classList.toggle("inspect", s.inspect); };
  const hold = (on) => { s.original = on; labRender(); };
  $("#lab-orig").onpointerdown = () => hold(true);
  $("#lab-orig").onpointerup = $("#lab-orig").onpointerleave = () => s.original && hold(false);
  $("#lab-canvas").onclick = (e) => {
    const r = e.target.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * m.w), y = Math.floor((e.clientY - r.top) / r.height * m.h);
    const d = labDepthAt(x, y);
    if (d) { s.focus = d; labRender(); labToastFocus(x, y, d); }
  };
  box.onclick = (e) => {
    const t = e.target.closest("[data-term]");
    if (t) { e.preventDefault(); e.stopPropagation(); lab.coach = t.dataset.term; labSide(); }
  };
  if (!lab.keys) {
    lab.keys = true;
    document.addEventListener("keydown", (e) => {
      if (!$("#lab") || $("#lab").hidden) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); if (lab.coach) { lab.coach = null; labSide(); } else closeLab(); }
      if (e.key === " " && !e.repeat && !e.target.closest("input, select")) { e.preventDefault(); e.stopImmediatePropagation(); lab.state.original = true; labRender(); }
    }, true);
    document.addEventListener("keyup", (e) => {
      if (e.key === " " && $("#lab") && !$("#lab").hidden && lab.state.original) { lab.state.original = false; labRender(); }
    }, true);
  }
}

function closeLab() { if (lab.state) lab.state.split = null; const b = $("#lab"); if (b) { b.hidden = true; b.innerHTML = ""; } lab.gl = null; lab.challenge = null; lab.coach = null; }

function labToastFocus(x, y, d) {
  const id = lab.ids ? lab.ids[y * lab.meta.w + x] : 0;
  toast(`Focused at ${d.toFixed(1)} m`, { small: id ? `On ${labWho(id - 1)}` : "On the ground or background there" });
}
function labWho(i) {
  const p = lab.meta.people[i];
  if (!p) return "someone";
  const faced = lab.meta.people.map((q, k) => ({ q, k })).filter((x) => x.q.face).sort((a, b) => a.q.d - b.q.d);
  const rank = faced.findIndex((x) => x.k === i);
  return rank === 0 ? "the nearest player" : rank === 1 ? "the next player back" : `a player about ${p.d.toFixed(0)} m away`;
}

// Loading: the photo, the depth (log meters) and who is where, as textures, and CPU copies for clicks and stats ----
function labImg(src) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }); }
async function labLoad(fid) {
  const [photo, depth, ids] = await Promise.all(["photo.jpg", "depth.png", "ids.png"].map((n) => labImg(`/img/lab/${fid}/${n}?v=1`)));
  const m = lab.meta, read = (img, w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
  const dd = read(depth, m.w, m.h), id = read(ids, m.w, m.h);
  lab.depth = new Uint8Array(m.w * m.h); lab.ids = new Uint8Array(m.w * m.h);
  for (let k = 0; k < m.w * m.h; k++) { lab.depth[k] = dd[k * 4]; lab.ids[k] = id[k * 4]; }
  const sw = 256, sh = Math.round(256 * m.h / m.w);
  lab.small = { w: sw, h: sh, px: read(photo, sw, sh) };
  labGL(photo, depth, ids);
}
function labDepthAt(x, y) {
  const m = lab.meta;
  if (!lab.depth || x < 0 || y < 0 || x >= m.w || y >= m.h) return null;
  return m.depth.lo * (m.depth.hi / m.depth.lo) ** (lab.depth[y * m.w + x] / 255);
}

// The graphics card ---------------------------------------------------------------------------------
const LAB_VS = `attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const LAB_COMMON = `precision highp float;
uniform sampler2D uDepth; uniform vec2 uSize; uniform float uF, uPx, uN, uS, uN0, uS0, uLo, uHi;
float depthAt(vec2 uv){ return uLo * pow(uHi / uLo, texture2D(uDepth, uv).r); }
float coc(float d, float N, float s){ return (uF * uF) / (N * (s * 1000.0 - uF)) * abs(d - s) / d / uPx; }
float extra(float d){ float a = coc(d, uN, uS), b = coc(d, uN0, uS0); return min(0.5 * sqrt(max(0.0, a * a - b * b)), 60.0); }
`;
// pass 1: depth of field (a gather that never smears a sharp subject over the blurred background behind it)
const LAB_DOF = LAB_COMMON + `uniform sampler2D uPhoto; varying vec2 v;
void main(){
  float r = extra(depthAt(v));
  vec3 acc = texture2D(uPhoto, v).rgb; float ws = 1.0;
  if (r > 0.6) {
    for (int i = 0; i < 72; i++) {
      float fi = float(i) + 0.5; float rr = sqrt(fi / 72.0) * r; float a = fi * 2.39996;
      vec2 q = v + vec2(cos(a), sin(a)) * rr / uSize;
      float w = clamp(extra(depthAt(q)) - rr + 1.0, 0.0, 1.0);
      acc += texture2D(uPhoto, q).rgb * w; ws += w;
    }
  }
  gl_FragColor = vec4(acc / ws, 1.0);
}`;
// pass 2: motion (or panning), exposure, grain, zebras and the sharp-zone view
const LAB_FINAL = LAB_COMMON + `uniform sampler2D uDof, uIds, uPhoto; varying vec2 v;
uniform int uCount; uniform vec4 uMove[12]; uniform float uPan; uniform vec2 uPanV;
uniform float uGain, uNA, uNB, uZebra, uZone, uOrig, uCoc, uSplit;
float idAt(vec2 uv){ return floor(texture2D(uIds, uv).r * 255.0 + 0.5); }
bool held(float id){ for (int i = 0; i < 12; i++) { if (i >= uCount) break; if (abs(id - float(i + 1)) < 0.5 && uMove[i].z > 1.5) return true; } return false; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float gauss(vec2 p){ float u1 = max(hash(p), 1e-4), u2 = hash(p + 17.31); return sqrt(-2.0 * log(u1)) * cos(6.28318 * u2); }
void main(){
  if (uOrig > 0.5 || v.x < uSplit) { gl_FragColor = texture2D(uPhoto, v); return; }
  vec3 base = texture2D(uDof, v).rgb;
  vec3 col = base;
  float me = idAt(v);
  if (uPan > 0.5) {
    if (!held(me)) { vec3 a = vec3(0.0); float n = 0.0;
      for (int k = 0; k < 24; k++) { float u = (float(k) + 0.5) / 24.0 - 0.5; vec2 q = v - uPanV * u / uSize;
        float bg = held(idAt(q)) ? 0.0 : 1.0; a += texture2D(uDof, q).rgb * bg; n += bg; }
      if (n > 0.5) col = a / n; }
  } else {
    float best = 0.0; vec3 bc = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      if (i >= uCount) break;
      vec4 mv = uMove[i];  // across: xy = smear (px), z = 0; toward: xy = center (uv), z = 1, w = growth
      if (mv.z < 0.5 && length(mv.xy) < 0.75) continue;
      if (mv.z > 0.5 && mv.w < 0.0005) continue;
      float a = 0.0; vec3 c = vec3(0.0);
      for (int k = 0; k < 16; k++) {
        float u = (float(k) + 0.5) / 16.0 - 0.5;
        vec2 q = mv.z < 0.5 ? v - mv.xy * u / uSize : mv.xy + (v - mv.xy) / (1.0 + mv.w * u);
        float hit = abs(idAt(q) - float(i + 1)) < 0.5 ? 1.0 : 0.0;
        a += hit; c += texture2D(uDof, q).rgb * hit;
      }
      a /= 16.0;
      if (a > best) { best = a; bc = c / max(a * 16.0, 1.0); }
    }
    if (best > 0.0) col = mix(base, bc, best);
  }
  vec3 lin = pow(col, vec3(2.2)) * uGain;
  float peak = max(lin.r, max(lin.g, lin.b));
  float l = dot(lin, vec3(0.2126, 0.7152, 0.0722));
  float s = uNA * sqrt(max(l, 0.0)) + uNB;
  vec2 g = gl_FragCoord.xy;
  lin += s * gauss(g) + s * 0.55 * vec3(gauss(g + 3.1), gauss(g + 7.7), gauss(g + 11.3));
  vec3 o = pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2));
  if (uZone > 0.5) {
    float d = depthAt(v); float cn = coc(d, uN, uS) * uPx, c0 = coc(d, uN0, uS0) * uPx;
    if (cn <= uCoc) o = mix(o, vec3(0.2, 0.85, 0.55), 0.28);
    if (cn <= uCoc && c0 > uCoc * 1.5 && mod(g.x - g.y, 14.0) < 4.0) o = mix(o, vec3(0.98, 0.75, 0.15), 0.7);
  }
  if (uZebra > 0.5 && dot(clamp(lin, 0.0, 1.0), vec3(0.299, 0.587, 0.114)) >= 0.99 && mod(g.x + g.y, 16.0) < 8.0) o = mix(o, vec3(0.0), 0.55);
  gl_FragColor = vec4(o, 1.0);
}`;

function labGL(photo, depth, ids) {
  const cv = $("#lab-canvas"), m = lab.meta;
  const gl = cv.getContext("webgl", { preserveDrawingBuffer: false, antialias: false });
  if (!gl) { toast("This Mac's graphics can't run the Lab here", { bad: true }); return; }
  const prog = (fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, LAB_VS], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p); return p;
  };
  const tex = (img, nearest) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (img) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, m.w, m.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const dofTex = tex(null, false), fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dofTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  try {
    lab.gl = { gl, dof: prog(LAB_DOF), fin: prog(LAB_FINAL), photo: tex(photo, false), depth: tex(depth, false), ids: tex(ids, true), dofTex, fb, buf };
  } catch (x) { console.error(x); toast("The Lab couldn't start its drawing", { bad: true, small: String(x).slice(0, 120) }); }
}

// The numbers ----------------------------------------------------------------------------------------
function labEv() { return lab.state.scens.find((x) => x.id === lab.state.scen).ev; }
/** Stops brighter (+) or darker (−) than a correct exposure, at these settings in this light. */
function labDelta(iso = lab.state.iso) {
  const m = lab.meta, s = lab.state, o = m.exif;
  return (labEv() - m.ev) + Math.log2(s.t / o.t) + Math.log2(iso / o.iso) - 2 * Math.log2(s.n / o.n);
}
function labAutoIso() {
  const iso = lab.state.iso * 2 ** -labDelta();
  return Math.max(100, Math.min(lab.state.autoMax, iso));
}
function labZone(n = lab.state.n, s = lab.state.focus) {
  const m = lab.meta, f = m.f_mm, c = LAB_COC[m.sensor];
  const H = (f * f / (n * c) + f) / 1000;
  return [H * s / (H + s), s < H ? H * s / (H - s) : Infinity];
}
function labMetrics() {
  const m = lab.meta, s = lab.state, faced = m.people.filter((p) => p.face).sort((a, b) => a.d - b.d);
  const subject = faced.reduce((a, p) => !a || Math.abs(p.d - m.focus) < Math.abs(a.d - m.focus) ? p : a, null) || m.people[0];
  const [near, far] = labZone();
  const move = (d) => s.dir === "across" ? s.speed * s.t / d * m.f_px : 0;
  const cocPx = (d, n, f) => (m.f_mm * m.f_mm) / (n * (f * 1000 - m.f_mm)) * Math.abs(d - f) / d / m.pixel_mm;
  const iso = s.iso, delta = labDelta();
  const comfy = m.sensor === "ff" ? 6400 : 3200;
  const gain = 2 ** delta;
  let clipped = 0;
  if (lab.small) { const px = lab.small.px; for (let k = 0; k < px.length; k += 4) { const y = (0.299 * px[k] + 0.587 * px[k + 1] + 0.114 * px[k + 2]) / 255; if (y ** 2.2 * gain >= 0.99) clipped++; } clipped /= px.length / 4; }  // (as Evaluate counts it: brightness 254 of 255 and up)
  const motion = subject ? (s.dir === "across" ? move(subject.d) : s.speed * s.t / subject.d * (subject.box[3] - subject.box[1]) * m.h * 0.5) : 0;
  const pan = subject ? s.speed * s.t / subject.d * m.f_px : 0;
  const notable = faced.filter((p) => p.d <= 3 * (subject?.d || 1)).slice(0, 4);
  return { delta, iso, comfy, clipped, near, far, subject, notable, motion: s.pan ? 0 : motion, pan: s.pan ? pan : 0,
    bg: cocPx(60, s.n, s.focus) / 2, lensOk: s.n >= (m.lens_max || 1) - 0.05, inZone: (p) => p.d >= near && p.d <= far };
}

// Drawing ------------------------------------------------------------------------------------------
function labRender() {
  if (lab.raf) return;
  lab.raf = requestAnimationFrame(() => { lab.raf = 0; if (lab.state.auto) lab.state.iso = labAutoIso(); labDraw(); labSide(); labRuler(); });
}
function labDraw() {
  const G = lab.gl, m = lab.meta, s = lab.state;
  if (!G) return;
  const { gl } = G;
  gl.viewport(0, 0, m.w, m.h);
  const set = (p) => {
    gl.useProgram(p);
    const loc = gl.getAttribLocation(p, "p"); gl.bindBuffer(gl.ARRAY_BUFFER, G.buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n) => gl.getUniformLocation(p, n);
    gl.uniform2f(u("uSize"), m.w, m.h); gl.uniform1f(u("uF"), m.f_mm); gl.uniform1f(u("uPx"), m.pixel_mm);
    gl.uniform1f(u("uN"), s.n); gl.uniform1f(u("uS"), s.focus); gl.uniform1f(u("uN0"), m.exif.n); gl.uniform1f(u("uS0"), m.focus);
    gl.uniform1f(u("uLo"), m.depth.lo); gl.uniform1f(u("uHi"), m.depth.hi);
    return u;
  };
  const bind = (unit, t, name, u) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u(name), unit); };
  // pass 1
  gl.bindFramebuffer(gl.FRAMEBUFFER, G.fb);
  let u = set(G.dof); bind(0, G.photo, "uPhoto", u); bind(1, G.depth, "uDepth", u);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  // pass 2
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  u = set(G.fin); bind(0, G.dofTex, "uDof", u); bind(1, G.depth, "uDepth", u); bind(2, G.ids, "uIds", u); bind(3, G.photo, "uPhoto", u);
  const mv = new Float32Array(48);
  const followed = labMetrics().notable.map((p) => p.d);
  m.people.slice(0, 12).forEach((p, i) => {
    if (s.pan) { mv[i * 4 + 2] = p.face && followed.includes(p.d) ? 2 : 0; return; }
    if (s.dir === "across") { mv[i * 4] = s.speed * s.t / p.d * m.f_px; mv[i * 4 + 2] = 0; }
    else { mv[i * 4] = (p.box[0] + p.box[2]) / 2; mv[i * 4 + 1] = 1 - (p.box[1] + p.box[3]) / 2; mv[i * 4 + 2] = 1; mv[i * 4 + 3] = s.speed * s.t / p.d; }
  });
  gl.uniform1i(u("uCount"), Math.min(12, m.people.length)); gl.uniform4fv(u("uMove"), mv);
  const M = labMetrics();
  gl.uniform1f(u("uPan"), s.pan ? 1 : 0); gl.uniform2f(u("uPanV"), M.pan, 0);
  gl.uniform1f(u("uGain"), 2 ** M.delta);
  // grain added above the original's own: variance grows with the gain (ISO), a smaller sensor more, fewer pixels less
  const g0 = m.exif.iso / 100, g = s.iso / 100, extraG = Math.max(0, g - g0), k = (m.sensor === "ff" ? 1 : 1.45) / Math.max(1, m.full[0] / m.w) ** 0.5;
  gl.uniform1f(u("uNA"), 0.0085 * Math.sqrt(extraG) * k); gl.uniform1f(u("uNB"), 0.00012 * extraG * k);
  gl.uniform1f(u("uZebra"), s.zebras ? 1 : 0); gl.uniform1f(u("uZone"), s.zone ? 1 : 0); gl.uniform1f(u("uOrig"), s.original ? 1 : 0);
  gl.uniform1f(u("uSplit"), s.split == null ? -1 : s.split);
  gl.uniform1f(u("uCoc"), LAB_COC[m.sensor]);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

// The distance ruler: the sharp zone against where everyone was ---------------------------------------
function labRuler() {
  const box = $("#lab-ruler"), m = lab.meta, s = lab.state;
  if (!box) return;
  const [near, far] = labZone(), lo = 1, hi = 100, x = (d) => (Math.log(Math.max(lo, Math.min(hi, d)) / lo) / Math.log(hi / lo) * 100).toFixed(2);
  const faced = m.people.filter((p) => p.face);
  box.innerHTML = `<div class="lab-rbar"><span class="zone" style="left:${x(near)}%;width:${Math.max(0.4, x(far === Infinity ? hi : far) - x(near))}%"></span>
    ${[1, 2, 5, 10, 20, 50, 100].map((d) => `<span class="tick" style="left:${x(d)}%"><i></i>${d} m</span>`).join("")}
    ${faced.map((p) => `<span class="who ${p.d >= near && p.d <= far ? "in" : "out"}" style="left:${x(p.d)}%" title="${esc(`A player at ${p.d.toFixed(1)} m: ${p.d >= near && p.d <= far ? "inside" : "outside"} the sharp zone`)}"></span>`).join("")}
    <span class="focus" style="left:${x(s.focus)}%"></span></div>
    <div class="lab-rsay"><b>Sharp zone ${near.toFixed(1)}–${far === Infinity ? "∞" : far.toFixed(1)} m</b> (${far === Infinity ? "to infinity" : `${((far - near) * 100).toFixed(0)} cm deep`}) · focused at ${s.focus.toFixed(1)} m · dots are the players${m.measured ? "" : " · distances estimated"}</div>`;
}

// The controls and the coach ------------------------------------------------------------------------
const labLink = (t) => typeof pgLinked === "function" ? pgLinked(t) : esc(t);
/** The side panel: the controls are built once (so a slider keeps working while you drag it); the numbers,
 *  the meter, the coach and the challenge are refreshed on every change. */
function labSide() {
  const box = $("#lab-side"), m = lab.meta, s = lab.state;
  if (!box) return;
  if (!box.dataset.built) {
    box.dataset.built = "1";
    box.innerHTML = `<div id="lab-coachbox"></div><div id="lab-chbox"></div>
    ${localStorage.getItem("lab-intro") ? "" : `<section class="lab-card lab-intro" id="lab-intro"><h3>How to use the Lab</h3>
      <ol><li><b>Pick a light</b> below: the photo goes as dark as that light would make it at the same settings.</li>
      <li><b>Win the stops back</b> with the shutter, the aperture or the ISO, and watch what each one costs: blur, a thin sharp zone, or grain.</li>
      <li><b>Turn on Before / after</b> under the photo and drag the line to compare.</li></ol>
      <button class="btn sm" id="lab-introx">Got it</button></section>`}
    <section class="lab-card"><h3>The light</h3>
      <div class="lab-lights" id="lab-lights">${s.scens.map((x) => `<button data-scen="${x.id}" class="${x.own ? "own" : ""}" style="--ev:${x.ev}" title="${esc(x.label)}, EV ${x.ev.toFixed(1)}"><i></i><b>${esc(x.short)}</b><small>EV ${x.ev.toFixed(1)}</small></button>`).join("")}</div>
      <p class="lab-light-say" id="lab-lsay"></p></section>
    <section class="lab-card"><h3>The <button class="pg-term" data-term="triangle">exposure triangle</button></h3>
      <label class="lab-sl"><span>Shutter</span><input type="range" id="lab-t" min="0" max="${LAB_SHUTTERS.length - 1}"><b id="lab-tv"></b></label>
      <label class="lab-sl"><span>Aperture</span><input type="range" id="lab-n" min="0" max="${LAB_STOPS.length - 1}"><b id="lab-nv"></b></label>
      <p class="lab-warn" id="lab-lens" hidden></p>
      <label class="lab-sl"><span>ISO</span><input type="range" id="lab-iso" min="0" max="${LAB_ISOS.length - 1}"><b id="lab-isov"></b></label>
      <label class="lab-chk"><input type="checkbox" id="lab-auto"> <button class="pg-term" data-term="autoiso">Auto ISO</button> (max 12,800)</label>
      <div class="lab-meter" title="Stops brighter or darker than a correct exposure"><span class="mk" id="lab-mk"></span>${[-3, -2, -1, 0, 1, 2, 3].map((k) => `<i style="left:${(k + 3) / 6 * 100}%">${k > 0 ? "+" : ""}${k}</i>`).join("")}</div>
      <p class="lab-meter-say" id="lab-msay"></p>
      <button class="btn ghost sm" id="lab-reset">Back to how it was shot</button></section>
    <section class="lab-card"><h3>The players</h3>
      <div class="seg small lab-seg">${LAB_SPEEDS.map(([v, l]) => `<button data-sp="${v}" title="${v} m/s">${l}</button>`).join("")}</div>
      <div class="seg small lab-seg"><button data-dir="across">Across the frame</button><button data-dir="toward">Straight at you</button></div>
      <label class="lab-chk"><input type="checkbox" id="lab-pan"> Pan with them (the camera follows: they stay sharp, the background streaks)</label></section>
    <section class="lab-card"><h3>What you're seeing</h3><ul class="lab-say" id="lab-say"></ul></section>
    <section class="lab-card"><h3>Challenges</h3><div class="lab-chs" id="lab-chs"></div></section>`;
    paintIcons(box);
    box.querySelectorAll("[data-scen]").forEach((b) => b.onclick = () => { s.scen = b.dataset.scen; labRender(); });
    $("#lab-introx")?.addEventListener("click", () => { localStorage.setItem("lab-intro", "1"); $("#lab-intro").remove(); });
    $("#lab-t").oninput = (e) => { s.t = 1 / LAB_SHUTTERS[+e.target.value]; labRender(); };
    $("#lab-n").oninput = (e) => { s.n = LAB_STOPS[+e.target.value]; labRender(); };
    $("#lab-iso").oninput = (e) => { s.iso = LAB_ISOS[+e.target.value]; labRender(); };
    $("#lab-auto").onchange = (e) => { s.auto = e.target.checked; labRender(); };
    $("#lab-pan").onchange = (e) => { s.pan = e.target.checked; labRender(); };
    $("#lab-reset").onclick = () => { Object.assign(s, { t: m.exif.t, n: m.exif.n, iso: m.exif.iso, auto: false, scen: "own", focus: m.focus }); labRender(); };
    box.querySelectorAll("[data-sp]").forEach((b) => b.onclick = () => { s.speed = +b.dataset.sp; labRender(); });
    box.querySelectorAll("[data-dir]").forEach((b) => b.onclick = () => { s.dir = b.dataset.dir; labRender(); });
  }
  const M = labMetrics();
  const put = (id, i) => { const el = $(id); if (document.activeElement !== el) el.value = i; };
  put("#lab-t", LAB_SHUTTERS.indexOf(labNear(LAB_SHUTTERS, 1 / s.t)));
  put("#lab-n", LAB_STOPS.indexOf(labNear(LAB_STOPS, s.n)));
  put("#lab-iso", LAB_ISOS.indexOf(labNear(LAB_ISOS, s.iso)));
  $("#lab-iso").disabled = s.auto; $("#lab-auto").checked = s.auto; $("#lab-pan").checked = s.pan;
  box.querySelectorAll("[data-scen]").forEach((b) => b.classList.toggle("on", b.dataset.scen === s.scen));
  { const L = s.scens.find((x) => x.id === s.scen), dv = L.ev - m.ev;
    $("#lab-lsay").textContent = Math.abs(dv) < 0.2 ? `${L.label}: EV ${L.ev.toFixed(1)}, the light this photo was taken in.`
      : `${L.label}: EV ${L.ev.toFixed(1)}, ${Math.abs(dv).toFixed(1)} stops ${dv < 0 ? "darker" : "brighter"} than this photo's light (${(2 ** Math.abs(dv)).toFixed(dv > 3 || dv < -3 ? 0 : 1)}x ${dv < 0 ? "less" : "more"} light).`; }
  $("#lab-tv").textContent = labSh(s.t); $("#lab-nv").textContent = `f/${s.n}`; $("#lab-nv").classList.toggle("bad", !M.lensOk);
  $("#lab-isov").textContent = Math.round(s.iso).toLocaleString("en-US");
  $("#lab-lens").hidden = M.lensOk; $("#lab-lens").textContent = `Your lens opens only to f/${m.lens_max}: this is what a faster lens would do.`;
  $("#lab-mk").style.left = `${(Math.max(-3, Math.min(3, M.delta)) + 3) / 6 * 100}%`;
  const ok = Math.abs(M.delta) <= 0.34;
  $("#lab-msay").className = `lab-meter-say ${ok ? "ok" : "bad"}`;
  $("#lab-msay").textContent = ok ? "Exposure right on" : `${Math.abs(M.delta).toFixed(1)} stops too ${M.delta > 0 ? "bright" : "dark"} (${(2 ** Math.abs(M.delta)).toFixed(1)}x)`;
  box.querySelectorAll("[data-sp]").forEach((b) => b.classList.toggle("on", +b.dataset.sp === s.speed));
  box.querySelectorAll("[data-dir]").forEach((b) => b.classList.toggle("on", b.dataset.dir === s.dir));
  $("#lab-say").innerHTML = labCoach(M).map(([lv, t]) => `<li class="${lv}">${labLink(t)}</li>`).join("");
  const coach = lab.coach && typeof PregameLearn !== "undefined" ? PregameLearn.explain(lab.coach, null) : null;
  $("#lab-coachbox").innerHTML = coach ? `<section class="lab-card lab-coach"><header><h3>${esc(coach.title)}</h3><button class="icon-btn sm" id="lab-cx" title="Close">${icon("x")}</button></header><p>${labLink(coach.what)}</p><p class="faint"><b>Picture it:</b> ${esc(coach.picture)}</p>${coach.tryIt ? `<p class="faint"><b>Try it:</b> ${esc(coach.tryIt)}</p>` : ""}</section>` : "";
  const ch = lab.challenge ? LAB_CHALLENGES.find((c) => c.id === lab.challenge) : null;
  const goals = ch ? ch.goals(M, m, s) : [];
  $("#lab-chbox").innerHTML = ch ? `<section class="lab-card lab-ch"><header><h3>${icon("target")} ${esc(ch.title)}</h3><button class="icon-btn sm" id="lab-chx" title="Leave the challenge">${icon("x")}</button></header>
      <p class="faint">${esc(ch.brief)}</p><ul>${goals.map(([g, t]) => `<li class="${g ? "ok" : ""}">${g ? "✓" : "○"} ${labLink(t)}</li>`).join("")}</ul>
      ${goals.every(([g]) => g) ? `<p class="lab-won">Done. ${labLink(ch.lesson)}</p>` : ""}</section>` : "";
  $("#lab-chs").innerHTML = LAB_CHALLENGES.filter((c) => !c.when || c.when(M, m)).map((c) => `<button data-ch="${c.id}" class="${lab.challenge === c.id ? "on" : ""}"><b>${esc(c.title)}</b><small>${esc(c.brief)}</small></button>`).join("");
  paintIcons($("#lab-coachbox")); paintIcons($("#lab-chbox"));
  $("#lab-cx")?.addEventListener("click", () => { lab.coach = null; labSide(); });
  $("#lab-chx")?.addEventListener("click", () => { lab.challenge = null; labSide(); });
  $$("#lab-chs [data-ch]").forEach((b) => b.onclick = () => {
    const c = LAB_CHALLENGES.find((x) => x.id === b.dataset.ch);
    lab.challenge = c.id; c.setup(s, m); labRender(); box.scrollTop = 0;
  });
}

/** Plain sentences about what the settings are doing, with the numbers. */
function labCoach(M) {
  const m = lab.meta, s = lab.state, out = [];
  const scen = s.scens.find((x) => x.id === s.scen);
  out.push([Math.abs(M.delta) <= 0.34 ? "ok" : "bad", Math.abs(M.delta) <= 0.34
    ? `Exposure: ${scen.label.replace(/ \(.*/, "").toLowerCase()} at ${labSh(s.t)}, f/${s.n}, ISO ${Math.round(s.iso)} is right on.`
    : `Exposure: ${Math.abs(M.delta).toFixed(1)} stops too ${M.delta > 0 ? "bright" : "dark"}. Each stop is double or half the light: fix it with ISO ${M.delta > 0 ? "down" : "up"} ${Math.abs(M.delta).toFixed(1)} stops (to about ${Math.round(s.iso * 2 ** -M.delta)}), a ${M.delta > 0 ? "faster" : "slower"} shutter, or a ${M.delta > 0 ? "smaller" : "wider"} aperture.`]);
  if (M.clipped > 0.01) out.push(["bad", `${(M.clipped * 100).toFixed(0)}% of the photo is pure white: no detail left there.${lab.state.zebras ? "" : " Turn on Zebras (under the photo) to see where."} Bring the exposure down until the stripes leave the shirts.`]);
  if (s.pan) out.push([M.pan >= 25 ? "ok" : "info", `Panning at ${labSh(s.t)}: the background streaks ${M.pan.toFixed(0)} px while the players stay sharp. ${M.pan < 25 ? "Slow the shutter (1/30–1/125) for real streaks." : "That's the classic speed shot."}`]);
  else if (M.subject && s.speed > 0) {
    const cm = s.speed * s.t * 100;
    out.push([M.motion <= 2 ? "ok" : M.motion <= 5 ? "info" : "bad", `Motion: at ${s.speed} m/s a player moves ${cm < 1 ? cm.toFixed(2) : cm.toFixed(1)} cm while the shutter is open (${labSh(s.t)}): ${M.motion.toFixed(1)} px of blur on this ${m.w}-px photo${M.motion <= 2 ? ", frozen." : M.motion <= 5 ? ", slight: hands and feet go soft." : ". Visible: speed the shutter up."}`]);
  }
  const [near, far] = [M.near, M.far];
  const outs = M.notable.filter((p) => !M.inZone(p));
  out.push([outs.length ? "info" : "ok", `Sharp zone: ${near.toFixed(1)}–${far === Infinity ? "∞" : far.toFixed(1)} m at f/${s.n}, focused at ${s.focus.toFixed(1)} m. ${outs.length ? `${outs.length} of the nearest ${M.notable.length} players ${outs.length === 1 ? "is" : "are"} outside it (a hollow dot on the ruler).` : M.notable.length > 1 ? "Every nearby player is inside it." : ""}`]);
  if (s.n > m.exif.n && M.notable.some((p) => M.inZone(p) && !(p.d >= labZone(m.exif.n, m.focus)[0] && p.d <= labZone(m.exif.n, m.focus)[1]))) {
    out.push(["info", `At f/${s.n} someone would be sharp who was soft in the original (f/${m.exif.n}). The Lab can add blur but not take it away, so they stay soft here: turn on "Show the sharp zone" to see them hatched.`]);
  }
  const g = s.iso;
  out.push([g <= M.comfy ? "ok" : "bad", g <= m.exif.iso ? `ISO ${Math.round(g)}: no more grain than the original (its own ISO ${m.exif.iso} grain stays: a lower ISO here can't remove it).`
    : `ISO ${Math.round(g).toLocaleString("en-US")}: ${g <= M.comfy / 2 ? "clean" : g <= M.comfy ? "some grain at full size" : "grainy: a denoiser helps, a missed moment doesn't"} on ${m.sensor === "ff" ? "a full-frame" : "an APS-C"} sensor. Turn on Inspect to see it pixel for pixel.`]);
  return out;
}

// Challenges: goals checked live against the numbers ---------------------------------------------------
const LAB_CHALLENGES = [
  { id: "dusk", title: "Freeze the play under the lights", brief: "Field lights at night, a running player: stop the motion without drowning in grain.",
    setup: (s) => Object.assign(s, { scen: "stadium", speed: 5, dir: "across", pan: false, auto: false }),
    goals: (M, m, s) => [[Math.abs(M.delta) <= 0.34, "Exposure within a third of a stop"], [M.motion <= 3, "The player blurs 3 px or less"],
      [s.iso <= M.comfy, `ISO ${M.comfy.toLocaleString("en-US")} or lower`], [M.lensOk, "Within your lens"]],
    lesson: "That's the night-game trade: the widest aperture first, the slowest shutter that still freezes, and ISO takes the rest. Every stop you give the shutter, the ISO pays back." },
  { id: "both", title: "Get both players sharp", brief: "Two players at different distances: make the sharp zone cover both.", when: (M) => M.notable.length >= 2,
    setup: (s, m) => Object.assign(s, { scen: s.scens.find((x) => x.id === "own").id, speed: 3, dir: "across", pan: false, auto: true }),
    goals: (M, m, s) => [[M.notable.slice(0, 2).every((p) => M.inZone(p)), "The two nearest players both inside the sharp zone (click between them to focus there)"],
      [Math.abs(M.delta) <= 0.34, "Exposure within a third of a stop"], [M.motion <= 3, "Motion 3 px or less"], [M.lensOk, "Within your lens"]],
    lesson: "A smaller aperture deepens the zone, and focusing between them (a little nearer the front player) shares it. The cost: 2 stops from f/4 to f/8, paid in ISO." },
  { id: "melt", title: "Melt the background", brief: "Keep your player sharp and turn the background to soft color.",
    setup: (s, m) => Object.assign(s, { scen: s.scens.find((x) => x.id === "own").id, speed: 0, pan: false, auto: true, focus: m.focus }),
    goals: (M, m, s) => [[M.subject && M.inZone(M.subject), "Your player inside the sharp zone"], [M.bg >= 20, `Background blur 20 px or more (now ${M.bg.toFixed(0)})`],
      [Math.abs(M.delta) <= 0.34, "Exposure within a third of a stop"], [M.lensOk, "Within your lens"]],
    lesson: "Wide open, a long lens and a close subject: the three ways to a thin sharp zone. Get closer or zoom in and the background melts even more." },
  { id: "noon", title: "Noon sun, white jerseys", brief: "Harsh midday light: keep the white shirts from blowing out.",
    setup: (s) => Object.assign(s, { scen: "noon", speed: 3, pan: false, auto: false, zebras: true }),
    goals: (M) => [[M.clipped <= 0.02, `Pure white under 2% (now ${(M.clipped * 100).toFixed(1)}%)`], [M.delta >= -1.0, "Not more than a stop dark"], [M.motion <= 3, "Motion 3 px or less"]],
    lesson: "In hard sun, expose for the whites and let the zebras tell you when to stop: a darker shirt lifts in the edit, a blown one never comes back." },
  { id: "pan", title: "Pan with a runner", brief: "The speed look: a sharp player against a streaked background.",
    setup: (s) => Object.assign(s, { scen: s.scens.find((x) => x.id === "own").id, speed: 5, dir: "across", pan: true, auto: false }),
    goals: (M, m, s) => [[s.t >= 1 / 125 && s.t <= 1 / 30, "Shutter between 1/125 and 1/30"], [M.pan >= 30, `Background streaks 30 px or more (now ${M.pan.toFixed(0)})`],
      [Math.abs(M.delta) <= 0.34, "Exposure within a third of a stop"], [M.lensOk, "Within your lens"]],
    lesson: "A slow shutter in bright light lets in far too much: that's why panners stop down to f/11–f/16, drop to ISO 100, and carry an ND filter." },
];
