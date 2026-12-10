/* Pregame gear: the E-mount bodies and the sports lenses someone can pick instead of the quick answers (sensor,
   widest aperture, longest focal length), and what each one changes in the advice: which video formats the body
   records and with what crop, whether it can set an exact 1/120 for LED lights (Variable Shutter), its burst
   rates and shutters, its clean ISO, stabilization, battery and card slots; the lens's exact aperture and range.
   It also picks the upgrades worth having for a game.

   Specs were written from the makers' published figures and checked on the web in December 2026 (the newest
   bodies and lenses one by one: a7 V, a1 II, a9 III, a7C II, a7R V, a6700, ZV-E10 II, FX3/FX30, Sony 50-150
   F2 GM, 300 F2.8 GM, 400-800 G, Sigma 300-600 F4, 135 F1.4, 500 F5.6, Tamron 50-300, 25-200 G2). Where a
   detail couldn't be confirmed it is null, and the advice says "check your menu" instead of guessing.
   Price tiers rather than prices (prices change; tiers hold for years): $ under $700, $$ $700-1,500,
   $$$ $1,500-3,000, $$$$ over $3,000 (new, or a typical used price for bodies marked used).

   Real model names show only where someone picks their gear and in the upgrade advice; with the quick answers,
   every other page stays generic ("Full-Frame Hybrid Body"). */

const PregameGear = (() => {
  // video: { "4k" | "1080": { fps: crop } }: 1 is the full sensor width, 1.5 a Super 35 / APS-C crop.
  // mech/e: stills burst (fps) with the mechanical / electronic shutter (0: no mechanical shutter; null: unknown).
  // read: how fast the sensor reads out ("slow": the electronic shutter bands under LEDs and bends fast motion;
  // "fast" stacked; "global": no rolling at all). vs: has Variable Shutter for exact 1/120 (null: not confirmed).
  // cap3: continuous-AF burst limit with Tamron and Sigma lenses (the maker's own lenses go to full speed).
  const V4K30 = (c30) => ({ "4k": { 24: 1, 30: c30 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } });
  const BODIES = [
    { id: "a6100", name: "Sony a6100", sensor: "apsc", mp: 24, year: 2019, tier: 1, mech: 11, e: 11, read: "slow", ibis: false, evf: true, vs: false, log: false, bit10: false, slots: 1, battery: "NP-FW50", video: V4K30(1.2) },
    { id: "zve10", name: "Sony ZV-E10", sensor: "apsc", mp: 24, year: 2021, tier: 1, mech: 11, e: 11, read: "slow", ibis: false, evf: false, vs: false, log: true, bit10: false, slots: 1, battery: "NP-FW50", video: V4K30(1.2) },
    { id: "a6400", name: "Sony a6400", sensor: "apsc", mp: 24, year: 2019, tier: 2, mech: 11, e: 11, read: "slow", ibis: false, evf: true, vs: false, log: true, bit10: false, slots: 1, battery: "NP-FW50", video: V4K30(1.2) },
    { id: "a6600", name: "Sony a6600", sensor: "apsc", mp: 24, year: 2019, tier: 2, used: true, mech: 11, e: 11, read: "slow", ibis: true, evf: true, vs: false, log: true, bit10: false, slots: 1, battery: "NP-FZ100", video: V4K30(1.2) },
    { id: "zve10m2", name: "Sony ZV-E10 II", sensor: "apsc", mp: 26, year: 2024, tier: 2, mech: 0, e: 11, read: "slow", ibis: false, evf: false, vs: true, log: true, bit10: true, slots: 1, battery: "NP-FZ100",
      video: { "4k": { 24: 1, 30: 1, 60: 1.1 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a6700", name: "Sony a6700", sensor: "apsc", mp: 26, year: 2023, tier: 2, mech: 11, e: 11, read: "slow", ibis: true, evf: true, vs: true, log: true, bit10: true, slots: 1, battery: "NP-FZ100",
      video: { "4k": { 24: 1, 30: 1, 60: 1, 120: 1.58 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "fx30", name: "Sony FX30", sensor: "apsc", mp: 26, year: 2022, tier: 3, mech: 0, e: null, read: "slow", ibis: true, evf: false, vs: null, log: true, bit10: true, slots: 1, battery: "NP-FZ100", cine: true,
      video: { "4k": { 24: 1, 30: 1, 60: 1, 120: 1.6 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a7m3", name: "Sony a7 III", sensor: "ff", mp: 24, year: 2018, tier: 2, used: true, mech: 10, e: 10, read: "slow", ibis: true, evf: true, vs: false, log: true, bit10: false, slots: 2, battery: "NP-FZ100", video: V4K30(1.2) },
    { id: "a7c", name: "Sony a7C", sensor: "ff", mp: 24, year: 2020, tier: 2, used: true, mech: 10, e: 10, read: "slow", ibis: true, evf: true, vs: false, log: true, bit10: false, slots: 1, battery: "NP-FZ100", video: V4K30(1.2) },
    { id: "a7cm2", name: "Sony a7C II", sensor: "ff", mp: 33, year: 2023, tier: 3, mech: 10, e: 10, read: "slow", ibis: true, evf: true, vs: null, log: true, bit10: true, slots: 1, battery: "NP-FZ100",
      video: { "4k": { 24: 1, 30: 1, 60: 1.5 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a7m4", name: "Sony a7 IV", sensor: "ff", mp: 33, year: 2021, tier: 3, mech: 10, e: 10, read: "slow", ibis: true, evf: true, vs: true, log: true, bit10: true, slots: 2, battery: "NP-FZ100",
      video: { "4k": { 24: 1, 30: 1, 60: 1.5 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a7m5", name: "Sony a7 V", sensor: "ff", mp: 33, year: 2025, tier: 3, mech: 10, e: 30, read: "fast", ibis: true, evf: true, vs: true, log: true, bit10: true, slots: 2, battery: "NP-FZ100", cap3: 15,
      video: { "4k": { 24: 1, 30: 1, 60: 1, 120: 1.5 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a7sm3", name: "Sony a7S III", sensor: "ff", mp: 12, year: 2020, tier: 4, mech: 10, e: 10, read: "slow", ibis: true, evf: true, vs: false, log: true, bit10: true, slots: 2, battery: "NP-FZ100", comfy: 12800,
      video: { "4k": { 24: 1, 30: 1, 60: 1, 120: 1.1 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "fx3", name: "Sony FX3", sensor: "ff", mp: 12, year: 2021, tier: 4, mech: null, e: 10, read: "slow", ibis: true, evf: false, vs: null, log: true, bit10: true, slots: 2, battery: "NP-FZ100", comfy: 12800, cine: true,
      video: { "4k": { 24: 1, 30: 1, 60: 1, 120: 1.1 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a7rm4", name: "Sony a7R IV", sensor: "ff", mp: 61, year: 2019, tier: 3, used: true, mech: 10, e: 10, read: "slow", ibis: true, evf: true, vs: false, log: true, bit10: false, slots: 2, battery: "NP-FZ100", video: V4K30(1) },
    { id: "a7rm5", name: "Sony a7R V", sensor: "ff", mp: 61, year: 2022, tier: 4, mech: 10, e: 10, read: "slow", ibis: true, evf: true, vs: null, log: true, bit10: true, slots: 2, battery: "NP-FZ100",
      video: { "4k": { 24: 1, 30: 1, 60: 1.2 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a9", name: "Sony a9", sensor: "ff", mp: 24, year: 2017, tier: 3, used: true, mech: 5, e: 20, read: "fast", ibis: true, evf: true, vs: false, log: false, bit10: false, slots: 2, battery: "NP-FZ100", video: V4K30(1) },
    { id: "a9m2", name: "Sony a9 II", sensor: "ff", mp: 24, year: 2019, tier: 3, used: true, mech: 10, e: 20, read: "fast", ibis: true, evf: true, vs: false, log: false, bit10: false, slots: 2, battery: "NP-FZ100", video: V4K30(1) },
    { id: "a1", name: "Sony a1", sensor: "ff", mp: 50, year: 2021, tier: 4, used: true, mech: 10, e: 30, read: "fast", ibis: true, evf: true, vs: null, log: true, bit10: true, slots: 2, battery: "NP-FZ100", cap3: 15,
      video: { "4k": { 24: 1, 30: 1, 60: 1, 120: 1.13 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a9m3", name: "Sony a9 III", sensor: "ff", mp: 25, year: 2023, tier: 4, mech: 0, e: 120, read: "global", ibis: true, evf: true, vs: true, log: true, bit10: true, slots: 2, battery: "NP-FZ100", comfy: 5000, cap3: 15,
      video: { "4k": { 24: 1, 30: 1, 60: 1, 120: 1 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
    { id: "a1m2", name: "Sony a1 II", sensor: "ff", mp: 50, year: 2024, tier: 4, mech: 10, e: 30, read: "fast", ibis: true, evf: true, vs: true, log: true, bit10: true, slots: 2, battery: "NP-FZ100", cap3: 15,
      video: { "4k": { 24: 1, 30: 1, 60: 1, 120: 1.1 }, "1080": { 24: 1, 30: 1, 60: 1, 120: 1 } } },
  ];
  const BODY_NOTES = {
    a6100: "No log profile and no stabilization: a great first stills body.", zve10: "No viewfinder: in bright sun the screen washes out.",
    zve10m2: "No mechanical shutter and no viewfinder.", fx30: "A cinema body: no viewfinder and no mechanical shutter. Made for video.",
    fx3: "A cinema body with no viewfinder: superb in the dark.", a7sm3: "12 MP made for the dark: the cleanest high ISO here.",
    a9: "Stacked sensor: 20 fps with no blackout.", a9m2: "Stacked sensor: 20 fps, made for sports.", a9m3: "Global shutter: 120 fps with no bands or bending.",
    a7m5: "Partly stacked sensor: 30 fps and full-width 4K 60p.", a1: "Stacked 50 MP at 30 fps.", a1m2: "Stacked 50 MP at 30 fps.",
    a7rm4: "61 MP: huge crops, heavy files.", a7rm5: "61 MP: huge crops, heavy files.",
  };

  // f: [shortest, longest] mm; n: [widest aperture at the short end, at the long end]; g: grams; iz: internal
  // zoom (the length doesn't change: balances on a gimbal); tc: takes the maker's teleconverters.
  const L = (maker, id, name, cov, f, n, g, tier, year, x = {}) => ({ maker, id, name, cov, f, n, g, tier, year, prime: f[0] === f[1], ...x });
  const LENSES = [
    // Sony
    L("Sony", "s2470gm2", "Sony FE 24-70mm F2.8 GM II", "ff", [24, 70], [2.8, 2.8], 695, 3, 2022, { note: "The sideline and bench lens" }),
    L("Sony", "s70200gm2", "Sony FE 70-200mm F2.8 GM OSS II", "ff", [70, 200], [2.8, 2.8], 1045, 3, 2021, { ois: true, iz: true, tc: true, note: "The sports workhorse" }),
    L("Sony", "s70200g2", "Sony FE 70-200mm F4 Macro G OSS II", "ff", [70, 200], [4, 4], 794, 3, 2022, { ois: true, iz: true, tc: true, note: "Light, for day games" }),
    L("Sony", "s50150gm", "Sony FE 50-150mm F2 GM", "ff", [50, 150], [2, 2], 1340, 4, 2025, { iz: true, note: "A zoom as bright as a prime: gyms and night" }),
    L("Sony", "s70300g", "Sony FE 70-300mm F4.5-5.6 G OSS", "ff", [70, 300], [4.5, 5.6], 854, 2, 2016, { ois: true, note: "Budget reach for day games" }),
    L("Sony", "s100400gm", "Sony FE 100-400mm F4.5-5.6 GM OSS", "ff", [100, 400], [4.5, 5.6], 1395, 3, 2016, { ois: true, tc: true, note: "Field sports from the far side" }),
    L("Sony", "s200600g", "Sony FE 200-600mm F5.6-6.3 G OSS", "ff", [200, 600], [5.6, 6.3], 2115, 3, 2019, { ois: true, iz: true, tc: true, note: "Big reach for day games" }),
    L("Sony", "s400800g", "Sony FE 400-800mm F6.3-8 G OSS", "ff", [400, 800], [6.3, 8], 2475, 3, 2025, { ois: true, iz: true, tc: true, note: "Extreme reach: daylight only" }),
    L("Sony", "s70350g", "Sony E 70-350mm F4.5-6.3 G OSS", "apsc", [70, 350], [4.5, 6.3], 625, 2, 2019, { ois: true, note: "APS-C: 525mm equivalent for day games" }),
    L("Sony", "s18135", "Sony E 18-135mm F3.5-5.6 OSS", "apsc", [18, 135], [3.5, 5.6], 325, 1, 2018, { ois: true, note: "APS-C kit zoom" }),
    L("Sony", "s85f18", "Sony FE 85mm F1.8", "ff", [85, 85], [1.8, 1.8], 371, 1, 2017, { note: "The cheapest night-game upgrade there is" }),
    L("Sony", "s135gm", "Sony FE 135mm F1.8 GM", "ff", [135, 135], [1.8, 1.8], 950, 3, 2019, { note: "Night games and gyms from the baseline" }),
    L("Sony", "s300gm", "Sony FE 300mm F2.8 GM OSS", "ff", [300, 300], [2.8, 2.8], 1470, 4, 2024, { ois: true, tc: true, note: "Night football and soccer reach" }),
    L("Sony", "s400gm", "Sony FE 400mm F2.8 GM OSS", "ff", [400, 400], [2.8, 2.8], 2895, 4, 2019, { ois: true, tc: true, note: "The pro sideline lens" }),
    L("Sony", "s600gm", "Sony FE 600mm F4 GM OSS", "ff", [600, 600], [4, 4], 3040, 4, 2019, { ois: true, tc: true, note: "Pro reach for big fields" }),
    // Tamron (it makes no fast telephoto primes for E-mount: its bright 35-150 is the closest thing)
    L("Tamron", "t70180g2", "Tamron 70-180mm F2.8 Di III VXD G2", "ff", [70, 180], [2.8, 2.8], 855, 2, 2024, { ois: true, note: "The value f/2.8 tele, now stabilized" }),
    L("Tamron", "t70180", "Tamron 70-180mm F2.8 Di III VXD", "ff", [70, 180], [2.8, 2.8], 810, 2, 2020, { note: "The value f/2.8 tele (no stabilization)" }),
    L("Tamron", "t35150", "Tamron 35-150mm F2-2.8 Di III VXD", "ff", [35, 150], [2, 2.8], 1165, 3, 2021, { note: "Wide to tele at f/2-2.8: one lens for the sideline" }),
    L("Tamron", "t2875g2", "Tamron 28-75mm F2.8 Di III VXD G2", "ff", [28, 75], [2.8, 2.8], 540, 2, 2021, { note: "Close action and the bench" }),
    L("Tamron", "t70300", "Tamron 70-300mm F4.5-6.3 Di III RXD", "ff", [70, 300], [4.5, 6.3], 545, 1, 2020, { note: "The cheapest reach" }),
    L("Tamron", "t50300", "Tamron 50-300mm F4.5-6.3 Di III VC VXD", "ff", [50, 300], [4.5, 6.3], 665, 2, 2024, { ois: true, note: "Light reach for day games" }),
    L("Tamron", "t50400", "Tamron 50-400mm F4.5-6.3 Di III VC VXD", "ff", [50, 400], [4.5, 6.3], 1155, 2, 2022, { ois: true, note: "Reach on a budget" }),
    L("Tamron", "t150500", "Tamron 150-500mm F5-6.7 Di III VC VXD", "ff", [150, 500], [5, 6.7], 1725, 2, 2021, { ois: true, note: "Long reach on a budget, daylight" }),
    L("Tamron", "t28200", "Tamron 28-200mm F2.8-5.6 Di III RXD", "ff", [28, 200], [2.8, 5.6], 575, 2, 2020, { note: "One lens for everything, daylight" }),
    L("Tamron", "t25200g2", "Tamron 25-200mm F2.8-5.6 Di III VXD G2", "ff", [25, 200], [2.8, 5.6], 575, 2, 2025, { note: "One lens for everything, daylight" }),
    L("Tamron", "t1770", "Tamron 17-70mm F2.8 Di III-A VC RXD", "apsc", [17, 70], [2.8, 2.8], 525, 2, 2021, { ois: true, note: "APS-C: f/2.8 for close action" }),
    L("Tamron", "t18300", "Tamron 18-300mm F3.5-6.3 Di III-A VC VXD", "apsc", [18, 300], [3.5, 6.3], 620, 2, 2021, { ois: true, note: "APS-C: one lens for everything, daylight" }),
    // Sigma
    L("Sigma", "g70200s", "Sigma 70-200mm F2.8 DG DN OS Sports", "ff", [70, 200], [2.8, 2.8], 1335, 3, 2023, { ois: true, iz: true, tc: true, note: "The sports workhorse" }),
    L("Sigma", "g2470ii", "Sigma 24-70mm F2.8 DG DN II Art", "ff", [24, 70], [2.8, 2.8], 735, 2, 2024, { note: "The sideline and bench lens" }),
    L("Sigma", "g2870", "Sigma 28-70mm F2.8 DG DN Contemporary", "ff", [28, 70], [2.8, 2.8], 470, 2, 2021, { note: "Light f/2.8 for close action" }),
    L("Sigma", "g2845", "Sigma 28-45mm F1.8 DG DN Art", "ff", [28, 45], [1.8, 1.8], 960, 2, 2024, { note: "f/1.8 zoom for gyms, close in" }),
    L("Sigma", "g100400", "Sigma 100-400mm F5-6.3 DG DN OS Contemporary", "ff", [100, 400], [5, 6.3], 1135, 2, 2020, { ois: true, tc: true, note: "Reach on a budget" }),
    L("Sigma", "g150600", "Sigma 150-600mm F5-6.3 DG DN OS Sports", "ff", [150, 600], [5, 6.3], 2100, 2, 2021, { ois: true, tc: true, note: "Big reach on a budget, daylight" }),
    L("Sigma", "g60600", "Sigma 60-600mm F4.5-6.3 DG DN OS Sports", "ff", [60, 600], [4.5, 6.3], 2495, 3, 2023, { ois: true, tc: true, note: "Every distance in one lens, daylight" }),
    L("Sigma", "g300600", "Sigma 300-600mm F4 DG OS Sports", "ff", [300, 600], [4, 4], 3970, 4, 2025, { ois: true, iz: true, tc: true, note: "f/4 to 600mm: pro reach into the evening" }),
    L("Sigma", "g1850", "Sigma 18-50mm F2.8 DC DN Contemporary", "apsc", [18, 50], [2.8, 2.8], 290, 1, 2021, { note: "APS-C: tiny f/2.8 for close action" }),
    L("Sigma", "g85art", "Sigma 85mm F1.4 DG DN Art", "ff", [85, 85], [1.4, 1.4], 625, 2, 2020, { note: "Gyms and night games, close in" }),
    L("Sigma", "g135art", "Sigma 135mm F1.4 DG Art", "ff", [135, 135], [1.4, 1.4], 1430, 3, 2025, { note: "The brightest 135: gyms and night from the baseline" }),
    L("Sigma", "g500s", "Sigma 500mm F5.6 DG DN OS Sports", "ff", [500, 500], [5.6, 5.6], 1370, 3, 2024, { ois: true, note: "A light 500 for day games" }),
    L("Sigma", "g56", "Sigma 56mm F1.4 DC DN Contemporary", "apsc", [56, 56], [1.4, 1.4], 280, 1, 2018, { note: "APS-C: an 85mm-equivalent f/1.4 for under the lights" }),
  ];
  const TIERS = { 1: "$", 2: "$$", 3: "$$$", 4: "$$$$" };
  const TIER_SAYS = { 1: "under $700", 2: "about $700–1,500", 3: "about $1,500–3,000", 4: "over $3,000" };

  const body = (id) => BODIES.find((b) => b.id === id) || null;
  const lens = (id) => LENSES.find((l) => l.id === id) || null;
  const short = (x) => x.name.replace(/^(Sony|Tamron|Sigma) /, "");
  const range = (l) => l.prime ? `${l.f[0]}mm` : `${l.f[0]}-${l.f[1]}mm`;
  const apTxt = (l) => l.n[0] === l.n[1] ? `f/${l.n[0]}` : `f/${l.n[0]}-${l.n[1]}`;

  // search: "a7 4", "a74", "7m4", "70-200", "tamron 180" all find what you mean
  const roman = (s) => s.replace(/(\d)(iv|iii|ii|v)\b/g, (m, d, r) => d + " " + r).replace(/\biv\b/g, "4").replace(/\biii\b/g, "3").replace(/\bii\b/g, "2").replace(/\bv\b/g, "5").replace(/mark ?/g, "");
  const canon = (s) => roman(String(s).toLowerCase()).replace(/[^a-z0-9]+/g, "");
  const keys = (x) => {
    const base = canon(x.name), extra = [];
    const m = /a(\d)([a-z]?)\s?(i{1,3}v?|iv|v)?\b/i.exec(x.name.replace("Sony ", ""));
    if (m) extra.push(canon(`a${m[1]}${m[2]}m${roman((m[3] || "").toLowerCase())}`), canon(`${m[1]}${m[2]}m${roman((m[3] || "").toLowerCase())}`));
    if (x.f) extra.push(`${x.f[0]}${x.f[1]}`, `${x.f[1]}mm`, x.prime ? "prime" : "zoom");
    if (x.sensor) extra.push(x.sensor === "ff" ? "fullframe" : "apsc"); else extra.push(x.cov === "ff" ? "fullframe" : "apsc");
    return base + " " + extra.join(" ");
  };
  function search(list, q) {
    const words = roman(String(q || "").toLowerCase()).split(/\s+/).map(canon).filter(Boolean);
    if (!words.length) return list;
    const whole = words.join("");  // the words run together ("a7 3" is the a7 III, ahead of the a7S III)
    const score = (x) => { const k = keys(x); return k.split(" ").some((t) => t.endsWith(whole)) ? 3 : k.includes(whole) ? 2 : 1; };
    return list.filter((x) => { const k = keys(x); return words.every((w) => k.includes(w)); }).sort((a, z) => score(z) - score(a));
  }

  /** The quick answers a lens stands for (so the questions stay answered). */
  function bucket(l) {
    const n = l.n[1];
    return { aperture: n <= 2.85 ? 2.8 : n <= 4.05 ? 4 : 5.6, focal: l.f[1] <= 100 ? 70 : l.f[1] <= 250 ? 200 : l.f[1] <= 450 ? 400 : 600, lens: l.cov };
  }

  /** The frame rates a body records at a resolution, with the crop of each. */
  const formats = (b, res) => b?.video?.[res] || null;

  /** Upgrades worth having for this game: lenses for light or reach, bodies for what the game asks of them. */
  function upgrades(ctx) {
    const { b, l, sensor, n, focal, need, dark, video, fast, short: reachShort, lightShort } = ctx;
    const out = [];
    const fits = (x) => sensor === "apsc" || x.cov === "ff";  // (an APS-C lens on full frame crops it)
    const stops = (a, z) => 2 * Math.log2(a / z);
    if (lightShort) {
      const reach = Math.min(focal, need || focal);
      const c = LENSES.filter((x) => fits(x) && x.id !== l?.id && stops(n, x.n[1]) >= 0.9 && x.f[1] >= reach * 0.6)
        .sort((a, z) => a.tier - z.tier || z.f[1] - a.f[1] || stops(n, z.n[1]) - stops(n, a.n[1]));
      const pick = [c[0], c.find((x) => x.tier > (c[0]?.tier || 0) && x.maker !== c[0]?.maker) || c[1]].filter(Boolean);
      for (const x of pick) out.push({ kind: "lens", id: x.id, name: x.name, tier: x.tier,
        why: `${apTxt(x)} is ${((k) => `${k} stop${k === "1" ? "" : "s"}`)(stops(n, x.n[1]).toFixed(1).replace(/\.0$/, ""))} brighter than f/${n}: ${stops(n, x.n[1]) >= 1.9 ? "a quarter" : "about half"} the ISO at the same shutter, ${range(x)}.` });
    } else if (reachShort) {
      // in the dark a longer lens mustn't be a darker one: keep the aperture (or f/2.8 at worst)
      const c = LENSES.filter((x) => fits(x) && x.id !== l?.id && x.f[1] >= need * 0.9 && x.n[1] <= Math.max(n, 5.6) + 0.8 && (!dark || x.n[1] <= Math.max(n, 2.8) + 0.05))
        .sort((a, z) => (dark ? (a.n[1] > n + 0.05) - (z.n[1] > n + 0.05) : 0) || a.tier - z.tier || a.g - z.g);
      const pick = [c[0], c.find((x) => x.tier > (c[0]?.tier || 0)) || c[1]].filter(Boolean);
      for (const x of pick) out.push({ kind: "lens", id: x.id, name: x.name, tier: x.tier,
        why: `Reaches ${x.f[1]}mm (about ${need}mm frames your far plays) at ${apTxt(x)}${x.iz ? ", internal zoom" : ""}${x.ois ? ", stabilized" : ""}, ${(x.g / 1000).toFixed(1)} kg.` });
    }
    // bodies: what this game asks of the body
    const cur = b || { sensor, tier: sensor === "ff" ? 3 : 2, year: 0, e: 10, mech: 10, video: null };
    const better = BODIES.filter((x) => x.id !== cur.id && !x.cine && x.tier <= Math.max(cur.tier, 2) + 1 && x.year >= (cur.year || 0));
    const add = (x, why) => x && !out.some((o) => o.id === x.id) && out.push({ kind: "body", id: x.id, name: x.name, tier: x.tier, used: !!x.used, why });
    if (dark && cur.sensor === "apsc") {
      const x = BODIES.filter((y) => y.sensor === "ff" && !y.cine && y.tier <= cur.tier + 1).sort((a, z) => a.tier - z.tier || z.slots - a.slots || z.year - a.year)[0];
      add(x, `A full-frame sensor: about a stop cleaner at the same ISO under the lights${x?.used ? " (a good used buy)" : ""}.`);
    }
    if (video && !(cur.video?.["4k"]?.[60] === 1)) {
      const x = better.filter((y) => y.video?.["4k"]?.[60] === 1 && (y.sensor === cur.sensor || cur.sensor === "apsc")).sort((a, z) => a.tier - z.tier || z.year - a.year)[0];
      add(x, `Full-width 4K 60p: smooth play and 2x slow motion without a crop${x?.bit10 ? ", 10-bit" : ""}.`);
    }
    if (fast && Math.max(cur.e || 0, cur.mech || 0) < 20 && !(dark && cur.comfy)) {  // (never trade a low-light body for speed at night)
      const x = BODIES.filter((y) => (y.read === "fast" || y.read === "global") && y.tier <= Math.max(cur.tier, 2) + 1).sort((a, z) => a.tier - z.tier || z.year - a.year)[0];
      add(x, `A fast-reading sensor: ${x?.e} fps with no blackout, and an electronic shutter far less prone to bands under LEDs${x?.used ? " (a good used buy)" : ""}.`);
    }
    return out.map((o) => ({ ...o, price: TIERS[o.tier], priceSays: TIER_SAYS[o.tier] }));
  }

  return { BODIES, LENSES, BODY_NOTES, TIERS, TIER_SAYS, body, lens, short, range, apTxt, search, bucket, formats, upgrades };
})();
if (typeof module !== "undefined") module.exports = PregameGear;
