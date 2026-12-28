/* AI Office — 3D company floor (three.js r128). Runs entirely in the viewer's browser: no Claude tokens.
   window.makeOffice3D({ OFFICE, BOTS, BOT, esc, host, ovl, openItem }) -> { show(on), sync(team, activity) } */
window.makeOffice3D = function (deps) {
  const { OFFICE, BOTS, BOT, esc, host, ovl, openItem } = deps;
  const HQ = String(OFFICE.name || "AI Office").toUpperCase(), OWNER = String(OFFICE.owner || "Boss").toUpperCase();
  if (!window.THREE || !THREE.OrbitControls) {
    host.insertAdjacentHTML("beforeend", `<div class="o-fallback">Hindi ma-load ang 3D engine. I-refresh ang page.</div>`);
    return { show() {}, sync() {} };
  }
  const T = THREE, reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let ren, scene, cam, ctl, hemi, sun, raf = 0, built = false, prev = 0, now = 0;
  const A = {}, screens = {}, team = {}, queue = [], acts = [];
  let lastSeq = null, busy = false, banner = null, bannerUntil = 0, selected = null;
  let focus = null; // {target: Vector3, zoom}

  /* ---------- floor plan ---------- */
  // each department = one big suite (x range, side s: -1 = back row, +1 = front row) with all its bots inside
  const DEPT = {
    strategy: { name: "STRATEGY & MARKETING", short: "STRATEGY", color: "#0E8A7A", x: [-9.2, 0], s: -1,
      board: ["30-DAY PLAN", "Plan > Brief > Copy"] },
    creative: { name: "CREATIVE STUDIO", short: "CREATIVE", color: "#7C3AED", x: [0, 9.2], s: -1,
      board: ["RENDER QUEUE", "Script > Edit > Approve > Post"] },
    social: { name: "SOCIAL & SALES", short: "SOCIAL & SALES", color: "#DB2777", x: [-9.2, 0], s: 1 },
    data: { name: "DATA, FINANCE & INTEL", short: "DATA & INTEL", color: "#2563EB", x: [0, 9.2], s: 1 },
  };
  // bots come from office.config.json / .claude/agents: up to 4 desks per department, the rest wait in the lobby
  Object.values(DEPT).forEach(d => { d.bots = []; });
  const LOBBY = [];
  BOTS.forEach(b => { if (b.dept === "lobby") return; const d = DEPT[b.dept]; if (d && d.bots.length < 4) { d.bots.push(b.id); return; }
    const free = Object.values(DEPT).filter(x => x.bots.length < 4).sort((x, y) => x.bots.length - y.bots.length)[0]; if (free) free.bots.push(b.id); else LOBBY.push(b.id); });
  const DEPT_OF = {}, ROOM = {};
  Object.entries(DEPT).forEach(([k, d]) => {
    d.cx = (d.x[0] + d.x[1]) / 2; d.at = [d.cx, d.s * 4.4]; const n = d.bots.length, w = d.x[1] - d.x[0];
    d.bots.forEach((id, i) => { DEPT_OF[id] = k; const slot = d.x[0] + w * (i + 0.5) / n; ROOM[id] = { dept: k, s: d.s, slot, seat: [slot - 0.55, d.s * 5.9], door: [d.cx, d.s * 1.9] }; });
  });
  const HOME = { ria: ["lobby", [0, 13.0], 0] };
  BOTS.filter(b => b.dept === "lobby" && b.id !== "ria").map(b => b.id).concat(LOBBY).forEach((id, i) => { HOME[id] = ["lobby", [-3.6 + (i % 7) * 1.2, 15.4 + Math.floor(i / 7) % 3 * 1.1], 0]; });
  const seat = id => (ROOM[id] ? ROOM[id].seat : (HOME[id] || HOME.ria)[1]);
  const visitSpot = id => [ROOM[id].seat[0] + 0.55, ROOM[id].s * 4.4];
  const home = id => (ROOM[id] ? id : (HOME[id] || HOME.ria)[0]), deskFace = id => (ROOM[id] ? Math.PI / 2 : (HOME[id] || HOME.ria)[2]);
  const DESK_FACE = Math.PI / 2; // seated bots face +x, toward the camera
  // hallway network: c = main corridor (z=0), v = east hall (x=VX), h = front hall (z=HALL_Z)
  const VX = 16.8, HALL_Z = 9.5, S_Z = 20.7, E_X = 45.4; // s = south hall (z=S_Z), joined to the front hall by the east connector (x=E_X)
  const AREAS = {
    boss: { door: [-9.7, 0], hub: "c" }, pantry: { door: [10.1, -1.0], hub: "c" }, lounge: { door: [10.1, 1.0], hub: "c" }, corridor: { hub: "c" },
    boardroom: { door: [-10.25, 10.9], hub: "h" }, lobby: { door: [0, 10.9], hub: "h" }, studio: { door: [8.25, 10.9], hub: "h" }, viral: { door: [14.85, 10.9], hub: "h" },
    classroom: { door: [24, 10.9], hub: "h" }, game: { door: [24, 8.1], hub: "h" }, aicore: { door: [18.1, -4], hub: "v" },
    marketing: { door: [-11.5, 22], hub: "s" }, sales: { door: [-3, 22], hub: "s" }, finance: { door: [16, 22], hub: "s" }, design: { door: [24.25, 22], hub: "s" }, video: { door: [32.75, 22], hub: "s" }, podcast: { door: [40.5, 22], hub: "s" },
    hr: { door: [33.85, 8.1], hub: "h" }, storage: { door: [40.55, 8.1], hub: "h" }, brainstorm: { door: [33.85, 10.9], hub: "h" }, meeting: { door: [40.55, 10.9], hub: "h" },
  };
  Object.entries(ROOM).forEach(([id, r]) => AREAS[id] = { door: r.door, hub: "c" });
  const SPOT = {
    coffee: [[10.9, -5.5], [12.1, -5.5], [13.3, -5.5]],
    table: [[11.1, -3.2], [12.9, -3.2], [12.0, -2.3], [12.0, -4.1]],
    lounge: [[10.9, 4.7], [12.1, 4.7], [13.3, 4.7], [11.5, 3.0]],
    boss: [[-8.6, -1.3], [-8.6, -0.45], [-8.6, 0.45], [-8.6, 1.3]],
    boardroom: [[-12.6, 13.4], [-11.0, 13.4], [-9.4, 13.4], [-7.8, 13.4], [-12.6, 16.2], [-11.0, 16.2], [-9.4, 16.2], [-7.8, 16.2]],
    lobby: [[-2.6, 16.6], [-1.4, 16.6], [1.6, 16.6], [2.8, 16.6]],
    studio: [[6.6, 16.6], [8.25, 16.9], [9.9, 16.6]],
    viral: [[13.6, 17.6], [15.4, 17.6], [16.8, 15.4], [12.6, 14.6]],
    classroom: [[21.5, 13.4], [24, 13.4], [26.5, 13.4], [21.5, 15.6], [24, 15.6], [26.5, 15.6]],
    game: [[21.2, 4.6], [26.8, 4.6], [27.6, 1.6], [20.6, 1.4]],
    aicore: [[20.5, -3.2], [24.5, -3.2], [27.5, -3.2]],
    marketing: [[-13.4, 26.4], [-11.5, 27.4], [-9.6, 26.4], [-11.5, 25.0]], sales: [[-4.9, 26.4], [-3, 27.4], [-1.1, 26.4], [-3, 25.0]], finance: [[14.1, 26.4], [16, 27.4], [17.9, 26.4], [16, 25.0]], design: [[22.35, 26.4], [24.25, 27.4], [26.15, 26.4], [24.25, 25.0]], video: [[30.85, 26.4], [32.75, 27.4], [34.65, 26.4], [32.75, 25.0]], podcast: [[38.6, 26.4], [40.5, 27.4], [42.4, 26.4], [40.5, 25.0]],
    hr: [[32.2, 6.9], [34, 6.9], [35.8, 6.9]], storage: [[39.0, 6.9], [41.0, 6.9], [42.8, 6.9]],
    brainstorm: [[32.2, 15.0], [34.2, 16.4], [35.9, 14.8], [33.2, 17.6]], meeting: [[40.55, 13.1], [42.6, 14.2], [42.6, 16.3], [40.55, 17.3], [38.5, 16.3], [38.5, 14.2]],
  };
  const CENTER = [14.5, 0, 10.8];
  const FOCUS = {
    all: [...CENTER, 0.62], strategy: [-4.6, 0, -4.8, 1.9], creative: [4.6, 0, -4.8, 1.9], social: [-4.6, 0, 4.8, 1.9],
    data: [4.6, 0, 4.8, 1.9], pantry: [12, 0, -1, 2.1], boss: [-12, 0, 0, 2.1], lobby: [0, 0, 15, 2.0], boardroom: [-10.2, 0, 15, 2.0],
    studio: [8.25, 0, 15, 2.1], viral: [14.85, 0, 15, 2.1], classroom: [24, 0, 15, 2.0], game: [24, 0, 3.8, 2.0], aicore: [24, 0, -4, 2.0],
    marketing: [-11.5, 0, 26, 2.0], sales: [-3, 0, 26, 2.0], finance: [16, 0, 26, 2.0], design: [24.25, 0, 26, 2.0], video: [32.75, 0, 26, 2.0], podcast: [40.5, 0, 26, 2.0],
    hr: [33.85, 0, 3.8, 2.1], storage: [40.55, 0, 3.8, 2.1], brainstorm: [33.85, 0, 15, 2.1], meeting: [40.55, 0, 15, 2.1],
  };
  const ZONE_LINE = {
    boardroom: ["Quick sync tayo sa board room 📊", "Ano ang KPI this week?"], lobby: ["May bisita ba si boss?", "Ganda ng lobby natin 😎"],
    studio: ["Take 2! 🎬", "Ayos ang lighting dito.", "Green screen time!"], viral: ["UGC take 3! 📱", "Hook sa first 3 seconds!"], classroom: ["Notes muna 🎓", "Next lesson: hooks!"],
    game: ["Zoomies time! 🐾", "Fetch tayo! 🦴", "Isa pang slide!"], aicore: ["Lahat ng system, green ✅", "Ang lamig dito 🥶"],
    hr: ["Update muna ng records 🗂️", "Sino ang bagong team member?"], storage: ["Asan yung props box? 📦", "Inventory check!"],
    marketing: ["Campaign angle na bago! 📣", "Reach up, cost down."], sales: ["Close na natin ito! 💰", "Ring the bell! 🔔"], finance: ["Bilang muna ang bawat piso 🪙", "Cash flow check!"],
    design: ["Kulay muna, tapos layout 🎨", "Ang ganda ng palette!"], video: ["Roll camera! 🎬", "Take 3, tuloy!"], podcast: ["Testing, 1 2 3 🎙️", "Live tayo mamaya!"],
    brainstorm: ["Ideas muna, judge mamaya 💡", "Dagdag sticky note!"], meeting: ["Quick sync tayo 📋", "Ano ang agenda?"],
  };
  const ROLE_LINE = {
    zhenj: ["Inaayos ko ang content calendar…", "Anong trend this week?"], dell: ["Nag-iisip ng bagong angle…", "Hook muna bago lahat."],
    bojo: ["Sinusulat ko ang hook…", "Isa pang version ng caption…"], kath: ["Nire-render ko na…", "Captions, zoom, SFX… ✂️"],
    mina: ["Inihahanda ko ang post…", "Anong oras ang best time?"], chibu: ["Binabasa ko ang ads data…", "CTR muna bago budget."],
    kevin: ["Kinocompute ko ang profit…", "Bawat piso, bilang."],
    ria: ["Briefing para kay boss…", "Sino ang naghihintay ng approve?"],
  };
  const CHAT = ["Kape muna bro ☕", "Grabe yung hook kanina 🔥", "Sino may next brief?", "Approve na kaya ni boss?", "Pahinga lang saglit.", "Anong niche this week?", "Ganda ng carousel ni Kath!", "May pandesal pa? 🥐", "Tapos ka na sa task mo?"];
  const PROP = {
    zhenj: ["📅", "CONTENT CALENDAR"], dell: ["💡", "BIG IDEAS"], bojo: ["✍️", "HOOK LAB"], kath: ["🎬", "EDIT BAY"],
    mina: ["📱", "POST QUEUE"], chibu: ["📊", "ADS DATA"], kevin: ["💰", "PROFIT & LOSS"],
  };
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const ROBOT_SCALE = 1.5, HEAD_TOP = 2.05 * ROBOT_SCALE;

  /* ---------- helpers ---------- */
  const matCache = {};
  function mat(c, o = {}) {
    const key = c + JSON.stringify(o); if (matCache[key]) return matCache[key];
    const m = new T.MeshStandardMaterial({ color: new T.Color(c), roughness: o.r ?? 0.6, metalness: o.m ?? 0.05, emissive: new T.Color(o.e ?? 0x000000), emissiveIntensity: o.ei ?? 1, transparent: o.op != null, opacity: o.op ?? 1 });
    return (matCache[key] = m);
  }
  function add(mesh, x, y, z, parent = scene, cast = true) { mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh; }
  const box = (w, h, d, m, x, y, z, p, cast) => add(new T.Mesh(new T.BoxGeometry(w, h, d), m), x, y, z, p, cast);
  const cyl = (rt, rb, h, m, x, y, z, p, seg = 18) => add(new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), m), x, y, z, p);
  const sph = (r, m, x, y, z, p, sx = 1, sy = 1, sz = 1) => { const s = add(new T.Mesh(new T.SphereGeometry(r, 24, 18), m), x, y, z, p); s.scale.set(sx, sy, sz); return s; };
  function canvasTex(draw, w = 512, h = 256) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
    const t = new T.CanvasTexture(c); t.anisotropy = 4; t.encoding = T.sRGBEncoding; return t;
  }
  function textPlane(text, o, w, h, x, y, z, rx = 0, ry = 0) {
    const tex = canvasTex((g, W, H) => {
      if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, W, H); }
      g.fillStyle = o.color || "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
      const lines = Array.isArray(text) ? text : [text];
      lines.forEach((l, i) => { g.font = (i === 0 ? o.font : o.font2) || o.font; g.globalAlpha = i === 0 ? 1 : 0.85; g.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * (o.lh || 70)); });
    }, o.cw || 1024, o.ch || 256);
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, transparent: !o.bg, depthWrite: !!o.bg }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); scene.add(m); return m;
  }
  const lighten = (hex, t) => { const c = new T.Color(hex); return c.lerp(new T.Color(0xffffff), t); };

  /* ---------- build the floor ---------- */
  function build() {
    built = true;
    ren = new T.WebGLRenderer({ antialias: true, alpha: true });
    ren.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap; ren.outputEncoding = T.sRGBEncoding;
    host.insertBefore(ren.domElement, ovl);
    scene = new T.Scene();
    cam = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 300); cam.position.set(22, 20, 22); cam.lookAt(0, 0, 0);
    ctl = new T.OrbitControls(cam, ren.domElement);
    Object.assign(ctl, { enablePan: true, screenSpacePanning: false, minZoom: 0.5, maxZoom: 3.2, minPolarAngle: 0.35, maxPolarAngle: 1.15, enableDamping: true, dampingFactor: 0.08 });
    ctl.addEventListener("start", () => { focus = null; });
    hemi = new T.HemisphereLight(0xffffff, 0x8a7f99, 0.8); scene.add(hemi);
    sun = new T.DirectionalLight(0xfff1dd, 0.85); sun.position.set(12, 22, 10); sun.castShadow = true;
    sun.position.set(CENTER[0] + 14, 26, CENTER[2] + 10); sun.target.position.set(CENTER[0], 0, CENTER[2]); scene.add(sun.target);
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 38, bottom: -34, far: 110 }); sun.shadow.bias = -0.0008; scene.add(sun);
    ctl.target.set(CENTER[0], 0, CENTER[2]); cam.position.set(CENTER[0] + 26, 24, CENTER[2] + 26); cam.lookAt(CENTER[0], 0, CENTER[2]); cam.zoom = 0.62; cam.updateProjectionMatrix();

    const WALL = mat(0x1f2640, { r: 0.7 }), TRIM = mat(0x0ea5b7, { r: 0.4, e: 0x22d3ee, ei: 0.7 }), GLASS = mat(0x7dd3fc, { r: 0.08, m: 0.2, op: 0.2 }), NEON = mat(0x67e8f9, { e: 0x22d3ee, ei: 1.3 });
    const LEG = mat(0x2a2d36, { m: 0.5, r: 0.4 }), CHAIR = mat(0x24262e, { r: 0.5 }), WOOD = mat(0xb08a5a, { r: 0.6 }), GOLD = mat(0xc9a227, { m: 0.65, r: 0.3 });
    // base floor + corridor
    // campus ground (grass) + building slab + hallways
    box(110, 0.2, 80, mat(0x080b17, { r: 1 }), CENTER[0], -0.42, CENTER[2], scene, false);
    box(47, 0.3, 27.2, mat(0x1b2236, { r: 0.45, m: 0.15 }), 7.5, -0.15, 5.9, scene, false);
    [[46.6, 0.05, 7.5, -7.65], [46.6, 0.05, 7.5, 19.45]].forEach(([w, h, x, z]) => box(w, h, 0.12, NEON, x, 0.0, z, scene, false)); [-15.65, 30.65].forEach(x => box(0.12, 0.05, 27.2, NEON, x, 0.0, 5.9, scene, false));
    box(32.6, 0.02, 3.9, mat(0x232b45, { r: 0.55 }), 0.8, 0.01, 0, scene, false); // main corridor carpet
    box(2.3, 0.02, 15.9, mat(0x232b45, { r: 0.55 }), VX, 0.01, 0.4, scene, false);   // east hall
    box(45.8, 0.02, 2.5, mat(0x232b45, { r: 0.55 }), 7.5, 0.01, HALL_Z, scene, false); // front hall
    for (let x = -14; x <= 15; x += 2) box(0.9, 0.022, 0.08, NEON, x, 0.02, 0, scene, false);
    for (let x = -14; x <= 30; x += 2) box(0.9, 0.022, 0.08, NEON, x, 0.02, HALL_Z, scene, false);
    for (let z = -6; z <= 8; z += 2) box(0.08, 0.022, 0.9, NEON, VX, 0.02, z, scene, false);
    // outer tall walls (back + left), low walls (front + right) so the camera can see in
    box(46.2, 3.4, 0.25, WALL, 7.5, 1.7, -7.5); box(0.25, 3.4, 27.2, WALL, -15.5, 1.7, 5.9);
    box(31, 0.5, 0.2, WALL, 0, 0.25, 7.5);                                   // offices / front hall divider (low)
    box(0.2, 0.5, 5.9, WALL, 15.5, 0.25, -4.55); box(0.2, 0.5, 5.9, WALL, 15.5, 0.25, 4.55); // east wall with a gap to the east hall
    box(0.2, 0.5, 15.75, WALL, 30.5, 0.25, 0.375); box(0.2, 0.5, 8.65, WALL, 30.5, 0.25, 15.075);
    box(18.5, 0.5, 0.2, WALL, -6.25, 0.25, 19.4); box(18.5, 0.5, 0.2, WALL, 21.25, 0.25, 19.4); // front facade with the main entrance gap
    box(46.2, 0.18, 0.28, TRIM, 7.5, 3.45, -7.5, scene, false); box(0.28, 0.18, 27.2, TRIM, -15.5, 3.45, 5.9, scene, false);
    buildCampus({ WALL, TRIM, GLASS, LEG, CHAIR, WOOD, GOLD, NEON });
    // windows on the back wall
    const sky = mat(0xbfe3ff, { e: 0x9fd2ff, ei: 0.5, r: 0.2 }); sky.userData.sky = true;
    [-6.9, -2.3, 2.3, 6.9, 12].forEach(x => { box(2.6, 1.6, 0.06, sky, x, 2.2, -7.36, scene, false); box(2.8, 0.1, 0.12, TRIM, x, 1.38, -7.32, scene, false); });

    // department suites (one big office per department)
    const M0 = { WALL, TRIM, GLASS, LEG, CHAIR, WOOD, GOLD, NEON };
    Object.entries(DEPT).forEach(([k, d]) => buildDept(k, d, M0));
    BOTS.forEach(b => { if (ROOM[b.id]) buildDesk(b, M0); });
    // department floor labels in the corridor
    Object.values(DEPT).forEach(d => textPlane(d.short, { font: "800 120px Poppins, Arial", color: d.color }, 5.6, 0.7, d.cx, 0.03, d.s * 1.35, -Math.PI / 2));

    // boss office (left end)
    box(5.8, 0.02, 15, mat(0x17151d, { r: 0.7 }), -12.6, 0.012, 0, scene, false);
    box(0.15, 0.9, 6.3, WALL, -9.7, 0.45, -4.15); box(0.15, 0.9, 6.3, WALL, -9.7, 0.45, 4.15);
    box(0.06, 1.5, 6.3, GLASS, -9.7, 1.65, -4.15, scene, false); box(0.06, 1.5, 6.3, GLASS, -9.7, 1.65, 4.15, scene, false);
    box(0.2, 0.25, 2.2, GOLD, -9.7, 2.5, 0, scene, false);
    box(2.8, 0.1, 1.3, GOLD, -13.2, 0.82, 0); box(2.6, 0.75, 1.1, mat(0x111014, { r: 0.4 }), -13.2, 0.4, 0);
    box(0.9, 0.06, 0.6, mat(0x111318), -13.5, 0.88, 0); box(0.05, 0.55, 0.9, mat(0x111318), -13.85, 1.15, 0);
    const bchair = new T.Group(); scene.add(bchair); bchair.position.set(-14.4, 0, 0);
    box(0.8, 0.12, 0.8, mat(0x111014), 0, 0.55, 0, bchair); box(0.14, 1.2, 0.8, mat(0x111014), -0.38, 1.1, 0, bchair); box(0.16, 0.08, 0.5, GOLD, -0.38, 1.75, 0, bchair);
    textPlane(["BOSS OFFICE", OWNER], { font: "800 130px Poppins, Arial", font2: "600 60px Inter, Arial", color: "#C9A227", lh: 110 }, 4.6, 1.2, -15.35, 2.3, 0, 0, Math.PI / 2);
    [[-14.6, -6.6], [-14.6, 6.6]].forEach(([x, z]) => plant(x, z, 1.2));
    box(1.8, 0.04, 2.6, mat(0x3b2a5c, { r: 0.9 }), -11.6, 0.03, 0, scene, false);

    // pantry (back right)
    box(5.6, 0.02, 7.2, mat(0x2e2a3d, { r: 0.5 }), 12.6, 0.012, -3.9, scene, false);
    box(4.6, 1.0, 0.8, mat(0x1d1b22, { r: 0.4 }), 12.2, 0.5, -6.9); box(4.7, 0.07, 0.9, GOLD, 12.2, 1.03, -6.9);
    box(0.55, 0.6, 0.45, mat(0x2c2c2c, { m: 0.6, r: 0.3 }), 10.8, 1.36, -6.95); box(0.1, 0.1, 0.02, mat(0xff3b3b, { e: 0xff3b3b }), 10.8, 1.5, -6.7, scene, false);
    box(0.9, 2.1, 0.8, mat(0xdfe3ea, { m: 0.4, r: 0.3 }), 14.7, 1.05, -6.7); box(0.04, 0.6, 0.04, mat(0x888888), 14.3, 1.3, -6.28, scene, false);
    [11.6, 12.1, 12.6].forEach(x => cyl(0.07, 0.06, 0.12, mat(0xffffff), x, 1.12, -6.85));
    cyl(0.9, 0.9, 0.07, mat(0xffffff, { r: 0.25 }), 12, 0.78, -3.2, scene, 32); cyl(0.1, 0.28, 0.76, LEG, 12, 0.38, -3.2);
    SPOT.table.forEach(([x, z]) => cyl(0.22, 0.22, 0.06, mat(0xc9a227, { m: 0.4 }), x, 0.55, z));
    cyl(0.07, 0.06, 0.12, mat(0xC2410C), 11.8, 0.87, -3.1); cyl(0.07, 0.06, 0.12, mat(0x7C3AED), 12.3, 0.87, -3.4);
    textPlane(["PANTRY / CAFETERIA", "kape · kwentuhan · pahinga"], { font: "800 140px Poppins, Arial", font2: "600 60px Inter, Arial", color: "#fde68a", lh: 110 }, 4.4, 1.15, 12.2, 2.45, -7.35);
    plant(14.8, -1.2, 1.1);
    // lounge (front right)
    box(5.6, 0.02, 7.2, mat(0x3b2a5c, { r: 0.9 }), 12.6, 0.012, 3.9, scene, false);
    const SOFA = mat(0x4f1d91, { r: 0.85 });
    box(3.9, 0.45, 0.9, SOFA, 12.1, 0.3, 5.6); box(3.9, 0.7, 0.25, SOFA, 12.1, 0.75, 6.05); box(0.3, 0.6, 0.9, SOFA, 10.0, 0.45, 5.6); box(0.3, 0.6, 0.9, SOFA, 14.2, 0.45, 5.6);
    box(1.8, 0.08, 0.8, GOLD, 12.1, 0.42, 3.9); box(0.08, 0.38, 0.08, LEG, 12.1, 0.2, 3.9);
    box(0.1, 1.3, 2.3, mat(0x111318, { r: 0.3 }), 15.3, 1.6, 3.9); // tv
    const tv = textPlane([HQ, "Plan. Create. Grow."], { font: "800 150px Poppins, Arial", font2: "600 70px Inter, Arial", color: "#FFC20E", bg: "#120f1c", lh: 120 }, 2.15, 1.15, 15.24, 1.6, 3.9, 0, -Math.PI / 2);
    plant(14.8, 1.5, 1.0); plant(9.9, 6.8, 0.9);
    ceilingLamps();
    [[0, 3.5, 15, 0x67e8f9], [8.25, 3, 15, 0xa78bfa], [14.85, 3, 15, 0xf472b6], [24, 3, 15, 0xfbbf24], [24, 3, 4, 0x4ade80], [24, 3, -4, 0x22d3ee], [-10, 3, 15, 0x60a5fa], [-12, 3, 0, 0xfbbf24], [12, 3, -3, 0xfbbf24], [-4.6, 3, -4.8, 0x2dd4bf], [4.6, 3, -4.8, 0xa78bfa], [-4.6, 3, 4.8, 0xf472b6], [4.6, 3, 4.8, 0x60a5fa]].forEach(([x, y, z, c]) => { const L = new T.PointLight(c, 0.3, 13, 2); L.position.set(x, y, z); scene.add(L); });
    BOTS.forEach(b => makeRobot(b));
    resize(); addEventListener("resize", resize); new ResizeObserver(resize).observe(host);
    ren.domElement.addEventListener("pointerup", onPick);
    dayNight(true);
  }

  /* ---------- the rest of the campus ---------- */
  const leds = [];
  function partition(ax, a1, a2, fixed, door, M, frameCol) {
    const segs = door == null ? [[a1, a2]] : [[a1, door - 0.7], [door + 0.7, a2]];
    segs.forEach(([s, e]) => {
      const len = e - s, mid = (s + e) / 2; if (len <= 0.05) return;
      if (ax === "x") { box(len, 0.9, 0.12, M.WALL, mid, 0.45, fixed); box(len, 1.5, 0.05, M.GLASS, mid, 1.65, fixed, scene, false); box(len, 0.08, 0.14, M.TRIM, mid, 2.42, fixed, scene, false); }
      else { box(0.12, 0.9, len, M.WALL, fixed, 0.45, mid); box(0.05, 1.5, len, M.GLASS, fixed, 1.65, mid, scene, false); box(0.14, 0.08, len, M.TRIM, fixed, 2.42, mid, scene, false); }
    });
    if (door != null && frameCol) {
      const fm = mat(frameCol);
      if (ax === "x") { box(0.08, 2.4, 0.16, fm, door - 0.7, 1.2, fixed, scene, false); box(0.08, 2.4, 0.16, fm, door + 0.7, 1.2, fixed, scene, false); box(1.48, 0.08, 0.16, fm, door, 2.42, fixed, scene, false); }
      else { box(0.16, 2.4, 0.08, fm, fixed, 1.2, door - 0.7, scene, false); box(0.16, 2.4, 0.08, fm, fixed, 1.2, door + 0.7, scene, false); box(0.16, 0.08, 1.48, fm, fixed, 2.42, door, scene, false); }
    }
  }
  const floorLabel = (t, sub, x, z, col, w = 4.2) => textPlane(sub ? [t, sub] : t, { font: "800 120px Poppins, Arial", font2: "600 58px Inter, Arial", color: col, lh: 100 }, w, sub ? 1.0 : 0.6, x, 0.03, z, -Math.PI / 2);
  function tree(x, z, s = 1) {
    cyl(0.16 * s, 0.22 * s, 1.4 * s, mat(0x7a5532, { r: 0.9 }), x, 0.7 * s - 0.3, z, scene, 8);
    const c1 = add(new T.Mesh(new T.IcosahedronGeometry(1.1 * s, 0), mat(0x1d6b45, { r: 0.8, e: 0x083a1e, ei: 0.2 })), x, 1.9 * s - 0.3, z); c1.rotation.y = Math.random() * 3;
    const c2 = add(new T.Mesh(new T.IcosahedronGeometry(0.75 * s, 0), mat(0x2a8a58, { r: 0.8, e: 0x0a4724, ei: 0.2 })), x + 0.3 * s, 2.6 * s - 0.3, z - 0.2 * s); c2.rotation.x = 0.6;
  }
  function chair(x, z, col = 0x24262e) { cyl(0.26, 0.26, 0.07, mat(col), x, 0.5, z); cyl(0.04, 0.04, 0.45, mat(0x2a2d36), x, 0.25, z, scene, 8); }
  function buildCampus(M) {
    // hall-side walls of the front band, with doors
    partition("x", -15.5, -5, 10.9, -10.25, M, "#C9A227");
    partition("x", 5, 11.5, 10.9, 8.25, M, "#DC2626");
    partition("x", 11.6, 18.1, 10.9, 14.85, M, "#A855F7");
    partition("z", 10.9, 19.4, 11.55, null, M);
    partition("x", 18.2, 30.5, 10.9, 24, M, "#FFC20E");
    partition("z", 10.9, 19.4, -5, null, M); partition("z", 10.9, 19.4, 5, null, M); partition("z", 10.9, 19.4, 18.15, null, M);
    // east block walls: game zone + AI core
    partition("x", 18.2, 30.5, 8.1, 24, M, "#22C55E");
    partition("z", -0.6, 8.1, 18.15, null, M);
    partition("x", 18.2, 30.5, -0.6, null, M);
    partition("z", -7.5, -0.6, 18.15, -4, M, "#3B82F6");

    // BOARD ROOM
    box(10.4, 0.02, 8.4, mat(0x23304a, { r: 0.9 }), -10.25, 0.013, 15.15, scene, false);
    box(6.6, 0.09, 1.8, mat(0x3a2a1a, { r: 0.45 }), -10.2, 0.8, 14.8); [[-3, -0.7], [3, -0.7], [-3, 0.7], [3, 0.7]].forEach(([a, c]) => box(0.08, 0.76, 0.08, M.LEG, -10.2 + a, 0.38, 14.8 + c));
    SPOT.boardroom.forEach(([x, z]) => chair(x, z, 0x111827));
    [-12, -10.2, -8.4].forEach(x => { box(0.3, 0.02, 0.22, mat(0xffffff), x, 0.85, 14.4, scene, false); });
    box(0.1, 1.8, 3.6, mat(0x111318, { r: 0.3 }), -15.3, 1.6, 14.8);
    textPlane(["BOARD ROOM", "Growth plan · weekly sync"], { font: "800 120px Poppins, Arial", font2: "600 56px Inter, Arial", color: "#FFC20E", bg: "#0f172a", lh: 105 }, 3.4, 1.6, -15.24, 1.6, 14.8, 0, Math.PI / 2);
    floorLabel("BOARD ROOM", null, -10.25, 11.9, "#C9A227");
    plant(-14.8, 18.7, 1.0); plant(-5.7, 18.7, 0.9);

    // LOBBY / RECEPTION
    box(10, 0.02, 8.4, mat(0x1d2540, { r: 0.25, m: 0.2 }), 0, 0.013, 15.15, scene, false);
    const inlay = new T.Mesh(new T.RingGeometry(1.6, 1.75, 48), new T.MeshBasicMaterial({ color: 0xc9a227 })); inlay.rotation.x = -Math.PI / 2; inlay.position.set(0, 0.03, 17.6); scene.add(inlay);
    box(6.4, 2.7, 0.3, mat(0x111014, { r: 0.4 }), 0, 1.35, 11.6);
    textPlane([HQ, "WELCOME, " + OWNER], { font: "800 " + Math.min(150, Math.floor(1500 / Math.max(10, HQ.length))) + "px Poppins, Arial", font2: "600 52px Inter, Arial", color: "#FFC20E", lh: 120 }, 6.0, 1.6, 0, 1.6, 11.77);
    box(3.8, 1.05, 0.8, mat(0x1b1a20, { r: 0.4 }), 0, 0.52, 13.9); box(3.9, 0.07, 0.9, M.GOLD, 0, 1.08, 13.9);
    box(0.5, 0.35, 0.04, mat(0x111318), -0.9, 1.3, 13.8); box(0.12, 0.12, 0.12, mat(0xffffff), 1.0, 1.18, 13.8);
    textPlane("RECEPTION", { font: "800 120px Poppins, Arial", color: "#67e8f9" }, 1.8, 0.3, 0, 0.62, 14.31);
    const sofa2 = mat(0x1d1b22, { r: 0.8 });
    [-2.0, 2.2].forEach(x => { box(2.6, 0.42, 0.85, sofa2, x, 0.28, 17.3); box(2.6, 0.6, 0.22, sofa2, x, 0.7, 17.75); });
    box(1.2, 0.06, 0.6, M.GOLD, 0.1, 0.4, 16.2); box(0.08, 0.36, 0.08, M.LEG, 0.1, 0.2, 16.2);
    [[-1.6, 19.3], [1.6, 19.3]].forEach(([x, z]) => box(0.16, 2.6, 0.2, M.GOLD, x, 1.3, z, scene, false)); box(3.36, 0.16, 0.2, M.GOLD, 0, 2.6, 19.3, scene, false);
    box(2.6, 0.02, 1.4, mat(0x2b2833), 0, 0.03, 18.6, scene, false);
    plant(-4.5, 11.5, 1.1); plant(4.5, 11.5, 1.1); plant(-4.5, 18.8, 0.9); plant(4.5, 18.8, 0.9);
    const PAW = mat(0x67e8f9, { e: 0x22d3ee, ei: 1.3 });
    [-2.5, 2.5].forEach(x => pawLogo(x, 0.95, 11.82, 0.45, 0, PAW));
    const ring = new T.Mesh(new T.TorusGeometry(0.95, 0.07, 12, 40), PAW); ring.position.set(0, 3.55, 19.34); scene.add(ring); cyl(0.9, 0.9, 0.06, mat(0x0f172a, { r: 0.4 }), 0, 3.55, 19.3, scene, 36).rotation.x = Math.PI / 2;
    pawLogo(0, 3.5, 19.4, 0.62, 0, mat(0xffffff, { e: 0xa5f3fc, ei: 1.1 }));
    

    // CONTENT STUDIO
    box(6.5, 0.02, 8.4, mat(0x18181d, { r: 0.85 }), 8.25, 0.013, 15.15, scene, false);
    const green = mat(0x22c55e, { r: 0.9, e: 0x0f5f2c, ei: 0.4 });
    box(5.4, 3.0, 0.12, green, 8.25, 1.5, 19.15); box(5.4, 0.02, 2.4, green, 8.25, 0.03, 17.9, scene, false);
    const rig = new T.Group(); rig.position.set(8.25, 0, 13.9); scene.add(rig);
    [[-0.3, -0.2], [0.3, -0.2], [0, 0.35]].forEach(([dx, dz]) => { const l = cyl(0.025, 0.025, 1.4, M.LEG, dx * 0.6, 0.68, dz * 0.6, rig, 6); l.rotation.set(dz * 0.4, 0, -dx * 0.5); });
    box(0.5, 0.36, 0.34, mat(0x111111, { r: 0.3 }), 0, 1.45, 0, rig); const lens = cyl(0.12, 0.14, 0.32, mat(0x222222), 0, 1.45, 0.3, rig, 16); lens.rotation.x = Math.PI / 2;
    sph(0.04, mat(0xff2d2d, { e: 0xff2d2d, ei: 2 }), 0.2, 1.66, 0.1, rig);
    [[5.9, 16.2, 0.6], [10.6, 16.2, -0.6]].forEach(([x, z, ry]) => { cyl(0.03, 0.03, 1.8, M.LEG, x, 0.9, z); const sb = box(0.9, 0.7, 0.3, mat(0xffffff, { e: 0xfff6e0, ei: 0.9 }), x, 1.95, z); sb.rotation.y = ry; });
    textPlane("● ON AIR", { font: "800 140px Poppins, Arial", color: "#ffffff", bg: "#DC2626" }, 1.6, 0.42, 10.4, 2.15, 10.98);
    floorLabel("CONTENT STUDIO", "reels · lessons", 6.4, 12.3, "#22C55E", 3.6);

    // UGC ROOM (purple)
    box(6.5, 0.02, 8.4, mat(0x2a0f4f, { r: 0.85 }), 14.85, 0.013, 15.15, scene, false);
    box(5.6, 2.6, 0.2, mat(0x0d0718, { r: 0.4 }), 14.85, 1.3, 11.75);
    textPlane(["UGC ROOM", "Real people, real stories"], { font: "800 96px Poppins, Arial", font2: "600 56px Inter, Arial", color: "#E9D5FF", lh: 100 }, 5.2, 0.9, 14.85, 2.2, 11.86);
    const TILE = ["#A855F7", "#F472B6", "#C9A227", "#8B5CF6", "#EC4899", "#7C3AED", "#FBBF24", "#C084FC", "#DB2777"];
    TILE.forEach((c, i) => { box(0.42, 0.74, 0.02, mat(c, { e: c, ei: 0.9 }), 12.9 + (i % 9) * 0.49, 1.15, 11.87, scene, false); });
    box(5.4, 0.06, 0.3, mat(0xa855f7, { e: 0xa855f7, ei: 1.5 }), 14.85, 2.66, 11.75, scene, false); // neon bar
    // UGC "home" set: couch, lamp, phone on tripod + ring light
    const couch = mat(0xf5e6d3, { r: 0.9 });
    box(2.6, 0.42, 0.85, couch, 14.6, 0.28, 18.3); box(2.6, 0.6, 0.22, couch, 14.6, 0.7, 18.75); box(0.5, 0.35, 0.2, mat(0xF472B6), 13.8, 0.62, 18.5); box(0.5, 0.35, 0.2, mat(0xC9A227), 15.3, 0.62, 18.5);
    cyl(0.03, 0.03, 1.5, M.LEG, 17.2, 0.75, 18.4); sph(0.22, mat(0xfff3c4, { e: 0xffd27a, ei: 1.2 }), 17.2, 1.6, 18.4);
    const trip = new T.Group(); trip.position.set(14.6, 0, 15.6); scene.add(trip);
    [[-0.25, -0.15], [0.25, -0.15], [0, 0.3]].forEach(([dx, dz]) => { const l = cyl(0.02, 0.02, 1.3, M.LEG, dx * 0.6, 0.63, dz * 0.6, trip, 6); l.rotation.set(dz * 0.4, 0, -dx * 0.5); });
    box(0.12, 0.22, 0.02, mat(0x111111), 0, 1.38, 0, trip);
    const rl = new T.Mesh(new T.TorusGeometry(0.32, 0.035, 10, 32), mat(0xffffff, { e: 0xffe4f3, ei: 1.4 })); rl.position.set(0, 1.38, -0.02); trip.add(rl);
    floorLabel("UGC ROOM", "sample ads · avatars", 14.85, 13.3, "#C084FC", 3.8);

    // TRAINING ROOM
    box(12.3, 0.02, 8.4, mat(0x3a3350, { r: 0.6 }), 24.35, 0.013, 15.15, scene, false);
    box(6.8, 2.2, 0.12, mat(0x0b0b0e, { r: 0.4 }), 24.2, 1.75, 11.35);
    textPlane(["TRAINING ROOM", "Lesson 1: Hook, Body, CTA"], { font: "800 74px Poppins, Arial", font2: "600 60px Inter, Arial", color: "#FFC20E", bg: "#0b0b0e", lh: 110 }, 6.4, 1.9, 24.2, 1.75, 11.42);
    SPOT.classroom.forEach(([x, z]) => { box(1.3, 0.06, 0.6, mat(0xffffff, { r: 0.4 }), x, 0.75, z - 0.6); box(0.05, 0.72, 0.05, M.LEG, x - 0.55, 0.36, z - 0.6); box(0.05, 0.72, 0.05, M.LEG, x + 0.55, 0.36, z - 0.6); chair(x, z, 0xFFC20E); });
    floorLabel("TRAINING ROOM", null, 28.6, 18.4, "#fbbf24", 3.6);
    plant(29.8, 11.6, 1.0);

    // PET PLAY AREA (turf, slide, cat tree, ball pit, bones)
    box(12.3, 0.02, 8.7, mat(0x2f7d46, { r: 0.95, e: 0x0f3d1f, ei: 0.35 }), 24.35, 0.013, 3.75, scene, false);
    ["#22C55E", "#F472B6", "#60A5FA", "#FBBF24"].forEach((c, i) => { const d = new T.Mesh(new T.CircleGeometry(0.5, 24), new T.MeshBasicMaterial({ color: new T.Color(c) })); d.rotation.x = -Math.PI / 2; d.position.set(19.5 + i * 1.3, 0.03, 7.3); scene.add(d); });
    // ball pit
    box(3.2, 0.5, 1.9, mat(0xf9a8d4, { r: 0.6 }), 24, 0.25, 5.3); box(2.8, 0.05, 1.5, mat(0x1e293b), 24, 0.5, 5.3, scene, false);
    ["#F472B6", "#60A5FA", "#FBBF24", "#34D399", "#A78BFA"].forEach((c, i) => { for (let k = 0; k < 9; k++) sph(0.15, mat(c, { r: 0.4, e: c, ei: 0.25 }), 22.8 + ((i * 9 + k) * 0.37) % 2.5, 0.62 + (k % 3) * 0.05, 4.8 + ((i * 3 + k * 5) % 7) * 0.13, scene); });
    // slide + ladder
    const slide = box(0.9, 0.08, 3.0, mat(0xfacc15, { r: 0.3 }), 28.4, 0.85, 6.2); slide.rotation.x = -0.42;
    box(1.1, 1.7, 1.1, mat(0xa78bfa, { r: 0.6 }), 28.4, 0.85, 7.6); box(0.06, 0.06, 1.0, M.NEON, 28.4, 1.75, 7.6, scene, false);
    // cat tree (towers + platforms + scratch posts)
    cyl(0.18, 0.18, 2.6, mat(0xd6b98c, { r: 0.95 }), 21.0, 1.3, 7.2, scene, 12); box(1.3, 0.12, 1.3, mat(0xc4b5fd, { r: 0.7 }), 21.0, 2.6, 7.2); box(0.9, 0.12, 0.9, mat(0xf9a8d4, { r: 0.7 }), 21.0, 1.6, 7.2);
    box(1.4, 1.1, 1.2, mat(0x8b5cf6, { r: 0.7 }), 22.2, 0.55, 7.4); cyl(0.3, 0.3, 0.02, mat(0x111827), 22.2, 0.95, 7.8, scene, 20);
    // dog beds + bones + bowls
    [[27.6, 1.6, 0xF472B6], [20.6, 1.4, 0x60A5FA], [28.6, 3.0, 0xFBBF24]].forEach(([x, z, c]) => { const t = new T.Mesh(new T.TorusGeometry(0.5, 0.2, 12, 24), mat(c, { r: 0.9 })); t.rotation.x = Math.PI / 2; t.position.set(x, 0.2, z); scene.add(t); cyl(0.42, 0.42, 0.12, mat(0xfef3c7, { r: 0.95 }), x, 0.12, z, scene, 20); });
    [[22.5, 2.4, 0.5], [26.0, 3.0, -0.6], [24.6, 1.2, 1.1]].forEach(([x, z, r]) => { const b = new T.Group(); b.position.set(x, 0.1, z); b.rotation.y = r; scene.add(b); cyl(0.05, 0.05, 0.5, mat(0xfff7ed), 0, 0, 0, b, 8).rotation.z = Math.PI / 2; [-0.27, 0.27].forEach(dx => [-0.06, 0.06].forEach(dz => sph(0.08, mat(0xfff7ed), dx, 0, dz, b))); });
    cyl(0.22, 0.18, 0.12, mat(0xf87171), 19.4, 0.07, 3.2, scene, 14); cyl(0.22, 0.18, 0.12, mat(0x60a5fa), 19.4, 0.07, 3.9, scene, 14);
    pawLogo(30.2, 2.2, 3.7, 0.8, -Math.PI / 2, mat(0x86efac, { e: 0x22c55e, ei: 1.2 }));
    floorLabel("PET PLAY AREA", "zoomies · fetch · slides", 24, 0.6, "#86efac", 3.8);

    // AI CORE (server room)
    box(12.3, 0.02, 6.9, mat(0x0f1220, { r: 0.6 }), 24.35, 0.013, -4.05, scene, false);
    for (let i = 0; i < 5; i++) for (let r = 0; r < 2; r++) {
      const x = 20.4 + i * 2.2, z = -5.8 + r * 3.4;
      box(0.9, 2.2, 1.0, mat(0x14161d, { r: 0.35, m: 0.5 }), x, 1.1, z);
      for (let k = 0; k < 6; k++) { const led = box(0.6, 0.04, 0.02, mat(k % 3 ? 0x22d3ee : 0x4ade80, { e: k % 3 ? 0x22d3ee : 0x4ade80, ei: 1.6 }), x, 0.4 + k * 0.3, z + (r ? -0.51 : 0.51), scene, false); leds.push(led); }
    }
    textPlane(["AI CORE", BOTS.length + " agents online"], { font: "800 130px Poppins, Arial", font2: "600 60px Inter, Arial", color: "#22d3ee", bg: "#0b0f1a", lh: 110 }, 3.6, 1.0, 24.3, 2.4, -7.36);
    floorLabel("AI CORE", null, 24.3, -1.5, "#22d3ee", 2.6);

    buildAnnex(M); buildSouth(M);
    // garden around the building
    for (let x = -18; x <= 47; x += 4.5) tree(x + rnd(-0.6, 0.6), 34 + rnd(-0.8, 0.8), rnd(0.9, 1.25));
    for (let z = -9; z <= 31; z += 4.5) tree(49.2 + rnd(-0.6, 0.6), z + rnd(-0.6, 0.6), rnd(0.9, 1.25));
    for (let z = -9; z <= 21; z += 5.5) tree(-19.5 + rnd(-0.5, 0.5), z, rnd(0.9, 1.2));
    
  }

  function pawLogo(x, y, z, sc, ry, m, flat) {
    const g = new T.Group(); g.position.set(x, y, z); g.rotation.set(flat ? -Math.PI / 2 : 0, ry, 0); g.scale.setScalar(sc); scene.add(g);
    sph(0.42, m, 0, -0.15, 0, g, 1.1, 0.85, 0.25); [[-0.58, 0.28, -0.3], [-0.2, 0.62, -0.1], [0.2, 0.62, 0.1], [0.58, 0.28, 0.3]].forEach(([a, c, r]) => { const t = sph(0.17, m, a, c, 0, g, 0.9, 1.25, 0.28); t.rotation.z = r; });
    return g;
  }

  /* ---------- east annex: HR/Admin, Storage, Brainstorm, Meeting, Restrooms, Pet Spa ---------- */
  function buildAnnex(M) {
    const XA = 30.5, XM = 37.2, XB = 43.9, CL = 33.85, CR = 40.55;
    const slab = mat(0x1b2236, { r: 0.45, m: 0.15 }), carpet = mat(0x232b45, { r: 0.55 });
    box(13.5, 0.3, 27.2, slab, 37.25, -0.15, 5.9, scene, false);
    box(13.4, 0.02, 2.5, carpet, 37.25, 0.01, HALL_Z, scene, false);
    for (let x = 31; x <= 43; x += 2) box(0.9, 0.022, 0.08, M.NEON, x, 0.02, HALL_Z, scene, false);
    box(13.5, 3.4, 0.25, M.WALL, 37.25, 1.7, -7.5); box(13.5, 0.18, 0.28, M.TRIM, 37.25, 3.45, -7.5, scene, false);
    box(0.2, 0.5, 15.75, M.WALL, XB + 0.1, 0.25, 0.375); box(0.2, 0.5, 8.65, M.WALL, XB + 0.1, 0.25, 15.075); box(13.4, 0.5, 0.2, M.WALL, 37.25, 0.25, 19.4);
    box(0.12, 0.05, 27.2, M.NEON, XB + 0.25, 0, 5.9, scene, false); box(13.6, 0.05, 0.12, M.NEON, 37.25, 0, 19.55, scene, false);
    // walls between the rooms
    partition("x", XA, XM, 8.1, CL, M, "#38bdf8"); partition("x", XM, XB, 8.1, CR, M, "#f59e0b");
    partition("x", XA, XM, 10.9, CL, M, "#f472b6"); partition("x", XM, XB, 10.9, CR, M, "#a78bfa");
    partition("z", -0.6, 8.1, XM, null, M); partition("z", 10.9, 19.4, XM, null, M);
    partition("x", XA, XB, -0.6, null, M); partition("z", -7.5, -0.6, XM, null, M);
    partition("z", -0.6, 8.1, XB, null, M); partition("z", 10.9, 19.4, XB, null, M);
    const dark = mat(0x0f1117, { r: 0.4 });
    [[CL, "HR / ADMIN", "records · onboarding", "#38bdf8", 8.2], [CR, "STORAGE", "props · gear · assets", "#f59e0b", 8.2]].forEach(([x, t, sub, c, z]) => { box(3.9, 0.85, 0.1, dark, x, 2.6, z, scene, false); sign(t, sub, c, 3.7, 0.74, x, 2.6, z + 0.07); });
    [[CL, "BRAINSTORM", "ideas · sticky notes", "#f472b6"], [CR, "MEETING ROOM", "sync · agenda · decisions", "#a78bfa"]].forEach(([x, t, sub, c]) => { box(3.9, 0.85, 0.1, dark, x, 2.6, 11.05, scene, false); sign(t, sub, c, 3.7, 0.74, x, 2.6, 11.12); });
    // HR / ADMIN: two rows of desks + filing cabinets
    box(6.4, 0.02, 8.5, mat(0x1e3a52, { r: 0.55 }), 33.85, 0.013, 3.75, scene, false);
    [2.0, 4.4].forEach(z => [31.9, 33.85, 35.8].forEach(x => { box(1.4, 0.75, 0.75, mat(0xe8edf5, { r: 0.4 }), x, 0.38, z); box(0.55, 0.38, 0.05, mat(0x111318), x, 1.05, z - 0.2); box(0.1, 0.2, 0.1, M.LEG, x, 0.86, z - 0.2); chair(x, z + 0.95, 0x38bdf8); }));
    [31.3, 32.3, 33.3].forEach(x => box(0.8, 1.5, 0.6, mat(0x94a3b8, { m: 0.5, r: 0.4 }), x, 0.75, -0.2));
    floorLabel("HR / ADMIN", null, 35.2, 7.4, "#38bdf8", 2.6); plant(36.5, 0.2, 0.8);
    // STORAGE: shelving with crates
    box(6.5, 0.02, 8.5, mat(0x3a2f1e, { r: 0.7 }), 40.55, 0.013, 3.75, scene, false);
    [0.4, 2.6, 4.8].forEach((z, ri) => { box(5.6, 1.9, 0.5, mat(0x1f2937, { r: 0.5 }), 40.55, 0.95, z); for (let k = 0; k < 9; k++) { const c = ["#f59e0b", "#60a5fa", "#f472b6", "#34d399", "#a78bfa"][(k + ri) % 5]; box(0.5, 0.4, 0.46, mat(c, { r: 0.6, e: c, ei: 0.12 }), 38.1 + k * 0.6, 0.25 + (k % 3) * 0.55, z + 0.02); } });
    floorLabel("STORAGE", null, 42.6, 7.4, "#f59e0b", 2.2);
    // BRAINSTORM: whiteboard wall of sticky notes + bean bags + light bulb
    box(6.4, 0.02, 8.5, mat(0x3a2347, { r: 0.55 }), 33.85, 0.013, 15.15, scene, false);
    box(4.6, 1.7, 0.08, mat(0xf3f4f6, { r: 0.3 }), 33.85, 1.7, 11.35);
    for (let k = 0; k < 14; k++) { const c = ["#fde047", "#f9a8d4", "#86efac", "#93c5fd"][k % 4]; box(0.4, 0.38, 0.02, mat(c, { r: 0.8 }), 31.9 + (k % 7) * 0.62, 2.1 - Math.floor(k / 7) * 0.7, 11.41, scene, false); }
    sph(0.32, mat(0xfde047, { e: 0xfacc15, ei: 1.4 }), 33.85, 3.05, 11.5, scene);
    SPOT.brainstorm.forEach(([x, z], i) => sph(0.62, mat(["#f472b6", "#60a5fa", "#fbbf24", "#34d399"][i % 4], { r: 0.9 }), x, 0.32, z + 0.3, scene, 1.15, 0.55, 1.1));
    floorLabel("BRAINSTORM", null, 35.4, 18.4, "#f472b6", 2.8);
    // MEETING ROOM: round table, chairs, wall screen
    box(6.5, 0.02, 8.5, mat(0x241f3d, { r: 0.55 }), 40.55, 0.013, 15.15, scene, false);
    cyl(1.45, 1.45, 0.08, mat(0xf3f4f6, { r: 0.25 }), 40.55, 0.78, 15.2, scene, 36); cyl(0.12, 0.3, 0.76, M.LEG, 40.55, 0.38, 15.2);
    SPOT.meeting.forEach(([x, z]) => chair(x, z, 0xa78bfa));
    box(3.4, 1.7, 0.1, mat(0x111318, { r: 0.3 }), 40.55, 1.75, 11.3);
    textPlane(["MEETING ROOM", "agenda · decisions"], { font: "800 110px Poppins, Arial", font2: "600 56px Inter, Arial", color: "#c4b5fd", bg: "#120f1f", lh: 100 }, 3.2, 1.55, 40.55, 1.75, 11.37);
    floorLabel("MEETING ROOMS", null, 42.4, 18.4, "#a78bfa", 3.0);
    // RESTROOMS (back row, right) + PET SPA (back row, left): decoration, seen from above
    box(6.5, 0.02, 6.7, mat(0x2b3550, { r: 0.35 }), 40.55, 0.013, -4.05, scene, false);
    [[39.0, "#60a5fa"], [42.1, "#f472b6"]].forEach(([x, c]) => { box(2.7, 2.1, 2.6, mat(0x2a3350, { r: 0.6 }), x, 1.05, -5.6); box(0.95, 1.8, 0.1, mat(c, { r: 0.4, e: c, ei: 0.35 }), x, 0.9, -4.27, scene, false); });
    floorLabel("RESTROOMS", null, 40.55, -1.9, "#93c5fd", 2.8);
    box(6.4, 0.02, 6.7, mat(0x1d3a3a, { r: 0.55 }), 33.85, 0.013, -4.05, scene, false);
    box(2.6, 0.7, 1.2, mat(0xf3f4f6, { r: 0.3 }), 33.1, 0.35, -4.6); box(2.3, 0.05, 0.9, mat(0x7dd3fc, { e: 0x38bdf8, ei: 0.7, r: 0.2 }), 33.1, 0.72, -4.6, scene, false);
    for (let k = 0; k < 6; k++) sph(0.18, mat(0xffffff, { r: 0.6 }), 32.3 + k * 0.32, 0.82 + (k % 2) * 0.08, -4.6 + ((k * 3) % 4) * 0.12, scene);
    sph(0.2, mat(0xfde047, { r: 0.5 }), 34.0, 0.85, -4.45, scene, 1, 0.9, 1);
    box(0.9, 0.5, 0.7, mat(0xf9a8d4, { r: 0.9 }), 35.9, 0.25, -2.4);
    pawLogo(36.4, 2.0, -7.3, 0.7, 0, mat(0x67e8f9, { e: 0x22d3ee, ei: 1.2 }));
    floorLabel("PET SPA", "grooming · bath time", 33.85, -1.9, "#5eead4", 3.4);
    [[44.0, 19.0], [30.9, 19.0]].forEach(([x, z]) => plant(x, z, 0.9));
  }

  /* ---------- south wing: six rooms, each with its own mood ---------- */
  function buildSouth(M) {
    const ZS = 22, ZE = 30.4, XW = -15.5, XE = 44;
    const slab = mat(0x1b2236, { r: 0.45, m: 0.15 }), carpet = mat(0x232b45, { r: 0.55 }), dark = mat(0x0f1117, { r: 0.4 });
    box(60, 0.3, 11.2, slab, 14.25, -0.15, 24.9, scene, false);           // building slab to the south
    box(2.6, 0.3, 14.3, slab, E_X, -0.15, 15.0, scene, false);              // east connector slab
    box(60, 0.02, 2.6, carpet, 14.25, 0.01, S_Z, scene, false); box(2.6, 0.02, 12.6, carpet, E_X, 0.01, 15.3, scene, false);
    for (let x = -14; x <= 44; x += 2) box(0.9, 0.022, 0.08, M.NEON, x, 0.02, S_Z, scene, false);
    for (let z = 10.5; z <= 21; z += 2) box(0.08, 0.022, 0.9, M.NEON, E_X, 0.02, z, scene, false);
    for (let x = 44.4; x <= 46.4; x += 2) box(0.9, 0.022, 0.08, M.NEON, x, 0.02, HALL_Z, scene, false);
    box(2.6, 0.02, 2.5, carpet, E_X, 0.01, HALL_Z, scene, false);
    // outer low walls + neon edge
    box(0.25, 0.5, 11, M.WALL, XW, 0.25, 24.9); box(17, 0.5, 0.2, M.WALL, -7, 0.25, ZE); box(32, 0.5, 0.2, M.WALL, 28, 0.25, ZE); box(0.2, 0.5, 22.3, M.WALL, 46.8, 0.25, 19.15); box(0.2, 0.5, 6.0, M.WALL, 44, 0.25, 21.2);
    box(60.2, 0.05, 0.12, M.NEON, 14.25, 0, ZE + 0.15, scene, false); box(0.12, 0.05, 11.2, M.NEON, XW - 0.15, 0, 24.9, scene, false); box(0.12, 0.05, 22.3, M.NEON, 47.0, 0, 19.15, scene, false);
    // rooms along the south hall: [id, name, sub, color, x0, x1, floor, light]
    const R = [["marketing", "MARKETING LAB", "campaigns · reach · ads", "#f472b6", -15.5, -7.5, 0x3a1630, 0xf472b6],
      ["sales", "SALES DESK", "inquiries · closing · follow-up", "#fb923c", -7.5, 1.5, 0x3d2210, 0xfb923c],
      ["finance", "FINANCE", "cash flow · profit · reports", "#34d399", 12, 20, 0x0f3326, 0x34d399],
      ["design", "CREATIVE DESIGN", "colors · layouts · visuals", "#fde68a", 20, 28.5, 0x3b3420, 0xfde68a],
      ["video", "VIDEO PRODUCTION", "shoot · edit · render", "#a78bfa", 28.5, 37, 0x1d1745, 0x8b5cf6],
      ["podcast", "PODCAST ROOM", "mic check · live · replay", "#f87171", 37, 44, 0x3d1818, 0xf87171]];
    R.forEach(([id, name, sub, col, x0, x1, fl, lc]) => {
      const cx = (x0 + x1) / 2, w = x1 - x0;
      box(w - 0.1, 0.02, ZE - ZS, mat(fl, { r: 0.5, e: fl, ei: 0.25 }), cx, 0.013, (ZS + ZE) / 2, scene, false);
      partition("x", x0, x1, ZS, cx, M, col);
      box(3.9, 0.85, 0.1, dark, cx, 2.6, ZS + 0.05, scene, false); sign(name, sub, col, 3.7, 0.74, cx, 2.6, ZS + 0.12);
      floorLabel(name, null, cx, ZS + 6.6, col, Math.min(w - 0.6, 3.6));
      const L = new T.PointLight(lc, 0.55, 12, 2); L.position.set(cx, 3.2, 26); scene.add(L);
    });
    [-7.5, 1.5, 12, 20, 28.5, 37].forEach(x => partition("z", ZS, ZE, x, null, M)); partition("z", ZS, ZE, XW, null, M); partition("z", ZS, ZE, XE, null, M);
    const ink = (c, ei = 0.9) => mat(c, { e: c, ei });
    const desk = (x, z, w = 1.5) => { box(w, 0.75, 0.75, mat(0xe8edf5, { r: 0.4 }), x, 0.38, z); };
    const screen = (x, y, z, c, w = 0.6, h = 0.38) => box(w, h, 0.05, ink(c, 0.7), x, y, z, scene, false);
    // MARKETING: chart wall, megaphone, planning desk (hot magenta mood)
    { const cx = -11.5; box(6.4, 2.2, 0.1, dark, cx, 1.8, 22.4);
      textPlane(["MARKETING LAB", "reach ↑ · cost ↓"], { font: "800 96px Poppins, Arial", font2: "600 54px Inter, Arial", color: "#f9a8d4", bg: "#1a0a14", lh: 100 }, 3.0, 1.0, cx - 1.6, 2.35, 22.46);
      [0.5, 0.9, 0.7, 1.2, 1.0, 1.5].forEach((h, i) => box(0.35, h, 0.05, ink(["#f472b6", "#fb7185", "#c084fc"][i % 3], 0.9), cx + 0.2 + i * 0.5, 0.9 + h / 2 - 0.2, 22.46, scene, false));
      const mg = new T.Mesh(new T.ConeGeometry(0.5, 1.1, 20), ink(0xf472b6, 0.6)); mg.position.set(cx + 2.8, 1.0, 24.4); mg.rotation.z = -Math.PI / 2.6; scene.add(mg);
      desk(cx - 1.6, 24.0, 2.4); desk(cx + 0.4, 24.0, 2.0); screen(cx - 1.9, 1.15, 23.8, 0xf9a8d4); screen(cx - 1.2, 1.15, 23.8, 0xfbcfe8); plant(cx + 3.2, 22.8, 0.7); }
    // SALES: leaderboard, trophy, phones, gong (energetic orange)
    { const cx = -3; box(6.8, 2.2, 0.1, dark, cx, 1.8, 22.4);
      textPlane(["SALES BOARD", "Inquiries · Closing", "Follow-ups"], { font: "800 90px Poppins, Arial", font2: "600 46px Inter, Arial", color: "#fdba74", bg: "#1c0e05", lh: 90 }, 4.2, 1.5, cx, 1.95, 22.46);
      cyl(0.18, 0.28, 0.5, mat(0xc9a227, { m: 0.7, r: 0.3 }), cx + 2.9, 0.25, 23.2); sph(0.36, mat(0xfacc15, { m: 0.6, r: 0.25, e: 0xf59e0b, ei: 0.5 }), cx + 2.9, 0.85, 23.2);
      const gong = new T.Mesh(new T.TorusGeometry(0.55, 0.06, 10, 28), mat(0xc9a227, { m: 0.6, r: 0.3 })); gong.position.set(cx - 3.1, 1.4, 23.5); scene.add(gong); cyl(0.5, 0.5, 0.03, mat(0xfbbf24, { m: 0.5, e: 0xf59e0b, ei: 0.4 }), cx - 3.1, 1.4, 23.5, scene, 24).rotation.x = Math.PI / 2;
      [-1.4, 0.3, 2.0].forEach(dx => { desk(cx + dx, 24.2, 1.3); box(0.18, 0.12, 0.3, ink(0xfb923c, 0.5), cx + dx, 0.82, 24.0, scene, false); screen(cx + dx, 1.15, 24.4, 0xfdba74); }); }
    // FINANCE: ledger wall, coin stacks, vault (calm emerald)
    { const cx = 16; box(6.4, 2.2, 0.1, dark, cx, 1.8, 22.4);
      textPlane(["CASH FLOW", "income · expenses · profit"], { font: "800 100px Poppins, Arial", font2: "600 52px Inter, Arial", color: "#6ee7b7", bg: "#06150f", lh: 100 }, 3.0, 1.2, cx - 1.7, 2.1, 22.46);
      [0.4, 0.7, 0.6, 1.0, 0.9, 1.3].forEach((h, i) => box(0.3, h, 0.05, ink(["#34d399", "#6ee7b7"][i % 2], 0.8), cx + 0.5 + i * 0.45, 0.9 + h / 2 - 0.2, 22.46, scene, false));
      const vault = cyl(0.85, 0.85, 0.25, mat(0x374151, { m: 0.7, r: 0.3 }), cx + 2.6, 1.1, 22.7, scene, 28); vault.rotation.x = Math.PI / 2; cyl(0.45, 0.45, 0.28, mat(0xc9a227, { m: 0.7, r: 0.3 }), cx + 2.6, 1.1, 22.65, scene, 20).rotation.x = Math.PI / 2;
      [[cx - 2.4, 23.2, 5], [cx - 1.8, 23.5, 3], [cx - 1.2, 23.2, 7]].forEach(([x, z, n]) => { for (let k = 0; k < n; k++) cyl(0.2, 0.2, 0.07, mat(0xfacc15, { m: 0.6, r: 0.3, e: 0xf59e0b, ei: 0.25 }), x, 0.07 + k * 0.08, z, scene, 16); });
      desk(cx - 0.5, 24.2, 2.4); box(0.45, 0.14, 0.55, mat(0x111318), cx - 0.9, 0.82, 24.0); screen(cx - 0.1, 1.15, 24.4, 0x6ee7b7); plant(cx + 3.2, 28.8, 0.7); }
    // CREATIVE DESIGN: swatch wall, easels, stools (soft pastel mood)
    { const cx = 24.25; box(7.0, 2.2, 0.1, mat(0x2a2638, { r: 0.6 }), cx, 1.8, 22.4);
      ["#f9a8d4", "#fde68a", "#86efac", "#93c5fd", "#c4b5fd", "#fdba74", "#fca5a5", "#5eead4", "#f0abfc", "#bef264"].forEach((c, i) => box(0.55, 0.55, 0.05, ink(c, 0.35), cx - 2.7 + (i % 5) * 0.65, 2.3 - Math.floor(i / 5) * 0.7, 22.47, scene, false));
      textPlane(["CREATIVE DESIGN", "palette · layout · polish"], { font: "800 90px Poppins, Arial", font2: "600 50px Inter, Arial", color: "#fde68a", bg: "#1a1626", lh: 95 }, 2.6, 1.3, cx + 2.0, 2.0, 22.47);
      [[cx - 2.4, 24.6, "#f9a8d4"], [cx - 0.6, 24.2, "#93c5fd"], [cx + 1.8, 24.6, "#86efac"]].forEach(([x, z, c]) => { const e = new T.Group(); e.position.set(x, 0, z); scene.add(e); [[-0.35, 0.2], [0.35, 0.2], [0, -0.35]].forEach(([a, b]) => { const l = cyl(0.025, 0.025, 1.7, M.LEG, a * 0.7, 0.85, b * 0.7, e, 6); l.rotation.set(b * 0.12, 0, -a * 0.12); }); box(0.95, 0.75, 0.05, ink(c, 0.25), 0, 1.15, 0.1, e); });
      [[cx - 1.5, 27.4], [cx + 1.2, 27.6]].forEach(([x, z]) => cyl(0.3, 0.3, 0.45, mat(0xf9a8d4, { r: 0.8 }), x, 0.22, z, scene, 16)); }
    // VIDEO PRODUCTION: ring lights, tripod cam, monitor wall (electric violet)
    { const cx = 32.75; box(7.0, 2.2, 0.1, dark, cx, 1.8, 22.4);
      [0, 1, 2].forEach(i => { const sc = ink(["#a78bfa", "#60a5fa", "#f472b6"][i], 0.75); box(1.7, 1.2, 0.06, sc, cx - 2.0 + i * 2.0, 1.9, 22.47, scene, false); });
      textPlane("● REC", { font: "800 120px Poppins, Arial", color: "#fff", bg: "#dc2626" }, 1.0, 0.36, cx + 2.6, 2.95, 22.47);
      [[cx - 1.8, 25.0], [cx + 1.9, 25.4]].forEach(([x, z], i) => { const rl = new T.Mesh(new T.TorusGeometry(0.42, 0.045, 10, 30), ink(0xffffff, 1.3)); rl.position.set(x, 1.75, z); scene.add(rl); cyl(0.025, 0.025, 1.7, M.LEG, x, 0.85, z, scene, 6); });
      const rig = new T.Group(); rig.position.set(cx, 0, 25.9); scene.add(rig); [[-0.3, -0.2], [0.3, -0.2], [0, 0.35]].forEach(([dx, dz]) => { const l = cyl(0.025, 0.025, 1.4, M.LEG, dx * 0.6, 0.68, dz * 0.6, rig, 6); l.rotation.set(dz * 0.4, 0, -dx * 0.5); });
      box(0.5, 0.36, 0.34, mat(0x111111, { r: 0.3 }), 0, 1.45, 0, rig); cyl(0.12, 0.14, 0.32, mat(0x222222), 0, 1.45, 0.3, rig, 16).rotation.x = Math.PI / 2; sph(0.04, ink(0xff2d2d, 2), 0.2, 1.66, 0.1, rig);
      desk(cx - 2.6, 23.6, 1.3); screen(cx - 2.6, 1.15, 23.8, 0xc4b5fd, 0.8, 0.5); }
    // PODCAST: ON AIR sign, mic arms, acoustic panels, couch (warm red mood)
    { const cx = 40.5; box(6.6, 2.2, 0.1, mat(0x2a1414, { r: 0.7 }), cx, 1.8, 22.4);
      [0, 1, 2, 3, 4, 5].forEach(i => box(0.8, 1.5, 0.08, ink(["#7f1d1d", "#9a3412", "#7c2d12"][i % 3], 0.18), cx - 2.5 + i * 1.0, 1.7, 22.46, scene, false));
      textPlane("● ON AIR", { font: "800 140px Poppins, Arial", color: "#fff", bg: "#dc2626" }, 1.7, 0.45, cx, 3.0, 22.47);
      box(2.6, 0.08, 1.1, mat(0x3b2a1a, { r: 0.5 }), cx, 0.8, 24.4); [[-0.6, 0], [0.6, 0]].forEach(([dx]) => { cyl(0.012, 0.012, 0.9, M.LEG, cx + dx, 1.25, 24.2, scene, 6); sph(0.09, mat(0x111318, { m: 0.5 }), cx + dx, 1.72, 24.0, scene); });
      const couch = mat(0x7f1d1d, { r: 0.9 }); box(2.4, 0.42, 0.8, couch, cx + 0.2, 0.28, 27.6); box(2.4, 0.6, 0.22, couch, cx + 0.2, 0.7, 28.0); plant(cx + 2.8, 22.8, 0.7); }
    // entrance plaza between the sales and finance rooms: big paw sign on the south side
    pawLogo(6.75, 2.9, ZE - 0.2, 0.9, 0, mat(0x67e8f9, { e: 0x22d3ee, ei: 1.3 }));
    { const rg = new T.Mesh(new T.TorusGeometry(1.25, 0.08, 12, 44), mat(0x67e8f9, { e: 0x22d3ee, ei: 1.3 })); rg.position.set(6.75, 3.0, ZE - 0.25); scene.add(rg); }
    for (let i = 0; i < 6; i++) pawLogo(6.75 + (i % 2 ? 0.55 : -0.55), 0.04, 22.6 + i * 1.25, 0.24, 0, mat(0x67e8f9, { e: 0x22d3ee, ei: 0.8, op: 0.85 }), true);
    textPlane("WELCOME TO " + HQ, { font: "800 100px Poppins, Arial", color: "#a5f3fc" }, 4.8, 0.55, 6.75, 0.04, 21.2, -Math.PI / 2);
    [[2.4, 29.6], [11.1, 29.6], [2.4, 22.6], [11.1, 22.6]].forEach(([x, z]) => plant(x, z, 0.9));
  }
  function plant(x, z, s = 1) {
    cyl(0.3 * s, 0.24 * s, 0.5 * s, mat(0xe8e1d6), x, 0.25 * s, z);
    const l = add(new T.Mesh(new T.IcosahedronGeometry(0.55 * s, 0), mat(0x2f9e5a, { r: 0.7, e: 0x0f5f30, ei: 0.35 })), x, 0.95 * s, z); l.rotation.y = Math.random() * 3;
    const l2 = add(new T.Mesh(new T.IcosahedronGeometry(0.38 * s, 0), mat(0x3fbf6e, { r: 0.7, e: 0x137a3c, ei: 0.35 })), x + 0.2 * s, 1.3 * s, z - 0.1 * s); l2.rotation.x = 0.5;
  }
  const lamps = [];
  function ceilingLamps() {
    const LAMP = mat(0xfff4d6, { e: 0xffe7a8, ei: 0.0 });
    [[-7.4, -4.4], [-4.6, -4.4], [-1.8, -4.4], [1.8, -4.4], [4.6, -4.4], [7.4, -4.4], [-7.4, 4.4], [-4.6, 4.4], [-1.8, 4.4], [1.8, 4.4], [4.6, 4.4], [7.4, 4.4], [12, -3.2], [12, 4], [-12.6, 0]].forEach(([x, z]) => {
      const l = new T.Mesh(new T.CircleGeometry(0.75, 24), LAMP); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.025, z); scene.add(l); lamps.push(l);
    });
    lamps.mat = LAMP;
  }

  function sign(text, sub, col, w, h, x, y, z, ry = 0) {
    const tex = canvasTex((g, W, H) => {
      g.fillStyle = "#0f1117"; g.fillRect(0, 0, W, H); g.fillStyle = col; g.fillRect(0, H - 22, W, 22); g.fillRect(0, 0, 22, H);
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffffff";
      let fs = 118; g.font = "800 " + fs + "px Poppins, Arial";
      while (g.measureText(text).width > W - 90 && fs > 40) { fs -= 4; g.font = "800 " + fs + "px Poppins, Arial"; }
      g.fillText(text, W / 2 + 10, sub ? H * 0.38 : H / 2);
      if (sub) { g.font = "600 52px Inter, Arial"; g.fillStyle = col; g.fillText(sub, W / 2 + 10, H * 0.74); }
    }, 1024, 256);
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex })); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m;
  }
  function buildDept(k, d, M) {
    const [xa, xb] = d.x, s = d.s, w = xb - xa, cx = d.cx, zIn = s * 2.2, zBack = s * 7.4, zc = s * 4.8, depth = 5.2;
    const C = mat(d.color), soft = new T.MeshStandardMaterial({ color: new T.Color(d.color).multiplyScalar(0.3), roughness: 0.5, metalness: 0.1 });
    // floor: tinted suite + coloured mat at the door + department name on the floor
    box(w - 0.12, 0.02, depth, soft, cx, 0.013, zc, scene, false);
    box(1.5, 0.022, 1.6, mat(new T.Color(d.color).multiplyScalar(0.7).getHex(), { r: 0.6, e: d.color, ei: 0.35 }), cx, 0.022, s * 3.0, scene, false);
    textPlane(d.name, { font: "800 " + (d.name.length > 16 ? 92 : 112) + "px Poppins, Arial", color: d.color }, 4.6, 0.62, cx, 0.035, s * 4.05, -Math.PI / 2);
    // corridor wall with a double door + glass side walls (shared walls built once)
    partition("x", xa, xb, zIn, cx, M, d.color);
    partition("z", Math.min(zIn, zBack), Math.max(zIn, zBack), xa, null, M);
    if (xb >= 9.2) partition("z", Math.min(zIn, zBack), Math.max(zIn, zBack), xb, null, M);
    // big department sign over the door (faces the camera side)
    box(4.3, 0.95, 0.12, mat(0x0f1117, { r: 0.4 }), cx, 2.95, zIn, scene, false);
    sign(d.name, d.bots.map(id => (BOT[id] || { name: id }).name).join(" · "), d.color, 4.1, 0.82, cx, 2.95, zIn + 0.075);
    box(0.06, 0.5, 0.06, M.TRIM, cx - 1.8, 2.6, zIn, scene, false); box(0.06, 0.5, 0.06, M.TRIM, cx + 1.8, 2.6, zIn, scene, false);
    // wall screen on the tall back wall (back-row suites)
    if (s < 0 && d.board) {
      box(2.05, 1.35, 0.08, mat(0x111318, { r: 0.3 }), cx, 2.1, -7.33);
      textPlane(d.board, { font: "800 110px Poppins, Arial", font2: "600 52px Inter, Arial", color: "#ffffff", bg: "#101422", lh: 100 }, 1.9, 1.2, cx, 2.1, -7.28);
      box(1.9, 0.05, 0.1, C, cx, 1.42, -7.28, scene, false);
    }
    const xL = xa + 1.45, xR = xb - 1.45, zf = s * 3.45;
    if (k === "strategy") {
      cyl(0.72, 0.72, 0.06, mat(0xffffff, { r: 0.3 }), xL, 0.76, zf, scene, 32); cyl(0.08, 0.25, 0.74, M.LEG, xL, 0.37, zf);
      [[-0.95, 0], [0.95, 0], [0, s * 0.95]].forEach(([a, c]) => chair(xL + a, zf + c, 0x0E8A7A));
      [[0xffd166, -0.2], [0x06d6a0, 0.25]].forEach(([c, o]) => box(0.22, 0.01, 0.16, mat(c), xL + o, 0.8, zf, scene, false));
      const wb = new T.Group(); wb.position.set(xR, 0, zf); wb.rotation.y = Math.PI / 4; scene.add(wb);
      box(0.05, 1.6, 0.05, M.LEG, -0.75, 0.8, 0, wb); box(0.05, 1.6, 0.05, M.LEG, 0.75, 0.8, 0, wb);
      box(1.7, 1.05, 0.05, mat(0xffffff, { r: 0.3 }), 0, 1.4, 0, wb);
      ["#FFD166", "#06D6A0", "#EF476F", "#118AB2", "#FFD166", "#06D6A0"].forEach((c, i) => box(0.26, 0.22, 0.01, mat(c), -0.55 + (i % 3) * 0.55, 1.6 - Math.floor(i / 3) * 0.38, 0.03, wb, false));
    } else if (k === "creative") {
      const rig = new T.Group(); rig.position.set(xL, 0, zf); scene.add(rig);
      [[-0.3, -0.2], [0.3, -0.2], [0, 0.35]].forEach(([dx, dz]) => { const l = cyl(0.025, 0.025, 1.4, M.LEG, dx * 0.6, 0.68, dz * 0.6, rig, 6); l.rotation.set(dz * 0.4, 0, -dx * 0.5); });
      box(0.46, 0.34, 0.32, mat(0x111111, { r: 0.3 }), 0, 1.45, 0, rig); const ln = cyl(0.11, 0.13, 0.3, mat(0x222222), 0.3, 1.45, 0, rig, 16); ln.rotation.z = Math.PI / 2;
      const rl = new T.Mesh(new T.TorusGeometry(0.42, 0.04, 10, 32), mat(0xffffff, { e: 0xf3e8ff, ei: 1.4 })); rl.position.set(xL - 0.9, 1.6, zf); rl.rotation.y = Math.PI / 2; scene.add(rl); cyl(0.025, 0.025, 1.55, M.LEG, xL - 0.9, 0.78, zf);
      [[xR - 0.4, zf, 0x7C3AED], [xR + 0.45, zf + s * 0.5, 0xF472B6]].forEach(([x, z, c]) => sph(0.5, mat(c, { r: 0.9 }), x, 0.3, z, scene, 1.1, 0.6, 1.1));
      sign("NOW EDITING", "cut · captions · sound", "#A78BFA", 1.5, 0.38, xR, 1.25, zf - s * 0.9, 0);
      box(0.05, 1.05, 0.05, M.LEG, xR, 0.52, zf - s * 0.9);
    } else if (k === "social") {
      const SOFA = mat(0xDB2777, { r: 0.85 });
      box(2.2, 0.42, 0.8, SOFA, xL, 0.28, zf + s * 0.55); box(2.2, 0.55, 0.2, SOFA, xL, 0.68, zf + s * 0.9);
      box(1.0, 0.06, 0.55, M.GOLD, xL, 0.42, zf - s * 0.35); box(0.06, 0.38, 0.06, M.LEG, xL, 0.2, zf - s * 0.35);
      const st = new T.Group(); st.position.set(xR, 0, zf); st.rotation.y = Math.PI / 4; scene.add(st);
      box(0.08, 1.2, 0.08, M.LEG, 0, 0.6, 0, st); box(0.7, 0.04, 0.4, M.LEG, 0, 0.02, 0, st);
      box(1.5, 0.9, 0.06, mat(0x111318, { r: 0.3 }), 0, 1.55, 0, st);
      const tv = canvasTex((g, W, H) => {
        g.fillStyle = "#1a0b16"; g.fillRect(0, 0, W, H); g.textAlign = "center"; g.fillStyle = "#F9A8D4"; g.font = "800 64px Poppins, Arial"; g.fillText("POST QUEUE", W / 2, 70);
        ["FB  12:00  done", "IG  18:00  next", "TikTok  20:00  next"].forEach((t, i) => { g.fillStyle = "#ffffff"; g.font = "600 44px Inter, Arial"; g.fillText(t, W / 2, 140 + i * 56); });
      }, 512, 320);
      const tvm = new T.Mesh(new T.PlaneGeometry(1.42, 0.84), new T.MeshBasicMaterial({ map: tv })); tvm.position.set(0, 1.55, 0.035); st.add(tvm);
    } else if (k === "data") {
      const ch = new T.Group(); ch.position.set(xL, 0, zf); ch.rotation.y = Math.PI / 4; scene.add(ch);
      box(1.9, 0.08, 0.5, mat(0x1e293b), 0, 0.04, 0, ch);
      [0.5, 0.9, 0.7, 1.3, 1.1, 1.6].forEach((h, i) => box(0.22, h, 0.22, mat(i % 2 ? 0x60A5FA : 0x22C55E, { e: i % 2 ? 0x1d4ed8 : 0x15803d, ei: 0.35 }), -0.75 + i * 0.3, h / 2 + 0.08, 0, ch));
      box(0.9, 1.0, 0.8, mat(0x1f2937, { m: 0.6, r: 0.35 }), xR + 0.3, 0.5, zf);
      const dial = cyl(0.14, 0.14, 0.06, M.GOLD, xR + 0.3, 0.6, zf - s * 0.42, scene, 20); dial.rotation.x = Math.PI / 2;
      const mg = new T.Group(); mg.position.set(xR - 0.7, 0, zf - s * 0.2); scene.add(mg);
      box(0.05, 1.1, 0.05, M.LEG, 0, 0.55, 0, mg);
      const lens = new T.Mesh(new T.TorusGeometry(0.28, 0.05, 10, 28), M.GOLD); lens.position.set(0, 1.35, 0); lens.rotation.y = Math.PI / 4; mg.add(lens);
      const gl = new T.Mesh(new T.CircleGeometry(0.26, 24), mat(0xbfe3ff, { op: 0.5, r: 0.1 })); gl.position.set(0, 1.35, 0); gl.rotation.y = Math.PI / 4; mg.add(gl);
    }
    plant(xb - 0.45, s * 7.0, 0.75); plant(xa + 0.45, s * 2.7, 0.6);
  }
  function buildDesk(b, M) {
    const r = ROOM[b.id], s = r.s, dx = r.slot + 0.75, dz = s * 5.9;
    box(0.95, 0.07, 2.0, mat(0xf7f5f1, { r: 0.35 }), dx, 0.78, dz);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, c]) => box(0.05, 0.76, 0.05, M.LEG, dx + a * 0.42, 0.38, dz + c * 0.92));
    box(0.05, 0.6, 0.95, mat(0x111318, { r: 0.3 }), dx + 0.2, 1.18, dz);
    const scr = new T.Mesh(new T.PlaneGeometry(0.88, 0.52), new T.MeshBasicMaterial({ color: new T.Color(b.glow) }));
    scr.position.set(dx + 0.17, 1.18, dz); scr.rotation.y = -Math.PI / 2; scene.add(scr);
    box(0.92, 0.04, 0.06, mat(b.color), dx + 0.2, 1.5, dz, scene, false);
    box(0.08, 0.22, 0.08, M.LEG, dx + 0.2, 0.92, dz);
    box(0.18, 0.03, 0.5, mat(0x30333d), dx - 0.15, 0.83, dz);
    cyl(0.07, 0.06, 0.12, mat(b.color), dx - 0.2, 0.87, dz + s * 0.75, scene, 12);
    const orb = new T.Mesh(new T.SphereGeometry(0.1, 16, 12), new T.MeshBasicMaterial({ color: 0x3a3f4b })); orb.position.set(dx - 0.25, 0.92, dz - s * 0.75); scene.add(orb);
    screens[b.id] = { scr, orb };
    // name plate on the desk front, facing the camera side
    const np = canvasTex((g, W, H) => { g.fillStyle = b.color; g.fillRect(0, 0, W, H); g.fillStyle = "#fff"; g.font = "800 92px Poppins, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(b.name.toUpperCase(), W / 2, H / 2); }, 512, 128);
    const npm = new T.Mesh(new T.PlaneGeometry(0.62, 0.16), new T.MeshBasicMaterial({ map: np })); npm.position.set(dx + 0.48, 0.66, dz); npm.rotation.y = Math.PI / 2; scene.add(npm);
    const [sx, sz] = seat(b.id); cyl(0.3, 0.3, 0.08, M.CHAIR, sx - 0.1, 0.5, sz); cyl(0.04, 0.04, 0.45, M.LEG, sx - 0.1, 0.25, sz, scene, 8); box(0.08, 0.6, 0.55, M.CHAIR, sx - 0.42, 0.84, sz);
    // role board on a stand behind the chair
    const [emo, label] = PROP[b.id] || [b.emoji || "⭐", (b.role.length > 20 ? b.role.slice(0, 19) + "…" : b.role).toUpperCase()];
    const bx = r.slot - 1.15, bz = s * 6.85;
    box(0.06, 1.2, 0.06, M.LEG, bx, 0.6, bz, scene); box(0.9, 0.06, 0.35, M.LEG, bx, 0.03, bz, scene);
    const board = canvasTex((g, W, H) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H); g.fillStyle = b.color; g.fillRect(0, 0, W, 18); g.font = "150px serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(emo, W / 2, 150); g.font = "800 46px Poppins, Arial"; g.fillStyle = "#14171F"; g.fillText(label, W / 2, 290); }, 512, 360);
    const bm = new T.Mesh(new T.PlaneGeometry(1.1, 0.78), new T.MeshBasicMaterial({ map: board })); bm.position.set(bx, 1.55, bz); bm.rotation.y = Math.PI / 4; scene.add(bm);
  }

  /* ---------- pets: every bot is a cute cat or dog ---------- */
  // k: cat|dog · fur: body color · acc: ears/tail tip · ear: point|fold|floppy|long · muz: muzzle color · hw/top/fz: head half-width, crown height, face depth
  const PET = {
    zhenj: { k: "cat", breed: "Orange tabby", fur: 0xf2a65a, acc: 0xc9742b, ear: "point", muz: 0xfff0dc, hw: 0.31, top: 0.26, fz: 0.28, stripes: 1, tail: 0xc9742b },
    dell:  { k: "cat", breed: "Black cat", fur: 0x4a4a57, acc: 0x2b2b33, ear: "point", muz: 0x6a6a78, hw: 0.29, top: 0.34, fz: 0.27, tail: 0x2b2b33 },
    bojo:  { k: "dog", breed: "Beagle", fur: 0xf7efe4, acc: 0x8b5a2b, ear: "floppy", muz: 0xfff7ec, hw: 0.4, top: 0.25, fz: 0.3, patch: 0x8b5a2b, tail: 0x8b5a2b },
    mina:  { k: "cat", breed: "Siamese", fur: 0xf3e6d4, acc: 0x5b4636, ear: "point", muz: 0x5b4636, hw: 0.3, top: 0.3, fz: 0.29, tail: 0x5b4636 },
    chibu: { k: "dog", breed: "Husky", fur: 0xe4e9ef, acc: 0x5d6573, ear: "point", muz: 0xffffff, hw: 0.3, top: 0.3, fz: 0.28, tail: 0x5d6573, big: 1 },
    bboy:  { k: "dog", breed: "Dalmatian", fur: 0xf8f8f5, acc: 0x1b1d23, ear: "floppy", muz: 0xffffff, hw: 0.27, top: 0.2, fz: 0.24, spots: 1, tail: 0x1b1d23 },
    kevin: { k: "dog", breed: "Pug", fur: 0xe0c298, acc: 0x3a2a1e, ear: "floppy", muz: 0x3a2a1e, hw: 0.3, top: 0.27, fz: 0.26, small: 1, tail: 0x3a2a1e, flat: 1 },
    kath:  { k: "cat", breed: "Scottish Fold", fur: 0xcfc5de, acc: 0xa99bc2, ear: "fold", muz: 0xf1ecf7, hw: 0.31, top: 0.25, fz: 0.26, tail: 0xa99bc2 },
    meka:  { k: "dog", breed: "Bloodhound", fur: 0xdcae72, acc: 0x6b4423, ear: "long", muz: 0xf0d7ae, hw: 0.3, top: 0.26, fz: 0.27, tail: 0x6b4423 },
    hazel: { k: "cat", breed: "Calico", fur: 0xfbf5ee, acc: 0xffa94d, ear: "point", muz: 0xffffff, hw: 0.31, top: 0.28, fz: 0.29, calico: 1, tail: 0x3a3a3a },
    timo:  { k: "dog", breed: "Golden retriever", fur: 0xe8b86d, acc: 0xc58f3f, ear: "floppy", muz: 0xf6dba8, hw: 0.32, top: 0.27, fz: 0.29, tail: 0xc58f3f, fluffy: 1 },
    ria:   { k: "cat", breed: "Ragdoll", fur: 0xfaf6f0, acc: 0xe8d9c6, ear: "point", muz: 0xffffff, hw: 0.3, top: 0.3, fz: 0.28, ruff: 1, tail: 0xe8d9c6 },
  };
  function addPet(b, P, head, g, WHITE) {
    const ACC = mat(P.acc, { r: 0.8 }), PINK = mat(0xff9db5, { r: 0.6 }), NOSE = mat(0x2a1a1a, { r: 0.3 }), MUZ = mat(P.muz, { r: 0.8 }), WSK = mat(0xeeeeee, { r: 0.5 });
    const { hw, top, fz } = P, cat = P.k === "cat";
    // ears
    [-1, 1].forEach(s => {
      if (P.ear === "point" || P.ear === "fold") {
        const fold = P.ear === "fold", sz = cat ? [0.12, 0.24] : [0.13, 0.26];
        const e = new T.Mesh(new T.ConeGeometry(sz[0], fold ? 0.13 : sz[1], 4), ACC); e.position.set(s * hw * 0.68, top + (fold ? 0.01 : 0.08), fold ? 0.05 : 0); e.rotation.set(fold ? 1.0 : 0, 0.785, fold ? s * -0.5 : -s * 0.28); e.castShadow = true; head.add(e);
        if (!fold) { const i = new T.Mesh(new T.ConeGeometry(0.07, 0.15, 4), cat ? PINK : MUZ); i.position.set(s * hw * 0.68, top + 0.06, 0.045); i.rotation.copy(e.rotation); head.add(i); }
      } else {
        const L = P.ear === "long" ? 2.1 : P.small ? 0.9 : 1.5, e = sph(0.11, ACC, s * (hw + 0.02), -0.02 - (L - 1.5) * 0.045, -0.03, head, 0.42, L, 0.85); e.rotation.z = s * 0.16;
      }
    });
    // muzzle + nose (+ whiskers for cats, tongue for dogs)
    sph(cat ? 0.07 : 0.1, MUZ, 0, -0.19, fz - 0.02, head, cat ? 1.2 : 1.35, 0.8, P.flat ? 0.6 : 0.9);
    sph(cat ? 0.028 : 0.042, cat ? PINK : NOSE, 0, cat ? -0.165 : -0.15, fz + (P.flat ? 0.03 : 0.07), head, 1.3, 0.9, 0.9);
    if (cat) { [-1, 1].forEach(s => [-1, 0, 1].forEach(k => { const w = cyl(0.004, 0.004, 0.24, WSK, s * 0.2, -0.19 + k * 0.035, fz + 0.02, head, 4); w.rotation.z = Math.PI / 2 + s * k * 0.16; })); }
    else if (!P.flat) { const t = box(0.05, 0.012, 0.075, PINK, 0, -0.245, fz + 0.045, head, false); t.rotation.x = 0.35; }
    // markings
    const spot = (par, d, r, m) => { const v = new T.Vector3(...d).normalize(); return sph(r, m, v.x * 0.3, v.y * 0.3, v.z * 0.3, par, 1, 1, 0.6); };
    if (P.stripes) [-0.07, 0, 0.07].forEach(x => box(0.028, x ? 0.08 : 0.1, 0.03, ACC, x, top - 0.04, fz - 0.03, head, false));
    if (P.patch) sph(0.12, ACC, 0.14, 0.05, 0.2, head, 1, 1.2, 0.5);
    if (P.spots) { const K = mat(0x1b1d23, { r: 0.8 }); [[0.5, 0.7, 0.2], [-0.6, 0.6, 0.3], [0.8, 0.1, -0.2], [-0.8, 0.2, 0.1]].forEach(d => spot(head, d, 0.05, K)); [[0.6, 0.4, 0.6], [-0.7, 0.2, 0.55], [0.5, -0.5, 0.7], [-0.3, 0.8, 0.5], [0.9, 0, 0]].forEach(d => spot(g, [d[0], d[1] + 0.9, d[2]], 0.06, K)); }
    if (P.calico) { const O = mat(0xffa94d, { r: 0.8 }), K = mat(0x3a3a3a, { r: 0.8 }); sph(0.13, O, -0.15, 0.1, 0.2, head, 1, 1, 0.5); sph(0.1, K, 0.17, 0.12, 0.17, head, 1, 1, 0.5); spot(g, [0.7, 1.4, 0.6], 0.09, O); spot(g, [-0.7, 1.2, 0.6], 0.08, K); }
    if (P.ruff) sph(0.2, WHITE, 0, 0.97, 0.02, g, 1.25, 0.45, 1.1);
    if (P.fluffy) sph(0.16, WHITE, 0, 0.95, 0.06, g, 1.3, 0.55, 1.1);
    // tail: cat = S-curve, dog = thick wagging tail
    const tail = new T.Group(); tail.position.set(0, 0.36, -0.28); g.add(tail);
    const TC = mat(P.fur, { r: 0.8 }), TT = mat(P.tail, { r: 0.8 }), bends = cat ? [-1.15, 0.55, 0.55, 0.5, 0.35] : [-0.85, 0.4, 0.4, 0.4];
    let par = tail; bends.forEach((rx, i) => { const seg = new T.Group(); seg.position.y = i ? 0.085 : 0; seg.rotation.x = rx; par.add(seg); const r = (cat ? 0.04 : 0.06) - i * (cat ? 0.003 : 0.006); cyl(r, r + 0.004, 0.1, i >= bends.length - 2 ? TT : TC, 0, 0.05, 0, seg, 8); par = seg; });
    sph(cat ? 0.04 : 0.05, TT, 0, 0.1, 0, par);
    return tail;
  }

  /* ---------- robots that look like the avatars ---------- */
  function circleTex(b, img) {
    return canvasTex((g) => {
      g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fillStyle = b.color; g.fill();
      g.save(); g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.clip(); if (img) g.drawImage(img, 8, 8, 112, 112); g.restore();
    }, 128, 128);
  }
  function makeRobot(b) {
    const root = new T.Group(); root.userData.id = b.id; scene.add(root);
    const g = new T.Group(); root.add(g); g.scale.setScalar(ROBOT_SCALE);
    const P = PET[b.skin] || {};
    const WHITE = P.fur != null ? mat(P.fur, { r: 0.75, m: 0.02 }) : mat(0xf4f5f8, { r: 0.22, m: 0.05 }), BLACK = mat(0x1b1d23, { r: 0.45 }), GLOW = mat(b.glow, { e: b.glow, ei: 1.4 }), COL = mat(b.color, { r: 0.4 });
    const SCREEN = mat(0x0c0d12, { r: 0.15, m: 0.3 }), GOLD = mat(0xc9a227, { m: 0.7, r: 0.3 });
    // legs, feet, torso, arms
    [-0.13, 0.13].forEach(x => { cyl(0.085, 0.085, 0.3, BLACK, x, 0.17, 0, g, 12); box(0.17, 0.08, 0.26, WHITE, x, 0.04, 0.03, g); });
    sph(0.34, WHITE, 0, 0.62, 0, g, 1, 1.08, 0.86);
    cyl(0.3, 0.32, 0.08, COL, 0, 0.47, 0, g, 22);
    sph(0.05, GLOW, 0, 0.72, 0.29, g);
    const armL = new T.Group(), armR = new T.Group(); g.add(armL, armR); armL.position.set(-0.36, 0.78, 0); armR.position.set(0.36, 0.78, 0);
    [armL, armR].forEach((arm, i) => { cyl(0.06, 0.055, 0.36, BLACK, 0, -0.18, 0, arm, 10); sph(0.085, WHITE, 0, -0.38, 0.02, arm); arm.rotation.z = i ? -0.18 : 0.18; });
    cyl(0.08, 0.08, 0.1, BLACK, 0, 0.99, 0, g, 10);
    const head = new T.Group(); g.add(head); head.position.y = 1.27;
    const eye = (x, y, r = 0.065, sx = 1, sy = 1) => { const e = new T.Mesh(new T.CircleGeometry(r, 20), GLOW); e.position.set(x, y, 0.022); e.scale.set(sx, sy, 1); return e; };
    const face = (w, h, z, rad = 0) => { const f = new T.Group(); const p = new T.Mesh(new T.BoxGeometry(w, h, 0.03), SCREEN); f.add(p); f.position.z = z; head.add(f); return f; };
    let f;
    switch (b.skin) {
      case "zhenj": {
        box(0.62, 0.52, 0.54, WHITE, 0, 0, 0, head); f = face(0.5, 0.34, 0.28); f.add(eye(-0.12, 0, 0.07), eye(0.12, 0, 0.07));
        [-0.12, 0.12].forEach(x => { const r = new T.Mesh(new T.TorusGeometry(0.095, 0.014, 8, 24), BLACK); r.position.set(x, 0, 0.03); f.add(r); });
        cyl(0.012, 0.012, 0.22, BLACK, 0.12, 0.36, 0, head, 6); sph(0.045, GLOW, 0.12, 0.48, 0, head);
        cyl(0.012, 0.012, 0.18, BLACK, -0.14, 0.34, 0, head, 6);
        const tab = box(0.3, 0.22, 0.03, BLACK, 0, -0.42, 0.06, armR); const cal = new T.Mesh(new T.PlaneGeometry(0.26, 0.18), new T.MeshBasicMaterial({ map: canvasTex((c, W, H) => { c.fillStyle = "#fff"; c.fillRect(0, 0, W, H); const cols = ["#0E8A7A", "#F59E0B", "#DB2777", "#2563EB"]; for (let i = 0; i < 20; i++) { c.fillStyle = cols[i % 4]; c.fillRect(10 + (i % 5) * 48, 30 + Math.floor(i / 5) * 52, 40, 42); } }, 256, 256) }));
        cal.position.z = 0.02; tab.add(cal); armR.rotation.x = -0.9; break;
      }
      case "dell": {
        sph(0.32, WHITE, 0, 0, 0, head, 0.9, 1.12, 0.9); f = face(0.4, 0.28, 0.27);
        const e1 = eye(-0.1, 0, 0.065), e2 = eye(0.1, 0, 0.065); e1.rotation.z = -0.35; e2.rotation.z = 0.35; e1.scale.y = 0.65; e2.scale.y = 0.65; f.add(e1, e2);
        sph(0.11, mat(0xfff3c4, { e: 0xffd166, ei: 1.6 }), 0, 0.56, 0, head); cyl(0.05, 0.06, 0.08, mat(0x777777, { m: 0.6 }), 0, 0.44, 0, head, 10);
        const clap = box(0.16, 0.12, 0.02, BLACK, 0.12, 0.7, 0.3, g); box(0.16, 0.03, 0.022, WHITE, 0.12, 0.77, 0.3, g); break;
      }
      case "bojo": {
        sph(0.33, WHITE, 0, 0, 0, head, 1.22, 0.9, 0.95); f = face(0.56, 0.2, 0.3); f.add(eye(-0.13, 0, 0.06, 1.3, 0.6), eye(0.13, 0, 0.06, 1.3, 0.6));
        const band = new T.Mesh(new T.TorusGeometry(0.43, 0.035, 8, 24, Math.PI), BLACK); band.position.y = 0.02; head.add(band);
        [-0.42, 0.42].forEach(x => { const cup = cyl(0.12, 0.12, 0.1, BLACK, x, -0.02, 0, head, 18); cup.rotation.z = Math.PI / 2; });
        const pen = cyl(0.018, 0.018, 0.3, GOLD, 0, -0.42, 0.08, armR, 8); pen.rotation.x = 1.2; armR.rotation.x = -0.6; break;
      }
      case "mina": {
        sph(0.33, WHITE, 0, 0, 0, head); f = face(0.4, 0.3, 0.29); f.add(eye(-0.1, 0.01, 0.07), eye(0.1, 0.01, 0.07));
        const ring = new T.Mesh(new T.TorusGeometry(0.56, 0.045, 10, 40), mat(0xffe3f0, { e: 0xff8ac4, ei: 1.3 })); ring.position.set(0, 0.02, -0.28); head.add(ring);
        const ph = box(0.11, 0.2, 0.025, BLACK, 0, -0.44, 0.06, armR); armR.rotation.x = -1.6; armR.rotation.z = -0.5;
        const scrn = new T.Mesh(new T.PlaneGeometry(0.09, 0.17), mat(b.glow, { e: b.glow, ei: 1.2 })); scrn.position.z = 0.014; ph.add(scrn); break;
      }
      case "chibu": {
        box(0.6, 0.56, 0.56, WHITE, 0, 0, 0, head); sph(0.29, WHITE, 0, 0.2, 0, head, 1.02, 0.5, 0.96);
        const vis = box(0.56, 0.18, 0.05, mat(0x0b1d4d, { r: 0.2, m: 0.4 }), 0, 0.02, 0.28, head); vis.add(eye(-0.12, 0, 0.055, 1.4, 0.7)); vis.add(eye(0.12, 0, 0.055, 1.4, 0.7)); vis.children.forEach(e => e.position.z = 0.03);
        [-0.32, 0.32].forEach(x => { const p = cyl(0.1, 0.1, 0.08, BLACK, x, 0, 0, head, 16); p.rotation.z = Math.PI / 2; });
        const holo = new T.Group(); holo.position.set(0.62, 0.15, 0.1); head.add(holo); const HM = mat(0x93c5fd, { e: 0x60a5fa, ei: 1.4, op: 0.75 });
        [0.08, 0.16, 0.26].forEach((h, i) => box(0.05, h, 0.02, HM, -0.08 + i * 0.08, h / 2 - 0.12, 0, holo, false)); A_holo[b.id] = holo; break;
      }
      case "bboy": {
        sph(0.27, WHITE, 0, -0.04, 0, head); f = face(0.32, 0.22, 0.24); f.add(eye(-0.08, 0, 0.055), eye(0.08, 0, 0.055));
        cyl(0.015, 0.015, 0.2, BLACK, 0, 0.32, 0, head, 6); const dish = new T.Mesh(new T.SphereGeometry(0.14, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), mat(0xf4f5f8, { r: 0.3 })); dish.rotation.x = Math.PI; dish.position.y = 0.48; head.add(dish); A_dish[b.id] = dish;
        [-0.07, 0.07].forEach(x => { const bn = cyl(0.05, 0.05, 0.14, BLACK, x, 0.66, 0.3, g, 12); bn.rotation.x = Math.PI / 2; }); break;
      }
      case "kevin": {
        box(0.6, 0.54, 0.5, WHITE, 0, 0, 0, head); f = face(0.48, 0.3, 0.26); f.add(eye(-0.12, 0, 0.065), eye(0.12, 0, 0.065));
        const vest = sph(0.345, mat(0x15151a, { r: 0.5 }), 0, 0.62, 0.01, g, 1.01, 0.9, 0.87); vest.scale.z = 0.88;
        sph(0.3, WHITE, 0, 0.7, 0.05, g, 0.45, 0.85, 0.85);
        [-0.06, 0.06].forEach(x => { const t = new T.Mesh(new T.ConeGeometry(0.05, 0.1, 4), BLACK); t.rotation.z = x > 0 ? Math.PI / 2 : -Math.PI / 2; t.position.set(x, 0.93, 0.25); g.add(t); });
        const calc = box(0.15, 0.2, 0.04, mat(0xf4f5f8), 0, -0.44, 0.08, armR); armR.rotation.x = -0.9; box(0.11, 0.05, 0.01, SCREEN, 0, 0.05, 0.022, calc);
        [0, 0.03, 0.06].forEach(y => cyl(0.06, 0.06, 0.025, GOLD, -0.5, 0.05 + y, 0.2, g, 16)); break;
      }
      case "ria": {
        sph(0.32, WHITE, 0, 0, 0, head, 1.0, 0.95, 0.95); f = face(0.42, 0.28, 0.28); f.add(eye(-0.1, 0.01, 0.065), eye(0.1, 0.01, 0.065));
        sph(0.12, WHITE, 0, 0.32, -0.12, head); [-0.09, 0.09].forEach(x => { const bw = new T.Mesh(new T.ConeGeometry(0.06, 0.12, 4), GOLD); bw.rotation.z = x > 0 ? -Math.PI / 2 : Math.PI / 2; bw.position.set(x, 0.42, -0.1); head.add(bw); });
        const hb = new T.Mesh(new T.TorusGeometry(0.34, 0.025, 8, 24, Math.PI), BLACK); head.add(hb); const ear = cyl(0.07, 0.07, 0.06, BLACK, 0.33, 0, 0, head, 12); ear.rotation.z = Math.PI / 2;
        const mic = cyl(0.01, 0.01, 0.26, BLACK, 0.27, -0.12, 0.14, head, 6); mic.rotation.x = 1.1; sph(0.03, GOLD, 0.27, -0.17, 0.27, head);
        const clip = box(0.22, 0.3, 0.03, mat(0x8b5e34, { r: 0.6 }), 0, -0.44, 0.08, armR); box(0.18, 0.22, 0.005, mat(0xffffff), 0, -0.02, 0.018, clip); armR.rotation.x = -0.9; break;
      }
      case "meka": {
        box(0.6, 0.52, 0.52, WHITE, 0, 0, 0, head); f = face(0.48, 0.3, 0.27); f.add(eye(-0.12, 0, 0.06), eye(0.12, 0, 0.075));
        const mono = new T.Mesh(new T.TorusGeometry(0.1, 0.018, 8, 24), GOLD); mono.position.set(0.12, 0, 0.3); head.add(mono); cyl(0.008, 0.008, 0.3, GOLD, 0.2, -0.15, 0.3, head, 6);
        const hat = cyl(0.36, 0.36, 0.04, mat(0x2a1d14), 0, 0.29, 0, head, 24); cyl(0.24, 0.27, 0.2, mat(0x3b2a1e), 0, 0.4, 0, head, 24); cyl(0.245, 0.245, 0.05, COL, 0, 0.34, 0, head, 24);
        const lens = cyl(0.11, 0.11, 0.025, mat(0xbfe3ff, { op: 0.6, r: 0.1 }), 0, -0.48, 0.08, armR, 20); lens.rotation.x = Math.PI / 2; cyl(0.025, 0.025, 0.18, BLACK, 0, -0.34, 0.06, armR, 8); armR.rotation.x = -1.1; break;
      }
      case "hazel": {
        sph(0.33, WHITE, 0, 0, 0, head, 1.0, 1.0, 0.95); f = face(0.44, 0.28, 0.29); f.add(eye(-0.11, 0.01, 0.065), eye(0.11, 0.01, 0.065));
        const bun = sph(0.15, COL, 0, 0.3, -0.16, head); const pin = cyl(0.012, 0.012, 0.34, GOLD, 0, 0.32, -0.16, head, 6); pin.rotation.z = 1.2;
        [-0.13, 0.13].forEach(x => { const gl = new T.Mesh(new T.TorusGeometry(0.075, 0.012, 8, 20), GOLD); gl.position.set(x, 0.01, 0.31); head.add(gl); });
        const board = box(0.3, 0.22, 0.02, mat(0xffffff), 0, -0.46, 0.1, armR); armR.rotation.x = -1.0;
        [[-0.08, 0.04], [0, 0.07], [0.08, 0.1]].forEach(([x, h]) => box(0.045, h, 0.006, GLOW, x, -0.07 + h / 2, 0.014, board)); break;
      }
      case "timo": {
        sph(0.32, WHITE, 0, 0, 0, head, 1.05, 1.0, 0.95); f = face(0.46, 0.28, 0.29); f.add(eye(-0.11, 0.01, 0.065), eye(0.11, 0.01, 0.065));
        const SKIN = mat(0xf6d3b5, { r: 0.7 }), GREY = mat(0x8a8f99, { r: 0.4, m: 0.3 });
        [-0.12, 0.12].forEach(x => { const gl = new T.Mesh(new T.TorusGeometry(0.085, 0.016, 8, 20), GREY); gl.position.set(x, 0.01, 0.31); head.add(gl); });
        const suit = sph(0.345, mat(0x15151a, { r: 0.5 }), 0, 0.62, 0.01, g, 1.02, 0.92, 0.88); sph(0.3, mat(0xf3ead7), 0, 0.72, 0.05, g, 0.42, 0.8, 0.85);
        const chain = new T.Mesh(new T.TorusGeometry(0.12, 0.012, 8, 24, Math.PI), GOLD); chain.rotation.z = Math.PI; chain.position.set(0, 0.96, 0.24); g.add(chain);
        const coin = cyl(0.11, 0.11, 0.025, GOLD, 0, -0.46, 0.1, armR, 24); coin.rotation.x = Math.PI / 2; armR.rotation.x = -1.0;
        const wal = box(0.2, 0.13, 0.05, mat(0x166534, { r: 0.5 }), 0, -0.44, 0.06, armL); box(0.2, 0.04, 0.052, GOLD, 0, 0.045, 0, wal); armL.rotation.x = -0.5; break;
      }
      case "kath": {
        box(0.62, 0.5, 0.5, WHITE, 0, 0, 0, head); f = face(0.5, 0.3, 0.26); f.add(eye(-0.12, 0, 0.075), eye(0.12, 0, 0.075));
        const band = new T.Mesh(new T.TorusGeometry(0.36, 0.03, 8, 24, Math.PI), BLACK); head.add(band);
        [-0.34, 0.34].forEach(x => { const c = cyl(0.09, 0.09, 0.08, BLACK, x, 0, 0, head, 14); c.rotation.z = Math.PI / 2; });
        const boom = cyl(0.012, 0.012, 0.3, BLACK, -0.28, -0.14, 0.14, head, 6); boom.rotation.x = 1.2; sph(0.035, BLACK, -0.28, -0.2, 0.3, head);
        const film = box(0.08, 0.32, 0.01, BLACK, 0, -0.45, 0.06, armL); armL.rotation.x = -0.8; break;
      }
    }
    const tail = PET[b.skin] ? addPet(b, P, head, g, WHITE) : null;
    // cute pet sprite (main look): replaces the primitive model once the image loads; the primitive model stays as the fallback
    new T.TextureLoader().load("avatars/sprites/" + b.skin + ".webp", tex => {
      tex.encoding = T.sRGBEncoding; tex.anisotropy = 4;
      const asp = tex.image.width / tex.image.height, H = 1.85;
      const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.3, color: 0xe4e8f4 }));
      sp.center.set(0.5, 0); sp.scale.set(H * asp, H, 1); sp.position.y = -0.02; sp.renderOrder = 2;
      g.children.slice().forEach(c => { c.visible = false; }); g.add(sp);
      const ao = A[b.id]; if (ao) { ao.spr = sp; ao.sprBase = [H * asp, H]; }
      // real motion loops (AI video -> 4x4 sprite sheets): idle + walk. Each swaps in when it loads; the still sprite + procedural motion is the fallback
      (b.anims || []).forEach(kind => {
        const xhr = new XMLHttpRequest(); xhr.open("GET", "avatars/anim/" + b.skin + "_" + kind + ".json"); xhr.onload = () => {
          let meta; try { meta = JSON.parse(xhr.responseText); } catch (e) { return; }
          new T.TextureLoader().load("avatars/anim/" + b.skin + "_" + kind + ".webp", st => {
            st.encoding = T.sRGBEncoding; st.generateMipmaps = false; st.minFilter = T.LinearFilter; st.magFilter = T.LinearFilter; st.repeat.set(1 / meta.cols, 1 / meta.rows);
            if (ao) { (ao.anims = ao.anims || {})[kind] = { tex: st, cols: meta.cols, rows: meta.rows, n: meta.frames, loop: meta.loop, asp: meta.fw / meta.fh }; }
          });
        }; xhr.send();
      });
    });
    // shadow blob + selection ring
    const blob = new T.Mesh(new T.CircleGeometry(0.42, 20), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.15 })); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; root.add(blob);
    const ring = new T.Mesh(new T.RingGeometry(0.5, 0.58, 32), new T.MeshBasicMaterial({ color: new T.Color(b.color), transparent: true, opacity: 0 })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; root.add(ring);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    // overlay name + bubble
    const tag = document.createElement("div"); tag.className = "o-tag"; tag.style.background = b.color; tag.innerHTML = `<img src="avatars/${b.skin}.jpg" alt="">${esc(b.name)}`; ovl.appendChild(tag);
    const bub = document.createElement("div"); bub.className = "o-bub"; bub.style.setProperty("--c", b.color); bub.hidden = true; ovl.appendChild(bub);
    const [sx, sz] = seat(b.id); root.position.set(sx, 0, sz); root.rotation.y = deskFace(b.id);
    A[b.id] = { b, root, g, armL, armR, tail, dog: P.k === "dog", head, tag, bub, ring, area: home(b.id), path: [], until: rnd(0.5, 4), bubbleUntil: 0, spot: [sx, sz], msg: false, phase: Math.random() * 6, face: deskFace(b.id), mode: "desk" };
  }
  const A_holo = {}, A_dish = {};

  /* ---------- behaviour ---------- */
  function say(a, text, real, secs, from) {
    a.bub.hidden = false; a.bub.className = "o-bub" + (real ? "" : " amb");
    a.bub.innerHTML = real ? `<b>${esc(from || a.b.name)}</b>${esc(text.length > 160 ? text.slice(0, 157) + "…" : text)}` : esc(text);
    a.bubbleUntil = now + secs;
  }
  function taken(id, s) { return Object.values(A).some(o => o.b.id !== id && o.spot && Math.abs(o.spot[0] - s[0]) < 0.3 && Math.abs(o.spot[1] - s[1]) < 0.3); }
  function hubPt(area, x, z) {
    const ar = AREAS[area]; if (!ar.door) return [x, 0];
    const d = ar.door; return ar.hub === "c" ? [d[0], 0] : ar.hub === "h" ? [d[0], HALL_Z] : ar.hub === "s" ? [d[0], S_Z] : [VX, d[1]];
  }
  function junction(hub) { return hub === "c" ? [VX, 0] : hub === "h" ? [VX, HALL_Z] : null; }
  function route(a, area, x, z, face) {
    const path = [];
    if (a.area !== area) {
      const from = AREAS[a.area], to = AREAS[area], p = a.root.position;
      if (from.door) path.push(from.door);
      path.push(hubPt(a.area, p.x, p.z));
      let fh = from.hub, th = to.hub, tail = [];
      if (fh === "s" && th === "s") { fh = th = "x"; }
      else {
        if (fh === "s") { path.push([E_X, S_Z], [E_X, HALL_Z]); fh = "h"; }
        if (th === "s") { tail = [[E_X, HALL_Z], [E_X, S_Z]]; th = "h"; }
      }
      if (fh !== th) { const j1 = junction(fh), j2 = junction(th); if (j1) path.push(j1); if (j2) path.push(j2); }
      tail.forEach(pt => path.push(pt));
      path.push(hubPt(area, x, z));
      if (to.door) path.push(to.door);
    }
    path.push([x, z]);
    a.path = path.filter((pt, i) => i === 0 || Math.hypot(pt[0] - path[i - 1][0], pt[1] - path[i - 1][1]) > 0.01);
    a.area = area; a.spot = [x, z]; a.endFace = face;
  }
  const LOOK = { boardroom: [-10.2, 14.8], lobby: [0, 30], studio: [8.25, 13.9], viral: [14.6, 15.6], classroom: [24.2, 11.3], game: [24, 4.6], aicore: [24, -4.6], marketing: [-11.5, 23.0], sales: [-3, 23.0], finance: [16, 23.0], design: [24.25, 23.0], video: [32.75, 23.0], podcast: [40.5, 23.0], hr: [33.85, 2.5], storage: [40.55, 2.0], brainstorm: [33.85, 11.3], meeting: [40.55, 15.2] };
  function decide(a) {
    const id = a.b.id, st = (team[id] || {}).state || "idle";
    if (st === "working") { const [x, z] = seat(id); route(a, home(id), x, z, deskFace(id)); a.mode = "work"; a.until = now + rnd(10, 16); return; }
    if (st === "waiting") { const s = SPOT.boss.find(s => !taken(id, s)) || SPOT.boss[0]; route(a, "corridor", s[0], s[1], Math.PI / 4); a.mode = "wait"; a.until = now + rnd(14, 22); return; }
    const r = Math.random();
    const zone = r < 0.15 ? "coffee" : r < 0.24 ? "table" : r < 0.34 ? "lounge" : r < 0.43 ? "visit" : r < 0.53 ? "desk"
      : r < 0.60 ? "boardroom" : r < 0.65 ? "lobby" : r < 0.68 ? "studio" : r < 0.72 ? "viral" : r < 0.76 ? "classroom" : r < 0.84 ? "game" : r < 0.86 ? "hr" : r < 0.87 ? "storage" : r < 0.89 ? "brainstorm" : r < 0.91 ? "meeting" : r < 0.92 ? "aicore" : r < 0.94 ? "marketing" : r < 0.96 ? "sales" : r < 0.975 ? "finance" : r < 0.99 ? "design" : r < 0.995 ? "video" : "podcast";
    if (LOOK[zone]) {
      const free = SPOT[zone].filter(s => !taken(id, s));
      if (free.length) { const s = pick(free), L = LOOK[zone]; route(a, zone, s[0], s[1], Math.atan2(L[0] - s[0], L[1] - s[1])); a.mode = zone; a.until = now + rnd(10, 20); return; }
    }
    if (zone === "desk" || (HOME[id] && Math.random() < 0.6)) { const [x, z] = seat(id); route(a, home(id), x, z, deskFace(id)); a.mode = "desk"; a.until = now + rnd(9, 18); return; }
    else if (zone === "visit") {
      const mates = BOTS.filter(o => o.id !== id && ROOM[o.id]); if (!mates.length) { a.until = now + 8; return; }
      const other = pick(mates).id, [vx, vz] = visitSpot(other);
      route(a, other, vx, vz, -Math.PI / 2); a.mode = "visit"; a.visiting = other;
    } else {
      const free = SPOT[zone].filter(s => !taken(id, s));
      if (!free.length) { const [x, z] = seat(id); route(a, home(id), x, z, deskFace(id)); a.mode = "desk"; }
      else { const s = pick(free); const area = zone === "lounge" ? "lounge" : "pantry"; const c = zone === "table" ? [12, -3.2] : zone === "coffee" ? [s[0], -7] : [s[0], 7];
        route(a, area, s[0], s[1], Math.atan2(c[0] - s[0], c[1] - s[1])); a.mode = zone; }
    }
    a.until = now + rnd(9, 18);
  }
  function arrived(a) {
    if (a.endFace != null) a.face = a.endFace;
    if (a.msg) return;
    if (a.mode === "work" && Math.random() < 0.55) say(a, pick(ROLE_LINE[a.b.id] || ["Tinatrabaho ko na…", "Malapit na ito!"]), false, 4);
    else if (a.mode === "wait") say(a, "📄 Naghihintay ng approve mo, boss", false, 5);
    else if (a.mode === "visit") { say(a, `Uy ${BOT[a.visiting].name}, kumusta trabaho?`, false, 4); const o = A[a.visiting]; if (o && !o.msg && !o.path.length) setTimeout(() => say(o, pick(["Okay lang bro!", "Busy pero kaya 💪", "Halos tapos na!"]), false, 3.5), 1500); }
    else if (ZONE_LINE[a.mode]) {
      if (Math.random() < 0.6) say(a, pick(ZONE_LINE[a.mode]), false, 4);
      const mate = Object.values(A).find(o => o !== a && o.mode === a.mode && !o.path.length);
      if (mate && Math.random() < 0.6) setTimeout(() => { if (!mate.msg) say(mate, pick(CHAT), false, 4); }, 1700);
    }
    else if (["coffee", "table", "lounge"].includes(a.mode)) {
      const mate = Object.values(A).find(o => o !== a && o.mode === a.mode && !o.path.length && o.root.position.distanceTo(a.root.position) < 3);
      if (mate || Math.random() < 0.45) say(a, pick(CHAT), false, 4);
      if (mate && Math.random() < 0.7) setTimeout(() => { if (!mate.msg) say(mate, pick(CHAT), false, 4); }, 1700);
    }
  }
  function playNext() {
    if (busy || !queue.length) return; const m = queue.shift(); busy = true;
    if (!A[m.bot]) { banner = m; bannerUntil = now + 8; setTimeout(() => { busy = false; }, 6500); return; }
    const a = A[m.bot]; a.msg = true; a.mode = "msg";
    if (m.to && A[m.to] && ROOM[m.to]) { const [vx, vz] = visitSpot(m.to); route(a, m.to, vx, vz, -Math.PI / 2); }
    else if (m.to && A[m.to]) { route(a, "lobby", 0.9, 14.9, Math.PI); }
    else if (m.to === "boss") { const s = SPOT.boss[1]; route(a, "corridor", s[0], s[1], Math.PI / 4); }
    else { const [x, z] = seat(m.bot); route(a, home(m.bot), x, z, deskFace(m.bot)); }
    a.onArrive = () => {
      say(a, m.text, true, 8, a.b.name + (m.to ? " → " + ((BOT[m.to] || {}).name || "Boss") : ""));
      if (m.to && A[m.to] && !A[m.to].msg) setTimeout(() => say(A[m.to], "👍 Sige, ako na!", false, 3), 2300);
      setTimeout(() => { a.msg = false; a.until = now + 2; busy = false; }, 8500);
    };
  }
  function step(dt) {
    Object.values(A).forEach(a => {
      const p = a.root.position;
      if (a.path.length) {
        const [tx, tz] = a.path[0], dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), sp = 2.0 * dt;
        a.face = Math.atan2(dx, dz); a.sdx = dx - dz;
        if (d <= sp) { p.x = tx; p.z = tz; a.path.shift(); if (!a.path.length) { if (a.onArrive) { const f = a.onArrive; a.onArrive = null; if (a.endFace != null) a.face = a.endFace; f(); } else arrived(a); } }
        else { p.x += dx / d * sp; p.z += dz / d * sp; }
        const w = Math.sin(now * 10 + a.phase); a.g.position.y = Math.abs(w) * 0.06; a.armL.rotation.x = w * 0.5; if (!["zhenj", "mina", "kevin", "bojo"].includes(a.b.id)) a.armR.rotation.x = -w * 0.5;
      } else {
        const typing = a.mode === "work" ? Math.abs(Math.sin(now * 16 + a.phase)) * 0.02 : Math.sin(now * 1.5 + a.phase) * 0.015;
        a.g.position.y = typing; a.armL.rotation.x *= 0.9;
        if (!a.msg && now > a.until) decide(a);
      }
      let dr = a.face - a.root.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); a.root.rotation.y += dr * Math.min(1, dt * 8);
      if (a.spr) {
        const ph = a.phase, talking = a.bubbleUntil && now < a.bubbleUntil; let sy = 1, sx = 1, rot = 0, hop = 0;
        if (a.path.length) { const w = Math.sin(now * 11 + ph), aw = Math.abs(w); hop = aw * 0.14; sy = 0.97 + 0.08 * aw; sx = 1.01 - 0.05 * aw; rot = Math.sin(now * 5.5 + ph) * 0.12; }
        else if (a.mode === "work") { const t = Math.sin(now * 14 + ph); sy = 1 + 0.025 * t; sx = 1 - 0.018 * t; rot = Math.sin(now * 2.6 + ph) * 0.03; hop = Math.max(0, t) * 0.012; }
        else if (a.mode === "wait") { const t = Math.abs(Math.sin(now * 4 + ph)); rot = Math.sin(now * 5 + ph) * 0.12; hop = t * 0.12; sy = 1 + 0.05 * t; }
        else { const b = Math.sin(now * 1.8 + ph); sy = 1 + 0.028 * b; sx = 1 - 0.014 * b; rot = Math.sin(now * 0.9 + ph) * 0.04; if (talking) hop = Math.abs(Math.sin(now * 7 + ph)) * 0.06; }
        let wide = a.sprBase[0], fl = 1;
        const an = a.anims && (a.path.length && a.anims.walk ? a.anims.walk : a.anims.idle || null);
        if (an) {
          if (a.spr.material.map !== an.tex) a.spr.material.map = an.tex;
          const N = an.n, fast = a.path.length ? 14 : 8, t = Math.floor(now * fast + ph * 3);
          const i = an.loop === "forward" ? t % N : (() => { const cyc = 2 * N - 2, k = t % cyc; return k < N ? k : cyc - k; })();
          an.tex.offset.set((i % an.cols) / an.cols, 1 - (Math.floor(i / an.cols) + 1) / an.rows);
          wide = 1.85 * an.asp;
          if (a.path.length && an === a.anims.walk) { a.flip = a.sdx < 0 ? -1 : 1; hop *= 0.25; rot *= 0.2; sx = 1; sy = 1; } else a.flip = 1;
          fl = a.flip || 1;
        }
        a.spr.scale.set(wide * sx * fl, a.sprBase[1] * sy, 1); a.spr.material.rotation = rot; a.spr.position.y = -0.02 + hop;
      }
      if (a.tail) { const sp = a.path.length ? 9 : a.mode === "work" ? 3 : 5; a.tail.rotation.y = Math.sin(now * (a.dog ? sp : sp * 0.35) + a.phase) * (a.dog ? 0.55 : 0.3); a.head.rotation.z = Math.sin(now * 0.7 + a.phase) * 0.04; }
      a.ring.material.opacity = selected === a.b.id ? 0.9 : 0;
      if (a.bubbleUntil && now > a.bubbleUntil) { a.bub.hidden = true; a.bubbleUntil = 0; }
    });
    Object.values(A_holo).forEach(h => { h.rotation.y = now * 0.8; });
    if (leds.length) leds.forEach((l, i) => { l.visible = Math.sin(now * (2 + (i % 5)) + i * 1.7) > -0.4; });
    Object.values(A_dish).forEach(d => { d.rotation.z = Math.sin(now * 1.2) * 0.4; });
    BOTS.forEach(b => {
      const s = screens[b.id], a = A[b.id]; if (!s) return; const st = (team[b.id] || {}).state, on = a && a.mode === "work" && !a.path.length;
      s.scr.material.color.set(on ? (Math.sin(now * 6 + a.phase) > 0.1 ? b.glow : "#ffffff") : "#1f2430");
      s.orb.material.color.set(st === "working" ? (Math.sin(now * 4) > -0.3 ? "#4ADE80" : "#166534") : st === "waiting" ? "#FBBF24" : "#3a3f4b");
    });
    if (focus) { ctl.target.lerp(focus.target, Math.min(1, dt * 3)); cam.zoom += (focus.zoom - cam.zoom) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); if (ctl.target.distanceTo(focus.target) < 0.02 && Math.abs(cam.zoom - focus.zoom) < 0.01) focus = null; }
    playNext();
  }
  const v = new T.Vector3();
  function place() {
    const w = host.clientWidth, h = host.clientHeight;
    Object.values(A).forEach(a => {
      v.copy(a.root.position); v.y += HEAD_TOP; v.project(cam);
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h, off = x < -40 || x > w + 40 || y < -40 || y > h + 40;
      a.tag.style.transform = `translate(${x}px, ${y + 6}px) translate(-50%, 0)`; a.tag.hidden = off;
      a.bub.style.transform = `translate(${x}px, ${y - 2}px) translate(-50%, -100%)`; if (off) a.bub.hidden = true;
    });
    if (banner && now < bannerUntil) {
      if (!banner.el) { banner.el = document.createElement("div"); banner.el.className = "o-banner"; banner.el.innerHTML = `<span>📣</span><span><b>${esc(banner.bot === "boss" ? "Boss" : "Manager")}:</b> ${esc(banner.text)}</span>`; ovl.appendChild(banner.el); }
    } else if (banner && banner.el) { banner.el.remove(); banner = null; }
  }

  /* ---------- HUD, departments, inspector ---------- */
  const hud = document.createElement("div"); hud.className = "o-hud"; host.appendChild(hud);
  const chips = document.createElement("div"); chips.className = "o-chips"; host.appendChild(chips);
  chips.innerHTML = [["all", "🏢 Buong campus"], ["lobby", "🏛️ Lobby"], ["boss", "👔 Boss"], ["boardroom", "📊 Board Room"], ["strategy", "Strategy"], ["creative", "Creative"], ["social", "Social & Sales"], ["data", "Data & Finance"],
    ["studio", "🎥 Studio"], ["viral", "🟣 UGC Room"], ["classroom", "🎓 Training"], ["pantry", "☕ Pantry"], ["game", "🐾 Pet Play Area"], ["aicore", "🧠 AI Core"], ["brainstorm", "💡 Brainstorm"], ["meeting", "📋 Meeting"], ["hr", "🗂️ HR / Admin"], ["storage", "📦 Storage"], ["marketing", "📣 Marketing"], ["sales", "💰 Sales"], ["finance", "🪙 Finance"], ["design", "🎨 Design"], ["video", "🎬 Video"], ["podcast", "🎙️ Podcast"]]
    .map(([k, l]) => `<button type="button" data-focus="${k}">${l}</button>`).join("");
  chips.addEventListener("click", e => { const k = e.target.closest("button")?.dataset.focus; if (k) flyTo(k); });
  const fsBtn = document.createElement("button"); fsBtn.type = "button"; fsBtn.className = "o-fs"; fsBtn.title = "Full screen"; fsBtn.textContent = "⛶"; host.appendChild(fsBtn);
  fsBtn.addEventListener("click", () => { const p = document.fullscreenElement ? document.exitFullscreen() : host.requestFullscreen?.(); if (p && p.catch) p.catch(() => {}); });
  const card = document.createElement("div"); card.className = "o-card"; card.hidden = true; host.appendChild(card);
  card.addEventListener("click", e => { const t = e.target.closest("button"); if (!t) return; if (t.dataset.close != null) { selected = null; card.hidden = true; } if (t.dataset.item) openItem(t.dataset.item); });
  function flyTo(k) { const f = FOCUS[k]; if (!f || !ctl) return; focus = { target: new T.Vector3(f[0], f[1], f[2]), zoom: f[3] }; chips.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.focus === k))); }
  const ST = { working: ["Nagtatrabaho", "working"], waiting: ["Naghihintay sa'yo", "waiting"], idle: ["Standby", "idle"] };
  function renderHud() {
    const c = { working: 0, waiting: 0, idle: 0 }; BOTS.forEach(b => c[(team[b.id] || {}).state in c ? team[b.id].state : "idle"]++);
    const d = new Date(), hh = d.getHours(), night = hh < 6 || hh >= 18;
    hud.innerHTML = `<div class="o-brand">${esc(HQ)}</div><div class="o-meta">${night ? "🌙" : "☀️"} ${d.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}</div>
      <div class="o-counts"><span class="w">${c.working} working</span><span class="q">${c.waiting} waiting</span><span class="i">${c.idle} standby</span></div>`;
  }
  function renderCard() {
    if (!selected) { card.hidden = true; return; }
    const b = BOT[selected], s = team[selected] || {}, [lab, cls] = ST[s.state] || ST.idle, dep = DEPT[DEPT_OF[selected]];
    const last = acts.filter(m => m.bot === selected).sort((x, y) => (y.seq ?? 0) - (x.seq ?? 0))[0];
    card.hidden = false; card.style.setProperty("--c", b.color);
    card.innerHTML = `<button type="button" class="o-x" data-close aria-label="Isara">✕</button>
      <div class="o-card-top"><img src="avatars/${b.skin}.jpg" alt=""><div><b>${esc(b.name)}</b><span>${esc(b.role)} · ${esc(dep ? dep.name : "EXECUTIVE OFFICE")}</span><em class="st ${cls}">${lab}</em></div></div>
      <p class="o-task">${esc(s.task || "Walang naka-assign na task ngayon.")}</p>
      ${last ? `<p class="o-last">“${esc(last.text.length > 180 ? last.text.slice(0, 177) + "…" : last.text)}”</p>` : ""}
      ${last && last.item ? `<button type="button" class="o-open" data-item="${esc(last.item)}">Tingnan ang output →</button>` : ""}`;
  }
  const ray = new T.Raycaster(), mouse = new T.Vector2(); let downAt = null;
  host.addEventListener("pointerdown", e => { downAt = [e.clientX, e.clientY]; });
  function onPick(e) {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
    const r = ren.domElement.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, cam); const hits = ray.intersectObjects(Object.values(A).map(a => a.root), true);
    let id = null; if (hits.length) { let o = hits[0].object; while (o && !o.userData.id) o = o.parent; id = o && o.userData.id; }
    selected = id; renderCard(); if (id) { const p = A[id].root.position; focus = { target: new T.Vector3(p.x, 0, p.z), zoom: Math.max(cam.zoom, 1.9) }; }
  }
  ovl.addEventListener("click", () => {});

  /* ---------- lighting / sizing / loop ---------- */
  let lastDN = -1;
  function dayNight(force) {
    const hh = new Date().getHours(); if (!force && hh === lastDN) return; lastDN = hh;
    const night = true;
    hemi.intensity = night ? 0.5 : 0.8; hemi.color.set(night ? 0x9fb0ff : 0xffffff);
    sun.intensity = night ? 0.4 : 0.85; sun.color.set(night ? 0x8fa2ff : 0xfff1dd);
    lamps.mat.emissiveIntensity = night ? 1.1 : 0.0; lamps.mat.color.set(night ? 0xfff0c2 : 0xf3efe8);
    scene.traverse(o => { if (o.material && o.material.userData && o.material.userData.sky) { o.material.color.set(night ? 0x1b2340 : 0xbfe3ff); o.material.emissive.set(night ? 0x26305e : 0x9fd2ff); } });
  }
  function resize() {
    if (!ren) return; const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; const asp = w / h, f = asp < 1 ? 30 : 17;
    cam.left = -f * asp; cam.right = f * asp; cam.top = f; cam.bottom = -f; cam.updateProjectionMatrix(); ren.setSize(w, h, false);
  }
  let hudT = 0;
  function loop(t) {
    raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (t - prev) / 1000 || 0); prev = t; now += reduce ? dt * 0.6 : dt;
    step(dt); ctl.update(); ren.render(scene, cam); place();
    if ((hudT -= dt) <= 0) { hudT = 5; renderHud(); dayNight(false); }
  }
  return {
    focusBot(id) { if (!A[id]) return; selected = id; renderCard(); const p = A[id].root.position; focus = { target: new T.Vector3(p.x, 0.6, p.z), zoom: 4.5 }; },
    show(on) {
      if (on && !built) build();
      if (on && !raf) { prev = performance.now(); raf = requestAnimationFrame(loop); }
      if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    sync(teamDocs, activity) {
      Object.keys(teamDocs).forEach(k => { const changed = (team[k] || {}).state !== teamDocs[k].state; team[k] = teamDocs[k]; if (changed && A[k] && !A[k].msg) A[k].until = 0; });
      acts.length = 0; activity.forEach(m => acts.push(m));
      if (built) { renderHud(); renderCard(); }
      const rows = activity.slice().sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)); if (!rows.length) return;
      const top = rows[rows.length - 1].seq ?? 0;
      if (lastSeq === null) { rows.slice(-3).forEach(m => queue.push(m)); lastSeq = top; return; }
      rows.filter(m => (m.seq ?? 0) > lastSeq).forEach(m => queue.push(m)); lastSeq = Math.max(lastSeq, top);
    },
  };
};
