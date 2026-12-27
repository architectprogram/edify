// The street at dusk behind every screen. Each job is a house. Its porch light is on while you wait for an answer, and every window lights up once they sign.
// The welcome builds the first house on it: a lamp over two chairs, then the sign, the walls, the rooms and the roof.
// Opening a job takes the roof off and shows the rooms you're working on. It only draws when something moves, so it's easy on a phone.
import { city } from "./city.js";
const NIGHT = "#1c1029", LAMP = "#ffc56e", ROSE = "#f0604c", GAP = 12.4;
const SIDING = ["#e9d9d2", "#9fb0c9", "#d98f7f", "#f1c9a5", "#c9c3dd", "#d8b3bd"], ROOFS = ["#6b3b52", "#39305a", "#4a2b4d", "#7b3a4d", "#533a6d"];
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
// What goes in a room, from what they call it.
export const kindOf = (name) => (/kitchen|pantry/i.test(name) ? "kitchen" : /dining|breakfast/i.test(name) ? "dining" : /bath|powder|laundry|shower/i.test(name) ? "bath" : /bed|kid|nursery|upstairs/i.test(name) ? "bed" : /garage|attic|basement|crawl|storage|utility/i.test(name) ? "store" : "living");
// Four rooms show when the roof is off. The job's own rooms come first, each in its usual corner when that corner is free.
export function plan(names) {
  const corner = { bed: 0, dining: 1, kitchen: 2, living: 3 }, out = [null, null, null, null];
  for (const name of names.slice(0, 4)) { const kind = kindOf(name); let at = corner[kind]; if (at === undefined || out[at]) at = out.indexOf(null); out[at] = { name, kind }; }
  return out.map((r, i) => r || { name: "", kind: Object.keys(corner)[i] });
}

const load = () => new Promise((ok, no) => { if (window.THREE) return ok(window.THREE); const s = document.createElement("script"); s.src = new URL("./three.min.js", import.meta.url); s.onload = () => ok(window.THREE); s.onerror = no; document.head.append(s); });

// Returns { set(state), focus(id), signed(id), town(home, pins), pins(list) }. Without WebGL it throws, and the page keeps its painted sky.
export async function street(canvas) {
  const T = await load(), still = matchMedia("(prefers-reduced-motion: reduce)"), narrow = matchMedia("(max-width: 860px)");
  const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false; gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.25;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.1, 300); scene.fog = new T.Fog("#4a2a55", 38, 100); scene.background = scene.fog.color;
  const cache = {}, mat = (c, o) => (o ? new T.MeshStandardMaterial({ color: c, roughness: 0.92, flatShading: true, ...o }) : (cache[c] ||= new T.MeshStandardMaterial({ color: c, roughness: 0.92, flatShading: true })));
  const box = (w, h, d, m, x = 0, y = 0, z = 0, shadow = true) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), typeof m === "string" ? mat(m) : m); b.position.set(x, y + h / 2, z); b.castShadow = shadow; b.receiveShadow = true; return b; };
  const picture = (w, h, fill) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.fillStyle = fill(g); g.fillRect(0, 0, w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; };
  const stops = (g, list) => { for (const [at, color] of list) g.addColorStop(at, color); return g; };

  const sky = new T.Mesh(new T.SphereGeometry(140, 32, 20, 0, 7, 0, 1.62), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, toneMapped: false, map: picture(4, 256, (g) => stops(g.createLinearGradient(0, 0, 0, 256), [[0, NIGHT], [0.45, "#3b2150"], [0.72, "#8a4668"], [0.9, "#e88b78"], [1, "#ffc08a"]])) }));
  const halo = picture(64, 64, (g) => stops(g.createRadialGradient(32, 32, 0, 32, 32, 32), [[0, "rgba(255,197,110,.55)"], [1, "rgba(255,197,110,0)"]]));
  const glow = (size, x, y, z, opacity = 1) => { const s = new T.Sprite(new T.SpriteMaterial({ map: halo, blending: T.AdditiveBlending, depthWrite: false, opacity })); s.scale.setScalar(size); s.position.set(x, y, z); return s; };
  const sun = new T.DirectionalLight("#ff9f7a", 3.1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 16, bottom: -16, far: 80 });
  const air = new T.HemisphereLight("#8f78c9", "#3a1f3f", 1.5), dusk = scene.fog.color.clone(), pitch = new T.Color("#07030b"), posts = [];
  scene.add(sky, air, sun, sun.target);
  const flat = (w, d, c, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), mat(c)); m.rotation.x = -Math.PI / 2; m.position.set(0, y, z); m.receiveShadow = true; return m; };
  // The ground, trees and lamps slide along with the camera in whole steps, so the street never ends.
  const block = new T.Group(); block.add(flat(300, 120, "#4d3458", 0, 0), flat(300, 4.2, "#2f1f3b", 0.012, 8.4), flat(300, 0.9, "#8d7391", 0.02, 5.6));
  for (let x = -60; x < 60; x += GAP / 5) block.add(box(1, 0.01, 0.1, "#c9a78f", x, 0.02, 8.4, false));
  const tree = (x, z, s, c) => { const t = new T.Group(); t.add(box(0.18, 1.1, 0.18, "#3c2440")); for (const [a, b, r] of [[0, 1.6, 0.95], [0.45, 2.1, 0.7], [-0.35, 2.3, 0.62]]) { const o = new T.Mesh(new T.IcosahedronGeometry(r, 1), mat(c)); o.position.set(a, b, a / 2); o.castShadow = true; t.add(o); } t.position.set(x, 0, z); t.scale.setScalar(s); block.add(t); };
  for (let i = -4; i < 5; i++) {
    const x = i * GAP; tree(x + 5.4, -6.4, 1.2, "#6d4a6e"); tree(x - 1.6, -8.6, 1.4, "#5b3f68"); tree(x + 2.2, -7.2, 0.95, "#7d5272"); tree(x + 6.2, 0.6, 0.85, "#6d4a6e");
    block.add(box(0.09, 3.3, 0.09, NIGHT, x + 6.2, 0, 6.3), box(0.5, 0.09, 0.22, NIGHT, x + 6.4, 3.3, 6.3)); const g = glow(3, x + 6.55, 3.2, 6.3, 0.8); posts.push(g); block.add(g);
  }
  scene.add(block);

  const gable = (w, h, d, m) => { const s = new T.Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, h); const g = new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-w / 2, 0, 0); const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
  const WOOD = "#7a4454", LINEN = "#efe2ef", FLOOR = 0.21;
  const chair = (g, x, z, turn, c) => { const o = new T.Group(); o.add(box(0.36, 0.06, 0.36, c, 0, 0.36), box(0.36, 0.5, 0.06, c, 0, 0.4, -0.16)); for (const a of [-0.14, 0.14]) for (const b of [-0.14, 0.14]) o.add(box(0.05, 0.36, 0.05, c, a, 0, b)); o.position.set(x, FLOOR, z); o.rotation.y = turn; g.add(o); };
  const FURNISH = {
    // the second chair is always the lit one
    dining: (g, x, z) => { g.add(box(1.1, 0.07, 0.7, WOOD, x, FLOOR + 0.57, z), box(0.1, 0.57, 0.1, WOOD, x, FLOOR, z)); chair(g, x - 0.85, z, Math.PI / 2, WOOD); chair(g, x + 0.85, z, -Math.PI / 2, LAMP); },
    kitchen: (g, x, z, w) => g.add(box(0.5, 0.8, 1.4, LINEN, x - w / 2 + 0.4, FLOOR, z + 0.1), box(0.56, 0.05, 1.46, "#8f6d9d", x - w / 2 + 0.4, FLOOR + 0.8, z + 0.1), box(0.6, 1.5, 0.5, "#d7cbdc", x - w / 2 + 0.45, FLOOR, z - 0.85), box(0.9, 0.75, 0.55, WOOD, x + 0.35, FLOOR, z + 0.1)),
    bed: (g, x, z) => g.add(box(1.3, 0.3, 1.5, LINEN, x, FLOOR, z), box(1.3, 0.5, 0.12, WOOD, x, FLOOR, z - 0.78), box(1, 0.1, 0.35, "#ffffff", x, FLOOR + 0.3, z - 0.5)),
    living: (g, x, z) => g.add(box(1.5, 0.34, 0.6, "#8f6d9d", x, FLOOR, z + 0.35), box(1.5, 0.42, 0.18, "#8f6d9d", x, FLOOR + 0.24, z + 0.62), box(0.7, 0.24, 0.4, WOOD, x, FLOOR, z - 0.45)),
    bath: (g, x, z, w) => g.add(box(0.75, 0.42, 1.5, "#ffffff", x - w / 2 + 0.55, FLOOR, z), box(0.55, 0.02, 1.3, "#9fb0c9", x - w / 2 + 0.55, FLOOR + 0.42, z), box(0.8, 0.7, 0.42, WOOD, x + 0.5, FLOOR, z - 0.7), box(0.36, 0.36, 0.5, "#ffffff", x + 0.6, FLOOR, z + 0.55)),
    store: (g, x, z) => g.add(box(0.7, 0.6, 0.7, "#b98d78", x - 0.5, FLOOR, z - 0.4), box(0.55, 0.45, 0.55, "#c7a58c", x - 0.45, FLOOR + 0.6, z - 0.4), box(0.8, 0.5, 0.6, "#a5788a", x + 0.5, FLOOR, z - 0.35)),
  };

  // The sign in the yard, with their name or logo on it. Every house that signs gets one.
  const board = document.createElement("canvas"); board.width = 640; board.height = 420; const print = new T.CanvasTexture(board); print.colorSpace = T.SRGBColorSpace; print.anisotropy = 4;
  cache.sign = new T.MeshBasicMaterial({ map: print, toneMapped: false }); cache.door = new T.MeshStandardMaterial({ color: "#a33d4c", roughness: 0.92, flatShading: true }); let printed = "", brand = null;
  async function letter(c) {
    const key = JSON.stringify(c); if (key === printed) return; printed = key; brand = c.name || c.logo ? c : null; const g = board.getContext("2d"), W = 640, H = 420; let logo = null;
    if (c.logo) { logo = new Image(); logo.src = c.logo; await logo.decode().catch(() => { logo = null; }); if (key !== printed) return; }
    g.fillStyle = "#fffaf5"; g.fillRect(0, 0, W, H); g.fillStyle = c.color; g.fillRect(0, 0, W, 34); g.fillRect(0, H - 92, W, 92); g.textAlign = "center"; g.textBaseline = "middle";
    const face = (n) => `700 ${n}px "Familjen Grotesk", system-ui, sans-serif`, words = String(c.name || "Your name here").split(/\s+/).slice(0, 8);
    if (logo) { const k = Math.min(540 / logo.naturalWidth, 230 / logo.naturalHeight); g.drawImage(logo, (W - logo.naturalWidth * k) / 2, 181 - (logo.naturalHeight * k) / 2, logo.naturalWidth * k, logo.naturalHeight * k); }
    else for (let n = 116; n > 20; n -= 4) { // as big as it can be on up to three lines
      g.font = face(n); const rows = [""]; for (const w of words) { const next = (rows.at(-1) + " " + w).trim(); if (g.measureText(next).width > 570 && rows.at(-1)) rows.push(w); else rows[rows.length - 1] = next; }
      if (rows.length > 3 || rows.length * n > 262 || rows.some((r) => g.measureText(r).width > 570)) continue; g.fillStyle = c.name ? "#1c1029" : "#a893ae"; rows.forEach((r, i) => g.fillText(r, W / 2, 182 + (i - (rows.length - 1) / 2) * n)); break;
    }
    g.fillStyle = c.ink; g.font = face(38); g.fillText(c.phone || "On the job", W / 2, H - 45); print.needsUpdate = true; cache.door.color.set(brand ? c.color : "#a33d4c"); cache.door.emissive.copy(cache.door.color).multiplyScalar(0.45); dirty = true; wake();
  }

  // One house, sized and painted from the job itself, so it looks the same every time.
  function build(job) {
    const n = hash(job.id), rooms = plan(job.rooms), tall = job.rooms.length > 4 || job.rooms.some((r) => /upstairs|second|bed|kid|stair/i.test(r)), garage = job.rooms.some((r) => /garage/i.test(r)) || n % 3 === 0, side = n % 2 ? 1 : -1;
    const w = 5 + (n % 5) * 0.45, d = 4.4 + ((n >> 3) % 3) * 0.2, h = tall ? 3.6 : 2.3, rise = 1.5 + ((n >> 5) % 4) * 0.25, floors = tall ? [0, 1] : [0];
    const wall = mat(SIDING[(n >> 2) % SIDING.length]), roofing = mat(ROOFS[(n >> 4) % ROOFS.length]), trim = "#fff3ea", all = new T.Group(), shell = new T.Group(), front = new T.Group(), roof = new T.Group(), inside = new T.Group(), panes = [], wing = new T.Group(), sign = new T.Group();
    const windowAt = (g, x, y, z, turn = 0) => {
      const o = new T.Group(), pane = new T.Mesh(new T.PlaneGeometry(0.72, 0.92), new T.MeshBasicMaterial({ toneMapped: false })), light = glow(2, 0, 0, 0.3, 0);
      pane.position.z = 0.04; o.add(box(0.88, 1.08, 0.06, trim, 0, -0.54, 0), pane, box(0.05, 0.92, 0.03, trim, 0, -0.46, 0.05), box(0.72, 0.05, 0.03, trim, 0, 0, 0.05), light); o.position.set(x, y, z); o.rotation.y = turn; g.add(o); panes.push({ pane, light });
    };
    all.add(box(w + 0.3, 0.16, d + 0.3, "#8d7391"), box(0.9, 0.02, 2.6, "#8d7391", 0, 0, d / 2 + 2, false));
    shell.add(box(w, h, 0.14, wall, 0, 0, -d / 2), box(0.14, h, d, wall, -w / 2), box(0.14, h, d, wall, w / 2)); shell.position.y = 0.16; front.position.set(0, 0.16, d / 2);
    front.add(box(w, h, 0.14, wall), box(0.85, 1.7, 0.08, cache.door, 0, 0, 0.09), box(1.05, 1.82, 0.05, trim, 0, 0, 0.08), box(1.9, 0.12, 1.1, "#8d7391", 0, -0.11, 0.6), box(2, 0.12, 1.2, roofing, 0, 2.02, 0.6), box(0.1, 1.95, 0.1, trim, -0.85, 0, 1.05), box(0.1, 1.95, 0.1, trim, 0.85, 0, 1.05));
    const across = Math.max(1, Math.floor((w - 1.4) / 2.3)); for (const f of floors) { for (const s of [-1, 1]) for (let i = 0; i < across; i++) windowAt(front, s * (1.15 + i * 1.2), 1.25 + f * 1.65, 0.1); for (const s of [-1, 1]) windowAt(shell, s * (w / 2 + 0.1), 1.25 + f * 1.65, 0, (s * Math.PI) / 2); } if (tall) windowAt(front, 0, 2.95, 0.1);
    const porch = new T.Group(), bulb = new T.Mesh(new T.SphereGeometry(0.08, 12, 8), new T.MeshBasicMaterial({ color: "#ffe0a6" })); bulb.position.set(0, 1.93, 0.5); porch.add(bulb, glow(3, 0, 1.93, 1.2)); front.add(porch);
    const peak = gable(2.2, rise * 0.75, 2.4, roofing); peak.rotation.y = Math.PI / 2; peak.position.set(n % 4 ? side * w * 0.2 : 0, 0.02, d / 2 - 0.55); roof.add(gable(w + 0.7, rise, d + 0.9, roofing), peak, box(0.55, rise + 0.35, 0.55, "#8b4a55", -side * w * 0.27, 0.1, -d * 0.18)); const top = 0.16 + h;
    if (garage) { const x = side * (w / 2 + 1.55), lid = gable(4, 0.9, 3.4, roofing); lid.rotation.y = Math.PI / 2; lid.position.set(x, 2.1, 0.4); wing.add(box(3, 2, 3.6, wall, x, 0.1, 0.4), box(2.3, 1.55, 0.08, trim, x, 0.12, 2.24), lid, box(2.4, 0.02, 4, "#7a6183", x, 0, 4.2, false)); for (let i = 1; i < 4; i++) wing.add(box(2.3, 0.03, 0.1, "#c5aab4", x, 0.12 + i * 0.38, 2.26)); }
    const hw = w / 2, hd = d / 2, base = ["#b98d78", "#a5788a", "#c7a58c", "#94809f"];
    const cells = rooms.map((r, i) => { const x = (i % 2 ? 0.5 : -0.5) * hw, z = (i > 1 ? 0.5 : -0.5) * hd, m = mat(base[i], { emissive: new T.Color(ROSE), emissiveIntensity: 0 }); inside.add(box(hw - 0.1, 0.05, hd - 0.1, m, x, 0.16, z)); const from = inside.children.length - 1; FURNISH[r.kind](inside, x, z, hw); if (r.kind === "dining") for (const o of inside.children.slice(from)) o.userData.first = true; return { name: r.name, m, x, z, own: new T.Color(base[i]) }; });
    const inner = "#f6e8e0"; inside.add(box(0.1, 1.15, hd - 0.9, inner, 0, 0.16, -hd / 2 - 0.45), box(0.1, 1.15, hd - 1, inner, 0, 0.16, hd / 2 + 0.4), box(hw - 1, 1.15, 0.1, inner, -hw / 2 - 0.5, 0.16, 0), box(hw - 1, 1.15, 0.1, inner, hw / 2 + 0.5, 0.16, 0));
    const bulbs = new T.Group(); bulbs.add(box(0.02, 3, 0.02, "#6b4a62", 0, 0.12), new T.Mesh(new T.SphereGeometry(0.09, 16, 10), new T.MeshBasicMaterial({ color: "#ffe6b8", toneMapped: false })), glow(2.6, 0, 0, 0)); bulbs.position.set(hw / 2, 2.15, -hd / 2); bulbs.visible = false;
    const card = new T.Mesh(new T.PlaneGeometry(2.1, 1.38), cache.sign); card.position.set(0, 1.35, 0.045); sign.add(box(2.18, 1.46, 0.07, "#fff3ea", 0, 0.62, 0), card, box(0.09, 1.2, 0.05, "#fff3ea", -0.85, 0, -0.07), box(0.09, 1.2, 0.05, "#fff3ea", 0.85, 0, -0.07)); sign.position.set(-w / 2 + 0.7, -2.3, hd + 1.9); sign.rotation.y = 0.16;
    const lamp = new T.PointLight("#ffc98a", 0, 9, 1.6); lamp.position.set(0, 3.1, 0); all.add(shell, inside, lamp, front, roof, wing, bulbs, sign); scene.add(all);
    return { stake: sign.position.x, wing, bulbs, sign, all, shell, front, roof, inside, lamp, porch, panes, cells, h, top, open: 0, lit: job.state === "signed" ? 1 : 0, key: job.id + job.rooms.join() };
  }
  const drop = (h) => { scene.remove(h.all); h.all.traverse((o) => { o.geometry?.dispose(); if (o.material && !Object.values(cache).includes(o.material)) o.material.dispose(); }); };

  // The city your jobs are in (city.js). It takes the street's place on the Job Board once there's a zip code.
  const town = city(T, sky, (path) => fetch(new URL("./map/" + path, import.meta.url)).then((r) => { if (!r.ok) throw new Error(path); return r.json(); }));
  const veil = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { a: { value: 0 } }, vertexShader: "void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: "uniform float a; void main(){ gl_FragColor = vec4(0.33, 0.13, 0.2, a);\n#include <colorspace_fragment>\n}", transparent: true, depthTest: false, depthWrite: false })); veil.frustumCulled = false; const over = new T.Scene(), flatCam = new T.Camera(); over.add(veil);
  let boot = null, day = 1, grow = 1, flick = 0, up = false, spots = null, haze = 0;
  let jobs = [], at = 0, opened = false, marks = {}, view = "", walking = false, party = 0, busy = false, last = 0, dirty = true, tilt = 0; const houses = new Map();
  const look = new T.Vector3(-14, 1.6, 0), eye = new T.Vector3(-22, 9, 36), toLook = new T.Vector3(), toEye = new T.Vector3(), dark = new T.Color("#33234a"), warm = new T.Color(LAMP), rose = new T.Color("#f08a7c");
  // Only the houses near the one you're looking at exist.
  function settle() {
    for (const [id, h] of houses) { const i = jobs.findIndex((j) => j.id === id); if (i < 0 || Math.abs(i - at) > 4 || h.key !== id + jobs[i].rooms.join()) { drop(h); houses.delete(id); } }
    jobs.forEach((j, i) => { if (Math.abs(i - at) > 2) return; if (!houses.has(j.id)) houses.set(j.id, build(j)); }); jobs.forEach((j, i) => { const h = houses.get(j.id); if (h) h.all.position.x = i * GAP; });
    const x = at * GAP; if (Math.abs(look.x - x) > GAP * 2.5) { const hop = x - Math.sign(x - look.x) * GAP * 1.6 - look.x; look.x += hop; eye.x += hop; }
    dirty = true; wake();
  }
  function aim() {
    const x = at * GAP, small = narrow.matches, inside = opened && !party;
    if (boot?.cam === "table") { toLook.set(x + 1.35, 0.75, -1.1); toEye.set(x + 3.7, small ? 4.2 : 2.7, small ? 12.5 : 6.4); return; }
    if (boot?.cam === "sign") { toLook.set(x - (small ? 0.9 : 1.7), 1.15, 2); toEye.set(x + (small ? 1.6 : 0.8), small ? 3.4 : 2.6, small ? 27 : 15.5); return; }
    if (view === "wide") { toLook.set(x + 4, 1.5, 0); toEye.set(x + 15, 9, small ? 46 : 34); } else if (inside) { toLook.set(x, 0.9, 0); toEye.set(x + 6.5, small ? 28 : 16.5, small ? 30 : 16); } else { toLook.set(x, 1.6, 0); toEye.set(x + 5.5, 4.4, small ? 47 : 25); }
  }
  const near = (from, to, k) => (still.matches || Math.abs(to - from) < 0.002 ? to : from + (to - from) * k);
  function frame(now) {
    busy = false; if ((up || town.diving || town.depth > 0) && town.ready) return above(now);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016), k = still.matches ? 1 : 1 - Math.exp(-dt * 2.9), fast = 1 - Math.exp(-dt * 6); last = now; aim(); let moving = false;
    if (look.distanceTo(toLook) + eye.distanceTo(toEye) > 0.02) { look.lerp(toLook, k); eye.lerp(toEye, k); moving = true; } else { look.copy(toLook); eye.copy(toEye); }
    // The welcome: lights come up over the street, then the house goes up around the table.
    const day2 = boot?.dark ? 0 : 1, grow2 = boot && !boot.walls ? 0 : 1, toward = (v, to, s) => (still.matches ? to : v < to ? Math.min(to, v + dt / s) : Math.max(to, v - dt / s));
    if (day !== day2 || grow !== grow2) { day = toward(day, day2, 2.4); grow = toward(grow, grow2, 1.8); moving = dirty = true; }
    const warmUp = day * day * (3 - 2 * day); sun.intensity = 3.1 * warmUp; air.intensity = 0.05 + 1.45 * warmUp; sky.material.color.setScalar(0.03 + 0.97 * warmUp); scene.fog.color.lerpColors(pitch, dusk, warmUp); posts.forEach((g, i) => { g.material.opacity = 0.8 * Math.max(0, Math.min(1, day * 7 - Math.abs(i - 4) * 1.3)); });
    if (boot?.dark && flick < 1) { flick = still.matches ? 1 : Math.min(1, flick + dt / 1.5); moving = true; }
    jobs.forEach((j, i) => {
      const h = houses.get(j.id); if (!h) return; const want = opened && i === at && !party ? 1 : 0, step = still.matches ? 1 : dt / 1.25;
      if (h.open !== want) { h.open = want > h.open ? Math.min(1, h.open + step) : Math.max(0, h.open - step); moving = dirty = true; }
      const o = 1 - (1 - h.open) ** 3; h.roof.position.set(0, h.top + o * 7.5, -o * 7); h.roof.rotation.x = -o * 0.5; h.roof.visible = h.open < 0.98; h.front.position.y = 0.16 - Math.min(1, o * 1.15) * (h.h + 0.3); h.front.visible = h.open < 0.97; h.shell.scale.y = 1 - o * (1 - Math.min(1, 2.1 / h.h)); h.inside.visible = h.open > 0;
      const mineNow = i === at && boot, g = i === at ? grow : 1, rise1 = 1 - (1 - g) ** 3; h.shell.scale.y *= Math.max(0.001, rise1); h.shell.visible = h.wing.visible = g > 0; h.wing.scale.y = Math.max(0.001, rise1); h.inside.children.forEach((o, n, l) => { if (!o.userData.first) { o.scale.y = Math.max(0.001, Math.min(1, g * 2.2 - (n / l.length) * 1.2)); o.visible = o.scale.y > 0.01; } });
      h.bulbs.visible = !!mineNow && h.open > 0.9 && g < 0.9; const post = near(h.sign.position.y, (brand && j.state === "signed") || (mineNow && boot.sign) ? 0 : -2.3, fast * 0.7); if (post !== h.sign.position.y) { h.sign.position.y = post; moving = dirty = true; } h.sign.visible = post > -2.2; h.sign.position.x = mineNow ? h.stake : -h.stake + 0.5;
      const mine = party && party.id === j.id, on = j.state === "signed" && !(mine && h.open > 0) ? 1 : 0; if (h.lit !== on) { h.lit = still.matches ? on : on ? Math.min(1, h.lit + dt / 2) : 0; moving = true; }
      h.panes.forEach((p, n) => { const v = Math.max(0, Math.min(1, h.lit * (h.panes.length + 1) - n)); p.pane.material.color.lerpColors(dark, warm, v); p.light.material.opacity = v * 0.5; }); if (mine && h.lit === 1 && !party.end) party.end = setTimeout(() => { party = 0; dirty = true; wake(); }, 1200); h.porch.visible = j.state !== "new";
      const step2 = walking && i === at ? Math.floor(now / 900) % 4 : -1; let bright = null;
      h.cells.forEach((c, n) => { const s = walking && i === at ? (n === step2 ? "done" : "") : marks[c.name] || "", glowTo = o * (s === "now" ? 0.75 : s === "todo" ? 0.3 : s === "done" ? 0.32 : 0), e = near(c.m.emissiveIntensity, glowTo, fast); if (e !== c.m.emissiveIntensity) moving = true; c.m.emissiveIntensity = e; c.m.emissive.set(s === "done" ? LAMP : ROSE); c.m.color.copy(s === "done" ? warm : s ? rose : c.own); if (s === "now" || n === step2) bright = c; });
      if (mineNow && g < 0.5) bright = h.cells.find((c) => /dining/i.test(c.name)) || bright; const on2 = !boot?.dark ? 1 : flick < 0.42 ? 0 : flick < 0.5 ? 0.7 : flick < 0.6 ? 0.1 : flick < 0.66 ? 0.8 : flick < 0.72 ? 0.35 : 1; h.bulbs.children[1].material.color.setScalar(on2).multiply(cream); h.bulbs.children[2].material.opacity = on2; h.lamp.position.y = near(h.lamp.position.y, g < 0.5 ? 2.1 : 3.1, fast); h.lamp.intensity = o * (g < 0.5 ? 15 : 26) * on2; const lx = near(h.lamp.position.x, bright ? bright.x * 0.7 : 0, fast), lz = near(h.lamp.position.z, bright ? bright.z * 0.7 : 0, fast); if (lx !== h.lamp.position.x || lz !== h.lamp.position.z) moving = true; h.lamp.position.x = lx; h.lamp.position.z = lz;
    });
    const w = innerWidth, t = innerHeight, small = narrow.matches; cam.position.copy(eye); cam.position.x += tilt; cam.lookAt(look); cam.setViewOffset(w, t, small ? 0 : -w * 0.27, small ? t * 0.3 : 0, w, t);
    sky.position.x = eye.x; const shift = Math.round(look.x / GAP) * GAP; if (block.position.x !== shift) { block.position.x = shift; dirty = true; } if (Math.abs(sun.target.position.x - look.x) > 0.5 || dirty) { sun.position.set(look.x - 26, 13, 9); sun.target.position.x = look.x; sun.target.updateMatrixWorld(); gl.shadowMap.needsUpdate = true; dirty = false; }
    if (haze) { haze = Math.max(0, haze - dt / 0.8); moving = true; }
    gl.render(scene, cam); mist(haze); if ((moving || walking || party) && !document.hidden) wake();
  }
  const cream = new T.Color("#ffe6b8"), mist = (a) => { if (a <= 0) return; veil.material.uniforms.a.value = a; gl.autoClear = false; gl.render(over, flatCam); gl.autoClear = true; };
  // One frame of the city. At the bottom of the dive it hands over to the street, with the camera coming down out of the haze.
  function above(now) {
    if (now - last < 24) return wake(); const dt = Math.min(0.05, (now - last) / 1000), w = innerWidth, h = innerHeight, small = narrow.matches; last = now;
    const more = town.frame(dt, still.matches, small, w, h); gl.render(town.scene, town.cam); if (haze) haze = Math.max(0, haze - dt / 0.8);
    mist(Math.max(haze, Math.min(1, Math.max(0, (town.depth - 0.86) / 0.14)))); spots?.(up && !town.diving ? town.spots(w, h) : []);
    if (!up && !town.diving) { town.rest(); haze = still.matches ? 0 : 1; aim(); look.copy(toLook); eye.copy(toEye); if (!still.matches) { eye.y += 16; eye.z += 12; } dirty = true; return wake(); }
    if (more && !document.hidden) wake();
  }
  const wake = () => { if (!busy) { busy = true; requestAnimationFrame(frame); } };
  // Up to the city, or down to one house. Without a marker to fly to, it just switches.
  function rise(on, id, secs) {
    if (on === up || !town.ready) return; up = on; if (on) spots?.([]);
    if (still.matches || !town.go(id, on, secs)) { town.rest(); haze = still.matches ? 0 : 1; }
    dirty = true; wake();
  }
  const size = () => { const w = innerWidth, h = innerHeight; gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); wake(); };
  addEventListener("resize", size); document.addEventListener("visibilitychange", () => { last = performance.now(); wake(); });
  if (matchMedia("(hover:hover) and (pointer:fine)").matches && !still.matches) addEventListener("pointermove", (e) => { const v = (e.clientX / innerWidth - 0.5) * 1.6; if (Math.abs(v - tilt) > 0.02) { tilt += (v - tilt) * 0.12; wake(); } }, { passive: true });
  aim(); eye.copy(toEye).add(new T.Vector3(-9, 6, 14)); look.copy(toLook); size();
  return {
    // jobs: [{ id, rooms: [names], state: "new" | "out" | "signed" }]
    set(s) { const was = opened || !up ? jobs[at]?.id : ""; jobs = s.jobs.length ? s.jobs : [{ id: "porch", rooms: [], state: "new" }]; at = Math.max(0, jobs.findIndex((j) => j.id === s.focus)); opened = !!s.open; marks = s.marks || {}; view = s.view || ""; walking = !!s.walking; if (party && (!opened || jobs[at].id !== party.id)) { clearTimeout(party.end); party = 0; } if (s.brand) letter(s.brand); const first = !boot && s.boot; boot = s.boot || null; settle(); if (first && boot.dark) { const h = houses.get(jobs[at].id); if (h) h.open = 1; day = grow = flick = 0; aim(); look.copy(toLook); eye.copy(toEye).add(new T.Vector3(0.7, 0.5, 2.6)); } rise(!!s.city, s.city ? was : s.focus, s.slow); },
    // The map for a zip code. Resolves false when there is no map there.
    async town(home, onSpots) { spots = onSpots; const ok = home ? await town.load(home, narrow.matches) : false; wake(); return ok; },
    pins(list) { town.pins(list); wake(); },
    push(px, py, by = 1) { if (up) { town.push(px, py, by, innerHeight); wake(); } },
    focus(id) { town.hold(id); if (up) wake(); const i = jobs.findIndex((j) => j.id === id); if (i >= 0 && i !== at) { at = i; settle(); } },
    // They signed: the roof goes back on and the windows light up, one after another.
    signed(id) { const h = houses.get(id); if (!h || still.matches) return; if (party) clearTimeout(party.end); h.lit = 0; party = { id, end: 0 }; wake(); },
  };
}
