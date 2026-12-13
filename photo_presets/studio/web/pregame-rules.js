/* Pregame: the rule engine. Seven answers in, a Gameday Blueprint out: every setting, warning and checklist
   item is worked out from the answers (no fixed screens). Plain functions, no page code, so it can be tested
   on its own (node) and used for the cheat sheet and the exports.

   The numbers come from photography's own arithmetic:
   - Light is an EV at ISO 100 for each time of day and sky (sunny 16 is EV 15). The ISO a setting needs is
     100 x 2^(log2(N^2 / t) - EV); the ND a video needs is EV - log2(N^2 / t) + log2(ISO / 100) stops.
   - The sharp zone (depth of field) is about 2 N c d^2 / f^2, with c = 0.02 mm on full frame and 0.013 mm on
     APS-C: sharp when looked at closely on today's 24-33 MP sensors (the Evaluate tab measures the same way).
   No brand or model names anywhere in the copy: "Full-Frame Hybrid Body", "APS-C Hybrid Body". */

const PregameRules = (() => {
  // The questions ---------------------------------------------------------------------------------
  const MODES = {
    stills: { label: "Photography", short: "Stills", sub: "Stills only" },
    video: { label: "Video", short: "Video", sub: "Clips and highlight reels" },
    hybrid: { label: "Hybrid", short: "Hybrid", sub: "Stills and video, switching fast" },
  };
  // shutter: the floor for stills (s); dist: where you usually are from the action (m); depth: how deep a
  // typical group is front to back (m); sens: AF tracking sensitivity (1 locked on .. 5 responsive)
  const SPORTS = {
    soccer: { label: "Soccer", sub: "Outdoor", outdoor: true, shutter: 1 / 1600, dist: 20, depth: 1.5, sens: 3,
      sensWhy: "Players cross in front of your subject all game: Standard holds on through a pass-by but still lets you switch to the ball carrier.",
      lens: "70-200mm for the near half, 100-400mm (or longer) for the far end" },
    baseball: { label: "Baseball / Softball", sub: "Outdoor", outdoor: true, shutter: 1 / 2000, dist: 30, depth: 1.0, sens: 2,
      sensWhy: "Umpires and fielders cut across a tag play: Locked On stops the focus jumping to them.",
      lens: "100-400mm or longer from the photo well; 70-200mm from behind the backstop" },
    track: { label: "Track & Field", sub: "Outdoor", outdoor: true, shutter: 1 / 2000, dist: 25, depth: 1.5, sens: 4,
      sensWhy: "A runner in a lane comes at you fast and nothing crosses in front: Responsive keeps up with the speed.",
      lens: "70-200mm at the finish and the jumps, 100-400mm for the far straight and the throws" },
    football: { label: "Football", sub: "Outdoor", outdoor: true, shutter: 1 / 1600, dist: 15, depth: 2.0, sens: 2,
      sensWhy: "Linemen and refs block the ball carrier every play: Locked On keeps the focus on them through the traffic.",
      lens: "100-400mm (or a long prime) on the sideline, 24-70mm for the goal line and celebrations" },
    basketball: { label: "Basketball", sub: "Indoor", outdoor: false, shutter: 1 / 1000, minShutter: 1 / 800, dist: 8, depth: 1.0, sens: 3,
      sensWhy: "Screens and drives put bodies in front of your player constantly: Standard holds through a screen and still follows a cut.",
      lens: "24-70mm f/2.8 from the baseline, 70-200mm f/2.8 for the far court; an 85mm or 35mm f/1.8 prime saves the dark gyms" },
  };
  // Three optional questions per sport, each with as many answers as apply: where you can stand (the distance to
  // the play: dist typical, near the closest), what you want to capture (its speed: the fastest shot sets the
  // shutter; and a tip each), and who's playing (speed: the fastest players set the shutter; the smallest set the
  // framing math).
  const AGES = (kids, teens, adults) => ({ kids: { label: "Kids", sub: kids, speed: 0.6, h: 1.35 },
    teens: { label: "Teens / high school", sub: teens, speed: 1, h: 1.7 }, adults: { label: "College / adult", sub: adults, speed: 1.25, h: 1.8 } });
  const GAME = {
    soccer: {
      spot: { sideline: { label: "Along the sideline", sub: "Field level, 5–30 m from the play", dist: 20, near: 5,
          tip: "Move with the play: stand on the half your team attacks, between the corner flag and the edge of the box. Players come toward you there, so you get faces, not backs." },
        goal: { label: "Beside the goal, on the end line", sub: "The attack comes straight at you", dist: 15, near: 4,
          tip: "Behind the end line you get every shot on goal head-on. Stay out of the goal area and off to the side of the post (most leagues ask for it), and change ends at half time." },
        stands: { label: "In the stands or behind a fence", sub: "20–50 m back", dist: 30, near: 15,
          tip: "From the stands, the near touchline is your best frame: wait for plays on your side. Through a fence, press the lens hood against the mesh wide open and the wire vanishes." } },
      goal: { shots: { label: "Shots and goals", sub: "The strike, the save: faster shutter", speed: 1.25, tip: "Pre-aim at the goal mouth when the ball reaches the final third, and fire short bursts from the wind-up: the strike lasts a tenth of a second." },
        faces: { label: "Faces and celebrations", sub: "Emotion, the moment after", speed: 1, tip: "Keep shooting after the goal: the celebration is the best photo of the game. Turn to the bench and the parents for the reaction too." },
        team: { label: "Every player", sub: "A gallery for the team and parents", speed: 1, tip: "Keep a list and tick names off at half time: the quiet defenders are the ones parents never get photos of. Substitutions and throw-ins are easy portraits." } },
      age: AGES("Under 12", "High school, club", "College, adult leagues") },
    baseball: {
      spot: { well: { label: "Photo well or by the dugout", sub: "Field level along a baseline", dist: 28, near: 18,
          tip: "From the third-base side you see the batter's face (for a right-handed batter) and plays at first and second. Swap sides for left-handed batters." },
        backstop: { label: "Behind the backstop", sub: "Through the fence", dist: 20, near: 3,
          tip: "Press the lens hood against the fence, wide open: the mesh disappears. You get the pitcher face-on and the catcher close; the batter from behind." },
        stands: { label: "Stands or the outfield fence", sub: "30–100 m back", dist: 45, near: 30,
          tip: "From the stands, a long lens on the plate is your safest shot. Down the lines, near the foul pole, you see the infield plays from the side." } },
      goal: { contact: { label: "The batter at contact", sub: "The ball on the bat: the fastest shutter", speed: 1.6, tip: "Pre-focus on the batter and start a burst as the pitcher's arm comes forward: contact comes about 0.4 s after release." },
        bases: { label: "Plays at the bases", sub: "Slides, tags, double plays", speed: 1, tip: "Pre-focus on the bag the runner is heading to, and wait: the throw and the slide arrive at the spot you're already focused on." },
        pitcher: { label: "The pitcher's delivery", sub: "Face, release, follow-through: faster shutter", speed: 1.25, tip: "Shoot from the side the pitcher throws from (third base for a right-hander) for the face at release." } },
      age: AGES("12 and under", "High school", "College, adult") },
    track: {
      spot: { infield: { label: "Infield or finish-line access", sub: "Credentialed, close to the lanes", dist: 15, near: 5,
          tip: "Head-on at the end of the straight gives faces and the strain of the finish; from the side you get the stride and the lean." },
        fence: { label: "At the rail along the track", sub: "Spectator rail, field level", dist: 12, near: 3,
          tip: "At the rail on the far bend, runners come at you round the curve: faces, and the field strung out behind them." },
        stands: { label: "In the stands", sub: "15–60 m up and back", dist: 35, near: 15,
          tip: "Up in the stands, shoot the field events on your side and the home straight; the height clears the officials and the barriers." } },
      goal: { finish: { label: "The finish", sub: "The lean, the emotion: sprinters at top speed", speed: 1.25, tip: "Pre-focus on the finish line and fire a burst as the leader hits about 5 m out; then keep shooting for the reaction." },
        race: { label: "Mid-race action", sub: "Hurdles, the bend, the pack", speed: 1, tip: "For hurdles, shoot the lead leg over the barrier: pre-focus on one hurdle and wait for your athlete." },
        field: { label: "Jumps and throws", sub: "The peak of the action: faster shutter", speed: 1.25, tip: "Every jump and throw has a peak that repeats: watch one attempt, then pre-focus where the peak happens and wait for the next." } },
      age: AGES("Middle school", "High school", "College, open") },
    football: {
      spot: { sideline: { label: "Sideline, field level", sub: "Between the 20s and the end zone", dist: 15, near: 5,
          tip: "Stay ahead of the line of scrimmage, about 10–15 m downfield: the ball carrier runs at you. Move with every set of downs." },
        endzone: { label: "End zone / behind the goal line", sub: "The offense comes at you", dist: 15, near: 5,
          tip: "In the red zone, the end zone is the best spot on the field: the quarterback, the run, and the touchdown, all face-on." },
        stands: { label: "In the stands", sub: "20–60 m back", dist: 35, near: 20,
          tip: "From the stands, sit near the 20-yard line on the end your team attacks: higher seats see over the sideline crowd." } },
      goal: { run: { label: "Runs and tackles", sub: "The ball carrier", speed: 1, tip: "Follow the ball after the snap, not the quarterback's arm: the handoff is the cue. Tracking on the ball carrier's face holds through the tackle." },
        pass: { label: "Passes and catches", sub: "The arm and the ball: faster shutter", speed: 1.25, tip: "Frame the quarterback before the snap; for the catch, watch the receiver's eyes go up and fire then." },
        sideline: { label: "Sideline and crowd", sub: "Coaches, the bench, the band: slower is fine", speed: 0.6, tip: "Between plays turn around: coaches' faces, the bench after a big play and the student section tell the story of the game." } },
      age: AGES("Youth league", "High school", "College, adult") },
    basketball: {
      spot: { baseline: { label: "On the baseline", sub: "Floor level, under the basket", dist: 6, near: 2,
          tip: "Under the basket on the baseline you get drives and layups face-on. Sit to one side of the hoop, not in the middle." },
        courtside: { label: "Courtside seat", sub: "Along the side of the court", dist: 9, near: 3,
          tip: "From the side you get the jump shots and the passing lanes. Sit near the free-throw line extended, on the end your team attacks in the half you care about." },
        bleachers: { label: "In the bleachers", sub: "Up and back", dist: 15, near: 8,
          tip: "From the bleachers, the end of the court nearest you is the frame. Sit low: the higher you go, the more you shoot the tops of heads." } },
      goal: { drives: { label: "Drives and layups", sub: "The attack at the rim: faster shutter", speed: 1.25, tip: "Pre-focus near the rim on your side and wait for the drive: the layup is at a spot you already know." },
        shots: { label: "Jump shots and faces", sub: "The release", speed: 1, tip: "Shoot at the top of the jump: the ball is just leaving the fingers, eyes on the rim." },
        bench: { label: "Rebounds and the bench", sub: "The scramble, the reaction", speed: 0.8, tip: "Under the boards, Zone catches the scramble. During timeouts, turn to the bench: the huddle is a picture." } },
      age: AGES("12 and under", "High school", "College, adult") },
  };
  const GAME_QS = { spot: "Where can you stand? (all that apply)", goal: "What do you want to capture? (all that apply)", age: "Who's playing? (all that apply)" };

  const APERTURES = { 2.8: { label: "f/2.8", sub: "Constant: the pro zooms" }, 4: { label: "f/4", sub: "Constant: lighter zooms" },
    5.6: { label: "Variable f/3.5-5.6", sub: "Kit and super-zooms (f/5.6 at the long end)" } };
  const FOCALS = { 70: { label: "Up to 70mm", sub: "24-70mm, primes" }, 200: { label: "200mm", sub: "70-200mm" },
    400: { label: "400mm", sub: "100-400mm, 150-500mm" }, 600: { label: "600mm", sub: "150-600mm, 200-600mm" } };
  const FRAMING = { single: { label: "Single-athlete isolation", sub: "One player, background melted away" },
    group: { label: "Multi-player plays", sub: "Clusters, contests, the whole play sharp" } };
  const KITS = { light: { label: "Light / white", sub: "White or pale jerseys" }, dark: { label: "Dark", sub: "Navy, black, deep colors" },
    mixed: { label: "Both teams, mixed", sub: "One light, one dark" } };
  const TIMES = {
    "8am": { label: "8:00 AM", sub: "Early morning", tag: "8AM" },
    noon: { label: "12:00 PM", sub: "Harsh midday", tag: "12PM" },
    "4pm": { label: "4:00 PM", sub: "Late afternoon", tag: "4PM" },
    "6pm": { label: "6:00 PM", sub: "Golden hour to dusk and stadium lights", tag: "6PM-Transition" },
    night: { label: "Night", sub: "Under stadium lights", tag: "Night" },
    indoor: { label: "Indoor", sub: "Gym or arena", tag: "Indoor" },
  };
  const SKIES = { clear: { label: "Clear / harsh sun", tag: "Clear" }, overcast: { label: "Overcast", tag: "Cloudy" },
    mixed: { label: "Partly cloudy", tag: "Mixed" }, lights: { label: "Stadium / gym LEDs", tag: "Lights" } };
  const FILTERS = { none: { label: "None" }, vnd: { label: "Variable ND", sub: "VND" }, cpl: { label: "Circular polarizer", sub: "CPL" },
    uv: { label: "Clear / UV", sub: "Protection only" } };
  // How the camera is held for video (stills ignore it)
  const RIGS = { handheld: { label: "Handheld", sub: "In-body stabilization does the work" }, monopod: { label: "Monopod", sub: "With a fluid or tilt head" },
    tripod: { label: "Tripod", sub: "Fluid head, locked-off or panning" }, gimbal: { label: "3-axis gimbal", sub: "A motorized handheld stabilizer" } };
  // What the lens was made for (optional: unanswered, it matches the body). An APS-C lens on a full-frame body only
  // lights the middle of the sensor: the body switches to APS-C crop, and everything is worked out as APS-C.
  const LENSES = { ff: { label: "Full-frame lenses", sub: "Cover the whole sensor" }, apsc: { label: "APS-C lenses", sub: "Smaller and lighter: a smaller image circle" } };
  // Video format (optional: unanswered, Shot Hero picks 4K and 60p: 120p is usually overkill for a highlight reel)
  const RES = { "4k": { label: "4K", sub: "Room to crop and reframe a 1080 edit" }, "1080": { label: "1080p (HD)", sub: "Smaller files, often full width at 120p" } };
  const FPS = { 24: { label: "24p", sub: "The film look" }, 30: { label: "30p", sub: "Standard for social and broadcast" },
    60: { label: "60p", sub: "Smooth play, 2x slow motion" }, 120: { label: "120p", sub: "4–5x slow motion: usually overkill" } };
  const LEVELS = { beginner: { label: "Beginner", sub: "Auto ISO safety nets, fewer things to set" },
    advanced: { label: "Advanced", sub: "Full manual, recall banks, picture profiles" } };

  const DEFAULTS = { mode: "stills", sport: "soccer", sensor: "ff", aperture: 2.8, focal: 400, framing: "single", kit: "light",
    time: "4pm", sky: "clear", filter: "none", level: "beginner" };

  // Light, in EV at ISO 100 -------------------------------------------------------------------------
  const EV = {
    clear: { "8am": 13.5, noon: 15, "4pm": 14, "6pm": 12.5 },
    overcast: { "8am": 11.5, noon: 13, "4pm": 12, "6pm": 10.5 },
    mixed: { "8am": 12.5, noon: 14, "4pm": 13, "6pm": 11.5 },
  };
  // Under lights, in EV at ISO 100. Checked against real games (December 2026, youth fields: EV 5.6-6.6; a gym all
  // day: EV 7.3-7.7). A lit high-school stadium is often about a stop brighter than a club field, pro venues 2-3.
  const LIGHTS_EV = { stadium: 6.5, gym: 7.5 };

  const SHUTTERS = [4000, 3200, 2500, 2000, 1600, 1250, 1000, 800, 640, 500, 400, 320, 250, 200, 160, 125, 100];
  const STOPS = [1.4, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11, 13, 14, 16];
  const ISOS = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400,
    8000, 10000, 12800, 16000, 20000, 25600, 32000, 51200];

  const log2 = Math.log2;
  // the bodies and lenses someone can pick (pregame-gear.js): optional, and the quick answers work without it
  const GEAR = typeof PregameGear !== "undefined" ? PregameGear : typeof require !== "undefined" ? (() => { try { return require("./pregame-gear.js"); } catch { return null; } })() : null;
  const gearOf = (i) => ({ b: GEAR && i.cam ? GEAR.body(i.cam) : null, l: GEAR && i.glass ? GEAR.lens(i.glass) : null });
  const comfyOf = (i) => { const b = gearOf(i).b; return !i.crop && b?.comfy ? b.comfy : i.sensor === "ff" ? 6400 : 3200; };
  const apLabel = (i) => { const l = gearOf(i).l; return l ? GEAR.apTxt(l) : APERTURES[i.aperture]?.label || `f/${i.aperture}`; };
  const variable = (i) => { const l = gearOf(i).l; return l ? l.n[0] !== l.n[1] : i.aperture === 5.6; };
  const near = (list, x) => list.reduce((a, b) => Math.abs(log2(b / x)) < Math.abs(log2(a / x)) ? b : a);
  const stopUp = (n) => STOPS.find((s) => s >= n - 0.05) ?? STOPS[STOPS.length - 1];
  const sh = (t) => `1/${near(SHUTTERS, 1 / t)}s`;
  // LEDs on 60 Hz power pulse 120 times a second: a shutter open a whole number of pulses (1/120, 1/60) sees the
  // same light in every row and frame. 1/240 (half a pulse) bands, so 120p under lights uses 1/120 (360°).
  const shV = (t) => `1/${Math.round(1 / t)}s`;  // video shutters are exact (variable shutter): 1/120, not 1/125
  const shF = (fps, vs = true) => fps < 60 ? "1/60s" : vs === false ? (fps >= 120 ? "1/125s (no exact 1/120 on this body)" : "1/60s (this body has no 1/120)")
    : vs === null ? "1/120s with Variable Shutter (if your menu has it; else 1/60s)" : "1/120s (variable shutter)";
  const fn = (n) => `f/${n}`;
  const isoTxt = (i) => `ISO ${String(near(ISOS, i)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
  const ev = (x) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(1) + " EV";
  const cm = (m) => m < 1 ? `${Math.round(m * 100)} cm` : `${m.toFixed(1)} m`;

  function isoFor(n, t, light) { return 100 * 2 ** (log2(n * n / t) - light); }
  function ndStops(n, t, iso, light) { return light - log2(n * n / t) + log2(iso / 100); }
  // the sharp zone (m) at f-number n, focal f (mm), distance d (m), circle of confusion c (mm)
  function depth(n, f, d, c) { return 2 * n * c * (d * 1000) ** 2 / (f * f) / 1000; }

  /** The answers, made whole and consistent (basketball is indoor; night is under lights). */
  function normalize(a) {
    const i = { ...DEFAULTS, ...(a || {}) };
    i.aperture = +i.aperture; i.focal = +i.focal;
    // picked gear stands in for the quick answers it rolls up to: the body sets the sensor, the lens its exact
    // aperture (at the long end) and range
    if (i.cam != null && !(GEAR && GEAR.body(i.cam))) delete i.cam;
    if (i.glass != null && !(GEAR && GEAR.lens(i.glass))) delete i.glass;
    const G0 = gearOf(i);
    if (G0.b) i.sensor = G0.b.sensor;
    if (G0.l) { i.aperture = G0.l.n[1]; i.focal = G0.l.f[1]; i.focalMin = G0.l.f[0]; i.lens = G0.l.cov; } else delete i.focalMin;
    // an exact kick-off hour (daytime only, between sunrise and sunset): it picks the light's bucket, and the light itself
    const sun = i.sun && Number.isFinite(+i.sun.rise) && Number.isFinite(+i.sun.set) && +i.sun.set > +i.sun.rise ? { rise: +i.sun.rise, set: +i.sun.set } : null;
    if (i.hour != null && Number.isFinite(+i.hour) && i.time !== "night" && i.time !== "indoor") {
      i.sun = sun || { rise: 6.5, set: 19.5 };
      i.hour = Math.min(i.sun.set, Math.max(i.sun.rise, +i.hour));
      i.time = timeOf(i.hour, i.sun);
    } else { delete i.hour; delete i.sun; }
    if (!SPORTS[i.sport].outdoor) { i.time = "indoor"; i.sky = "lights"; delete i.hour; delete i.sun; }
    else if (i.time === "indoor") i.time = "night";
    if (i.time === "night") i.sky = "lights";
    else if (i.sky === "lights" && i.time !== "6pm") i.sky = "clear";
    if (i.time === "6pm" && i.sky === "lights") i.sky = "clear";
    if (i.rig != null && !RIGS[i.rig]) delete i.rig;  // optional: unanswered means handheld
    if (i.lens != null && !LENSES[i.lens]) delete i.lens;
    if (i.res != null && !RES[i.res]) delete i.res;
    if (i.fps != null) { i.fps = +i.fps; if (!FPS[i.fps]) delete i.fps; }  // optional: unanswered means it matches the body
    for (const k of Object.keys(GAME_QS)) {
      const v = [...new Set((Array.isArray(i[k]) ? i[k] : i[k] != null ? [i[k]] : []).filter((x) => GAME[i.sport][k][x]))];
      if (v.length) i[k] = v; else delete i[k];
    }
    return i;
  }

  /** Which part of the day an hour falls in (the buckets the rules are written for), from sunrise and sunset. */
  function timeOf(hour, sun) {
    const noon = (sun.rise + sun.set) / 2;
    if (hour >= sun.set - 1.5) return "6pm";             // golden hour, then dusk and the lights
    if (hour - sun.rise < 3) return "8am";               // low morning sun
    if (Math.abs(hour - noon) <= 2.25) return "noon";    // the sun high overhead
    return hour > noon ? "4pm" : "8am";
  }
  /** The daylight at an exact hour, in EV at ISO 100: from how far the sun is from the horizon (the same scale as EV). */
  function evAt(i) {
    const d = Math.min(i.hour - i.sun.rise, i.sun.set - i.hour), steps = [[0, 11.5], [1, 12.5], [2, 13.5], [3, 14], [4.5, 14.6], [6, 15]];
    let ev = 15;
    for (let k = 1; k < steps.length; k++) if (d <= steps[k][0]) { const [a, x] = steps[k - 1], [b, y] = steps[k]; ev = x + (y - x) * (Math.max(0, d) - a) / (b - a); break; }
    return Math.round((ev - { clear: 0, mixed: 1, overcast: 2 }[i.sky]) * 2) / 2;
  }
  /** "4:30 PM" from 16.5 */
  function clock(h) {
    const m = Math.round(h * 60), hh = Math.floor(m / 60) % 24, mm = m % 60;
    return `${(hh + 11) % 12 + 1}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
  }
  const timeLabel = (i) => i.hour != null ? clock(i.hour) : TIMES[i.time].label;
  const timeTag = (i) => i.hour != null ? clock(i.hour).replace(":", "-").replace(" ", "") : TIMES[i.time].tag;
  /** Sunrise and sunset (local clock hours) for a date and place: the NOAA approximation, good to a few minutes. */
  function sunTimes(date, lat, lon, tzHours) {
    const rad = Math.PI / 180, day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5);
    const g = 2 * Math.PI / 365 * (day - 1);
    const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const c = (Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl))) - Math.tan(lat * rad) * Math.tan(decl);
    const ha = Math.acos(Math.min(1, Math.max(-1, c))) / rad;
    const noon = (720 - 4 * lon - eqt) / 60 + tzHours;
    return { rise: Math.round((noon - ha / 15) * 4) / 4, set: Math.round((noon + ha / 15) * 4) / 4 };
  }

  /** The light at the start of the game, and at the end (they differ only through the 6 PM transition). */
  function light(i) {
    if (i.time === "indoor") return { start: LIGHTS_EV.gym, end: LIGHTS_EV.gym, where: "gym" };
    if (i.time === "night") return { start: LIGHTS_EV.stadium, end: LIGHTS_EV.stadium, where: "stadium" };
    const start = i.hour != null ? evAt(i) : EV[i.sky][i.time];
    return { start, end: i.time === "6pm" ? LIGHTS_EV.stadium : start, where: "sun" };
  }

  function name(a, date) {
    const i = normalize(a);
    const d = date || new Date().toISOString().slice(0, 10);
    const sport = { soccer: "Soccer", baseball: "Baseball", track: "Track", football: "Football", basketball: "Basketball" }[i.sport];
    const weather = i.time === "indoor" || i.time === "night" ? "Lights" : SKIES[i.sky].tag;
    return [sport, MODES[i.mode].short, timeTag(i), weather, d].join("_");
  }

  // Read the lights: a 30-second check at the field, and what to change for how good they turn out to be ----------
  // Grades in EV at ISO 100 (checked against real youth games: club fields EV 5.6-6.6, a gym 7.3-7.7).
  const GRADES = [
    { id: "bright", label: "Bright", ev: 8, mid: 8.5, like: "a lit college or high-school stadium" },
    { id: "good", label: "Good", ev: 7, mid: 7.5, like: "a good gym, a newer LED field" },
    { id: "typical", label: "Typical", ev: 6, mid: 6.5, like: "most club and youth fields" },
    { id: "dim", label: "Dim", ev: 5, mid: 5.5, like: "older lights, or the far end of the field" },
    { id: "poor", label: "Poor", ev: -99, mid: 4.5, like: "a few poles, a practice field" }];
  function lightsCheck(i, L, S, V) {
    if (L.where === "sun" && i.time !== "6pm") return null;
    const n0 = i.aperture, tT = V && !S ? 1 / 120 : 1 / 1000;  // the test: your widest aperture at a set shutter, Auto ISO
    const read = (ev) => near(ISOS, isoFor(n0, tT, ev));
    const floor = floorOf(i), comfy = comfyOf(i), ceiling = comfy * 2;
    const grades = GRADES.map((g, k) => {
      const lo = k ? read(GRADES[k - 1].ev) : null, hi = g.ev > -50 ? read(g.ev) : null;
      const reading = k === 0 ? `ISO ${hi.toLocaleString("en-US")} or lower` : hi ? `ISO ${lo.toLocaleString("en-US")}–${hi.toLocaleString("en-US")}` : `Over ISO ${lo.toLocaleString("en-US")}`;
      let plan;
      if (S) {
        const iso = isoFor(n0, floor, g.mid);
        if (iso <= comfy) plan = `${sh(floor)} at ${fn(n0)} needs about ${isoTxt(iso)}: clean. Keep the plan.`;
        else if (iso <= ceiling * 1.12) plan = `${sh(floor)} at ${fn(n0)} needs about ${isoTxt(iso)}: grain shows at full size. Keep the shutter and denoise afterwards: grain can be cleaned, blur can't.`;
        else {
          const t2 = 1 / near(SHUTTERS, 1 / (floor * iso / ceiling));
          plan = `${sh(floor)} would need about ${isoTxt(iso)}. Cap ISO at ${ceiling.toLocaleString("en-US")} and drop to ${sh(t2)}: shoot the peaks (the top of a jump, the plant before a kick), when players move least. Or keep ${sh(floor)} at the higher ISO and denoise.`;
        }
      }
      if (V) {
        const vi = isoFor(V.n, 1 / 120, g.mid);
        plan = (plan ? plan + " " : "") + `Video at 1/120, ${fn(V.n)}: about ${isoTxt(vi)}${vi > ceiling ? " (noisy: denoise in the edit, or keep the clips short and wide)" : ""}.`;
      }
      return { ...g, reading, plan, now: L.end >= g.ev && (k === 0 || L.end < GRADES[k - 1].ev) };
    });
    const steps = [
      { title: "How bright", text: `In M: ${S ? sh(tT) : shV(tT)}, ${fn(n0)}, Auto ISO. Aim where most of the play happens and half-press: the ISO the camera picks grades the lights (the table below). This plan expects about ${isoTxt(isoFor(n0, tT, L.end))}.` },
      { title: "How even", text: "Read the ISO again at the near sideline, midfield and the far corner. If it doubles (a stop) anywhere, the lights are patchy: keep the shutter locked and let Auto ISO climb in the dark corner, and expect grain there, not blur." },
      { title: "Confirm: no flicker", text: "With the settings above in place you're covered; to see what you're up against, turn anti-flicker off for a moment: a 10-frame burst at 1/2000 of a white jersey or the goal. Flick through: bands across the frame, or frames that jump brighter, darker or change color, mean the lights pulse. Turn anti-flicker back on and use the mechanical shutter. (Most new LED fields are clean; older lights rarely are.)" },
      { title: "What color", text: "One frame of a white jersey on auto white balance: if it comes out orange, green or magenta, set a custom white balance off a white card or jersey under the lights (LEDs usually land near 5000–5600 K, older lights near 4000 K and greenish)." }];
    // what prevents bands, flicker and color shifts in the first place: set before the first frame
    const dusk = i.time === "6pm";
    const prevent = [
      S && { set: "Anti-flicker shooting: On", stops: "Bursts that flicker brighter and darker", how: "The camera waits for the lights' brightest moment for each frame. It can slow the burst a little: worth it." },
      S && { set: "Shutter type: Mechanical", stops: "Dark bands across the frame", how: "The electronic shutter reads the sensor top to bottom, slower than the lights pulse, so the pulse paints stripes. The mechanical one exposes the whole frame at once." },
      S && { set: `Stills shutter: no faster than 1/2000`, stops: "Bands even with the mechanical shutter", how: S.t >= 1 / 2000 ? `Above 1/2000 the shutter's slit is narrower than one pulse of the lights. Your plan (${sh(S.t)}) is inside that.` : `Above 1/2000 the shutter's slit is narrower than one pulse of the lights, and your plan says ${sh(S.t)}: run the flicker check below, and if any bands show, come down to 1/2000 and let ISO make up the difference.` },
      V && { set: "Video shutter: exactly 1/120 (or 1/60)", stops: "Bands rolling through the picture", how: `The lights pulse 120 times a second on US power: 1/120 sees one whole pulse in every frame. Never 1/240 or faster under lights, even at 120p. (50 Hz countries: 1/100 or 1/50.)` },
      V && { set: "Video ISO and exposure: manual", stops: "The picture pulsing brighter and darker", how: "Auto ISO chases the lights' flicker. Set the ISO yourself and leave it." },
      { set: "White balance: custom or a fixed Kelvin", stops: "Skin and jerseys changing color between frames", how: "Auto white balance re-guesses every frame under lights. Custom WB off a white card on the field, or 5000–5600 K for LEDs." },
      i.filter !== "none" && { set: "Filter: off", stops: "Halos and ghost spots around the lamps", how: "Any glass in front of the lens reflects bright lamps back in. Pocket it for the night." },
      { set: "Screen brightness: manual, middle", stops: "Under- or over-exposing by eye", how: "In the dark the screen looks brighter than the photo is. Judge by the histogram and zebras." }].filter(Boolean);
    const when = dusk ? "The moment the lights come on (the sky still bright is the worst mix): switch to these." : "Set these before the first frame: then there's nothing to fix afterwards.";
    return { steps, grades, prevent, when, expect: grades.find((g) => g.now)?.label || "" };
  }

  /** "If your photos look like this": what you see, why it happens, and the fix, for this game. */
  function troubleshoot(i, L, S, V) {
    const night = L.where !== "sun" || i.time === "6pm", floor = floorOf(i), comfy = comfyOf(i);
    const out = [];
    const add = (when, look, why, fix) => { if (when) out.push({ look, why, fix }); };
    add(night, "Dark bands across the frame",
      "The lights pulse 120 times a second (on 60 Hz power). A shutter faster than one pulse, or an electronic shutter that reads the sensor top to bottom, catches the bright and dark of the pulse in different rows.",
      `Mechanical shutter and anti-flicker on for stills. If bands remain above 1/2000, come down to 1/1000.${V ? " For video set exactly 1/120 or 1/60 with the variable shutter; nudge it a hair (1/119.8…) until the bands hold still." : ""}`);
    add(night && S, "A burst flickers: frames brighter, darker or a different color",
      "Each frame caught the lights at a different point of their pulse, and older lights change color through it too.",
      "Anti-flicker on (it waits for the brightest moment). Set a custom white balance so the color stops wandering, and when you cull, keep the frames that match.");
    add(night && V, "Video pulses brighter and darker, or the color breathes",
      "Auto ISO or auto exposure chasing the lights' pulse, or a shutter out of step with it.",
      `Lock it: manual ISO, 1/120, ${fn(V?.n || i.aperture)}, a fixed white balance in Kelvin. Nothing on auto under lights.`);
    add(true, "Grainy, blotchy shadows",
      night ? "The frame was too dark and was brightened afterwards: lifting a dark RAW adds more noise than the same ISO in the camera would have." : "A high ISO, or a dark frame brightened afterwards.",
      `Expose right in the camera: raise the ISO rather than brightening later (up to about ISO ${comfy.toLocaleString("en-US")} is clean on your body). Then an AI denoiser on the RAW cleans up to two stops more.`);
    add(true, "The player is smeared but the background is sharp",
      "The shutter was too slow for how fast they moved.",
      `Back to ${sh(floor)} or faster. Set Auto ISO's minimum shutter to ${sh(floor)} so the camera raises ISO before it slows down.`);
    add(true, "The background is sharp but the face is soft",
      "Focus landed behind the player: a big focus area picked the higher-contrast background.",
      "A smaller tracking area on the player, Eye AF on, and start tracking before the play reaches them. Evaluate shows where the focus landed.");
    add(true, "Nothing is quite sharp, not even the background",
      night ? "In the dark, autofocus hunts and the slower shutter shows the camera's own shake." : "Camera shake, or focus that never locked.",
      `Keep the shutter at 1/${Math.max(2 * i.focal, 500)} or faster at ${i.focal}mm, stabilization on${night ? ", and start tracking a beat earlier: AF is slower under lights" : ""}.`);
    add(night, "Skin looks orange, green or magenta",
      "Auto white balance guesses under stadium light, and mixed lights (LED and older lamps) pull it different ways.",
      "Custom white balance off a white card or jersey under the lights, or a fixed Kelvin (try 5000–5600 K for LEDs). Shoot RAW so it can be fixed exactly in the edit.");
    add(night && i.filter !== "none", "Halos, ghost spots or streaks around the lights",
      "Your filter reflects the bright lamps back into the lens.",
      "Take the filter off for night games (keep it in your pocket), and use the lens hood.");
    add(true, "White jerseys blown out, with no folds or logos",
      night ? "The lights are strongest from above and the white fabric is the brightest thing in the frame." : "The meter averaged the frame and let the brightest thing clip.",
      "Zebras on: pull exposure down until the jerseys stop striping. A white that clipped is gone; a face a little dark lifts cleanly.");
    add(night || i.time === "noon", "Faces dark under caps and helmets, eye sockets in shadow",
      night ? "Stadium light comes from high poles, straight down onto the brim." : "The midday sun is overhead: the brim shades the eyes.",
      "Wait for the moment they look up (a celebration, the catch, the high five), shoot from lower, and allow +0.3 to +0.7 when the face is what matters.");
    add(night, "Shots look dark on the camera screen but fine on the computer (or the other way round)",
      "At night the screen looks brighter to your eyes, and its brightness may be set to automatic.",
      "Trust the histogram and the zebras, not the screen: set the screen's brightness to manual (the middle) before the game.");
    add(!night, "Hazy, washed-out pictures with low contrast",
      "Sun hitting the front of the lens (flare).",
      "Lens hood on, the sun behind you or to the side, and move along the sideline rather than shooting into it.");
    add(V, "Fast pans make verticals lean, a bat or a club bends",
      "Rolling shutter: the sensor is read top to bottom, and things move while it reads.",
      "Smoother, slower pans; follow the player rather than whipping to them. Many bodies read faster in a crop mode.");
    return out;
  }

  // Tier 1: exposure and motion --------------------------------------------------------------------
  function stills(i, L) {
    const s = SPORTS[i.sport], ff = i.sensor === "ff", c = ff ? 0.02 : 0.013;
    const comfy = comfyOf(i), ceiling = comfy * 2;
    const g = game(i), maxA = i.aperture, f = i.focal;
    const d = g.near ? g.near.dist : Math.min(s.dist, f <= 70 ? 6 : f <= 200 ? 15 : s.dist);
    // aperture: wide open to isolate; deep enough for the group to be sharp
    let n = maxA, deepNote = "";
    const needed = s.depth * f * f / (2 * c * (d * 1000) ** 2) * 1000;
    if (i.framing === "group") {
      n = Math.max(maxA, Math.min(8, stopUp(needed)));
      if (needed > 8.5) deepNote = `At ${f}mm and about ${d} m, covering a ${cm(s.depth)}-deep group takes about ${fn(stopUp(needed))}: more than the light allows. Settle for ${fn(n)}, shoot the moment two players are level, or zoom wider for the clusters.`;
    }
    // shutter: the sport's floor, faster when the light allows it
    let t = floorOf(i);
    let iso = isoFor(n, t, L.start);
    if (iso < 100) { t = Math.max(1 / 4000, t * iso / 100); iso = isoFor(n, t, L.start); }
    // too dark: shutter down to the sport's last resort, then the aperture back to wide open
    let compromise = "";
    const last = s.minShutter && 1 / near(SHUTTERS, g.speed / s.minShutter);
    if (iso > comfy && last && t > last) { t = last; iso = isoFor(n, t, L.start); compromise = `the shutter drops to ${sh(t)} (the slowest that still freezes the game)`; }
    if (iso > comfy && n > maxA) { n = maxA; iso = isoFor(n, t, L.start); compromise = (compromise ? compromise + " and " : "") + `the aperture opens back to ${fn(n)}`; }
    const isoEnd = isoFor(n, t, L.end);
    const dz = (k) => depth(k, f, d, c);
    const zone = [maxA, 4, 5.6, 8].filter((k, j, a) => k >= maxA && a.indexOf(k) === j).map((k) => `${fn(k)}: ${cm(dz(k))}`).join(" · ");
    return { t, n, iso, isoEnd, comfy, ceiling, d, f, zone, deepNote, compromise, needed, c };
  }

  /** The sport's own answers, combined: the nearest and farthest spots, the fastest shot and players (they set
   *  the shutter), the smallest players (they set the framing). Each is missing when not answered. */
  function game(i) {
    const G = GAME[i.sport], pick = (k) => (i[k] || []).map((v) => G[k][v]).filter(Boolean);
    const spots = pick("spot"), goals = pick("goal"), ages = pick("age");
    const top = (list) => list.reduce((a, b) => (!a || b.speed > a.speed ? b : a), null);
    const age = top(ages), goal = top(goals);
    const near = spots.length ? spots.reduce((a, b) => (b.dist < a.dist ? b : a)) : null;
    const far = spots.length ? spots.reduce((a, b) => (b.dist > a.dist ? b : a)) : null;
    return { spots, goals, ages, age, goal, near, far,
      speed: (age ? age.speed : 1) * (goal ? goal.speed : 1), h: ages.length ? Math.min(...ages.map((x) => x.h)) : 1.7 };
  }
  /** Why the shutter floor moved: the fastest players and the fastest shot picked. */
  function speedWhy(G) {
    const pct = (k) => `${Math.round(Math.abs(k - 1) * 100)}% ${k < 1 ? "slower" : "faster"}`;
    const parts = [];
    if (G.age && G.age.speed !== 1) parts.push(`${G.ages.length > 1 ? "The fastest players you picked, " : ""}${G.age.label.toLowerCase()}${G.ages.length > 1 ? "," : ""} move about ${pct(G.age.speed)} than high schoolers`);
    if (G.goal && G.goal.speed !== 1) parts.push(`${G.goals.length > 1 ? "the fastest shot you picked" : "your shot"}, ${G.goal.label.toLowerCase()}, ${G.goal.speed > 1 ? `moves about ${pct(G.goal.speed)} than the run of play` : "is slower than the run of play"}`);
    const t = parts.join(", and ");
    return t[0].toUpperCase() + t.slice(1);
  }
  /** The shutter floor: the sport's, scaled by how fast these players move. */
  function floorOf(i) { return 1 / near(SHUTTERS, game(i).speed / SPORTS[i.sport].shutter); }

  /** Video stabilization: what's left to the camera depends on what's holding it. */
  function stabilization(i) {
    const long = i.focal >= 200;
    const pick = {
      handheld: { value: "In-body stabilization: Active (or Standard for pans)",
        why: "Active steadies walking footage digitally, for a slight crop (about 1.1x); Standard keeps the whole frame for pans from where you stand." + (long ? ` At ${i.focal}mm handheld video shakes visibly: brace your elbows, lean on something, or use a monopod.` : "") },
      monopod: { value: "In-body stabilization: Standard",
        why: "The monopod takes the weight and the up-and-down bob; stabilization cleans up the small twists. A fluid head (or a tilt head) makes the pans that follow play smooth." + (long ? ` It's the right support for ${i.focal}mm video.` : "") },
      tripod: { value: "In-body and lens stabilization: Off",
        why: "On a tripod, stabilization hunts for movement that isn't there and can drift on a still shot. Set the fluid head's drag to the speed of play for pans." },
      gimbal: { value: "In-body: Off (or Standard) · Active: Off · lens stabilization: Off",
        why: "The gimbal's motors do the stabilizing. Active adds a crop and fights the gimbal: both correct the same move and the picture wobbles. Some shooters keep Standard on for the walking micro-jitter the motors miss: test both in the backyard." },
    }[i.rig];
    return { label: "Stabilization", ...pick };
  }

  function exposureComp(i) {

    if (i.kit === "light") {
      return i.framing === "single"
        ? { value: "+0.3 EV", why: "A white jersey filling the frame fools the meter into dimming it toward gray: +0.3 brings it back. On wider frames with grass around the player, switch to −0.3 to −0.7: then the grass sets the exposure and the white shirts blow out. Trust the zebras over either rule." }
        : { value: "−0.3 to −0.7 EV", why: "Wide frames are mostly grass, so the meter exposes for the grass and the white shirts blow out (the folds and logos go pure white, and no edit brings them back from a JPEG). Pull down until the shirts stop flashing in the zebras." };
    }
    if (i.kit === "dark") return { value: "+0.3 EV", why: "Dark uniforms make the meter brighten everything; it then underexposes faces against navy and black. +0.3 lifts the faces without blowing the sky." };
    return { value: "−0.3 EV", why: "With a white team and a dark team on the field, protect the whites: a white shirt that blows out is gone, a dark one lifts cleanly in the edit." };
  }

  function video(i, L) {
    const ff = i.sensor === "ff", adv = i.level === "advanced";
    let fps = i.fps || 60, res = i.res || "4k";   // (60p for everyone: 120p is usually overkill, said in its why)
    const b = gearOf(i).b, has = (r, f) => !b || GEAR.formats(b, r)?.[f] != null;
    let swapped = null;  // a format this body doesn't record, and what it records instead
    if (!has(res, fps)) {
      const want = `${res === "4k" ? "4K" : "1080p"} ${fps}p`, other = res === "4k" ? "1080" : "4k";
      if (has(other, fps)) res = other;
      else fps = Math.max(...Object.keys(GEAR.formats(b, res)).map(Number).filter((f) => f <= fps));
      swapped = want;
    }
    const crop = b ? GEAR.formats(b, res)[fps] : 1, vs = b ? b.vs : true;
    const slow = fps === 120, chosen = !!i.fps;
    const t = fps === 24 ? 1 / 50 : 1 / (fps * 2);
    const flicker = L.where !== "sun" || i.time === "6pm";
    // (60 Hz mains: multiples of 1/120 stay clean; 1/240 doesn't. A body without Variable Shutter has no 1/120:
    // 1/60 up to 60p, and at 120p only 1/125, which drifts a slow band)
    const tFlicker = fps < 60 ? 1 / 60 : vs === false ? (fps >= 120 ? 1 / 125 : 1 / 60) : 1 / 120;
    const highDR = L.where === "sun" && (i.sky === "clear" || i.sky === "mixed") && i.time !== "6pm";
    const log = adv && highDR;
    const base = log ? 800 : 100;
    const n = i.framing === "group" ? Math.max(i.aperture, 4) : i.aperture;
    const nd = Math.max(0, ndStops(n, t, base, L.start));
    const isoNeed = isoFor(n, flicker ? tFlicker : t, L.end);
    return { fps, res, fmt: `${res === "4k" ? "4K" : "1080p"} ${fps}p`, chosen, t, tFlicker, flicker, log, base, n, nd, isoNeed, ff, slow, crop, vs, swapped, body: b };
  }

  // The blueprint ----------------------------------------------------------------------------------
  function build(answers, mine = null) {
    const i = normalize(answers);
    // the optional answers, filled in (and remembered as assumed); an APS-C lens puts a full-frame body in crop mode
    i.assumed = { rig: !i.rig, lens: !i.lens };
    i.rig = i.rig || "handheld";
    i.body = i.sensor;
    i.crop = i.sensor === "ff" && i.lens === "apsc";
    if (i.crop) i.sensor = "apsc";
    const s = SPORTS[i.sport], L = light(i), adv = i.level === "advanced", ff = i.sensor === "ff";
    const doStills = i.mode !== "video", doVideo = i.mode !== "stills";
    const tiers = [];
    const big = [];  // the four numbers on the cheat sheet

    // Tier 1
    const t1 = [];
    let S = null, V = null;
    if (doStills) {
      S = stills(i, L);
      const ec = exposureComp(i);
      big.push({ k: "Shutter", v: sh(S.t) }, { k: "Aperture", v: fn(S.n) }, { k: "ISO", v: (adv ? "" : "Auto ≈ ") + isoTxt(Math.max(100, S.iso)).replace("ISO ", "") });
      const G = game(i), floor = floorOf(i);
      t1.push({ label: "Shutter speed (floor)", value: `${sh(S.t)} or faster`,
        why: (floor !== 1 / near(SHUTTERS, 1 / s.shutter) ? `${speedWhy(G)}, so the floor is ${sh(floor)} instead of ${sh(s.shutter)}. ` : "")
          + `${floor !== 1 / near(SHUTTERS, 1 / s.shutter) ? "That's fast enough to" : `${s.label} needs ${sh(floor)} to`} freeze ${i.sport === "baseball" ? "the swing and the ball off the bat (the ball itself still blurs: that's normal)" : i.sport === "track" ? "a sprinter's legs and arms" : i.sport === "basketball" ? "hands and the ball on a drive" : i.sport === "football" ? "a tackle, a stiff arm and the ball in flight" : "a kick, a tackle and flying hair"}.`
          + (S.t < floor ? ` The light allows ${sh(S.t)} here: take it, it costs nothing.` : "")
          + (S.compromise ? ` It's dark enough that ${S.compromise}.` : "") });
      t1.push({ label: "Aperture", value: i.framing === "single" ? `${fn(S.n)} (wide open)` : fn(S.n),
        why: (i.framing === "single"
          ? `Wide open isolates your athlete and melts the background. At ${S.f}mm and about ${S.d} m the sharp zone is only ${cm(depth(S.n, S.f, S.d, S.c))} deep: put the focus box on the face, not the jersey number.`
          : `For a group, the sharp zone has to cover about ${cm(s.depth)} front to back at about ${S.d} m.`)
          + ` Sharp zone at ${S.f}mm, ${S.d} m: ${S.zone}.` + (S.deepNote ? " " + S.deepNote : "") });
      t1.push(adv
        ? { label: "ISO", value: isoTxt(Math.max(100, S.iso)) + (L.end !== L.start ? ` → ${isoTxt(S.isoEnd)} under the lights` : ""),
            why: `What ${sh(S.t)} at ${fn(S.n)} needs in this light (${lightName(i, L)}). Over ${isoTxt(S.comfy)} on ${ff ? "a Full-Frame" : "an APS-C"} Hybrid Body, grain shows at full size; a denoiser cleans it, a missed moment can't be fixed.` }
        : { label: "Auto ISO guardrails", value: `M mode with Auto ISO: min 100, max ${isoTxt(Math.min(S.ceiling, Math.max(S.comfy, near(ISOS, (L.end < L.start ? S.isoEnd : S.iso) * 2)))).replace("ISO ", "")}`,
            why: `You set the shutter (the motion) and the aperture (the sharp zone); the camera picks the ISO for the light. It should land near ${isoTxt(Math.max(100, S.iso))}${L.end !== L.start ? ` now and ${isoTxt(S.isoEnd)} under the lights` : ""}. The max is the safety net: past it the picture gets darker instead of grainier, and you'll see it on the screen.` });
      t1.push({ label: "Exposure compensation", value: ec.value, why: ec.why + " Turn zebras on at 100+ (95+ for faces): anything flashing is losing detail." });
    }
    if (doVideo) {
      V = video(i, L);
      if (!doStills) big.push({ k: "Frame rate", v: V.fmt }, { k: "Shutter", v: V.flicker && L.where !== "sun" ? shV(V.tFlicker) : shV(V.t) }, { k: "Aperture", v: fn(V.n) });
      big.push({ k: "ND", v: L.where !== "sun" ? "Off" : V.nd >= 0.7 ? `${Math.round(V.nd)} stop${Math.round(V.nd) === 1 ? "" : "s"}` : "None" });
      const fpsWhy = {
        120: `120p plays back at a quarter speed in a 30p edit (5x in 24p). It's usually overkill for a highlight reel: 60p already gives clean 2x slow motion (what VS Splash's Game Reel uses), and 120p needs a stop more light (1/240 in daylight), fills cards about 40% faster, and is more to sort through. Keep it for a few planned slow-motion shots.${V.res === "4k" ? " Many hybrid bodies crop the frame (about 1.5x) and soften the picture at 4K 120p: check yours in the backyard, and drop to 4K 60p or 1080p 120p if it does." : " At 1080p most bodies record 120p from the full sensor width, so there's no crop."}`,
        60: "60p is smooth for fast play and still gives 2x slow motion in a 30p reel (2.5x in 24p): the sweet spot for highlight reels. 120p is usually overkill: a stop less light, bigger files, and on many bodies a cropped, softer picture at 4K, for slow motion most reels never use.",
        30: `30p is the standard for social and broadcast, but it has no slow motion, and fast ${SPORTS[i.sport].label.toLowerCase()} play looks a little juddery on pans. Fine for interviews, the sideline and the crowd; consider 60p for the action.`,
        24: `24p is the film look: beautiful for walk-ups, warmups and the crowd, but fast ${SPORTS[i.sport].label.toLowerCase()} play judders on pans and there's no slow motion. Consider 60p for the action and conform it to 24p in the edit.` }[V.fps];
      const resWhy = V.res === "4k" ? " 4K leaves room to crop up to 2x into a 1080 edit, or reframe for vertical." : " 1080p files are about a third the size of 4K and easier to edit, but there's no room to crop in.";
      t1.push({ label: "Frame rate", value: V.fmt + (V.chosen ? "" : " (Shot Hero's pick)"), why: fpsWhy + resWhy });
      t1.push({ label: "Shutter (180° rule)", value: V.flicker ? (L.where === "sun" ? `${shV(V.t)} in daylight, ${shF(V.fps, V.vs)} under the lights` : shF(V.fps, V.vs)) : shV(V.t),
        why: `Twice the frame rate gives natural motion blur: faster looks choppy and staccato, slower smears.` + (V.flicker ? ` Under LED lights on 60 Hz power (the US), set the variable shutter to exactly ${shV(V.tFlicker).replace("s", "")}${V.fps === 120 ? " (at 120p that's a 360° shutter: a touch smoother motion, but 1/240 would band)" : V.fps === 24 ? " instead of 1/50 (1/50 is out of step with US lights)" : ` instead of ${shV(V.t)}`}: the lights pulse 120 times a second, and it sees whole pulses in every frame, so no rolling bands.${V.body && V.vs === false && V.fps >= 60 ? ` Your ${V.body.name} has no Variable Shutter, so there's no exact 1/120: ${V.fps >= 120 ? "at 120p the nearest is 1/125, which drifts a slow band through the frame. Under LEDs, shoot 60p at 1/60 instead" : "use 1/60 (a whole pulse, so clean: a touch more motion blur than 1/120)"}.` : V.body && V.vs === null ? ` Check your ${V.body.name}'s movie menu for Variable Shutter; if it isn't there, use 1/60.` : ""} (On 50 Hz power, outside the Americas: ${V.fps >= 60 ? "1/100" : "1/50"}.)` : "") });
      if (L.where !== "sun") t1.push({ label: "ND filter", value: "Off: not recommended under lights",
        why: `Under ${L.where === "gym" ? "gym" : "stadium"} lights there's no extra light to cut: ${shV(V.tFlicker)} at ${fn(V.n)} already needs about ${isoTxt(Math.max(100, V.isoNeed))}. An ND would only push the ISO higher (more grain), and its glass ghosts the lamps. Leave it in the bag.` });
      else t1.push({ label: "ND filter", value: V.nd >= 0.7 ? `About ${Math.round(V.nd)} stop${Math.round(V.nd) === 1 ? "" : "s"} (ND${2 ** Math.round(V.nd)})` : "Not needed",
        why: V.nd >= 0.7
          ? `To hold ${shV(V.t)} at ${fn(V.n)} and ISO ${V.base} in ${lightName(i, L)}, the light has to come down ${V.nd.toFixed(1)} stops.` + (i.filter === "vnd" ? (V.nd > 6 ? " That's past the clean range of most variable NDs (about 6 stops before the X pattern): stop down to f/5.6 to cut 1–2 stops instead." : " Your VND covers it.") : " Without an ND, you'd need a very fast shutter (choppy, staccato motion) or f/11 and more (no background blur). A variable ND is the fix.")
          : `The light is low enough to shoot ${shV(V.flicker && L.where !== "sun" ? V.tFlicker : V.t)} at ${fn(V.n)} without one.` });
      t1.push({ label: "Picture profile", value: V.log ? `Log profile, base ISO ${V.base}, expose +1 to +1.7 over the meter` : adv ? "Neutral / standard profile (no log)" : "Standard profile",
        why: V.log ? "Harsh sun puts bright white jerseys next to deep shade: log keeps both, but needs grading, and its noise shows unless exposed generously (zebras on the brightest shirt at 94–100)." : L.where !== "sun" ? "Under artificial light the scene has little range, and log only adds noise: a standard profile looks right straight out of camera." : "Soft or changing light doesn't need log's range, and a standard profile is ready to post without grading." });
    }
    if (doVideo) t1.push(stabilization(i));
    if (i.mode === "hybrid") {
      t1.push({ label: "Mode dial split (recall slots 1 / 2 / 3)", value: "1 = Stills action · 2 = Stills backup · 3 = Video",
        why: hybridSplit(i, S, V, L) });
    }
    t1.forEach((x) => Object.assign(x, teach(x.label, i, S, V)));
    tiers.push({ id: 1, title: "Exposure & motion", badge: "Non-negotiable", items: t1 });

    // Tier 2: autofocus and drive
    const t2 = [];
    t2.push({ label: "Focus mode", value: doStills ? "AF-C (continuous)" : "Continuous AF",
      why: "The focus follows your athlete right up to the frame. AF-S locks once, and a player running at you leaves that distance in a second." });
    const area = i.sport === "baseball" && i.framing === "single"
      ? { v: "Tracking: Flexible Spot (S), pre-focused at the bag", why: "Base plays happen at a spot you know: half-press on the bag before the throw, so the focus is already there when the runner slides in." }
      : i.framing === "single"
        ? { v: "Tracking: Expanded Flexible Spot", why: "Start the box on your athlete and it follows them; the ring of points around it catches them if they slip out of the box. It picks one distance: theirs." }
        : { v: "Tracking: Zone", why: "Groups and fast balls move unpredictably: the camera picks the nearest face inside your zone, so you frame the play instead of chasing one player." };
    t2.push({ label: "Focus area", value: area.v, why: area.why });
    t2.push({ label: "Subject recognition", value: "Human · Eye priority (Auto eye)",
      why: "The camera finds faces and eyes inside your box and holds them as they turn: it's the single biggest jump in keeper rate on a modern body." });
    t2.push({ label: "AF tracking sensitivity", value: `${s.sens} (${["", "Locked On", "Locked On", "Standard", "Responsive", "Responsive"][s.sens]})`, why: s.sensWhy });
    if (doStills) {
      const GB = gearOf(i).b, GL = gearOf(i).l, quick = GB && (GB.read === "fast" || GB.read === "global");
      const cap = GB?.cap3 && GL && GL.maker !== "Sony" ? GB.cap3 : null;
      if (quick) t2.push({ label: "Drive mode", value: `Hi+ (${Math.min(cap || 30, GB.e, 30)} fps), electronic shutter`,
        why: `Your ${GB.name} reads its sensor ${GB.read === "global" ? "all at once (a global shutter)" : "fast (stacked)"}: the viewfinder stays live at full speed with no blackout, so Hi+ doesn't turn tracking into a slideshow.` + (GB.e > 30 ? ` It can do ${GB.e} fps, but 20–30 fps catches every moment of a game without thousands of extra frames to sort.` : "") + (cap ? ` With a ${GL.maker} lens, bursts with continuous autofocus stop at ${cap} fps: the body maker keeps full speed for its own lenses.` : "") });
      else t2.push({ label: "Drive mode", value: (i.sport === "track" || i.sport === "baseball" ? "Hi+ for predictable moments, Hi for tracking" : "Hi (not Hi+)") + (GB?.e ? ` · Hi+ is ${GB.e} fps on your ${GB.name}` : ""),
        why: "On most hybrid bodies Hi+ shoots the most frames but shows the last frame taken instead of live action, so you follow a slideshow and lose the player on a change of direction. Hi keeps the viewfinder live." + (i.sport === "track" || i.sport === "baseball" ? " For a sprinter in a lane or a swing at the plate, the path is known: Hi+ is worth it." : "") });
      if (GB && GB.mech === 0 && GB.read === "slow" && (L.where !== "sun" || i.time === "6pm")) {
        t2.push({ label: "Shutter type", value: "Electronic only: anti-flicker on, Variable Shutter to fine-tune",
          why: `Your ${GB.name} has no mechanical shutter, and its electronic shutter reads the sensor slower than LEDs pulse: expect bands at sports speeds under some lights. Anti-flicker times each frame to the peak; if bands still show, ${GB.vs ? "use Variable Shutter to fine-tune the speed until they fade" : "come down toward 1/500"}. It's the one real limit of this body for night games.` });
      } else if (quick && (L.where !== "sun" || i.time === "6pm" || i.sport === "baseball")) {
        t2.push({ label: "Shutter type", value: "Electronic (anti-flicker on)",
          why: `The ${GB.name}'s ${GB.read === "global" ? "global" : "stacked"} sensor reads fast enough that the electronic shutter neither bends a bat nor rolls bands like slower sensors do. If you ever see bands under old lights, switch to ${GB.mech ? "the mechanical shutter" : "Variable Shutter"}.` });
      } else if (L.where !== "sun" || i.time === "6pm" || i.sport === "baseball") {
        t2.push({ label: "Shutter type", value: GB && GB.mech == null ? "Mechanical if your body has one (anti-flicker on)" : "Mechanical (anti-flicker on)",
          why: (L.where !== "sun" || i.time === "6pm" ? "Under LEDs, the electronic shutter on most non-stacked sensors records dark bands and color shifts; the mechanical shutter with anti-flicker times each frame to the lights' peak." : "")
            + (i.sport === "baseball" ? " The electronic shutter bends a fast bat (rolling shutter): mechanical keeps it straight." : "") });
      }
      if (adv) t2.push({ label: "Back-button focus", value: "AF-ON on the thumb, the shutter button only shoots",
        why: "Hold the thumb to track, let go to keep the focus where it is when a player crosses in front: no refocusing on the referee." });
    }
    if (doVideo) {
      t2.push({ label: "AF transition speed / subject shift", value: "Transition 5–7 (fast) · Shift 4–5 (responsive)",
        why: "A player running at you changes distance fast: a slow transition always lags behind them, and a low shift sensitivity leaves the focus on the background (the Evaluate tab finds exactly this in clips)." });
    }
    if (doVideo && i.rig === "gimbal") {
      t2.push({ label: "Gimbal mode", value: "Pan Follow · fast follow speed · balanced and auto-tuned with the lens and ND on",
        why: "Pan Follow lets your pans through and keeps the horizon level: right for tracking play along the line. Switch to Lock for a fixed shot while you walk, and Pan-Tilt Follow when players come up at you. Sport moves fast: a fast follow speed with a little deadband, so a footstep doesn't swing the frame." });
      t2.push({ label: "Gimbal and focus", value: "AF-C with face and eye detection; record from the gimbal's trigger",
        why: "Modern autofocus keeps up with a walking shot: no focus motor needed. Connect the camera-control cable so the gimbal's button starts and stops recording, and your hands never leave the handles." });
    }
    t2.forEach((x) => Object.assign(x, teach(x.label, i, S, V)));
    tiers.push({ id: 2, title: "Autofocus & drive", badge: "Lock it in", items: t2 });

    // Tier 3: no surprises
    const g3 = game(i), yours = [];
    for (const x of g3.spots) yours.push({ level: "tip", title: `Your spot: ${x.label.toLowerCase()}`, text: x.tip });
    for (const x of g3.goals) yours.push({ level: "tip", title: `Your shot: ${x.label.toLowerCase()}`, text: x.tip });
    tiers.push({ id: 3, title: "No surprises", badge: "Warnings", items: [...warnings(i, L, S, V), ...yours] });

    // Tier 4: readiness
    tiers.push({ id: 4, title: "Day-before & warmup", badge: "Checklist", checklist: checklist(i, S, V) });

    for (const t of tiers) for (const x of t.items || []) if (!x.level) Object.assign(x, { key: keyOf(x.label), need: NEED[x.label] || "should", choices: choices(x.label, i).map((c) => same(c, x.value) ? x.value : c) });
    return applyMine({ inputs: i, name: name(i), big, tiers, light: L, numbers: { stills: S, video: V }, summary: summary(i, L), ideal: ideal(i, L, S, V),
      lights: lightsCheck(i, L, S, V), fixes: troubleshoot(i, L, S, V) }, mine);
  }

  // Your settings: how much each one matters, what it can be changed to, and the user's own values on top ----------
  // Must have: miss it and you lose the shot. Good to have: better photos, but you'll survive. Less critical: taste.
  const NEEDS = { must: { label: "Must have", line: "Miss it and you lose the shot" }, should: { label: "Good to have", line: "Better photos: set them if you have time" },
    style: { label: "Less critical", line: "Fine-tuning: fine to skip" } };
  const NEED = { "Shutter speed (floor)": "must", Aperture: "must", ISO: "must", "Auto ISO guardrails": "must", "Frame rate": "must",
    "Shutter (180° rule)": "must", "ND filter": "must", "Focus mode": "must", "Focus area": "must", "Shutter type": "must",
    "Exposure compensation": "should", "Picture profile": "should", Stabilization: "should", "Subject recognition": "should",
    "AF tracking sensitivity": "should", "Drive mode": "should", "AF transition speed / subject shift": "should", "Gimbal mode": "should",
    "Gimbal and focus": "should", "Mode dial split (recall slots 1 / 2 / 3)": "style", "Back-button focus": "style" };
  const keyOf = (label) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const num = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ",");  // (12800 → "12,800": much faster than toLocaleString, built hundreds of times a blueprint)
  // the same setting, written two ways ("f/2.8" and "f/2.8 (wide open)", "1/500s" and "1/500s or faster")
  const bare = (v) => String(v).toLowerCase().replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+or faster\b/, "").replace(/\s+/g, " ").trim();
  const same = (a, b) => bare(a) === bare(b);
  /** The values a setting can be changed to (anything else can be typed). */
  function choices(label, i) {
    const video = i.mode === "video", lit = i.time === "night" || i.time === "indoor" || i.time === "6pm";
    return ({
      "Shutter speed (floor)": SHUTTERS.filter((d) => d >= 125).map((d) => `1/${d}s or faster`),
      Aperture: STOPS.filter((n) => n >= i.aperture - 0.01 && n <= 11).map(fn),
      ISO: ISOS.filter((x) => x <= 25600).map((x) => `ISO ${num(x)}`),
      "Auto ISO guardrails": [3200, 6400, 12800, 25600, 51200].map((x) => `M mode with Auto ISO: min 100, max ${num(x)}`),
      "Exposure compensation": ["-1.0 EV", "-0.7 EV", "-0.3 EV", "0 EV", "+0.3 EV", "+0.7 EV", "+1.0 EV"],
      "Frame rate": ["4K 24p", "4K 30p", "4K 60p", "4K 120p", "1080p 30p", "1080p 60p", "1080p 120p"],
      // under lights, only shutters in step with 60 Hz LEDs (1/125 rolls bands): anything else can still be typed, and is warned about
      "Shutter (180° rule)": lit ? ["1/60s", "1/120s"] : ["1/50s", "1/60s", "1/100s", "1/120s", "1/125s", "1/250s", "1/500s"],
      "ND filter": ["Off", "1 stop (ND2)", "2 stops (ND4)", "3 stops (ND8)", "4 stops (ND16)", "5 stops (ND32)", "6 stops (ND64)"],
      "Picture profile": ["Standard", "Neutral", "HLG", "Log profile"],
      "Focus mode": video ? ["Continuous AF", "Manual focus"] : ["AF-C (continuous)", "AF-S (single)", "Manual focus"],
      "Focus area": ["Tracking: Expanded Flexible Spot", "Tracking: Flexible Spot", "Tracking: Zone", "Tracking: Wide", "Zone", "Wide", "Center"],
      "Subject recognition": ["Human · Eye priority (Auto eye)", "Human · Face only", "Off"],
      "AF tracking sensitivity": ["1 (Locked On)", "2 (Locked On)", "3 (Standard)", "4 (Responsive)", "5 (Responsive)"],
      "Drive mode": ["Hi+", "Hi", "Mid", "Lo", "Single shot"],
      "Shutter type": ["Mechanical (anti-flicker on)", "Electronic (anti-flicker on)", "Auto"],
    })[label] || [];
  }
  // the big numbers at the top, and the setting each one comes from
  const BIG_FROM = { Shutter: ["shutter-speed-floor", "shutter-180-rule"], Aperture: ["aperture"], ISO: ["iso", "auto-iso-guardrails"],
    "Frame rate": ["frame-rate"], ND: ["nd-filter"] };
  /** The user's own values ({key: value}) on top of the recommendation: each changed setting keeps ours as rec. */
  function applyMine(bp, mine) {
    bp.mine = 0;
    if (!mine) return bp;
    const byKey = {};
    for (const t of bp.tiers) for (const x of t.items || []) {
      if (!x.key) continue;
      byKey[x.key] = x;
      const v = typeof mine[x.key] === "string" ? mine[x.key].trim().slice(0, 120) : "";
      if (v && !same(v, x.value)) { x.rec = x.value; x.value = v; x.mine = true; bp.mine++; }
    }
    const short = { Shutter: /1\/\d+s/, Aperture: /f\/[\d.]+/, ISO: /\d[\d,]*(?!.*\d)/ };
    for (const b of bp.big) {
      const x = (BIG_FROM[b.k] || []).map((k) => byKey[k]).find((y) => y?.mine);
      if (!x) continue;
      const m = short[b.k]?.exec(x.value);
      b.rec = b.v; b.v = m ? m[0] : x.value; b.mine = true;
    }
    return bp;
  }

  // How to shoot it (the setting, and how it leans on the others) and what not to do: one line each, with this game's numbers ----
  function teach(label, i, S, V) {
    const s = SPORTS[i.sport], g = game(i), iso = (x) => isoTxt(Math.max(100, x));
    const run = 7 * g.speed;  // m/s: a player at full speed
    // motion blur on the sensor, in full-size pixels (pixel pitch: about 5.1 µm full frame, 3.9 µm APS-C)
    const blurPx = (t) => Math.max(1, Math.round(run * t * S.f / S.d / (i.sensor === "ff" ? 0.0051 : 0.0039)));
    const T = {
      "Shutter speed (floor)": () => ({
        not: `Not ${sh(S.t * 2)}: it saves a stop of ISO (${iso(S.iso / 2)}), but a sprinting player at ${S.d} m smears about ${blurPx(S.t * 2)} px at full size instead of ${blurPx(S.t)}: feet, hands and the ball go soft.`,
        ties: `The three share one exposure: ${sh(S.t)} → ${sh(S.t / 2)} costs a stop, paid in ISO (${iso(S.iso)} → ${iso(S.iso * 2)}) or in a wider aperture.` }),
      "Aperture": () => {
        const dz = (n) => cm(depth(n, S.f, S.d, S.c)), next = STOPS[STOPS.indexOf(stopUp(S.n)) + 3];
        const not = i.framing === "single"
          ? (S.n < 5.6 ? `Not f/5.6: the sharp zone grows from ${dz(S.n)} to ${dz(5.6)}, but the background sharpens and the ISO climbs ${(2 * log2(5.6 / S.n)).toFixed(1)} stops (to ${iso(S.iso * (5.6 / S.n) ** 2)}).` : `Not wider: f/5.6 is as wide as this lens opens; an f/2.8 lens would melt the background and save 2 stops of ISO.`)
          : (S.n > i.aperture ? `Not ${fn(i.aperture)} (wide open): the zone is only ${dz(i.aperture)} at ${S.d} m, and a ${cm(s.depth)}-deep group goes half soft.` : next ? `Not ${fn(next)}: a deeper zone (${dz(next)}), but every stop doubles the ISO (${iso(S.iso * (next / S.n) ** 2)}).` : `Not narrower: every stop doubles the ISO.`);
        return { not, ties: "The aperture sets the sharp zone and half the light: the wider it is, the less the shutter and ISO have to give." };
      },
      "ISO": () => ({ not: "Not Auto ISO: a fixed ISO means you choose the grain, not the camera. When the light drops, add one stop of ISO for each stop lost.",
        ties: `ISO comes last: the shutter (motion) and the aperture (sharp zone) are set first, and ISO makes up what the light doesn't give. Each doubling is one stop.` }),
      "Auto ISO guardrails": () => ({ not: "Not a fixed ISO: the light changes across the field and through the game; Auto ISO follows it while the shutter and aperture stay where the motion and focus need them.",
        ties: "Use M with Auto ISO: exposure compensation then moves the ISO, never your shutter or aperture." }),
      "Exposure compensation": () => ({ not: "Not 0: the meter makes every scene average gray, so white kit comes out dull and dark kit too bright.",
        ties: "In M with Auto ISO, compensation nudges the ISO. In full manual (fixed ISO) it does nothing: change the ISO yourself." }),
      "Frame rate": () => V.fps === 120
        ? { not: "Not 60p: only 2x slow motion in a 30p edit.", ties: "The frame rate sets the shutter: 120p wants 1/240 in daylight, a stop less light than 60p (under lights it stays at 1/120 to avoid bands)." }
        : V.fps === 60 ? { not: "Not 120p: usually overkill. On many bodies it crops and softens the picture at 4K, 1/240 costs a stop of light, and the files are bigger, for slow motion a reel rarely needs.", ties: "The frame rate sets the shutter: 60p wants 1/120." }
        : { not: "Not 60p: smoother on fast play and gives slow motion, at twice the file size.", ties: `The frame rate sets the shutter: ${V.fps}p wants ${shV(V.t)}, a stop more light than 60p, so the ND works harder in the sun.` },
      "Shutter (180° rule)": () => ({ not: "Not a stills speed (1/1000 and up): each frame is sharp, but motion plays back choppy, like a flip book.",
        ties: "The frame rate locks the shutter, so the aperture, the ND and the ISO do all of the exposure in video." }),
      "ND filter": () => V.nd >= 0.7
        ? { not: `Not f/11 instead: stopping down that far kills the background blur and softens the picture (diffraction).`, ties: "Each stop of ND is a stop the shutter doesn't have to climb: it's how the 180° rule survives sunlight." }
        : { not: "Not an ND here: it would only push the ISO up.", ties: "Without an ND, the aperture and ISO carry the exposure at the 180° shutter." },
      "Picture profile": () => V.log
        ? { not: "Not standard: the white shirts or the shade would clip in this light.", ties: `Log's base ISO is ${V.base}: higher than standard's 100, so the ND needs ${log2(V.base / 100).toFixed(0)} stops more in sun.` }
        : { not: "Not log: this light doesn't need its range, and log's noise shows when it's dark.",
            ties: V.flicker && i.time !== "6pm" ? "Under lights there's little range to save: standard's colors are ready to post, and its lower base ISO keeps the noise down." : "Base ISO 100 means fewer ND stops in the sun, and a picture ready to post." },
      "Stabilization": () => ({
        not: { handheld: "Not off: handheld video without it shows every heartbeat.", monopod: "Not Active: it crops the frame for shake the monopod already stops.", tripod: "Not on: with nothing to correct, it drifts on a still shot.", gimbal: "Not Active: it crops the picture and fights the gimbal's motors, and both correcting the same move makes a wobble." }[i.rig],
        ties: i.rig === "gimbal" ? "The gimbal steadies rotation; your knees steady the bob; the 180° shutter keeps the motion natural." : "Steadier footage lets the 180° shutter's natural blur read as motion, not shake." }),
      "Gimbal mode": () => ({ not: "Not Lock for following play: it holds one direction, so the players run out of the frame.",
        ties: "Balance first, then auto-tune: the motor strength is set for the weight on it, including the ND." }),
      "Gimbal and focus": () => ({ not: "Not manual focus with a focus wheel: at sports speed, face detection is quicker than your thumb.",
        ties: "Pairs with the AF transition speed above: the gimbal moves smoothly, the focus has to follow as fast." }),
      "Mode dial split (recall slots 1 / 2 / 3)": () => ({ not: "Not one setup for everything: a stills shutter makes choppy video, a video shutter blurs stills.",
        ties: "Each slot stores the shutter, aperture, ISO, focus area and drive together: one turn switches them all." }),
      "Focus mode": () => ({ not: `Not AF-S: it locks once, and a player running ${run.toFixed(0)} m/s leaves a ${S ? cm(depth(S.n, S.f, S.d, S.c)) : "thin"} sharp zone in a fraction of a second.`,
        ties: "AF-C moves the focus; the focus area decides who it follows." }),
      "Focus area": () => ({ not: i.framing === "group" ? "Not a single spot: plays move too fast to keep one small box on one player." : i.sport === "baseball" && i.framing === "single" ? "Not tracking the runner: the bag doesn't move, so focus there first." : "Not Zone: Zone grabs the nearest face, often the defender in front of your player.",
        ties: "With subject recognition on, the camera finds the eye inside this area and stays on it." }),
      "Subject recognition": () => ({ not: "Not off: without it the camera focuses on whatever is nearest in the box, usually the jersey number, not the eyes.",
        ties: "Needs AF-C and a tracking area: it only follows the eye inside the area you pick." }),
      "AF tracking sensitivity": () => ({ not: s.sens <= 2 ? "Not Responsive (4–5): it jumps to the first player who crosses in front." : s.sens >= 4 ? "Not Locked On (1–2): it's slow to follow a runner whose distance changes fast." : "Not 1–2 or 4–5: Locked On misses the switch to the ball carrier, Responsive jumps to every passer-by.",
        ties: "Pairs with the area: a small spot can be stubborn (low numbers); a wide Zone wants it livelier." }),
      "Drive mode": () => ({ not: "Not Lo or Mid: fewer frames per second miss the peak moment between frames.",
        ties: `More frames don't fix a slow shutter: ${S ? sh(S.t) : "the shutter"} makes each frame sharp, the burst picks the moment.` }),
      "Shutter type": () => ({ not: "Not electronic: on most non-stacked sensors it bands under LEDs and bends fast bats and arms.",
        ties: "Anti-flicker can slow the burst slightly: it waits for the lights' brightest moment for each frame." }),
      "Back-button focus": () => ({ not: "Not half-press: the camera refocuses every time you shoot, even when a referee crosses in front.",
        ties: "Pairs with AF-C: hold to track, let go to freeze the focus where it is." }),
      "AF transition speed / subject shift": () => ({ not: "Not the slow defaults: they're made for gentle, cinematic pulls and lag behind a player running at you.",
        ties: "Pairs with face and eye detection: the eye says who to follow, these say how fast." }),
    };
    return T[label] ? T[label]() : {};
  }

  // The ideal setup: everything they told us, against what this game really needs --------------------------
  const IDEAL_TAGS = { right: "Right on", over: "More than you need", short: "Short", upgrade: "Worth upgrading", plan: "The ideal" };
  function ideal(i, L, S, V) {
    const s = SPORTS[i.sport], g = game(i), ff = i.sensor === "ff", out = [];
    const add = (tag, title, text) => out.push({ tag, label: IDEAL_TAGS[tag], title, text });
    const d = g.far ? g.far.dist : s.dist, close = g.near ? Math.min(...g.spots.map((x) => x.near)) : Math.max(3, Math.round(s.dist / 4));
    const H = ff ? 24 : 15.6;  // sensor height, mm (landscape)
    // reach: the frame height a player needs (knees up for one player, two or three players across for a group)
    const frame = i.framing === "single" ? g.h * 0.75 : 2.7, what = i.framing === "single" ? "a player from the knees up" : "two or three players";
    const need = d * H / frame, covers = d * H / i.focal, fill = Math.min(100, Math.round(g.h / covers * 100));
    const needTxt = `${Math.round(need / 10) * 10}mm`;
    const At = g.far ? `At about ${d} m (${g.far.label.toLowerCase()}${g.spots.length > 1 ? ", your farthest spot" : ""})` : `At a typical ${s.label.toLowerCase()} distance (about ${d} m)`;
    const fills = fill >= 100 ? `a ${cm(g.h)} player is taller than the frame` : `a ${cm(g.h)} player fills about ${fill}% of it`;
    if (i.focal >= need * 2.2) add("over", `${i.focal}mm is more reach than ${d} m needs`,
      `${At}, ${i.focal}mm frames a picture only ${cm(covers)} tall: a face, not a play, and the action keeps leaving the frame. About ${needTxt} frames ${what}. Zoom back to that, or bring a ${need <= 220 ? "70-200mm" : "100-400mm"}: lighter, and at the same aperture it gathers the same light.`);
    else if (i.focal < need * 0.6) add("short", `${i.focal}mm is short for ${d} m`,
      `${At}, ${i.focal}mm frames ${cm(covers)} of height: ${fills}. About ${needTxt} would frame ${what}. Until then, crop in the edit (it costs pixels: a crop to fill keeps about ${Math.max(1, Math.round(((i.focal / need) ** 2) * (ff ? 33 : 26)))} MP)${ff ? ", or turn on the body's APS-C crop mode for 1.5x reach" : ""}, and wait for plays on your side.`);
    else add("right", `${i.focal}mm fits ${d} m`, `${At}, about ${needTxt} frames ${what}, and your ${i.focal}mm covers it, with room to zoom out for the group plays.`);
    if (g.spots.length > 1 && g.near.dist < d) {
      const lo = g.near.dist * H / frame;
      add(i.focal >= need * 0.8 ? "plan" : "short", `One zoom for ${g.near.dist}–${d} m`, `From ${g.near.label.toLowerCase()} (about ${g.near.dist} m) the same frame needs about ${Math.round(lo / 10) * 10}mm; from ${g.far.label.toLowerCase()}, about ${needTxt}. A zoom that covers ${Math.round(lo / 10) * 10}–${needTxt} moves between your spots without a lens change${i.focal >= need * 0.8 ? ": yours reaches the long end." : `: yours ends at ${i.focal}mm.`}`);
    }
    if (close < 6 && i.focal >= 400) add("plan", `The plays right in front of you (${close} m)`, `At ${close} m even the short end of a long zoom (often 100–150mm) frames only a face. The ideal setup is a second body (or a quick swap) with a 24-70mm for what happens at your feet: celebrations, the bench, the play that comes to you.`);
    // light: does the aperture fit it?
    if (S) {
      const Lw = Math.min(L.start, L.end), t = S.t, at = (n) => Math.max(100, isoFor(n, t, Lw));
      const now = at(i.aperture), comfy = S.comfy;
      if (now > comfy) {
        const opts = [2.8, 1.8].filter((n) => n < i.aperture - 0.05).map((n) => `${n === 1.8 ? "an f/1.8 prime (85mm or 135mm)" : "an f/2.8 zoom"} at ${isoTxt(at(n))}`);
        add("upgrade", `Your f/${i.aperture} lens works hard in this light`, `At ${sh(t)}, ${fn(i.aperture)} needs ${isoTxt(now)} ${L.end < L.start ? "once the lights take over" : "here"}, past the clean limit (${isoTxt(comfy)}) for ${ff ? "a Full-Frame" : "an APS-C"} Hybrid Body. ${opts.length ? `The same shot with ${opts.join(", or ")}. Each stop wider halves the ISO: it's the one upgrade that changes night and indoor games.` : "You already have the fastest glass: use a denoiser and give the shutter a third of a stop if the players allow."}`);
      } else if (i.aperture <= 2.8 && at(4) <= 400 && L.end === L.start) {
        add("over", `f/${i.aperture} is more light than this game needs`, `In ${lightName(i, L)} an f/4 lens would shoot ${sh(t)} at ${isoTxt(at(4))}: the same clean picture. Keep the f/2.8 for the background blur and the evening games; if you're choosing a lens for day games, an f/4 zoom is about half the weight.`);
      } else add("right", `${fn(i.aperture)} handles this light`, `${sh(t)} at ${fn(i.aperture)} lands at ${isoTxt(now)}${L.end < L.start ? " at the darkest part of the game" : ""}: clean on ${ff ? "a Full-Frame" : "an APS-C"} Hybrid Body.`);
      if (!ff && now > 3200) add("upgrade", "A full-frame sensor would buy about a stop", `A full-frame sensor gathers more light per picture: at ${isoTxt(now)} it shows about the grain your APS-C body shows at ${isoTxt(now / 2)}. For a season of night games, it's the second upgrade after faster glass.`);
    }
    if (i.crop) add("upgrade", "A full-frame lens would use your whole sensor", "With a full-frame lens the body shoots its full resolution (about 33 MP instead of 14) and gathers about a stop more light per picture: the same ISO looks a stop cleaner. You give up the free 1.5x reach of the crop.");
    else if (i.body === "apsc" && i.lens === "ff") add("right", "Full-frame lenses on an APS-C body", `They cover the sensor with room to spare (often sharpest in the middle, where you use them), your ${i.focal}mm frames like ${Math.round(i.focal * 1.5)}mm, and they move with you to a full-frame body later.`);
    if (V && V.nd >= 2 && i.filter !== "vnd") add("upgrade", "Video in this light wants an ND", `Daylight video at ${shV(V.t)} needs about ${Math.round(V.nd)} stops cut. A variable ND (2–6 stops) is the one accessory that makes the 180° shutter possible in sun.`);
    if (V) {
      if (i.rig === "gimbal" && i.focal >= 400) add("plan", "The gimbal and the long lens are two jobs", `A gimbal is made for moving shots at 16–70mm; at ${i.focal}mm it can't hide footsteps. The ideal kit: the gimbal with a 24-70 for walk-alongs and celebrations, and a monopod with a fluid head for the ${i.focal}mm shots.`);
      else if (i.rig === "gimbal") add("right", `A gimbal fits ${i.focal <= 70 ? "your lens" : "a 70-200"}`, `Walk-and-follow shots at ${i.focal}mm stay smooth on a 3-axis gimbal${i.focal >= 200 ? ": keep the moves slow at the long end" : ""}.`);
      else if (i.rig === "handheld" && i.focal >= 200) add("upgrade", "Long-lens video wants support", `At ${i.focal}mm handheld video shakes. A monopod with a fluid head is the cheapest upgrade for steady, panning footage; a gimbal suits the shorter lenses.`);
      else if (i.rig === "tripod" && i.sport !== "track") add("plan", "A tripod is for the wide, fixed shot", "Great for a locked-off wide of the whole field or the scoreboard. To follow play, a monopod with a fluid head pans as smoothly and moves with you.");
      else if (i.rig === "monopod") add("right", "A monopod fits game video", `Steady at ${i.focal}mm, quick to move, and smooth pans with a fluid head: the workhorse for sideline video.`);
    }
    if (S && i.filter === "vnd" && !V) add("over", "The VND stays home", "For stills you control the light with the shutter: the ND only costs light and adds glass that flares under the lights.");
    // position
    const best = { soccer: "field level on the end line or the sideline between the corner and the box, on the half your team attacks",
      baseball: "the photo well on the third-base side (first-base side for a left-handed batter)", track: "the infield at the end of the home straight",
      football: "the sideline 10–15 m ahead of the line of scrimmage, the end zone in the red zone", basketball: "the baseline, to one side of the hoop" }[i.sport];
    const stands = Object.values(GAME[i.sport].spot)[2];  // the stands: the third spot of each sport
    const back = g.spots.length > 0 && g.spots.every((x) => x === stands);
    add(back ? "plan" : "right", "Where the ideal shooter stands",
      `For ${s.label.toLowerCase()}, ${best}: the action comes toward you, so you get faces.`
      + (back ? " From the stands, the tips in Tier 3 get the most out of it; ask the coach or the league about field access, it's often a yes for team parents who ask."
        : g.spots.length ? (g.spots.includes(stands) ? " Spend as much of the game as you can at your field-level spot." : " You're there, or close to it.") : " Answer the optional game questions with where you can stand, and the reach above is worked out from there."));
    // the named upgrades: only when someone picked their gear (the quick answers don't say which mount they shoot)
    const ups = [];
    const { b: GB, l: GL } = gearOf(i);
    if (GEAR && (GB || GL)) {
      const Lw = Math.min(L.start, L.end), dark = L.where !== "sun" || i.time === "6pm";
      const lightShort = S ? Math.max(100, isoFor(i.aperture, S.t, Lw)) > S.comfy : V ? V.isoNeed > comfyOf(i) : false;
      for (const u of GEAR.upgrades({ b: GB, l: GL, sensor: i.body || i.sensor, n: i.aperture, focal: i.focal, need: Math.round(need / 10) * 10, dark, video: !!V,
        fast: !!S && ["soccer", "football", "basketball"].includes(i.sport), short: i.focal < need * 0.8, lightShort })) {
        ups.push(u);
        out.push({ tag: "upgrade", label: IDEAL_TAGS.upgrade, gear: true, title: `${u.kind === "lens" ? "Lens" : "Body"}: ${u.name} (${u.price}${u.used ? ", used" : ""})`, text: `${u.why} Price: ${u.priceSays}${u.used ? " used" : ""}.`, id: u.id });
      }
    }
    const worst = out.find((x) => x.tag === "short") || out.find((x) => x.tag === "upgrade");
    const extra = out.filter((x) => x.tag === "over");
    const verdict = worst ? `The one thing that would change this game the most: ${worst.title[0].toLowerCase() + worst.title.slice(1)}.`
      : extra.length ? "Your kit covers this game, with some to spare: you could carry less." : "Your kit fits this game: nothing to buy, everything to practice.";
    return { verdict, items: out, upgrades: ups };
  }

  function lightName(i, L) {
    if (L.where === "gym") return "a typical gym (EV 7–8)";
    if (L.where === "stadium") return "typical field lights (EV 6–7; a lit high-school stadium is often a stop brighter)";
    return `${SKIES[i.sky].label.toLowerCase()} at ${timeLabel(i)} (EV ${L.start})`;
  }

  function summary(i, L) {
    const s = SPORTS[i.sport];
    const G = GAME[i.sport], extra = ["spot", "goal", "age"].filter((k) => i[k]).map((k) => i[k].map((v) => G[k][v].label).join(" + "));
    const body = (i.body || i.sensor) === "ff" ? "Full-Frame" : "APS-C", gb = gearOf(i).b;
    return `${s.label} · ${MODES[i.mode].label} · ${gb ? gb.name : `${body} Hybrid Body`}${i.crop ? " with an APS-C lens (crop mode)" : ""} · ${gearOf(i).l ? gearOf(i).l.name : `${apLabel(i)} at ${i.focal}mm`} · ${FRAMING[i.framing].label} · ${timeLabel(i)}${L.where === "sun" ? `, ${SKIES[i.sky].label.toLowerCase()}` : ""} · ${FILTERS[i.filter].label}${i.mode !== "stills" ? ` · ${RIGS[i.rig || "handheld"].label}${i.assumed?.rig ? " (assumed)" : ""}` : ""} · ${LEVELS[i.level].label}${extra.length ? " · " + extra.join(" · ") : ""}`;
  }

  function hybridSplit(i, S, V, L) {
    const one = S ? `${sh(S.t)}, ${fn(S.n)}, ${i.level === "advanced" ? isoTxt(Math.max(100, S.iso)) : "Auto ISO"}, ${i.framing === "single" ? "Expanded Flexible Spot" : "Zone"}, Hi` : "";
    const two = L.end !== L.start
      ? `the same for under the lights: ${S ? `${sh(Math.max(S.t, SPORTS[i.sport].minShutter || 1 / 1000))}, ${fn(i.aperture)}, Auto ISO max ${S.ceiling}` : ""}`
      : i.framing === "single"
        ? `the group version: ${S ? fn(Math.max(S.n, 5.6)) : "f/5.6"}, Zone, for when the play bunches up`
        : `the isolation version: ${fn(i.aperture)}, Expanded Flexible Spot, for the one-on-ones`;
    const three = V ? `${V.fmt}, ${V.flicker && L.where !== "sun" ? shV(V.tFlicker) : shV(V.t)}, ${fn(V.n)}${V.nd >= 0.7 ? `, ND about ${Math.round(V.nd)} stop${Math.round(V.nd) === 1 ? "" : "s"}` : ""}` : "";
    return `Slot 1: ${one}. Slot 2: ${two}. Slot 3 (or the movie position): ${three}. Register each in the camera's memory (MR) slots: switching is one turn of the dial, about half a second, and video settings stay separate from stills, so the 180° shutter never leaks into your stills.`;
  }

  function warnings(i, L, S, V) {
    const w = [], add = (level, title, text) => w.push({ level, title, text });
    const ff = i.sensor === "ff";
    if (i.time === "6pm") {
      add("critical", "The light falls off a cliff", `From golden hour to dusk you lose 2–3 stops in about 30 minutes${S ? `: Auto ISO climbs from about ${isoTxt(Math.max(100, S.iso))} to ${isoTxt(S.isoEnd)}` : ""}. Check the ISO every few minutes; switch to your lights slot (2) the moment the stadium lights carry the field.`);
      add("warn", "Two kinds of light at once", "Warm, low sidelight from the sun mixes with cool LED from the towers. Faces go orange on one side and blue on the other for 15–20 minutes. Shoot the side of the field where one light wins.");
      add("warn", "Flicker and banding", "When the LEDs come on: anti-flicker on, mechanical shutter for stills" + (V ? ", exactly 1/120 for video" : "") + ". A shutter out of step with 60 Hz lights paints dark bands through the frame.");
      add("tip", "Lock the white balance", "Auto WB swings between frames as the sky changes, and a burst won't match. Use 5500K in sun, then about 4000–4500K (older lights) or 5000–5600K (LED) under the towers: or set a custom WB off a white jersey once the lights take over.");
    }
    if (i.time === "8am") {
      add("warn", "Low sun flare", "The sun is 15–25° up: shoot with it behind you or to the side, lens hood on. Backlit is beautiful (rim light on hair and spray off the turf) but needs about +1 EV and kills contrast.");
      add("warn", "Sun and shade on one field", "Sunlit turf next to a shaded sideline is 3–4 stops apart. Expose for faces in the sun; a player stepping into the shade needs Auto ISO or a quick adjustment.");
      add("warn", "Condensation", "Stepping out of an air-conditioned car into humid morning air fogs the front and rear glass, and it can take 15 minutes to clear. Bring the bag out 20 minutes early, zipped, so the gear warms up first.");
      add("tip", "Squinting into the sun", "Players facing low sun squint. Find the end of the field where the sun is at their side, not in their eyes.");
    }
    if (i.time === "noon" && i.sky !== "overcast") {
      add("warn", "Eye-socket and cap-brim shadows", "Overhead sun leaves eyes in dark sockets and faces under cap brims black." + (i.sport === "baseball" ? " Baseball caps are the worst case: wait for the head to tilt up (a throw, a catch) or expose for the face." : "") + " +0.3 EV in the edit lifts them; don't push the whole frame up.");
      add("warn", "The harshest contrast of the day", "White jerseys and deep shadows can't both fit: protect the whites (zebras), lift the shadows later. RAW gives you about 2 stops more to work with.");
    }
    if (i.time === "4pm" && i.sky !== "overcast") {
      add("tip", "The best light of the day is coming", "Warm sidelight from about 4 PM: pick the sideline with the sun behind your shoulder and faces glow. Long shadows cross the field, so a player half in shadow needs a beat until they run out of it.");
    }
    if (i.sky === "overcast") {
      add("tip", "A giant softbox", "Clouds flatten shadows and make colors and faces rich: the easiest light there is. But it's 2–3 stops darker than sun: raise the Auto ISO max a stop.");
      add("warn", "Dull gray skies", "A white sky in the frame reads as dead gray or blown white. Shoot from a lower angle downward so the grass or the stands are the background, or frame tighter.");
    }
    if (i.sky === "mixed") {
      add("warn", "The light changes 2 stops as clouds pass", "Even advanced shooters: use M with Auto ISO today. Fixed ISO will be 2 stops off half the game. Re-check the zebras after each change.");
    }
    if (L.where === "stadium") {
      add("warn", "Pools of light", "Stadium towers light the field unevenly: the middle is a stop brighter than the corners and the sidelines. Players running from one into the other change exposure: Auto ISO covers it.");
      add("tip", "Autofocus slows in the dark", "Below about EV 8 focus acquisition slows: start tracking earlier, and keep Eye AF on, which holds better than area tracking in low light.");
    }
    if (L.where === "gym") {
      add("critical", "Cycling gym lights", "Many gym lights pulse with the power line: frames alternate brighter, darker and differently colored. Anti-flicker on, mechanical shutter, and expect 1/1000 at f/2.8 to need ISO 4000–8000.");
      add("warn", "The white balance trap", "Gyms mix warm tungsten, cool LED and daylight from windows; Auto WB turns skin orange or green. Set a custom WB off a gray card or a white jersey at center court before tip-off.");
      add("warn", "Tight baselines", `You're 2–8 m from the action. ${i.focal >= 200 ? `Your ${i.focal}mm lens is too long under the basket: ` : ""}a 24-70mm (or a 35mm) for under the basket, 70-200mm for the far end.`);
      add("tip", "No flash", "Most leagues ban it, and it blinds players at the free-throw line.");
    }
    if (i.aperture >= 5 && L.where !== "sun") {
      add("critical", "Your lens is losing the light", `At ${fn(i.aperture)}, ${sh(S ? S.t : 1 / 1000)} needs about ${isoTxt(isoFor(i.aperture, S ? S.t : 1 / 1000, L.end))}: past the clean range. Rent or borrow an f/2.8 zoom or a fast prime (an 85mm f/1.8 costs little): it's 2 stops, which is four times the light.`);
    } else if (variable(i) && i.aperture >= 5 && i.time === "6pm") {
      add("warn", "Variable aperture at dusk", `Your lens is ${fn(i.aperture)} at the long end:`+" the last 30 minutes of a dusk game run out of light first. Zoom wider (to its brighter end) as it gets dark.");
    }
    if (S && S.iso > S.comfy) {
      add("critical", "The light won't freeze the action cleanly", `${sh(S.t)} at ${fn(S.n)} needs ${isoTxt(S.iso)}: grain will show. Keep the shutter (a blurred moment is a lost moment), shoot RAW and clean it up with a denoiser later.`);
    }
    const dark = L.where !== "sun";  // night games and indoors: nothing to cut
    if (dark && (i.filter === "vnd" || i.filter === "cpl")) {
      const f = i.filter === "vnd" ? "variable ND" : "polarizer";
      add("critical", `Leave the ${f} off tonight`, `Not recommended ${L.where === "gym" ? "indoors" : "at night"}: under lights there's no extra light to cut. The ${f} costs ${i.filter === "vnd" ? "1.5 to 8 stops" : "1.5 to 2 stops"}, pushes the ISO up into grain${V ? " (the frame rate fixes the video shutter, so nothing else can make up for it)" : ""}, and its glass ghosts the lamps. Take it off before the game.`);
    } else if (i.filter === "vnd") {
      add("warn", "VND: watch for the X", "Near full strength, and on lenses wider than about 24mm, variable NDs show a dark X across the frame (cross-polarization). Back off the dial a notch; if the X stays, swap to a fixed ND.");
      add("critical", "VND off at dusk and indoors", "A forgotten VND costs 1.5–8 stops at the worst possible time. It comes off the moment the sun goes down or you walk inside.");
      if (i.mode === "stills") add("tip", "Stills don't need a VND", "For stills you control light with the shutter: a VND just costs light and adds a glass surface for flare.");
    }
    if (i.filter === "cpl" && !dark) {
      add("warn", "CPL costs 1.5–2 stops", "Your Auto ISO will be higher than it looks. Remove it at dusk and indoors.");
      add("tip", "Turning the polarizer", "Rotate it while looking at the turf: the sheen disappears and the green deepens. It works best with the sun at 90° to you; with the sun behind you it does little.");
    }
    if (i.filter === "uv" && L.where !== "sun") {
      add("warn", "Clear filter under lights", "Point light sources bounce between the filter and the lens: ghost blobs in the frame. Take it off at night and indoors.");
    }
    if (doVideoNoND(i, V)) {
      add("critical", "No ND in bright light", `Without an ND, the 180° shutter (${shV(V.t)}) is ${Math.round(V.nd)} stops too bright at ${fn(V.n)}. Either buy a VND before the game or shoot video at f/11+ (no background blur) or a fast shutter (choppy motion).`);
    }
    if (i.crop) add("warn", "An APS-C lens on a full-frame body", `The lens only lights the middle of the sensor, so the body shoots in APS-C crop mode: about 14 MP from a 33 MP sensor${V ? " (video in Super 35 crop, still sharp 4K on most bodies)" : ""}, with APS-C noise and the 1.5x reach. Everything on this page is worked out that way. Check that crop mode is set to Auto, or the corners go black.`);
    if (!ff) add("tip", "APS-C reach", `Your ${i.focal}mm frames like ${Math.round(i.focal * 1.5)}mm on full frame: a real advantage from the sideline. The flip side: about a stop less clean ISO, so keep the max a stop lower.`);
    if (i.sport === "baseball") add("tip", "Know where the play goes", "Pre-focus on the base the runner is heading to, and frame the shortstop/second base for double plays. Through the pitcher's delivery, the batter's face is your shot, not the pitcher's back.");
    if (i.sport === "soccer") add("tip", "Shoot toward the goal you're beside", "From the goal line or the corner, players come toward you: faces, not backs. Change ends at half time.");
    if (i.sport === "track") add("tip", "The finish is fixed", "Pre-focus on the finish line or the take-off board and wait for them to arrive: Hi+ and a fixed point beat chasing.");
    if (i.sport === "football") add("tip", "Stay ahead of the line of scrimmage", "Stand 10–15 yards downfield of the ball: the carrier runs toward you. Keep clear of the restricted area and the chains.");
    if (V && i.rig === "gimbal") {
      if (i.focal >= 400) add("warn", "A long lens on a gimbal", `At ${i.focal}mm every footstep and motor correction shows, and an extending zoom (most 100-400s) shifts the balance as it zooms. Pick one focal length and balance for it, or better: the gimbal with a 16-35 or 24-70 for walk-alongs, a monopod for the long shots.`);
      else if (i.focal >= 200) add("tip", "A 70-200 on a gimbal", "It works (an internal zoom keeps the balance), but it's about 1.5 kg up front: slower, shorter moves, and a monopod for the long, static stretches.");
      if (i.filter === "vnd" && L.where === "sun") add("warn", "Balance with the VND on", "A variable ND adds weight at the front of the lens: balance and auto-tune with it fitted, or the motors strain and buzz. Turning the VND ring on a gimbal also nudges the camera: set it before the play.");
      add("tip", "Walk like a gimbal shooter", "Bent knees, heel-to-toe, elbows in: the gimbal fixes rotation, not your up-and-down bob. For low tracking shots of feet and the ball, flip to underslung (flashlight) mode.");
      add("tip", "Pace your arms", "Camera, lens and gimbal weigh about 2.5–3.5 kg. Between plays, rest it on its fold-out tripod or hold it at your chest: a whole game with arms out is a workout, and tired arms shake.");
      if (i.mode === "hybrid") add("warn", "Stills from a gimbal", "Stills on a gimbal are slow to frame and a long lens doesn't fit: plan a second body for stills, or take the camera off the gimbal at the breaks.");
    }
    const { b: GB, l: GL } = gearOf(i);
    if (V && V.swapped) add(V.chosen ? "warn" : "tip", V.chosen ? `${GB.name} doesn't record ${V.swapped}` : `${V.fmt} on your ${GB.name}`,
      V.chosen ? `Everything here is worked out for ${V.fmt}, the closest it records.` : `Its 4K stops at ${Math.max(...Object.keys(GEAR.formats(GB, "4k")).map(Number))}p, so the plan uses ${V.fmt}: smooth play and 2x slow motion. For the sharpest wide shots, 4K 30p (no slow motion).`);
    if (V && V.crop > 1.05) add("tip", `${V.fmt} crops ${V.crop}x on the ${GB.name}`, `The body records ${V.fmt} from the middle of the sensor: your ${i.focal}mm frames like ${Math.round(i.focal * V.crop)}mm (handy from the far side), and wide shots need a wider lens. ${V.crop >= 1.4 ? "The picture is a touch noisier under lights: the crop uses less of the sensor." : ""}`.trim());
    if (GB && S && GB.cap3 && GL && GL.maker !== "Sony") add("warn", `${GL.maker} lens: ${GB.cap3} fps bursts`, `Your ${GB.name} limits bursts with continuous autofocus to ${GB.cap3} fps on ${GL.maker} and other third-party lenses. ${GB.cap3} fps is plenty for ${SPORTS[i.sport].label.toLowerCase()}; the full speed needs the body maker's lenses.`);
    if (GB && V && !GB.ibis && !GL?.ois && i.rig === "handheld") add("warn", "No stabilization in the body or lens", `Your ${GB.name} has no in-body stabilization${GL ? " and your lens has none" : ""}: handheld video shakes at anything past about 50mm. Use the digital Active stabilization (it crops), a stabilized lens, or a monopod.`);
    if (GB && !GB.evf && L.where === "sun" && i.time !== "6pm") add("tip", "No viewfinder in bright sun", `The ${GB.name} frames on its rear screen, which washes out in direct sun: turn its brightness to Sunny Weather, shade it with a cap brim, or fit a screen loupe.`);
    if (GL && GL.g >= 2000) add("tip", `${(GL.g / 1000).toFixed(1)} kg of lens`, `The ${GB ? "" : ""}${GL.name.replace(/^(Sony|Tamron|Sigma) /, "")} is heavy for a whole game handheld: a monopod takes the weight and steadies the long end${S ? ` (keep ${sh(S.t)} or faster)` : ""}.`);
    if (V && i.rig === "handheld" && i.focal >= 200) add("warn", "Long-lens video, handheld", `At ${i.focal}mm a breath shows in the picture. Brace your elbows on your chest, lean on a post, or bring a monopod: it's the cheapest steadiness there is.`);
    const order = { critical: 0, warn: 1, tip: 2 };
    return w.sort((a, b) => order[a.level] - order[b.level]);
  }
  const doVideoNoND = (i, V) => V && V.nd >= 2 && i.filter !== "vnd";

  function checklist(i, S, V) {
    const ff = i.sensor === "ff", dark = i.time === "night" || i.time === "indoor";
    const day = [
      { id: "format", text: "Format both cards in the camera (never on a computer). V60 or faster for stills bursts" + (V ? (V.res === "4k" ? ", V90 for " + V.fmt : ", V60 for " + V.fmt) : "") + "." },
      { id: "space", text: storage(i, V, ff) },
      { id: "batt", text: gearOf(i).b?.battery === "NP-FW50" ? `Charge three batteries: the ${gearOf(i).b.name}'s small NP-FW50 lasts about 350 shots${V ? " or 60 minutes of video" : ""}.` : "Charge the main battery and a spare" + (V ? " (video burns a battery in about 90 minutes: bring two spares)" : "") + "." },
      ...(gearOf(i).b?.slots === 1 ? [{ id: "slot", text: `One card slot on the ${gearOf(i).b.name}: no backup copy. Use a fresh, fast card and copy it off the moment you're home.` }] : []),
      { id: "clean", text: "Clean the front and rear lens glass; check the sensor against a white sky at f/16 for dust spots." },
      { id: "test", text: "Test your recall slots (1/2/3) in the backyard at the same time of day, and shoot a few frames of a moving subject." },
      { id: "pack", text: "Pack lens cloths, a rain sleeve and a towel" + (i.filter === "none" ? "." : dark ? `. Leave the ${{ vnd: "VND", cpl: "polarizer", uv: "UV filter" }[i.filter]} off the lens: not recommended under lights.` : ", and the " + { vnd: "VND", cpl: "polarizer", uv: "UV filter" }[i.filter] + (i.time === "6pm" ? " (off when the sun goes down)." : ".")) },
    ];
    if (L_isLights(i)) day.push({ id: "fast", text: "Pack your fastest lens: under lights it's the difference between ISO 3200 and 12800." });
    if (i.time === "8am") day.push({ id: "warmup", text: "Plan to take the bag out of the car 20 minutes early to beat condensation." });
    if (V && i.rig === "gimbal") day.push(
      { id: "gimbal-charge", text: "Charge the gimbal, update its firmware the day before (never at the field), and test the camera-control cable: record starts from the gimbal's button." },
      { id: "gimbal-balance", text: "Balance the gimbal with the exact setup: lens, hood" + (i.filter !== "none" && !dark ? ", filter" : "") + ", battery and card in. Then run auto-tune." },
      { id: "gimbal-plate", text: "Pack the quick-release plate on the camera and the tool to tighten it." });
    if (V && (i.rig === "monopod" || i.rig === "tripod")) day.push({ id: "support", text: `Pack the ${i.rig} and its quick-release plate; set the fluid head's drag for the speed of play.` });
    if (V) day.push({ id: "audio", text: "Turn on the camera's mic and set levels: crowd noise and the whistle make a reel feel real." });
    const site = [
      { id: "burst", text: "Shoot test bursts during warmups, zoom in to 100%: are the eyes sharp?" },
      { id: "zebra", text: "Zebras and the histogram: are the " + (i.kit === "dark" ? "faces bright enough against the dark kit" : "white jerseys clipping") + "?" },
      { id: "wb", text: "Lock white balance: a custom WB off a gray card or a white jersey" + (i.time === "6pm" ? ", and again when the lights take over" : "") + "." },
      { id: "spot", text: "Pick your spot: the sun behind you, the action coming toward you." },
      ...(V && i.rig === "gimbal" ? [{ id: "gimbal-check", text: "Check the balance after any lens or filter change; recalibrate if the horizon tilts." }] : []),
      { id: "settings", text: "Read your Tier 1 numbers off this sheet one last time." },
    ];
    return [{ title: "Day before", items: day }, { title: "On site, 15 minutes before", items: site }];
  }
  const L_isLights = (i) => i.time === "night" || i.time === "indoor" || i.time === "6pm";

  function storage(i, V, ff) {
    const raw = ff ? 35 : 25;  // MB, compressed RAW
    const frames = i.mode === "video" ? 0 : i.mode === "hybrid" ? 1500 : 2500;
    const stillGB = frames * raw / 1000;
    const perMin = V ? (V.res === "4k" ? { 24: 0.75, 30: 0.75, 60: 1.1, 120: 1.5 } : { 24: 0.4, 30: 0.4, 60: 0.6, 120: 0.75 })[V.fps] : 0;  // GB a minute (long-GOP, high bitrate)
    const videoGB = V ? perMin * (i.mode === "video" ? 40 : 15) : 0;  // minutes recorded
    const total = Math.ceil((stillGB + videoGB) / 10) * 10;
    const card = total <= 100 ? 128 : total <= 220 ? 256 : 512;
    const parts = [frames ? `about ${frames.toLocaleString("en-US")} RAW frames (${Math.round(stillGB)} GB)` : "", V ? `about ${i.mode === "video" ? 40 : 15} minutes of ${V.fmt} (${Math.round(videoGB)} GB)` : ""].filter(Boolean);
    return `Plan for ${parts.join(" and ")}: about ${total} GB. A ${card} GB card in each slot, set to back up (stills) or relay.`;
  }

  // Exports ----------------------------------------------------------------------------------------
  function markdown(bp, title, checked = {}) {
    const lines = [`# ${title || bp.name}`, "", `_${bp.summary}_`, "", "**At a glance:** " + bp.big.map((b) => `${b.k} ${b.v}`).join(" · "), ""];
    for (const t of bp.tiers) {
      lines.push(`## Tier ${t.id}: ${t.title} (${t.badge})`, "");
      for (const x of t.items || []) {
        lines.push(x.level ? `- **${x.level === "critical" ? "CRITICAL" : x.level === "warn" ? "Warning" : "Tip"}: ${x.title}.** ${x.text}`
          : `- **${x.label}: ${x.value}${x.mine ? ` (yours; Shot Hero recommends ${x.rec})` : ""}.** _${NEEDS[x.need].label}._ ${x.why}`);
        if (x.ties) lines.push(`  - _How to shoot it:_ ${x.rec || x.value}. ${x.ties}`);
        if (x.not) lines.push(`  - _What not to do:_ ${x.not.replace(/^Not (.)/, (_, c) => c.toUpperCase())}`);
      }
      for (const g of t.checklist || []) {
        lines.push(`### ${g.title}`, "");
        for (const c of g.items) lines.push(`- [${checked[c.id] ? "x" : " "}] ${c.text}`);
        lines.push("");
      }
      lines.push("");
    }
    const F = typeof PregameField !== "undefined" ? PregameField.plan(bp) : null;
    if (F) lines.push("## Where to stand", "", ...PregameField.lines(F), "");
    if (bp.lights) {
      lines.push("## Under the lights: no bands, no flicker", "", `_${bp.lights.when}_`, "");
      for (const x of bp.lights.prevent) lines.push(`- **${x.set}.** Prevents: ${x.stops.toLowerCase()}. ${x.how}`);
      lines.push("", "## Read the lights (when you arrive)", "");
      for (const x of bp.lights.steps) lines.push(`- **${x.title}.** ${x.text}`);
      lines.push("", "| The camera picks | Lights | Like | What to do |", "|---|---|---|---|");
      for (const g of bp.lights.grades) lines.push(`| ${g.reading} | ${g.label}${g.now ? " (expected)" : ""} | ${g.like} | ${g.plan} |`);
      lines.push("");
    }
    lines.push("## If your photos look like this", "");
    for (const x of bp.fixes) lines.push(`- **${x.look}.** ${x.why} _Fix:_ ${x.fix}`);
    lines.push("");
    lines.push("## The ideal setup for this game", "", `_${bp.ideal.verdict}_`, "");
    for (const x of bp.ideal.items) lines.push(`- **${x.label}: ${x.title}.** ${x.text}`);
    lines.push("");
        lines.push("Made with Sideline Shot Hero.");
    return lines.join("\n");
  }

  function cheatSheet(bp, title, checked = {}) {
    const e = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const tier = (t) => t.checklist
      ? `<section><h2><span>${t.id}</span>${e(t.title)}</h2>${t.checklist.map((g) => `<h3>${e(g.title)}</h3><ul class="cl">${g.items.map((c) => `<li><label><input type="checkbox" ${checked[c.id] ? "checked" : ""}> ${e(c.text)}</label></li>`).join("")}</ul>`).join("")}</section>`
      : `<section><h2><span>${t.id}</span>${e(t.title)} <em>${e(t.badge)}</em></h2><ul>${t.items.map((x) => x.level
        ? `<li class="${x.level}"><b>${e(x.title)}</b> ${e(x.text)}</li>`
        : `<li class="n-${x.need}"><b>${e(x.label)}${x.need === "must" ? " <i>Must</i>" : ""}</b><strong>${e(x.value)}</strong>${x.mine ? `<small>Yours · we recommend ${e(x.rec)}</small>` : ""}</li>`).join("")}</ul></section>`;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title || bp.name)}</title>
<style>
:root{color-scheme:dark}body{margin:0;background:#0B0F19;color:#eef2f7;font:15px/1.45 -apple-system,system-ui,sans-serif;padding:16px;max-width:760px;margin:auto}
h1{font-size:20px;margin:4px 0}p.s{color:#94a3b8;font-size:12px;margin:0 0 14px}
.big{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-bottom:16px}.big div{background:#111827;border:1px solid #1f2937;border-radius:10px;padding:10px}
.big small{display:block;color:#94a3b8;font-size:11px;text-transform:uppercase;letter-spacing:.06em}.big b{font-size:20px;color:#fbbf24}
h2{font-size:15px;margin:18px 0 8px;display:flex;align-items:center;gap:8px}h2 span{background:#fbbf24;color:#0B0F19;border-radius:6px;padding:0 7px}h2 em{font-style:normal;color:#34d399;font-size:11px;text-transform:uppercase}
h3{font-size:13px;color:#94a3b8;margin:12px 0 4px}ul{list-style:none;padding:0;margin:0}li{padding:8px 0;border-bottom:1px solid #1f2937}
li b{display:block;font-size:12px;color:#94a3b8}li strong{font-size:16px}li b i{font-style:normal;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#fbbf24;margin-left:6px}li small{display:block;font-size:12px;color:#fbbf24;margin-top:2px}li.critical b{color:#fb7185}li.warn b{color:#fbbf24}li.tip b{color:#34d399}
li.critical,li.warn,li.tip{font-size:13px}.cl li{font-size:14px}input{transform:scale(1.2);margin-right:6px}
@media print{body{background:#fff;color:#000}.big div{background:#fff}.big b{color:#000}li{border-color:#ccc}}
</style></head><body><h1>${e(title || bp.name)}</h1><p class="s">${e(bp.summary)}</p>
<div class="big">${bp.big.map((b) => `<div><small>${e(b.k)}</small><b>${e(b.v)}</b></div>`).join("")}</div>
${bp.tiers.map(tier).join("")}${(() => { const F = typeof PregameField !== "undefined" ? PregameField.plan(bp) : null; return F ? `<section><h2><span class="pin"><svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M12 22.6s7.6-6.7 7.6-12.8a7.6 7.6 0 0 0-15.2 0c0 6.1 7.6 12.8 7.6 12.8z"/><circle cx="12" cy="9.8" r="2.9" fill="#fbbf24"/></svg></span>Where to stand</h2><div class="field">${PregameField.svg(F, F.best, false)}</div><ul>${F.spots.filter((x) => x.yours).map((x) => `<li class="${x.rank === "Best" ? "tip" : ""}"><b>${x.n}. ${e(x.name)}</b> (${e(x.rank)}): ${e(x.action)}. ${e(x.lens)}</li>`).join("")}</ul></section>` : ""; })()}${bp.lights ? `<section><h2><span>!</span>No bands, no flicker</h2><p class="s">${e(bp.lights.when)}</p><ul>${bp.lights.prevent.map((x) => `<li><b>${e(x.set)}.</b> Prevents ${e(x.stops.toLowerCase())}.</li>`).join("")}</ul></section>` : ""}${bp.lights ? `<section><h2><span>☾</span>Read the lights</h2><p class="s">${e(bp.lights.steps[0].text)}</p><ul>${bp.lights.grades.map((g) => `<li class="${g.now ? "tip" : ""}"><b>${e(g.reading)}: ${e(g.label)}.</b> ${e(g.plan)}</li>`).join("")}</ul></section>` : ""}<section><h2><span>?</span>If your photos look like this</h2><ul>${bp.fixes.map((x) => `<li><b>${e(x.look)}.</b> ${e(x.fix)}</li>`).join("")}</ul></section><section><h2><span>★</span>The ideal setup</h2><p class="s">${e(bp.ideal.verdict)}</p><ul>${bp.ideal.items.map((x) => `<li class="${x.tag === "short" || x.tag === "upgrade" ? "warn" : x.tag === "right" ? "tip" : ""}"><b>${e(x.label)}: ${e(x.title)}</b> ${e(x.text)}</li>`).join("")}</ul></section><p class="s" style="margin-top:18px">Pregame · VS Digital Pro</p></body></html>`;
  }

  return { GAME, GAME_QS, RIGS, LENSES, RES, FPS, MODES, SPORTS, APERTURES, FOCALS, FRAMING, KITS, TIMES, SKIES, FILTERS, LEVELS, DEFAULTS,
    NEEDS, timeOf, clock, sunTimes, normalize, build, name, markdown, cheatSheet, isoFor, ndStops, depth, sh, shV, fn, isoTxt, cm, near, ISOS, STOPS, SHUTTERS };
})();
if (typeof module !== "undefined") module.exports = PregameRules;
