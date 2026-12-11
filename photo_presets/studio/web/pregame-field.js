/* VS Digital Pro Studio: Pregame's aerial view. Where to stand for the action (a pilot, for soccer).

   A top-down field to scale (meters), with the spots a sideline photographer can use. From each spot a
   see-through triangle runs to the action it's for: its tip is at you, and its width where it reaches the action
   is what your lens actually covers there (sensor width x distance / focal length), so a long triangle that
   ends narrow is a tight shot from far away, and a short wide one is close play.

   The lens is zoomed to frame about one full player at the action (2.5 m across), between the short and the
   long end of the lens you have; when even the long end is too wide (or the short end too tight), the triangle
   shows that honestly. Loaded after pregame-rules.js; works in the page and in node (tests, the cheat sheet). */

(function (root) {
  const W = 105, H = 68;  // a full-size pitch, in meters (the team you shoot attacks to the right)
  const SHORT = { 70: 24, 200: 70, 400: 100, 600: 150 };  // the short end of the zoom that ends at each focal length
  const FRAME = 2.5;  // m across: one full player with a little room

  // Where to stand, and what for. Positions are just off the field (x along it, y across it, 68 = your sideline).
  // score: how well each spot serves each kind of shot (0-3), for ranking against the game answers.
  const SOCCER = [
    { id: "endline", zw: 8, n: 1, kind: "goal", color: "#fbbf24", x: 107.5, y: 57, tx: 93, ty: 33, near: 4,
      name: "End line, beside the goal",
      action: "Shots, saves and goals",
      get: "Attackers run straight at you with the ball: faces, the strike and the keeper's dive in one frame. The classic soccer spot.",
      tip: "Stay outside the penalty box line and well clear of the assistant referee's path. Kneel: a lower angle makes players look bigger and the background cleaner.",
      score: { shots: 3, faces: 3, team: 2 } },
    { id: "corner", zw: 8, n: 2, kind: "goal", color: "#fb7185", x: 106.5, y: 70.5, tx: 97, ty: 45, near: 3,
      name: "By the corner flag",
      action: "Crosses, corners and celebrations",
      get: "Scorers run to the corner flag to celebrate, right at you. Corners and crosses come off the foot facing you.",
      tip: "Give the corner taker room: step back a few meters when a corner is called. Zoom out fast after a goal: the celebration arrives close.",
      score: { shots: 2, faces: 3, team: 1 } },
    { id: "attack18", zw: 8, n: 3, kind: "sideline", color: "#38bdf8", x: 87, y: 70.5, tx: 95, ty: 44, near: 5,
      name: "Sideline, level with the attacking box",
      action: "Wing play, 1-on-1s and crosses",
      get: "Wingers take on defenders right in front of you, then cut toward goal: three-quarter views of the take-on and the cross.",
      tip: "Move with the play: a few steps toward the corner when the ball goes wide, back toward the box when it comes inside.",
      score: { shots: 2, faces: 2, team: 2 } },
    { id: "midfield", zw: 11, n: 4, kind: "sideline", color: "#a78bfa", x: 52.5, y: 70.5, tx: 52.5, ty: 40, near: 5,
      name: "Sideline at halfway",
      action: "Midfield battles and every player",
      get: "Tackles, headers and the build-up, with players side-on. The best spot to get every player on the team, not the best for goals.",
      tip: "Players run across the frame here: keep the shutter fast, and pan with them.",
      score: { shots: 0, faces: 1, team: 3 } },
    { id: "defend", zw: 8, n: 5, kind: "goal", color: "#34d399", x: -2.5, y: 57, tx: 12, ty: 33, near: 4,
      name: "The other end line",
      action: "Your keeper and defenders",
      get: "Saves, clearances and last-ditch tackles: your keeper's big moments, facing you.",
      tip: "Teams change ends at half time: this is where the attacking spot moves to in the second half.",
      score: { shots: 1, faces: 2, team: 2 } },
    { id: "stands", zw: 14, n: 6, kind: "stands", color: "#fb923c", x: 70, y: 81.5, tx: 80, ty: 36, near: 15,
      name: "In the stands",
      action: "Plays developing, the whole shape",
      get: "Height shows the shape of the play and the space players run into. Faces are rare from here: it's the long, wide story.",
      tip: "Higher rows clear the fence and the bench. The longest lens you have, and Tracking on the player with the ball.",
      score: { shots: 1, faces: 0, team: 2 } }];

  const r1 = (x) => Math.round(x * 10) / 10;
  const cm = (m) => m < 1 ? `${Math.round(m * 100)} cm` : `${r1(m)} m`;

  /** The spots for this blueprint, each with its lens numbers and rank, best first; null for other sports. */
  function plan(bp) {
    const i = bp.inputs;
    if (i.sport !== "soccer") return null;
    const sw = i.sensor === "ff" ? 36 : 23.5;  // sensor width in mm (crop mode counts as APS-C: the engine set that)
    const long = +i.focal, short = i.focalMin || SHORT[long] || Math.round(long / 3);
    const goals = i.goal && i.goal.length ? i.goal : ["shots", "faces", "team"];
    const mine = i.spot && i.spot.length ? i.spot : null;
    const spots = SOCCER.map((s) => {
      const d = Math.hypot(s.tx - s.x, s.ty - s.y);
      const want = d * sw / FRAME;  // focal length that frames one player at the action
      const f = Math.round(Math.max(short, Math.min(long, want)));
      const across = d * sw / f;
      const nearAcross = s.near * sw / short;
      const score = goals.reduce((a, g) => a + (s.score[g] || 0), 0) / goals.length;
      const yours = !mine || mine.includes(s.kind);
      let lens;
      if (want > long * 1.15) lens = `At ${long}mm (your longest) it covers ${cm(across)} across at ${Math.round(d)} m: ${across <= 3.5 ? "one full player" : across <= 7 ? "a player with room around them (a player fills about half the frame's height): crop in a little afterwards" : "a small player in a wide frame: crop in afterwards, or get closer"}.`;
      else if (want < short * 0.85) lens = `At ${short}mm (your widest) it already covers just ${cm(across)} at ${Math.round(d)} m: tight. Step back a few meters or use a wider lens.`;
      else lens = `Zoom to about ${f}mm: at ${Math.round(d)} m that covers ${cm(across)} across, one full player.`;
      const nearTxt = nearAcross < 1.2
        ? `When play comes right to you (about ${s.near} m), even ${short}mm covers only ${cm(nearAcross)}: faces, not bodies. A second, wider body or lens helps here.`
        : `When play comes right to you (about ${s.near} m), zoom out to ${short}mm: ${cm(nearAcross)} across.`;
      return { ...s, d, f, across, nearAcross, score, yours, lens, nearTxt, half: Math.atan(sw / 2 / f) };
    });
    const pool = spots.filter((s) => s.yours);
    const top = Math.max(...pool.map((s) => s.score));
    for (const s of spots) s.rank = !s.yours ? "If you can move" : s.score === top ? "Best" : s.score >= 1.8 ? "Good" : "Situational";
    spots.sort((a, b) => (b.yours - a.yours) || (b.score - a.score) || (a.n - b.n));
    return { spots, best: spots[0].id, long, short, sw, mine: !!mine, goals };
  }

  // The drawing ------------------------------------------------------------------------------------
  function pitch() {
    const L = 'fill="none" stroke="rgba(255,255,255,.78)" stroke-width=".22"';
    const stripes = Array.from({ length: 14 }, (_, k) => `<rect x="${k * 7.5}" y="0" width="7.5" height="${H}" fill="${k % 2 ? "#14532d" : "#166534"}" opacity="${k % 2 ? .92 : .8}"/>`).join("");
    const arc = (x, dir) => `<path d="M ${x} 26.69 A 9.15 9.15 0 0 ${dir} ${x} 41.31" ${L}/>`;
    return `<rect x="-14" y="-9" width="${W + 28}" height="${H + 26}" rx="3" fill="#0a1f16"/>
      <rect x="40" y="${H + 9.6}" width="60" height="4.5" rx="1" fill="#16241c" stroke="rgba(255,255,255,.12)" stroke-width=".15"/><text x="44" y="${H + 12.5}" class="pf-dir" opacity=".7">Stands</text>
      <rect x="-3" y="-3" width="${W + 6}" height="${H + 6}" rx="1" fill="#0f3d24"/>
      ${stripes}
      <rect x="0" y="0" width="${W}" height="${H}" ${L}/>
      <line x1="52.5" y1="0" x2="52.5" y2="${H}" ${L}/><circle cx="52.5" cy="34" r="9.15" ${L}/><circle cx="52.5" cy="34" r=".35" fill="rgba(255,255,255,.8)"/>
      <rect x="0" y="13.84" width="16.5" height="40.32" ${L}/><rect x="88.5" y="13.84" width="16.5" height="40.32" ${L}/>
      <rect x="0" y="24.84" width="5.5" height="18.32" ${L}/><rect x="99.5" y="24.84" width="5.5" height="18.32" ${L}/>
      <circle cx="11" cy="34" r=".3" fill="rgba(255,255,255,.8)"/><circle cx="94" cy="34" r=".3" fill="rgba(255,255,255,.8)"/>
      ${arc(16.5, 1)}${arc(88.5, 0)}
      <path d="M 0 1 A 1 1 0 0 0 1 0 M 104 0 A 1 1 0 0 0 105 1 M 105 67 A 1 1 0 0 0 104 68 M 1 68 A 1 1 0 0 0 0 67" ${L}/>
      <rect x="-2" y="30.34" width="2" height="7.32" fill="rgba(255,255,255,.1)" ${L.replace('fill="none" ', "")}/><rect x="105" y="30.34" width="2" height="7.32" fill="rgba(255,255,255,.1)" ${L.replace('fill="none" ', "")}/>`;
  }

  // From the spot (the tip) to the action: the soft wedge is the area you'll follow the play through; the bright
  // one inside it is what your lens frames at a time (its real angle of view, at the zoom it's set to).
  function cone(s, on) {
    const dx = s.tx - s.x, dy = s.ty - s.y, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    const L = len + s.zw * 0.55, ex = s.x + ux * L, ey = s.y + uy * L;
    const tri = (hw) => `${r1(s.x)},${r1(s.y)} ${r1(ex + nx * hw)},${r1(ey + ny * hw)} ${r1(ex - nx * hw)},${r1(ey - ny * hw)}`;
    const area = s.zw * L / len, lens = Math.max(L * Math.tan(s.half), 0.5);
    const g = (id, a0, a1) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${r1(s.x)}" y1="${r1(s.y)}" x2="${r1(ex)}" y2="${r1(ey)}">
        <stop offset="0" stop-color="${s.color}" stop-opacity="${a0}"/><stop offset="1" stop-color="${s.color}" stop-opacity="${a1}"/></linearGradient>`;
    return `${g(`ga-${s.id}`, on ? .42 : .1, on ? .1 : .015)}${g(`gl-${s.id}`, on ? .95 : .35, on ? .55 : .08)}
      <polygon class="pf-cone" points="${tri(area)}" fill="url(#ga-${s.id})" stroke="${s.color}" stroke-opacity="${on ? .55 : .1}" stroke-width=".16" stroke-linejoin="round"/>
      <polygon class="pf-lens" points="${tri(lens)}" fill="url(#gl-${s.id})"/>`;
  }

  /** The field as SVG. sel: the spot shown strongest (the others fainter); interactive: spots are focusable. */
  function svg(P, sel, interactive = true) {
    const order = [...P.spots].sort((a, b) => (a.id === sel) - (b.id === sel));  // the selected one on top
    const body = order.map((s) => {
      const on = s.id === sel, dim = !s.yours && !on;
      return `<g class="pf-spot${on ? " on" : ""}${dim ? " dim" : ""}" data-spot="${s.id}"${interactive ? ` tabindex="0" role="button" aria-label="${s.n}: ${s.name}"` : ""}>
        ${cone(s, on)}
        ${on ? `<ellipse cx="${s.tx}" cy="${s.ty}" rx="${s.zw * .75}" ry="${s.zw * .55}" fill="${s.color}" fill-opacity=".12" stroke="${s.color}" stroke-opacity=".8" stroke-width=".2" stroke-dasharray=".8 .6"/>
          <text x="${s.tx}" y="${s.ty - s.zw * .55 - 1.2}" text-anchor="middle" class="pf-act" fill="#fff">${s.action.split(",")[0]}</text>` : ""}
        <circle cx="${s.x}" cy="${s.y}" r="${on ? 2.3 : 1.9}" fill="${s.color}" stroke="#0b0f19" stroke-width=".45"/>
        ${on ? `<circle cx="${s.x}" cy="${s.y}" r="3.3" fill="none" stroke="${s.color}" stroke-opacity=".5" stroke-width=".3"/>` : ""}
        <text x="${s.x}" y="${s.y + .95}" text-anchor="middle" class="pf-n">${s.n}</text></g>`;
    }).join("");
    return `<svg class="pf-svg" viewBox="-14 -9 ${W + 28} ${H + 26}" role="img" aria-label="Aerial view of a soccer field with where to stand">
      <style>.pf-n{font:700 2.3px Manrope,-apple-system,sans-serif;fill:#0b0f19}.pf-act{font:600 2.1px Manrope,-apple-system,sans-serif;paint-order:stroke;stroke:#0b0f19;stroke-width:.5px}.pf-dir{font:600 2px Manrope,-apple-system,sans-serif;fill:rgba(255,255,255,.75)}</style>
      ${pitch()}
      <text x="${W / 2}" y="-5.2" text-anchor="middle" class="pf-dir">Your team attacks  →</text>
      <text x="2" y="${H + 6.2}" class="pf-dir">Your sideline</text>
      ${body}</svg>`;
  }

  /** The panel for one spot. */
  function detail(P, s, esc = (x) => x) {
    return `<div class="pf-det" style="--c:${s.color}"><div class="pf-dh"><span class="pf-dot">${s.n}</span><div><b>${esc(s.name)}</b><small>${esc(s.action)}</small></div><em class="pf-rank r-${s.rank.split(" ")[0].toLowerCase()}">${esc(s.rank)}</em></div>
      <p>${esc(s.get)}</p>
      <dl><dt>Your lens</dt><dd>${esc(s.lens)}</dd><dt>Up close</dt><dd>${esc(s.nearTxt)}</dd><dt>Tip</dt><dd>${esc(s.tip)}</dd></dl></div>`;
  }

  /** Plain text for the Markdown export. */
  function lines(P) {
    return P.spots.map((s) => `- **${s.n}. ${s.name}** (${s.rank}): ${s.action}. ${s.get} ${s.lens}`);
  }

  const api = { plan, svg, detail, lines, SOCCER };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PregameField = api;
})(typeof window !== "undefined" ? window : globalThis);
