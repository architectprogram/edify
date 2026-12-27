// Your city at dusk, from the real map: its water, its roads, its tallest buildings. Drawn with the same camera and renderer as the street (street.js).
// One unit is 100 meters. East is right, north is away from you.
import { unpack, km } from "./locate.js";
const CELL = 0.5, BLOCK = 6, REACH = 46; // degrees, degrees, km drawn around home
const LIT = "uniform float uR; uniform float uD; uniform vec3 uFog; varying vec3 vW; float lit(){ float l = length(vW.xz); return 1.0 - smoothstep(uR - 40.0, uR, l); } float rim(){ return 1.0 - smoothstep(340.0, 455.0, length(vW.xz)); } vec3 far(vec3 c){ return mix(c, uFog, smoothstep(uD * 1.15, uD * 2.9, distance(vW, cameraPosition)) * .92); }";
const VERT = "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";

export function city(T, sky, get) {
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, 1, 6000), U = { uR: { value: 0 }, uT: { value: 0 }, uD: { value: 300 }, uFog: { value: new T.Color("#6b3757") } }, ground = new T.Group(); let home = null, reveal = 0;
  const dome = sky.clone(); dome.scale.setScalar(30); scene.add(dome, ground);
  const shade = (o) => new T.ShaderMaterial({ uniforms: { ...U, ...o.uniforms }, vertexShader: o.vert || VERT, fragmentShader: LIT + o.frag, transparent: !!o.glow, depthWrite: !o.glow, blending: o.glow ? T.AdditiveBlending : T.NormalBlending });
  const end = "\n#include <colorspace_fragment>\n}";
  const LAND = shade({ frag: "void main(){ vec3 c = mix(vec3(.018,.008,.03), vec3(.034,.015,.052), lit()); gl_FragColor = vec4(far(c), 1.0);" + end });
  const WATER = shade({ frag: "uniform float uT; void main(){ float s = sin(vW.z * .55 + sin(vW.x * .11) * 2.0 + uT * .5) * .5 + .5; vec3 c = mix(vec3(.22,.075,.16), vec3(.62,.2,.19), smoothstep(200.0, -420.0, vW.z)) * (.86 + .16 * s); gl_FragColor = vec4(far(mix(vec3(.03,.012,.045), c, lit())), 1.0);" + end });
  const line = (r, g, b, dim) => shade({ glow: true, frag: `void main(){ float f = 1.0 - smoothstep(uD, uD * 2.1, distance(vW, cameraPosition)); gl_FragColor = vec4(vec3(${r},${g},${b}) * lit() * rim() * f * mix(1.0, ${dim}, smoothstep(300.0, 1100.0, uD)), 1.0);` + end });
  // Highways carry moving light: distance along the road is in uv.x.
  const FLOW = shade({ glow: true, vert: "attribute vec2 way; attribute vec2 side; uniform float uD; varying vec2 vR; varying vec3 vW; void main(){ vR = way; vec4 w = vec4(position, 1.0); w.xz += side * clamp(uD / 300.0, 0.25, 3.4); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }", frag: "uniform float uT; varying vec2 vR; void main(){ float e = 1.0 - abs(vR.y); float d = vR.x * .06 - uT * .22 * (vR.y > 0.0 ? 1.0 : -1.0); float p = smoothstep(.62, 1.0, fract(d)) * step(.35, fract(sin(floor(d) * 91.7) * 43.3)); gl_FragColor = vec4((vec3(.5,.19,.07) * e * .75 + vec3(1.0,.62,.26) * p * e) * lit() * rim() * (1.0 - smoothstep(uD * 1.1, uD * 2.7, distance(vW, cameraPosition))), 1.0);" + end });
  const TALL = shade({ vert: "uniform float uD; varying vec3 vW; varying vec3 vN; varying float vH; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); w.y *= clamp(uD / 110.0, 1.0, 4.5); vW = w.xyz; vN = normal; vH = position.y; gl_Position = projectionMatrix * viewMatrix * w; }", frag: "varying vec3 vN; varying float vH; void main(){ vec3 c = vN.y > .5 ? vec3(.95,.46,.2) : vN.x < -.5 ? vec3(.85,.3,.22) : vN.z > .5 ? vec3(.2,.075,.17) : vec3(.045,.02,.07); c *= .3 + .85 * vH; vec2 g = vec2(vW.x + vW.z, vW.y) * vec2(3.2, 2.4); float on = step(.72, fract(sin(dot(floor(g), vec2(12.9, 78.2))) * 4375.5)) * step(.25, fract(g.x)) * step(.3, fract(g.y)) * (vN.y > .5 ? 0.0 : 1.0); c += vec3(1.0,.55,.18) * on * .8 * (1.0 - smoothstep(120.0, 330.0, distance(vW, cameraPosition))); gl_FragColor = vec4(far(c * lit()), 1.0);" + end });
  const land = new T.Mesh(new T.CircleGeometry(4400, 96), LAND); land.rotation.x = -Math.PI / 2; land.position.y = -0.3; scene.add(land);

  const place = (p) => [(p.lon - home.lon) * 1113.2 * Math.cos((home.lat * Math.PI) / 180), (home.lat - p.lat) * 1112];
  const path = (code, cx, cy) => { const n = unpack(code), out = []; let x = 0, y = 0; for (let i = 0; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; out.push(place({ lon: cx * CELL + x / 5e3, lat: cy * CELL + y / 5e3 })); } return out; };
  const attr = (g, name, list, n) => g.setAttribute(name, new T.BufferAttribute(list instanceof Float32Array ? list : new Float32Array(list), n));

  async function build(at, small) {
    const dLat = REACH / 111.2, dLon = dLat / Math.cos((at.lat * Math.PI) / 180), names = new Set(), want = []; let found = 0;
    for (let x = Math.floor((at.lon - dLon) / CELL); x <= Math.floor((at.lon + dLon) / CELL); x++) for (let y = Math.floor((at.lat - dLat) / CELL); y <= Math.floor((at.lat + dLat) / CELL); y++) { want.push([x, y]); names.add(`${Math.floor((x * CELL) / BLOCK) * BLOCK}_${Math.floor((y * CELL) / BLOCK) * BLOCK}`); }
    const all = Object.assign({}, ...(await Promise.all([...names].map((n) => get(`map/${n}.json`).catch(() => ({}))))));
    home = at; for (const m of [...ground.children]) { ground.remove(m); m.geometry.dispose(); m.dispose?.(); }
    const thin = [[], [], []], pos = [], way = [], side = [], idx = [], wet = [], tall = [], inside = (x, z) => x * x + z * z < REACH * REACH * 100;
    for (const [cx, cy] of want) {
      const c = all[`${cx},${cy}`]; if (!c) continue; found++;
      for (const code of c.r[0] || []) { // a ribbon
        const P = path(code, cx, cy); let far = 0; for (let i = 0; i < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, w = 0.62; if (i) far += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); const n = pos.length / 3; pos.push(P[i][0], 0.12, P[i][1], P[i][0], 0.12, P[i][1]); side.push((-dz / l) * w, (dx / l) * w, (dz / l) * w, (-dx / l) * w); way.push(far, -1, far, 1); if (i) idx.push(n - 2, n - 1, n, n - 1, n + 1, n); }
      }
      for (const k of small ? [1, 2] : [1, 2, 3]) for (const code of c.r[k] || []) { const P = path(code, cx, cy); for (let i = 1; i < P.length; i++) if (inside(...P[i])) thin[k - 1].push(P[i - 1][0], 0.06, P[i - 1][1], P[i][0], 0.06, P[i][1]); }
      for (const rings of c.w) { const [out, ...holes] = rings.map((r) => path(r, cx, cy).map(([x, z]) => new T.Vector2(x, z))); if (out.length < 3) continue; const pts = [out, ...holes].flat(); for (const f of T.ShapeUtils.triangulateShape(out, holes)) for (const i of f) wet.push(pts[i].x, 0, pts[i].y); }
      for (let i = 0; i < c.h.length; i += 5) { const [x, z] = place({ lon: cx * CELL + c.h[i] / 1e4, lat: cy * CELL + c.h[i + 1] / 1e4 }); if (inside(x, z)) tall.push([x, z, Math.max(0.28, c.h[i + 2] * 0.08), Math.max(0.28, c.h[i + 3] * 0.08), c.h[i + 4] / 100]); }
    }
    if (!found) return false;
    const mesh = (list, m, Kind = T.Mesh) => { if (!list.length) return null; const g = new T.BufferGeometry(); attr(g, "position", list, 3); const o = new Kind(g, m); o.frustumCulled = false; ground.add(o); return o; };
    WATER.side = FLOW.side = T.DoubleSide; const w = mesh(wet, WATER); if (w) w.renderOrder = 1;
    [[0.62, 0.26, 0.12, "0.7"], [0.36, 0.15, 0.13, "0.45"], [0.2, 0.085, 0.11, "0.3"]].forEach((c, i) => mesh(thin[i], lines[i] ||= line(...c), T.LineSegments));
    const f = mesh(pos, FLOW); if (f) { attr(f.geometry, "way", way, 2); attr(f.geometry, "side", side, 2); f.geometry.setIndex(idx); }
    tall.sort((a, b) => b[4] - a[4]); const n = Math.min(tall.length, small ? 700 : 1800); if (n) { const g = new T.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); const o = new T.InstancedMesh(g, TALL, n), m = new T.Matrix4(); for (let i = 0; i < n; i++) { const [x, z, a, b, h] = tall[i]; o.setMatrixAt(i, m.makeScale(a, h * 2.4, b).setPosition(x, 0, z)); } o.frustumCulled = false; ground.add(o); }
    reveal = 0; return true;
  }
  const lines = [];

  // The blocks around a house, for the last seconds of flying in.
  const N = 25 * 24, nearby = (() => {
    const box = (w, h, d, y, z = 0) => { const g = new T.BoxGeometry(w, h, d); g.translate(0, y, z); return g; }, roof = new T.CylinderGeometry(0.001, 0.78, 0.44, 4, 1); roof.rotateY(Math.PI / 4); roof.translate(0, 0.62, 0);
    return [box(1, 0.42, 0.9, 0.21), roof, box(0.24, 0.17, 0.02, 0.24, 0.46), box(1.6, 0.01, 0.34, 0.005, 1.16)].map((g) => { const o = new T.InstancedMesh(g, new T.MeshBasicMaterial({ fog: false }), N); o.frustumCulled = o.visible = false; scene.add(o); return o; });
  })();
  const PAINT = ["#9a7f8c", "#6d7391", "#94655f", "#a5866f", "#8a83a0", "#93767f"], TOPS = ["#4b2740", "#2b2447", "#37203c", "#5a2a3a"];
  function around(x, z) {
    const m = new T.Matrix4(), c = new T.Color(), r = (n) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); }; let i = 0;
    for (let b = -12; b < 12; b++) for (let a = -12; a <= 12; a++) { // two rows of houses, then a street
      const n = a * 31 + b * 7 + 400, far = Math.hypot(a, b) / 12.5, s = far > 1 || !(a || b) ? 0 : 0.13 * (0.8 + r(n) * 0.35), fade = 1 - 0.75 * Math.max(0, far) ** 2, px = x + a * 0.21 + (r(n + 1) - 0.5) * 0.03, pz = z + b * 0.27 + 0.02;
      nearby.forEach((o, k) => { m.makeScale(k === 3 ? (far > 1 ? 0 : 0.14) : k === 2 && r(n + 2) > 0.55 ? 0 : s, s || 0.0001, k === 3 ? 0.13 : s).setPosition(px, 0.1, k === 3 ? z + b * 0.27 : pz); o.setMatrixAt(i, m); o.setColorAt(i, c.set(k === 0 ? PAINT[Math.floor(r(n + 3) * 6)] : k === 1 ? TOPS[Math.floor(r(n + 4) * 4)] : k === 2 ? "#ffc56e" : "#33203f").multiplyScalar(k === 2 ? 1 : fade)); }); i++;
    }
    for (const o of nearby) { o.instanceMatrix.needsUpdate = true; o.instanceColor.needsUpdate = true; }
  }

  let pins = [], held = "", pace = 1.5, dive = 0, to = 0, target = null, clock = 0; const look = new T.Vector3(), eye = new T.Vector3(), wantLook = new T.Vector3(), wantEye = new T.Vector3(), v = new T.Vector3();
  const pinOf = (id) => pins.find((p) => p.id === id);
  // Everything you have, in one look: back up until home and every job is clear of the words.
  let dx = 0, dz = 0, zoom = 1, framed = "", cx = 0, cz = 0, back = 200;
  function fit(small, w, h) {
    const key = [w, h, home?.zip, ...pins.map((p) => p.id + p.x)].join(); if (key === framed) return; framed = key; dx = dz = 0; zoom = 1;
    const box = small ? [0.09, 0.74, 0.13, 0.4] : [0.6, 0.93, 0.14, 0.9], keep = [look.clone(), eye.clone()], sorted = [...pins].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    for (let n = sorted.length; ; n--) { // a job way out of town doesn't shrink everything else
      const all = [{ x: 0, z: 0 }, ...sorted.slice(0, n)], xs = all.map((p) => p.x), zs = all.map((p) => p.z); let ok = false; cx = (Math.min(...xs) + Math.max(...xs)) / 2; cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      for (back = 250; back < (small ? 2300 : 1250); back *= 1.07) { stand(cx, cz, back, 0); look.copy(wantLook); eye.copy(wantEye); lens(small, w, h); ok = all.every((p) => { v.set(p.x, 0, p.z).project(cam); const x = (v.x + 1) / 2, y = (1 - v.y) / 2; return x > box[0] && x < box[1] && y > box[2] && y < box[3]; }); if (ok) break; }
      if (ok || !n) break;
    }
    look.copy(keep[0]); eye.copy(keep[1]);
  }
  const stand = (x, z, d, turn) => { wantLook.set(x, 0, z); wantEye.set(x + Math.sin(turn) * d * 0.78, d * 0.62, z + Math.cos(turn) * d * 0.78); };
  const lens = (small, w, h) => { cam.near = Math.max(0.05, Math.min(1, eye.y * 0.05)); cam.aspect = w / h; cam.position.copy(eye); cam.lookAt(look); cam.setViewOffset(w, h, small ? 0 : -w * 0.27, small ? h * 0.25 : 0, w, h); cam.updateMatrixWorld(); };
  function overview(small, w, h) {
    fit(small, w, h); const p = held && pinOf(held), lean = p ? 0.3 : 0;
    const far = p && back > 1200 ? 0.85 : lean; stand(cx + dx + (p ? (p.x - cx - dx) * far : 0), cz + dz + (p ? (p.z - cz - dz) * far : 0), back * zoom * (p ? 0.94 : 1), Math.sin(clock * 0.09) * 0.07);
  }
  return {
    scene, cam, get ready() { return !!home; }, get home() { return home; }, get diving() { return dive !== to; }, get depth() { return dive; },
    load: build,
    // jobs: [{ id, lat, lon }]
    pins(list) { pins = home ? list.filter((p) => km(home, p) < REACH * 0.98).map((p) => { const [x, z] = place(p); return { id: p.id, x, z }; }) : []; },
    hold(id) { held = id; },
    // Dragging and zooming, in pixels.
    push(px, py, by, h) { const u = (back * zoom * 0.573) / h; held = ""; dx = Math.max(-420, Math.min(420, dx - px * u)); dz = Math.max(-420, Math.min(420, dz - py * u * 1.5)); zoom = Math.max(40 / back, Math.min(Math.max(1300, back) / back, zoom * by)); },
    go(id, back, secs = 1.5) { pace = secs; const p = pinOf(id); target = p || null; if (!p) return false; around(p.x, p.z); to = back ? 0 : 1; if (back) dive = 1; return true; },
    rest() { dive = to = 0; target = null; },
    // Moves one step and says where each job is on the screen. Returns true while there is more to see.
    frame(dt, still, small, w, h) {
      clock += still ? 0 : dt; U.uT.value = clock; reveal = still ? 1 : Math.min(1, reveal + dt / 2.6); U.uR.value = 20 + (1 - (1 - reveal) ** 2.2) * 760;
      overview(small, w, h); if (dive !== to) dive = still ? to : to ? Math.min(1, dive + dt / pace) : Math.max(0, dive - dt / pace);
      if (dive > 0 && target) { const e = dive < 0.5 ? 4 * dive ** 3 : 1 - (-2 * dive + 2) ** 3 / 2; wantLook.lerp(v.set(target.x, 0.05, target.z), Math.min(1, e * 1.5)); const d0 = wantEye.distanceTo(wantLook), d = Math.exp(Math.log(d0) * (1 - e) + Math.log(2.6) * e); v.subVectors(wantEye, wantLook).normalize(); v.y = v.y * (1 - e) + 0.32 * e; v.normalize(); wantEye.copy(wantLook).addScaledVector(v, d); look.copy(wantLook); eye.copy(wantEye); }
      else if (!eye.lengthSq() || still) { look.copy(wantLook); eye.copy(wantEye); if (!still) eye.multiplyScalar(1.7); }
      else { const k = 1 - Math.exp(-dt * 1.7); look.lerp(wantLook, k); eye.lerp(wantEye, k); }
      for (const o of nearby) o.visible = dive > 0.45;
      U.uD.value = eye.distanceTo(look); lens(small, w, h); dome.position.set(eye.x, -14, eye.z);
      return !still || dive !== to;
    },
    spots(w, h) { return pins.map((p) => { v.set(p.x, 0, p.z).project(cam); return { id: p.id, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, on: v.z < 1 && dive < 0.12 && reveal > 0.25 }; }); },
  };
}
