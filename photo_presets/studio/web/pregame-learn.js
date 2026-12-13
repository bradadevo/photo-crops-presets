/* Pregame: the teacher. For someone who knows their camera's menus but not the ideas behind them: every bit of
   jargon in a blueprint can be tapped for a plain explanation, an everyday picture of it, what it means with
   *this* game's numbers, and something to try. "The triangle, with your numbers" lets you trade stops and see what
   each choice costs; "Test yourself" asks ten questions built from the blueprint, so it sticks.
   Uses PregameRules (pregame-rules.js) for the arithmetic. No page code: testable on its own. */

const PregameLearn = (() => {
  const R = typeof PregameRules !== "undefined" ? PregameRules : require("./pregame-rules.js");
  const st = (bp) => bp.numbers.stills, vd = (bp) => bp.numbers.video;
  const iso = (x) => R.isoTxt(Math.max(100, x));

  // The glossary: `match` finds the term in the blueprint's own text (the first time in each line is linked) ------
  const TERMS = [
    { id: "triangle", match: /exposure triangle/i, title: "The exposure triangle",
      what: "Three controls decide how bright a photo is: shutter speed, aperture and ISO. Each one also does a second job, and that second job is why you pick it: the shutter freezes or blurs motion, the aperture sets how deep the sharp zone is, ISO decides how much grain you get.",
      picture: "Filling a bucket from a tap. The shutter is how long the tap runs, the aperture is how wide the tap opens, ISO is a pump that boosts a weak trickle (with some noise). Any combination that fills the bucket gives the same brightness.",
      yours: (bp) => st(bp) ? `Today: the sport fixes your shutter (${R.sh(st(bp).t)}), your framing fixes your aperture (${R.fn(st(bp).n)}), and ISO gets whatever is left: about ${iso(st(bp).iso)}. That order, motion first, sharp zone second, grain last, is the whole method.` : "In video the shutter is fixed by the frame rate (the 180° rule), so the aperture, the ISO and an ND filter do the balancing.",
      tryIt: "Use the triangle panel at the top of the blueprint: drag the shutter one stop faster and watch the ISO double to make up for it." },
    { id: "stop", match: /\bstops?\b/i, title: "A stop",
      what: "The unit of light. One stop is double or half the light. Every control speaks it: shutter 1/1600 → 1/800 is one stop more light; f/2.8 → f/4 is one stop less; ISO 400 → 800 is one stop brighter.",
      picture: "A stop is one doubling. Two stops is 4x, three stops is 8x. Your eye barely notices a third of a stop; it clearly sees one.",
      yours: (bp) => st(bp) ? `Opening from f/5.6 to f/2.8 is 2 stops: four times the light. At ${R.sh(st(bp).t)} that's the difference between ${iso(R.isoFor(5.6, st(bp).t, bp.light.end))} and ${iso(R.isoFor(2.8, st(bp).t, bp.light.end))}${bp.light.end !== bp.light.start ? " under the lights" : ""}.` : "Your ND filter is measured in stops: a 3-stop ND lets in an eighth of the light.",
      tryIt: "Count stops on the dial: most cameras move in thirds, so three clicks is one stop." },
    { id: "shutter", match: /\bshutter speed\b|\bshutter\b(?! type)/i, title: "Shutter speed",
      what: "How long the sensor sees the scene. Short times (1/1600s) freeze a kick; long ones (1/60s) smear it. For stills, it's the first number you set in sports, because a blurred moment can't be fixed later.",
      picture: "A blink. The shorter the blink, the less a moving thing travels during it: at 1/2000s a sprinter at 9 m/s moves under half a centimetre.",
      yours: (bp) => st(bp) ? `${R.sh(st(bp).t)} for ${R.SPORTS[bp.inputs.sport].label.toLowerCase()}. Each halving of the time (1/1600 → 1/3200) costs one stop of light.` : `In video it's tied to the frame rate: ${R.shV(vd(bp).t)} at ${vd(bp).fps}p.`,
      tryIt: "In the backyard, shoot someone jogging at 1/250, 1/1000 and 1/2000 and zoom in on the hands: you'll see exactly where the blur stops." },
    { id: "aperture", match: /\baperture\b|\bf-number\b|\bwide open\b|\bstop down\b/i, title: "Aperture (the f-number)",
      what: "The size of the hole in the lens. Smaller f-numbers are bigger holes: f/2.8 lets in more light than f/5.6 and makes the sharp zone thinner. Each full stop multiplies the f-number by about 1.4: f/2.8, 4, 5.6, 8, 11.",
      picture: "Squinting. Narrow your eyes and more of the world is in focus but it's darker; open them wide and it's bright but the focus is picky.",
      yours: (bp) => st(bp) ? `You're at ${R.fn(st(bp).n)}. At ${st(bp).f}mm and about ${st(bp).d} m: ${st(bp).zone}.` : `You're at ${R.fn(vd(bp).n)}.`,
      tryIt: "Shoot two kids standing one stride apart at f/2.8 and at f/8: only one face is sharp at f/2.8." },
    { id: "gimbal", match: /\bgimbal\b/i, title: "A 3-axis gimbal",
      what: "A handheld stabilizer with three motors, one for each way the camera can turn (pan, tilt, roll). Sensors feel every wobble and the motors cancel it, so the camera glides while you walk or run alongside the play. It fixes turning, not bouncing: that's your knees' job.",
      picture: "A chicken's head: the body bobs and turns, the head stays perfectly still.",
      yours: (bp) => bp.inputs.mode === "stills" ? "For stills you don't need one: the shutter freezes the moment." : bp.inputs.rig === "gimbal" ? `Yours is set for Pan Follow with the camera's stabilization off (Active off). At ${bp.inputs.focal}mm ${bp.inputs.focal >= 400 ? "it struggles: keep it for the shorter lens" : "it's in its element"}.` : "You're not using one today: the Stabilization line says what does the job instead.",
      tryIt: "Balance it with your lens and ND on, then walk 20 m beside someone jogging: once with straight legs, once with bent knees. The difference is all bob." },
    { id: "ibis", match: /in-body stabilization|\bstabilization\b/i, title: "In-body stabilization",
      what: "The sensor floats on magnets and moves against your shake. Standard corrects small shakes over the whole frame; Active (on many bodies) adds a digital correction that crops the picture slightly, for walking shots.",
      picture: "A cup of coffee in a car: your hand tilts against the bumps so it doesn't spill.",
      yours: (bp) => bp.inputs.mode === "stills" ? "For stills at sports shutter speeds it's barely needed, but it doesn't hurt: leave it on." : `With a ${({ handheld: "handheld camera", monopod: "monopod", tripod: "tripod", gimbal: "gimbal" })[bp.inputs.rig]}: see the Stabilization line for which mode, and why.`,
      tryIt: "Film 10 seconds handheld at your longest focal length with it off, then on: play them back side by side." },
    { id: "autoiso", match: /\bAuto ISO\b|\bM mode\b/, title: "M mode with Auto ISO",
      what: "You choose the shutter and the aperture (the two that change the picture); the camera chooses the ISO for the light. The best of both: your motion and sharp zone never change, and the exposure keeps up with clouds and lights.",
      picture: "Cruise control that only touches the throttle: you still steer.",
      yours: (bp) => st(bp) ? `Shutter ${R.sh(st(bp).t)}, aperture ${R.fn(st(bp).n)}, and a max ISO as the safety net.` : "",
      tryIt: "Point at the bright sky and then at the shade: watch the ISO number change while your shutter and aperture stay put." },
    { id: "iso", match: /\bAuto ISO\b|\bISO\b/, title: "ISO",
      what: "How much the camera amplifies the light it got. It adds no light: it turns up the volume, and grain comes up with it. Doubling ISO is one stop brighter.",
      picture: "Turning up a quiet recording: the voice gets louder and so does the hiss.",
      yours: (bp) => st(bp) ? `Expect about ${iso(st(bp).iso)}${bp.light.end !== bp.light.start ? ` at the start and ${iso(st(bp).isoEnd)} under the lights` : ""}. ${bp.inputs.sensor === "ff" ? "A Full-Frame" : "An APS-C"} Hybrid Body stays clean up to about ${iso(st(bp).comfy)}.` : "In video, ISO is usually left at the profile's base and an ND controls the light.",
      tryIt: "Shoot the same frame at ISO 800, 3200 and 12800 and look at a face at 100%: that's your personal grain limit." },
    { id: "zone", match: /\bsharp zone\b|\bdepth of field\b|\bfocal plane\b/i, title: "The sharp zone (depth of field)",
      what: "Focus is a slice of distance, not a point. Everything in the slice is sharp; in front of and behind it things blur. The slice gets deeper with smaller apertures (f/8), more distance and shorter lenses.",
      picture: "A sheet of glass standing in the field, facing you. Only what touches the glass is sharp. Wide open, the glass is thin; stopped down, it's a thick slab.",
      yours: (bp) => st(bp) ? `At ${st(bp).f}mm and about ${st(bp).d} m: ${st(bp).zone}. Two players one stride apart (about 75 cm) only fit when the zone is deeper than that.` : "",
      tryIt: "Upload a burst to the Evaluate tab: it measures each face and tells you whether a soft player was in front of or behind the zone." },
    { id: "ev", match: /\bEV\b/, title: "EV (exposure value)",
      what: "Two uses of one idea. As a light level, EV says how bright the scene is: bright sun is EV 15, a lit youth field at night about EV 6.5 (a high-school stadium about a stop brighter) (each step a stop). As exposure compensation (+0.3 EV), it tells the camera to come out a third of a stop brighter or darker than its meter thinks.",
      picture: "A brightness scale for the world: from noon sun (15) to a dim gym (7), that's 8 stops, or 256 times less light.",
      yours: (bp) => `Your game: EV ${bp.light.start}${bp.light.end !== bp.light.start ? ` falling to about EV ${bp.light.end}` : ""}.`,
      tryIt: "" },
    { id: "ec", match: /\bexposure compensation\b|[+−-]0\.\d(?: to [+−-]0\.\d)? EV\b/i, title: "Exposure compensation",
      what: "A brighter-or-darker nudge to the camera's meter. The meter assumes the scene averages out to mid-gray; white shirts, snow and dark kits fool it, and compensation corrects that. In M mode with Auto ISO it shifts the ISO.",
      picture: "Telling a friend who always under-salts: 'a pinch more than you'd think'.",
      yours: (bp) => `Yours: ${R.KITS[bp.inputs.kit].label.toLowerCase()} kit, ${bp.inputs.framing === "single" ? "tight frames" : "wide frames"}. Check the zebras after you set it.`,
      tryIt: "" },
    { id: "meter", match: /\bmeter(s|ed|ing)?\b/i, title: "The meter",
      what: "The camera's light sensor. It assumes everything averages out to mid-gray, which is right for most scenes and wrong for a frame full of white or black.",
      picture: "A thermostat that always aims for 'room temperature', even in a sauna.",
      yours: () => "", tryIt: "Fill the frame with a white jersey and then with grass, without changing anything: watch the meter swing." },
    { id: "zebras", match: /\bzebras?\b/i, title: "Zebras",
      what: "Moving stripes the camera paints, live, over any part of the picture brighter than the level you choose. Set to 100+, they mark pure white with no detail left (blown out). Turn them on in the display menu; they never appear in the photo.",
      picture: "A warning light on the dashboard for 'this part is clipping'.",
      yours: (bp) => bp.inputs.kit === "dark" ? "With dark kits, set them to about 95 and watch faces and the sky, not the shirts." : "Watch the white jerseys: if they're striped, the folds and logos are gone. Dial exposure down until the stripes just stop.",
      tryIt: "Point at a white shirt in sun with zebras at 100+, then lower the exposure a third of a stop at a time until the stripes vanish." },
    { id: "histogram", match: /\bhistogram\b/i, title: "The histogram",
      what: "A graph of the photo's brightness: dark on the left, bright on the right. A spike jammed against the right edge means blown highlights; against the left, black shadows with no detail.",
      picture: "A census of every pixel, lined up from darkest to brightest.", yours: () => "", tryIt: "" },
    { id: "nd", match: /\bND\d*\b|\bVND\b|\bvariable ND\b|\bND filter\b/i, title: "ND filter",
      what: "Neutral density: sunglasses for the lens. It cuts light without changing color, so you can keep a slow shutter or a wide aperture in bright sun. A variable ND (VND) turns like a dial, usually 2 to 6 clean stops.",
      picture: "Sunglasses: the world gets darker, not different.",
      yours: (bp) => vd(bp) ? (vd(bp).nd >= 0.7 ? `You need about ${Math.round(vd(bp).nd)} stop${Math.round(vd(bp).nd) === 1 ? "" : "s"} to hold ${R.shV(vd(bp).t)} at ${R.fn(vd(bp).n)}.` : "Today's light doesn't need one.") : "For stills you don't need one: use a faster shutter.",
      tryIt: "" },
    { id: "rule180", match: /180°( rule)?/i, title: "The 180° rule",
      what: "For video, set the shutter to about 1 over twice the frame rate: 1/50 at 24p, 1/125 at 60p, 1/250 at 120p. Each frame then has the motion blur your eye expects. Much faster looks choppy, like a strobe.",
      picture: "Old film cameras had a half-circle (180°) shutter spinning once per frame: half the time open, half closed.",
      yours: (bp) => vd(bp) ? `${vd(bp).fps}p → ${R.shV(vd(bp).t)}.` : "", tryIt: "" },
    { id: "fps", match: /\b(60|120|24|30)p\b|\bframe rate\b/i, title: "Frame rate",
      what: "Frames recorded each second. 60p is smooth, with 2x slow motion: the sweet spot for highlight reels. 120p played back at 30p is 4x slow motion, usually overkill. Higher rates need faster shutters (the 180° rule), so they need more light.",
      picture: "A flip book with more pages per second.", yours: (bp) => vd(bp) ? `You're at ${vd(bp).fps}p.` : "", tryIt: "" },
    { id: "log", match: /\blog( profile)?\b/i, title: "Log profile",
      what: "A flat, gray-looking recording that keeps far more range from the darkest shade to the brightest shirt, for color grading later. It needs a higher base ISO and generous exposure, or the shadows get noisy.",
      picture: "Recording a band with every microphone flat, so you can mix it properly afterwards.", yours: () => "", tryIt: "" },
    { id: "afc", match: /\bAF-C\b|\bAF-S\b|\bContinuous AF\b/, title: "AF-C vs AF-S",
      what: "AF-S (single) focuses once when you half-press and locks. AF-C (continuous) keeps refocusing while you hold the button, so a player running at you stays sharp. Sports is always AF-C.",
      picture: "AF-S is taking a measurement once; AF-C is a range-finder that keeps measuring.", yours: () => "", tryIt: "" },
    { id: "area", match: /\bExpanded Flexible Spot\b|\bFlexible Spot\b|\bTracking: Zone\b|\bfocus area\b|\bfocus box\b/i, title: "Focus area (where the camera looks)",
      what: "Which part of the frame the camera is allowed to focus on. Flexible Spot: a small box you place. Expanded Flexible Spot: the box plus a ring of helpers if the subject slips. Zone: a bigger region where the camera picks. With Tracking, the box follows the subject once you start.",
      picture: "Telling a friend where to look: 'that one, in the red' (spot) vs 'someone over there' (zone).",
      yours: (bp) => bp.inputs.framing === "single" ? "You isolate one athlete: a small box on them." : "You shoot plays: a zone, and the camera finds the nearest face.", tryIt: "" },
    { id: "eye", match: /\bEye priority\b|\bEye AF\b|\bsubject recognition\b|\bauto eye\b/i, title: "Subject recognition (Eye AF)",
      what: "The camera recognizes people, then faces, then eyes, and focuses on the eye. It's the biggest single improvement in sports focusing of the last decade.",
      picture: "An assistant who always looks at the player's eyes for you.", yours: () => "", tryIt: "" },
    { id: "sens", match: /\btracking sensitivity\b|\bLocked On\b|\bResponsive\b/i, title: "AF tracking sensitivity",
      what: "How quickly the focus lets go of your subject when something else appears. Low (Locked On) ignores a referee crossing in front; high (Responsive) jumps to new subjects fast.",
      picture: "How stubborn a dog is about its ball when another ball rolls past.", yours: (bp) => R.SPORTS[bp.inputs.sport].sensWhy, tryIt: "" },
    { id: "drive", match: /\bHi\+|\bdrive mode\b/i, title: "Drive mode (Hi vs Hi+)",
      what: "How many frames a second the camera fires while you hold the shutter. Hi+ is the fastest; on many hybrid bodies it shows you the last photo taken instead of the live scene between frames, which makes a moving player hard to follow.",
      picture: "Watching a slideshow while trying to catch a ball.", yours: () => "", tryIt: "" },
    { id: "eshutter", match: /\bmechanical( shutter)?\b|\belectronic shutter\b|\brolling shutter\b/i, title: "Mechanical vs electronic shutter",
      what: "The mechanical shutter is a physical curtain; the electronic one reads the sensor line by line. Reading line by line takes time on most sensors, so fast things bend (a bat curves) and pulsing lights draw bands.",
      picture: "Photocopying a moving page: the copy comes out skewed.", yours: () => "", tryIt: "" },
    { id: "flicker", match: /\banti-flicker\b|\bflicker\b|\bbanding\b|\bvariable shutter\b/i, title: "Flicker and anti-flicker",
      what: "Many LED and gym lights pulse with the power line (120 times a second in the US). A fast shutter can catch them dim, so frames vary or show bands. Anti-flicker waits for the bright peak; in video, a shutter of 1/60, 1/120 or 1/240 stays in step.",
      picture: "Filming a computer screen and seeing a rolling bar.", yours: () => "", tryIt: "" },
    { id: "wb", match: /\bwhite balance\b|\bAuto WB\b|\bcustom WB\b|\bKelvin\b|\b\d{4}K\b/i, title: "White balance (Kelvin)",
      what: "Tells the camera what white looks like under this light, so skin and white shirts come out neutral. Measured in Kelvin: about 5500K is daylight, 3200K warm indoor bulbs. Locking it keeps a burst consistent.",
      picture: "Telling your eyes 'this paper is white' so everything else falls into place.", yours: () => "", tryIt: "Set a custom WB off a white jersey: point, fill the frame, press the button." },
    { id: "bbf", match: /\bback-button focus\b|\bAF-ON\b/i, title: "Back-button focus",
      what: "Focus on a thumb button, shoot on the shutter button. Let go of the thumb and the focus freezes where it is, so a referee crossing doesn't pull it away.",
      picture: "Separating the steering from the accelerator.", yours: () => "", tryIt: "" },
    { id: "raw", match: /\bRAW\b/, title: "RAW",
      what: "The sensor's own data, before the camera makes a JPEG. It keeps about 2 more stops of highlight and shadow detail, and white balance can be changed later as if you'd set it right.",
      picture: "A negative instead of a print.", yours: () => "", tryIt: "" },
    { id: "cpl", match: /\bpolarizer\b|\bCPL\b|\bcross-polarization\b/i, title: "Polarizer (CPL)",
      what: "A filter that cuts reflected glare: sheen on grass, reflections on glass. Rotating it changes the effect. It costs 1.5–2 stops of light. Two polarizers stacked at an angle black out light: that's what a variable ND is, and why it shows an X at full strength.",
      picture: "Polarized sunglasses on a sunny lake.", yours: () => "", tryIt: "" },
    { id: "crop", match: /\bAPS-C\b|\bcrop\b/i, title: "APS-C and crop",
      what: "A smaller sensor sees the middle of the lens's picture, so it looks 1.5x longer: 200mm frames like 300mm. Its pixels get less light, so grain shows about a stop sooner.",
      picture: "Cropping a phone photo: closer, but from less of the image.", yours: (bp) => bp.inputs.sensor === "apsc" ? `Your ${bp.inputs.focal}mm frames like ${Math.round(bp.inputs.focal * 1.5)}mm.` : "", tryIt: "" },
    { id: "mr", match: /\brecall slots?\b|\bmemory \(MR\)|\bMR\b|\bslot [123]\b/i, title: "Recall slots (custom modes)",
      what: "Save a whole setup (shutter, aperture, ISO, focus, drive) to a dial position, then switch in one turn. The fastest way to go from stills to video, or from daylight to lights, mid-game.",
      picture: "Presets on a car radio.", yours: () => "", tryIt: "Save slot 1 tonight, change everything, then turn to 1: it all comes back." },
    { id: "denoise", match: /\bdenoiser\b/i, title: "Denoiser",
      what: "Software that removes grain after the fact. Modern AI denoisers recover 1–2 stops of clean ISO, which is why a sharp, grainy photo beats a clean, blurred one.",
      picture: "Noise-cancelling headphones for photos.", yours: () => "", tryIt: "VS Digital Pro has one: Looks → Advanced → Noise reduction." },
  ];

  /** The terms found in a line of the blueprint, in order of where they appear (each once). */
  function termsIn(text) {
    const out = [];
    for (const t of TERMS) {
      const m = t.match.exec(text);
      if (m) out.push({ id: t.id, index: m.index, length: m[0].length });
    }
    out.sort((a, b) => a.index - b.index);
    const kept = [];
    let end = -1;
    for (const x of out) if (x.index >= end) { kept.push(x); end = x.index + x.length; }
    return kept;
  }

  function explain(id, bp) {
    const t = TERMS.find((x) => x.id === id);
    if (!t) return null;
    return { id, title: t.title, what: t.what, picture: t.picture, yours: (bp && t.yours(bp)) || "", tryIt: t.tryIt || "" };
  }

  // The triangle with your numbers ------------------------------------------------------------------
  /** What a setting does, in this game's light: the ISO it needs, whether it freezes the sport, how deep the
   *  sharp zone is, and whether grain will show. */
  function trade(bp, t, n, phase = "start") {
    const s = st(bp), sport = R.SPORTS[bp.inputs.sport], light = phase === "end" ? bp.light.end : bp.light.start;
    const isoNeed = R.isoFor(n, t, light);
    const freeze = t <= sport.shutter * 1.01 ? "freezes the action" : t <= sport.shutter * 2.1 ? "slight blur on hands and feet" : "visible motion blur";
    const grain = isoNeed < 100 ? "too bright even at ISO 100: go faster or smaller" : isoNeed <= (s ? s.comfy / 2 : 3200) ? "clean" : isoNeed <= (s ? s.comfy : 6400) ? "a little grain" : isoNeed <= (s ? s.ceiling : 12800) ? "grainy: a denoiser helps" : "very grainy";
    const d = s ? s.d : 15, f = s ? s.f : bp.inputs.focal, c = bp.inputs.sensor === "ff" ? 0.02 : 0.013;
    return { iso: isoNeed, isoText: R.isoTxt(Math.max(100, isoNeed)), freeze, grain, zone: R.cm(R.depth(n, f, d, c)),
      freezeOk: t <= sport.shutter * 1.01, grainOk: isoNeed <= (s ? s.comfy : 6400) };
  }

  // Test yourself -----------------------------------------------------------------------------------
  // Test yourself: ten questions built from this blueprint's own numbers (stills, video, the light and the field)
  function quiz(bp) {
    const i = bp.inputs, s = st(bp), v = vd(bp), S = [], V = [], C = [];
    const lights = bp.light.where !== "sun" || i.time === "6pm", ff = i.sensor === "ff", c = ff ? 0.02 : 0.013;
    const drop = bp.light.end !== bp.light.start ? bp.light.start - bp.light.end : 2;
    const nr = (x) => R.STOPS.reduce((p, q) => Math.abs(q - x) < Math.abs(p - x) ? q : p);
    const a = i.aperture, b = nr(a * 2), mid = nr(a * 1.41);
    const isoNow = s ? s.iso : v ? v.isoNeed : 1600;
    // (options are written so the right one isn't always first)
    C.push({ q: `The light drops 2 stops ${i.time === "6pm" ? "as the sun sets" : "when a cloud covers the sun"}. Your shutter and aperture stay put. What does Auto ISO do?`,
      options: ["Doubles", "Goes up 4x", "Halves"], answer: 1,
      why: `Two stops is 2 x 2 = 4 times less light, so ISO goes up 4x: from ${iso(isoNow)} to about ${iso(isoNow * 4)}.` + (s && drop > 2.5 ? ` (At this game's dusk it's about ${drop.toFixed(0)} stops: ${iso(s.iso)} to ${iso(s.isoEnd)}.)` : "") });
    C.push({ q: `You go from f/${a} to f/${b}. How much light do you give up?`,
      options: ["1 stop", "2 stops (a quarter of the light)", "4 stops"], answer: 1,
      why: `f/${a} → f/${mid} → f/${b}: two full stops (each about x1.4).` + (s ? ` In return the sharp zone gets about twice as deep: ${R.cm(R.depth(a, s.f, s.d, c))} → ${R.cm(R.depth(b, s.f, s.d, c))}.` : "") });
    C.push({ q: "During warmups the zebras flash all over the white jerseys. What do you change?",
      options: ["ISO up", "Exposure compensation down, a third of a stop at a time", "AF tracking sensitivity"], answer: 1,
      why: "Stripes mean pure white with no detail. Darken until they just stop: the faces stay fine, the shirts keep their folds and logos. ISO up would make it worse." });
    C.push({ q: "A player sprints straight at you. Which focus mode keeps them sharp?", options: ["AF-S (single)", "Manual focus", "AF-C (continuous)"], answer: 2,
      why: "AF-S locks once and stays there; the player leaves the sharp zone in a fraction of a second. AF-C keeps moving the focus with them, many times a second." });
    C.push({ q: "The histogram is piled up against its right edge. What does that mean?", options: ["The photo is too dark", "Perfect exposure", "Highlights are clipped: the whites have lost their detail"], answer: 2,
      why: "The right edge is pure white. Anything piled there has no detail left (a white jersey with no folds). Bring exposure down until the pile just leaves the edge." });
    if (lights) C.push({ q: "Under the lights, skin looks orange in one frame and green in the next. What's the fix?",
      options: ["A fixed white balance (Kelvin or custom)", "Auto white balance", "More exposure compensation"], answer: 0,
      why: "Auto WB re-guesses every frame as the lights pulse and the background changes. A fixed Kelvin (about 4000–5600K, or custom off a white jersey) makes every frame match." });
    if (s) {
      S.push({ q: `You speed the shutter up from ${R.sh(s.t)} to ${R.sh(s.t / 2)}. With Auto ISO, what happens?`,
        options: ["Nothing changes", `ISO doubles (about ${iso(s.iso * 2)})`, "The aperture closes"], answer: 1,
        why: `Half as long open is half the light: one stop. In M with Auto ISO the camera makes it up with ISO: ${iso(s.iso)} → ${iso(s.iso * 2)}. Your aperture never moves.` });
      S.push({ q: `You can have ${R.sh(s.t * 2)} at ${iso(s.iso / 2)} or ${R.sh(s.t)} at ${iso(s.iso)}. Which is better for a sprinting player?`,
        options: [`${R.sh(s.t * 2)}: less grain`, `${R.sh(s.t)}: sharper`, "They're the same"], answer: 1,
        why: "Grain can be cleaned afterwards with a denoiser; motion blur can't be fixed. Keep the shutter, pay in ISO." });
      S.push({ q: `At f/${s.n}, ${s.f}mm and ${s.d} m, about how deep is the sharp zone?`,
        options: [R.cm(R.depth(s.n, s.f, s.d, c) / 4), R.cm(R.depth(s.n, s.f, s.d, c)), R.cm(R.depth(s.n, s.f, s.d, c) * 4)], answer: 1,
        why: `About ${R.cm(R.depth(s.n, s.f, s.d, c))}: a player is sharp, the background isn't. Twice as far away, it's four times as deep; twice the focal length, a quarter.` });
      S.push({ q: `Auto ISO is capped at ${s.ceiling.toLocaleString("en-US")} and the light keeps falling. What happens to your next photos?`,
        options: ["The shutter slows down", "They get darker", "The camera stops shooting"], answer: 1,
        why: "In M mode the shutter and aperture are yours: past the cap the camera can't add light, so frames come out darker (you'll see it on the screen). Lift the cap or open the aperture." });
      S.push({ q: "Why Hi, not Hi+, to follow a player in the burst?", options: ["Hi+ makes smaller files", "Hi keeps the viewfinder live; Hi+ shows a slideshow of the last frames", "Hi+ can't autofocus"], answer: 1,
        why: "On most hybrid bodies Hi+ trades the live view for speed: you follow pictures that have already happened and lose the player on a cut. (Stacked-sensor bodies keep it live, so they can use Hi+.)" });
      S.push({ q: "Zone focus keeps grabbing the defender in front of your player. What do you change?", options: ["A faster shutter", "Tracking with a smaller area (Expanded Flexible Spot) on your player", "A higher ISO"], answer: 1,
        why: "Zone picks the nearest face in a big box. A smaller tracking area starts on the player you choose, and subject recognition holds their eye." });
      S.push({ q: "Why shoot RAW for a game like this?", options: ["Smaller files", "More room to fix exposure and white balance, and a denoiser works far better on it", "Faster bursts"], answer: 1,
        why: "RAW keeps everything the sensor saw: lift a dark frame, fix the color, and AI denoising cleans high-ISO grain far better than on a JPEG." });
      if (lights) S.push({ q: "Dark bands roll across your night frames. What prevents them?", options: ["A faster shutter", "A higher ISO", "The mechanical shutter with anti-flicker on, no faster than 1/2000"], answer: 2,
        why: "LEDs pulse 120 times a second. The electronic shutter reads the sensor slower than that, so rows catch different brightness. Mechanical plus anti-flicker times each frame to the peak." });
    }
    if (v) {
      V.push({ q: "You switch from 60p to 120p for slow motion in daylight. Where does the shutter go?", options: ["Stays 1/125", "1/250", "1/1000"], answer: 1,
        why: "The 180° rule: 1 over twice the frame rate. 120p → 1/250. That's a stop less light, so open up, raise ISO, or back off the ND a stop. (Under LEDs, stay at 1/120 instead: 1/240 bands.)" });
      V.push({ q: "At 30p, what shutter gives natural-looking motion?", options: ["1/60", "1/1000", "1/30"], answer: 0,
        why: "Twice the frame rate (the 180° rule): enough blur per frame that motion flows. 1/1000 looks choppy, like a flip book." });
      if (lights) V.push({ q: `Video under LED lights at ${v.fps >= 60 ? "60p" : `${v.fps}p`}: which shutter keeps the bands away?`,
        options: [v.fps >= 60 ? "1/125" : "1/50", v.fps >= 60 ? (v.vs === false ? "1/60" : "1/120") : "1/60", v.fps >= 60 ? "1/250" : "1/100"], answer: 1,
        why: `The lights pulse 120 times a second (60 Hz power). A shutter that's a whole number of pulses (1/120, 1/60) sees the same light in every row.${v.vs === false ? " Your body has no exact 1/120, so 1/60." : ""}` });
      V.push({ q: "Why 60p for a highlight reel?", options: ["Smaller files", "Smooth on fast play, and 2x slow motion in a 30p edit", "It's brighter"], answer: 1,
        why: "60p frames slowed to 30p play at half speed and still look smooth. 120p gives more slow motion but costs a stop of light and much bigger files." });
      if (lights) V.push({ q: "Why a standard profile, not log, under the lights?", options: ["Log can't record at night", "There's little range to save, and log adds noise in the dark", "Standard is sharper"], answer: 1,
        why: "Log shines in harsh sun with deep shade. Under lights the scene is flat, and log's higher base ISO and grading only add noise." });
      if (bp.light.where === "sun" && i.time !== "6pm") V.push({ q: "Bright sun, f/2.8, 60p, 1/125. The picture is far too bright. What's the right fix?",
        options: ["Raise the shutter to 1/2000", "An ND filter", "Lower the frame rate"], answer: 1,
        why: "A faster shutter makes motion choppy, and the frame rate is your look. ND cuts the light and keeps both." });
      V.push({ q: "A player runs at the camera and the focus lags behind. Which settings fix it?", options: ["A higher ISO", "Faster AF transition speed and a more responsive subject shift", "A smaller aperture"], answer: 1,
        why: "The video defaults are slow and cinematic. Faster transition and shift let the focus keep up with a player closing in." });
    }
    // ten: the game's own mode first, then what both share
    const pick = i.mode === "hybrid" ? [...S.slice(0, 4), ...V.slice(0, 3), ...C, ...S.slice(4), ...V.slice(3)] : [...(s ? S : V), ...C, ...(s ? V : S)];
    return pick.slice(0, 10);
  }

  // What your own value costs, against ours: {level: ok | warn | bad, text}. With this game's numbers where there are any.
  function cost(bp, x, value) {
    const s = st(bp), v = vd(bp), lights = bp.light.where !== "sun" || bp.inputs.time === "6pm";
    const low = String(value).toLowerCase();
    const must = x.need === "must", rec = x.rec || x.value;
    const sec = /1\/(\d+)/.exec(value), fnum = /f\/([\d.]+)/.exec(value), big = /(\d[\d,]{2,})(?!.*\d)/.exec(value);
    if (x.key === "shutter-speed-floor" && sec && s) {
      // (against this game's floor, which already allows for the players' age and the shot you want)
      const t = 1 / +sec[1], y = trade(bp, t, s.n), ok = t <= s.t * 1.01, soft = t <= s.t * 2.1;
      const blur = ok ? "freezes the action" : soft ? "slight blur on hands, feet and the ball" : "visible motion blur on a sprinting player";
      return { level: !soft ? "bad" : !ok || !y.grainOk ? "warn" : "ok",
        text: `At ${R.sh(t)}: ${blur}${ok ? "" : ` (this game needs ${R.sh(s.t)} to freeze it)`}, and ISO ${y.isoText.replace("ISO ", "")} at ${R.fn(s.n)} (${y.grain}).` };
    }
    if (x.key === "aperture" && fnum && s) {
      const n = +fnum[1], y = trade(bp, s.t, n);
      return { level: y.grainOk ? "ok" : "warn", text: `At ${R.fn(n)}: ISO ${y.isoText.replace("ISO ", "")} (${y.grain}), and a sharp zone of ${y.zone} at ${s.d} m.` };
    }
    if (x.key === "shutter-180-rule" && sec && v) {
      const d = +sec[1];
      if (lights && 120 % d !== 0) return { level: "bad", text: `${value} isn't in step with LEDs on 60 Hz power: expect dark bands rolling through the frame. 1/60 or 1/120 are safe.` };
      if (d > v.fps * 2 * 2.1) return { level: "warn", text: `${value} is far faster than 1/${v.fps * 2} (the 180° rule): motion looks choppy, like a strobe.` };
      return { level: "ok", text: `${value}: ${d < v.fps * 2 ? "softer, smoother motion blur" : "close to the 180° rule"}.` };
    }
    if (x.key === "nd-filter" && lights && !/^off|none/.test(low)) return { level: "bad", text: "No ND under lights: it throws away light you don't have, so ISO climbs and grain follows." };
    if (x.key === "focus-mode" && /af-s|single|manual/.test(low)) return { level: "bad", text: "A player moving toward you leaves the focus distance in under a second: expect soft shots. Continuous AF follows them." };
    if ((x.key === "auto-iso-guardrails" || x.key === "iso") && big && s) {
      const iso = +big[1].replace(/,/g, ""), need = lights ? Math.max(s.iso, s.isoEnd || 0) : s.iso;
      if (iso < need * 0.7) return { level: "warn", text: `Tonight needs about ISO ${R.isoTxt(need).replace("ISO ", "")}: at ${iso.toLocaleString("en-US")} the photos come out darker (or the shutter slows) when the light drops.` };
      if (iso > s.comfy * 1.5) return { level: "warn", text: `Past about ISO ${s.comfy.toLocaleString("en-US")} the grain gets heavy: a denoiser helps.` };
      return { level: "ok", text: "Enough headroom for this game's light." };
    }
    if (x.key === "frame-rate" && /\b(24|30)p/.test(low)) return { level: "warn", text: "No slow motion, and fast play judders on pans. Fine for interviews and the crowd." };
    if (x.key === "frame-rate" && /120p/.test(low)) return { level: "warn", text: "A stop less light than 60p, and bigger files: usually overkill for a highlight reel." };
    return must ? { level: "warn", text: `A Must: Shot Hero recommends ${rec} for this game. ${x.not ? x.not.replace(/^Not [^:]+: /, "").replace(/^./, (c) => c.toUpperCase()) : ""}`.trim() }
      : { level: "ok", text: x.need === "style" ? "Less critical: set it the way you like." : `Shot Hero recommends ${rec}; yours is saved.` };
  }

  return { TERMS, termsIn, explain, trade, quiz, cost };
})();
if (typeof module !== "undefined") module.exports = PregameLearn;
