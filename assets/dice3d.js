/* 3D dice (2026-12-09): the Dice Roller's tray, real dice that tumble and
   land on the number the roller already chose.

   An ES module, loaded by assets/dice-roller.js with import() only when
   its tray first comes into view, never on page load (three.js is about
   0.7 MB). The roller decides every result (Math.random, as before) and
   hands this the values to show; nothing here decides anything, so the
   history, Live Rolls and Friendly rolls are untouched.

   Dice and looks are data, so new ones are one entry each:
     DICE[id]   = { shape, labels, read: 'face' | 'vertex', size }
       shape: 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' (a geometry
       below); labels: the numbers in face order (vertex order for a d4);
       read 'vertex': the number at the top corner counts (a d4).
     STYLES[id] = { body(), ink, glow, font, floor(), lit, ... }
   registerDie() / registerStyle() add more (custom dice).

   createTray(host, { style }) -> {
     roll([{ die, value }], style?) -> Promise (resolves once they settle;
       v3.40.1: a real throw, cannon-es physics -- see roll()),
     show([{ die, value }], style?) -- the same dice, at rest, no tumble,
     setStyle(id), resize(), destroy() }
   Rendering runs only while dice move; at rest one frame is drawn and the
   loop stops. */
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
import { RoundedBoxGeometry } from './vendor/three/RoundedBoxGeometry.js';
import { ConvexGeometry } from './vendor/three/ConvexGeometry.js';
import { toCreasedNormals } from './vendor/three/BufferGeometryUtils.js';
import * as CANNON from './vendor/cannon/cannon-es.min.js';

/* ── procedural textures (made once per page, on first use) ── */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// Smooth value noise, several octaves, tiling, into [0, 1].
function noise(N, octaves, seed) {
  const r = rng(seed), out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const G = 4 << o, S = G + 1, g = new Float32Array(S * S);
    for (let i = 0; i < g.length; i++) g[i] = r();
    for (let x = 0; x <= G; x++) g[G * S + x] = g[x];
    for (let y = 0; y <= G; y++) g[y * S + G] = g[y * S];
    for (let y = 0; y < N; y++) {
      const fy = y / N * G, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < N; x++) {
        const fx = x / N * G, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
        const a = g[iy * S + ix], b = g[iy * S + ix + 1], c = g[(iy + 1) * S + ix], d = g[(iy + 1) * S + ix + 1];
        out[y * N + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy);
      }
    }
    tot += amp; amp *= .55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function canvasTex(N, paint, srgb) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  paint(c.getContext('2d'), N);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
function pixels(g, N, f) {
  const img = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const p = f(i); img.data[i * 4] = p[0]; img.data[i * 4 + 1] = p[1]; img.data[i * 4 + 2] = p[2]; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
}
const once = (f) => { let v; return () => v || (v = f()); };
const T = 512;
const nz = once(() => ({ big: noise(T, 5, 7), fine: noise(T, 7, 31), grain: noise(T, 8, 99) }));
// Aged bone: warm ivory, faint streaks one way, pores.
const ivoryMap = once(() => canvasTex(T, (g) => { const n = nz(); pixels(g, T, i => {
  const y = (i / T) | 0, streak = .5 + .5 * Math.sin(y * .09 + n.big[i] * 9);
  const k = .84 + .12 * n.big[i] + .05 * streak - (n.grain[i] > .76 ? .08 : 0);
  return [226 * k, 208 * k, 172 * k]; }); }, true));
const ivoryRough = once(() => canvasTex(T, (g) => { const n = nz(); pixels(g, T, i => { const v = 90 + 70 * n.fine[i] + (n.grain[i] > .8 ? 60 : 0); return [v, v, v]; }); }));
const microBump = once(() => canvasTex(T, (g) => { const n = nz(); pixels(g, T, i => { const v = 128 + 110 * (n.grain[i] - .5); return [v, v, v]; }); }));
// Pebbled leather, darker in the worn middle.
const leatherMap = once(() => canvasTex(T, (g) => { const a = noise(T, 6, 5), b = noise(T, 8, 17); pixels(g, T, i => {
  const x = i % T, y = (i / T) | 0, d = Math.hypot(x / T - .5, y / T - .5), k = .72 + .25 * a[i] + .18 * (b[i] - .5) - .35 * d;
  return [92 * k, 60 * k, 40 * k]; }); }, true));
const leatherBump = once(() => canvasTex(T, (g) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, T, T); const r = rng(3);
  for (let i = 0; i < 7000; i++) { const x = r() * T, y = r() * T, s = 1.5 + r() * 3; const gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, 'rgba(200,200,200,.55)'); gr.addColorStop(1, 'rgba(60,60,60,0)'); g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2); }
}));
// A rubber mat: near-black, fine tooth, a faint printed grid.
const matMap = once(() => canvasTex(T, (g) => { const a = noise(T, 7, 11); pixels(g, T, i => { const k = .8 + .3 * a[i]; return [9 * k, 16 * k, 11 * k]; });
  g.strokeStyle = 'rgba(92,255,149,.07)'; g.lineWidth = 1;
  for (let i = 0; i <= T; i += 24) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, T); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(T, i); g.stroke(); } }, true));
const matBump = once(() => canvasTex(T, (g) => { const a = noise(T, 8, 41); pixels(g, T, i => { const v = 128 + 120 * (a[i] - .5); return [v, v, v]; }); }));
// 2026-12-11: the looks added with the skin picker.
function strokes(g, r, n, col, len, step) { for (let i = 0; i < n; i++) { g.strokeStyle = col; g.globalAlpha = .2 + r() * .5; g.lineWidth = .5 + r() * 2.2; g.beginPath(); let x = r() * T, y = r() * T; g.moveTo(x, y);
  for (let k = 0; k < len; k++) { x += (r() - .5) * step; y += (r() - .5) * step; g.quadraticCurveTo(x + (r() - .5) * 40, y + (r() - .5) * 40, x, y); } g.stroke(); } g.globalAlpha = 1; }
const veined = (base, vein, seed) => canvasTex(T, (g) => { g.fillStyle = base; g.fillRect(0, 0, T, T); strokes(g, rng(seed), 90, vein, 6, 90); }, true);
// Flecks of colour in a stone (bloodstone).
const speckled = (base, dots, n, seed) => canvasTex(T, (g) => { g.fillStyle = base; g.fillRect(0, 0, T, T); const r = rng(seed);
  for (let i = 0; i < n; i++) { g.fillStyle = dots[(r() * dots.length) | 0]; g.globalAlpha = .25 + r() * .6; g.beginPath(); g.arc(r() * T, r() * T, 1 + r() * 4, 0, 7); g.fill(); } g.globalAlpha = 1; }, true);
// Swirled phenolic (bakelite).
const swirled = (cols, seed) => canvasTex(T, (g) => { const r = rng(seed); g.fillStyle = cols[0]; g.fillRect(0, 0, T, T);
  for (let i = 0; i < 260; i++) { g.strokeStyle = cols[1 + ((r() * (cols.length - 1)) | 0)]; g.globalAlpha = .08 + r() * .18; g.lineWidth = 2 + r() * 14; g.beginPath(); let x = r() * T, y = r() * T; g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (r() - .5) * 160; y += (r() - .5) * 160; g.quadraticCurveTo(x + (r() - .5) * 90, y + (r() - .5) * 90, x, y); } g.stroke(); } g.globalAlpha = 1; }, true);
// Brushed metal, as a roughness map.
const brushed = (seed) => canvasTex(T, (g) => { g.fillStyle = '#888'; g.fillRect(0, 0, T, T); const r = rng(seed);
  for (let i = 0; i < 2200; i++) { const y = r() * T; g.strokeStyle = r() > .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.08)'; g.lineWidth = .5 + r(); g.beginPath(); g.moveTo(0, y); g.lineTo(T, y + (r() - .5) * 6); g.stroke(); } });
// Cloth: felt or baize.
const felt = (col, seed) => canvasTex(T, (g) => { g.fillStyle = col; g.fillRect(0, 0, T, T); const r = rng(seed);
  for (let i = 0; i < 26000; i++) { g.fillStyle = r() > .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.09)'; g.fillRect(r() * T, r() * T, 1.4, 1.4); } }, true);
const walnut = once(() => canvasTex(T, (g) => { const r = rng(5);
  for (let y = 0; y < T; y++) { const k = .75 + .2 * Math.sin(y * .07 + Math.sin(y * .013) * 4) + .06 * (r() - .5); g.fillStyle = `rgb(${74 * k | 0},${44 * k | 0},${24 * k | 0})`; g.fillRect(0, y, T, 1); } }, true));
const steelTable = once(() => canvasTex(T, (g) => { g.fillStyle = '#2a2d2f'; g.fillRect(0, 0, T, T); const r = rng(6);
  for (let i = 0; i < 9000; i++) { g.fillStyle = r() > .5 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.06)'; g.fillRect(r() * T, r() * T, 2, 2); }
  g.strokeStyle = 'rgba(200,40,30,.05)'; for (let i = 0; i <= T; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, T); g.stroke(); } }, true));
// A ritual circle on a dark floor: rings, a seven-pointed star, made-up marks.
const ritual = once(() => canvasTex(1024, (g) => { const N = 1024, r = rng(24), c = N / 2; g.fillStyle = '#08070c'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 14000; i++) { g.fillStyle = r() > .5 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.1)'; g.fillRect(r() * N, r() * N, 2, 2); }
  g.strokeStyle = 'rgba(160,110,255,.16)'; g.lineWidth = 2; [420, 380, 240].forEach(R => { g.beginPath(); g.arc(c, c, R, 0, 7); g.stroke(); });
  for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; g.save(); g.translate(c + Math.cos(a) * 400, c + Math.sin(a) * 400); g.rotate(a); g.beginPath(); const t = (r() * 4) | 0;
    if (t === 0) { g.moveTo(-8, -10); g.lineTo(8, 10); g.moveTo(8, -10); g.lineTo(-8, 10); } else if (t === 1) g.arc(0, 0, 8, 0, 5);
    else if (t === 2) { g.moveTo(0, -12); g.lineTo(0, 12); g.moveTo(-8, 0); g.lineTo(8, -8); } else { g.moveTo(-10, 8); g.lineTo(0, -10); g.lineTo(10, 8); }
    g.stroke(); g.restore(); }
  for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 - Math.PI / 2, b = ((k + 3) % 7) / 7 * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.moveTo(c + Math.cos(a) * 380, c + Math.sin(a) * 380); g.lineTo(c + Math.cos(b) * 380, c + Math.sin(b) * 380); g.stroke(); }
}, true));
const contactTex = once(() => canvasTex(128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,.75)'); r.addColorStop(.45, 'rgba(0,0,0,.35)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }));

/* ── looks ── */
export const STYLES = {
  // Aged bone with engraved, inked numbers, on stitched leather, a warm lamp.
  ivory: {
    body: () => new THREE.MeshPhysicalMaterial({ map: ivoryMap(), roughnessMap: ivoryRough(), roughness: .55, bumpMap: microBump(), bumpScale: .9,
      clearcoat: .55, clearcoatRoughness: .28, sheen: .6, sheenColor: new THREE.Color(0xfff1d6), sheenRoughness: .6, envMapIntensity: .9 }),
    ink: '#14100b', glow: false, font: '700 {S}px "DejaVu Serif", Georgia, "Times New Roman", serif',
    floor: () => ({ map: leatherMap(), bumpMap: leatherBump(), bumpScale: 2.2, roughness: .72 }),
    exposure: .78, env: .35, lamp: { color: 0xffd2a0, power: 230, pos: [-5.5, 8, 4] }, fill: [0x9fb4d0, .25],
    lit: { ink: '#c26a00', halo: 'rgba(255,160,30,.85)', solid: true, lamp: 0xffc46a }
  },
  // Green glass, glowing numbers, on a dark mat, a cool lamp and a green back light.
  glass: {
    body: () => new THREE.MeshPhysicalMaterial({ color: 0xd6ffe2, transmission: 1, thickness: .9, ior: 1.5, roughness: .2, attenuationColor: new THREE.Color(0x3fbf6c),
      attenuationDistance: 2.6, clearcoat: .6, clearcoatRoughness: .22, specularIntensity: .7, envMapIntensity: 1.2, bumpMap: microBump(), bumpScale: .08 }),
    ink: '#9dffb8', glow: true, font: '700 {S}px "DejaVu Sans Mono", "JetBrains Mono", Menlo, monospace',
    floor: () => ({ map: matMap(), bumpMap: matBump(), bumpScale: 1.2, roughness: .9 }),
    exposure: 1.15, env: .18, lamp: { color: 0xe8fff0, power: 170, pos: [-7, 5.5, 1] }, fill: [0x2f6a46, .6],
    back: { color: 0x8dffb0, power: 120, pos: [3, 1.1, -7] },
    lit: { ink: '#c8ffd8', halo: 'rgba(150,255,190,1)', lamp: 0x7dffa8 }
  },
  // 2026-12-11. lit: the rolled number's glow (ink, halo, painted rather than
  // added on a light body, the small lamp over it).
  // Blued steel, silver-filled numbers, on armoury felt.
  gunmetal: {
    body: () => new THREE.MeshPhysicalMaterial({ color: 0x3a3f45, metalness: .9, roughness: .32, roughnessMap: brushed(3), clearcoat: .3, envMapIntensity: 1.3 }),
    ink: '#e8ecef', glow: false, font: '700 {S}px "DejaVu Sans Mono", "JetBrains Mono", Menlo, monospace',
    floor: () => ({ map: felt('#1d2a22', 4), roughness: .95 }),
    exposure: 1, env: .75, lamp: { color: 0xfff2e0, power: 240, pos: [-5.5, 8, 4] }, fill: [0x9fb4d0, .4],
    lit: { ink: '#fff3c8', halo: 'rgba(255,200,90,.95)', lamp: 0xffd27a }
  },
  // Oxblood phenolic, cream-filled numbers, on a walnut desk.
  bakelite: {
    body: () => new THREE.MeshPhysicalMaterial({ map: swirled(['#5a1410', '#3a0a08', '#7a2a1a', '#2a0705'], 7), roughness: .28, clearcoat: .9, clearcoatRoughness: .12, envMapIntensity: .9 }),
    ink: '#f0e2c0', glow: false, font: '700 {S}px "DejaVu Serif", Georgia, "Times New Roman", serif',
    floor: () => ({ map: walnut(), roughness: .55 }),
    exposure: .9, env: .45, lamp: { color: 0xffd8a8, power: 230, pos: [-5.5, 8, 4] }, fill: [0x9fb4d0, .25],
    lit: { ink: '#ffe9b0', halo: 'rgba(255,180,70,.95)', lamp: 0xffc46a }
  },
  // Matte black, red numbers that glow, on a steel table.
  redacted: {
    body: () => new THREE.MeshPhysicalMaterial({ color: 0x111111, roughness: .62, clearcoat: .15, envMapIntensity: .6 }),
    ink: '#ff4a3a', halo: 'rgba(255,40,20,.95)', glow: true, font: '400 {S}px "Special Elite", "Courier Prime", "Courier New", monospace',
    floor: () => ({ map: steelTable(), roughness: .6, metalness: .4 }),
    exposure: 1.05, env: .3, lamp: { color: 0xfff0e8, power: 180, pos: [-7, 5.5, 1] }, fill: [0x6a2020, .5],
    back: { color: 0xff5040, power: 110, pos: [3, 1.1, -7] },
    lit: { ink: '#ffd0c4', halo: 'rgba(255,50,30,1)', lamp: 0xff4030 }
  },
  // Tarnished brass, black-filled numbers, on green baize.
  brass: {
    body: () => new THREE.MeshPhysicalMaterial({ color: 0xb08a3c, metalness: 1, roughness: .38, roughnessMap: brushed(8), envMapIntensity: 1.2 }),
    ink: '#0d0802', glow: false, flat: true, font: '700 {S}px "DejaVu Serif", Georgia, "Times New Roman", serif',
    floor: () => ({ map: felt('#173a26', 9), roughness: .95 }),
    exposure: .95, env: .8, lamp: { color: 0xffe0b0, power: 220, pos: [-5.5, 8, 4] }, fill: [0x9fb4d0, .35],
    lit: { ink: '#8a1400', halo: 'rgba(255,110,30,.85)', solid: true, lamp: 0xffa040 }
  },
  // Dark green stone with red flecks, gold numbers, on slate.
  bloodstone: {
    body: () => new THREE.MeshPhysicalMaterial({ map: speckled('#12301f', ['#8a1a12', '#b02818', '#2a5a3a', '#0a1a10'], 2600, 11), roughness: .25, clearcoat: .8, clearcoatRoughness: .15, envMapIntensity: .9 }),
    ink: '#e6c46a', glow: false, font: '700 {S}px "DejaVu Serif", Georgia, "Times New Roman", serif',
    floor: () => ({ map: felt('#24282c', 12), roughness: .85 }),
    exposure: 1, env: .5, lamp: { color: 0xfff0d8, power: 230, pos: [-5.5, 8, 4] }, fill: [0x9fb4d0, .3],
    lit: { ink: '#fff0b0', halo: 'rgba(255,200,80,.95)', lamp: 0xffd27a }
  },
  // Smoky amber glass, numbers that glow gold, on leather.
  amber: {
    body: () => new THREE.MeshPhysicalMaterial({ color: 0xffd9a0, transmission: 1, thickness: .9, ior: 1.5, roughness: .18, attenuationColor: new THREE.Color(0xb05a10), attenuationDistance: 1.6, clearcoat: .6, envMapIntensity: 1.1 }),
    ink: '#ffe2a0', halo: 'rgba(255,170,40,.95)', glow: true, font: '700 {S}px "DejaVu Sans Mono", "JetBrains Mono", Menlo, monospace',
    floor: () => ({ map: felt('#2a1a10', 13), roughness: .8 }),
    exposure: 1.1, env: .2, lamp: { color: 0xfff0d8, power: 170, pos: [-7, 5.5, 1] }, fill: [0x6a4a20, .5],
    back: { color: 0xffb050, power: 120, pos: [3, 1.1, -7] },
    lit: { ink: '#fff6dc', halo: 'rgba(255,170,40,1)', lamp: 0xffb040 }
  },
  // Eldritch Horror: black glass with violet veins that glow, violet
  // numbers, on a ritual circle.
  void: {
    body: () => new THREE.MeshPhysicalMaterial({ map: veined('#07050b', '#9a5cff', 23), emissiveMap: veined('#000', '#7a3cff', 23), emissive: 0xffffff, emissiveIntensity: .5,
      roughness: .1, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.3 }),
    ink: '#d8b8ff', halo: 'rgba(150,80,255,1)', glow: true, font: '400 {S}px "Special Elite", "Courier Prime", "Courier New", monospace',
    floor: () => ({ map: ritual(), roughness: .9 }),
    exposure: 1.1, env: .35, lamp: { color: 0xe8e0ff, power: 160, pos: [-7, 5.5, 1] }, fill: [0x3a1a6a, .6],
    back: { color: 0xa060ff, power: 120, pos: [3, 1.1, -7] },
    lit: { ink: '#f4ecff', halo: 'rgba(170,90,255,1)', lamp: 0xa060ff }
  }
};
export function registerStyle(id, def) { STYLES[id] = def; }

/* ── dice ── */
const PHI = (1 + Math.sqrt(5)) / 2;
const V = (a) => a.map(p => new THREE.Vector3(p[0], p[1], p[2]));
const range = (n, from) => Array.from({ length: n }, (_, i) => String(i + (from || 1)));
export const DICE = {
  d4: { shape: 'd4', labels: range(4), read: 'vertex', size: 1.35 },
  d6: { shape: 'd6', labels: range(6), size: 1 },
  d8: { shape: 'd8', labels: range(8), size: 1.2 },
  d10: { shape: 'd10', labels: ['0', '2', '4', '6', '8', '1', '3', '5', '7', '9'], size: 1 },
  d10t: { shape: 'd10', labels: ['00', '20', '40', '60', '80', '10', '30', '50', '70', '90'], size: 1 },
  d12: { shape: 'd12', labels: range(12), size: 1.15 },
  d20: { shape: 'd20', labels: range(20), size: 1.25 }
};
export function registerDie(id, def) { DICE[id] = def; }

// Each shape: its corners, scaled to `size`, and its faces (corner lists,
// any order) -- found from the hull unless given.
function shapeOf(name) {
  const s = SHAPES[name] || (SHAPES[name] = buildShape(name));
  return s;
}
const SHAPES = {};
function buildShape(name) {
  let verts, faces;
  if (name === 'd10') {
    const h = 1.05, e = .111, R = 1.08, ring = [];
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; ring.push(new THREE.Vector3(R * Math.cos(a), k % 2 ? -e : e, R * Math.sin(a))); }
    const top = new THREE.Vector3(0, h, 0), bot = new THREE.Vector3(0, -h, 0);
    verts = [top, bot, ...ring]; faces = [];
    for (let j = 0; j < 5; j++) faces.push({ pts: [top, ring[2 * j], ring[2 * j + 1], ring[(2 * j + 2) % 10]], apex: top, far: ring[2 * j + 1] });
    for (let j = 0; j < 5; j++) faces.push({ pts: [bot, ring[2 * j + 1], ring[(2 * j + 2) % 10], ring[(2 * j + 3) % 10]], apex: bot, far: ring[(2 * j + 2) % 10] });
  } else {
    const raw = {
      d4: [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]],
      d8: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
      d12: [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1],
        [0, 1 / PHI, PHI], [0, 1 / PHI, -PHI], [0, -1 / PHI, PHI], [0, -1 / PHI, -PHI], [1 / PHI, PHI, 0], [1 / PHI, -PHI, 0], [-1 / PHI, PHI, 0], [-1 / PHI, -PHI, 0],
        [PHI, 0, 1 / PHI], [PHI, 0, -1 / PHI], [-PHI, 0, 1 / PHI], [-PHI, 0, -1 / PHI]],
      d20: [[0, 1, PHI], [0, 1, -PHI], [0, -1, PHI], [0, -1, -PHI], [1, PHI, 0], [1, -PHI, 0], [-1, PHI, 0], [-1, -PHI, 0], [PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, 1], [-PHI, 0, -1]]
    }[name];
    verts = V(raw); const R = verts[0].length(); verts.forEach(v => v.multiplyScalar(1 / R));
    faces = facesOf(verts);
  }
  faces.forEach(f => {
    f.n = new THREE.Vector3(); const c = new THREE.Vector3();
    f.pts.forEach(p => c.add(p)); c.multiplyScalar(1 / f.pts.length); f.c = c;
    if (f.n0) f.n.copy(f.n0);
    else for (let i = 0; i < f.pts.length; i++) { const a = f.pts[i], b = f.pts[(i + 1) % f.pts.length]; f.n.add(new THREE.Vector3((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y))); }
    f.n.normalize(); if (f.n.dot(c) < 0) f.n.negate();
    // the size a number may take: the face's inner radius
    f.r = Math.min(...f.pts.map((p, i) => { const q = f.pts[(i + 1) % f.pts.length], e = new THREE.Vector3().subVectors(q, p).normalize(); const w = new THREE.Vector3().subVectors(c, p); return w.sub(e.multiplyScalar(w.dot(e))).length(); }));
  });
  return { verts, faces };
}
// Group a convex solid's hull triangles into its flat faces.
function facesOf(verts) {
  const geo = new ConvexGeometry(verts), p = geo.attributes.position, faces = [];
  for (let i = 0; i < p.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    let f = faces.find(x => x.n0.dot(n) > .999);
    if (!f) faces.push(f = { n0: n, pts: [] });
    [a, b, c].forEach(v => { const o = verts.find(w => w.distanceTo(v) < 1e-4); if (o && !f.pts.includes(o)) f.pts.push(o); });
  }
  geo.dispose();
  // corners in order round the face
  faces.forEach(f => {
    const c = new THREE.Vector3(); f.pts.forEach(q => c.add(q)); c.multiplyScalar(1 / f.pts.length);
    const u = new THREE.Vector3().subVectors(f.pts[0], c).normalize(), w = new THREE.Vector3().crossVectors(f.n0, u);
    f.pts.sort((a, b) => { const da = new THREE.Vector3().subVectors(a, c), db = new THREE.Vector3().subVectors(b, c); return Math.atan2(da.dot(w), da.dot(u)) - Math.atan2(db.dot(w), db.dot(u)); });
  });
  return faces;
}

// Box-projected UVs for a hull (it has none), so the textures land.
function boxUV(geo, scale) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = [];
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.push(p.getZ(i) * scale, p.getY(i) * scale); else if (ay >= az) uv.push(p.getX(i) * scale, p.getZ(i) * scale); else uv.push(p.getX(i) * scale, p.getY(i) * scale);
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}
// Softened edges: the hull of small spheres at the corners.
const BODIES = {};
function bodyGeo(name, size) {
  const key = name + '@' + size;
  if (BODIES[key]) return BODIES[key];
  let geo;
  if (name === 'd6') geo = new RoundedBoxGeometry(1.5 * size, 1.5 * size, 1.5 * size, 6, .2 * size);
  else {
    const r = .09 * size, ico = new THREE.IcosahedronGeometry(r, 2).attributes.position, pts = [];
    shapeOf(name).verts.forEach(v0 => { const v = v0.clone().multiplyScalar(size), c = v.clone().multiplyScalar(1 - r * 1.6 / v.length());
      for (let i = 0; i < ico.count; i++) pts.push(new THREE.Vector3(ico.getX(i), ico.getY(i), ico.getZ(i)).add(c)); });
    geo = toCreasedNormals(new ConvexGeometry(pts), .55); boxUV(geo, .5);
  }
  return (BODIES[key] = geo);
}

// An engraved, ink-filled number (or a glowing one on glass).
const NUMS = {};
function numTex(text, st, styleId) {
  const key = styleId + ':' + text;
  if (NUMS[key]) return NUMS[key];
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = st.font.replace('{S}', text.length > 1 ? 104 : 138);
  const y = 134;
  if (!st.glow && !st.flat) {
    g.fillStyle = 'rgba(255,248,230,.55)'; g.fillText(text, 129.5, y + 2.5);
    g.fillStyle = 'rgba(60,40,20,.55)'; g.fillText(text, 126.5, y - 2);
    g.fillStyle = st.ink; g.fillText(text, 128, y);
  } else if (!st.glow) { g.fillStyle = st.ink; g.fillText(text, 128, y); g.lineWidth = 3; g.strokeStyle = st.ink; g.strokeText(text, 128, y);
  } else {
    g.shadowColor = st.halo || 'rgba(120,255,160,.95)'; g.shadowBlur = 22; g.fillStyle = st.ink; g.fillText(text, 128, y);
    g.shadowBlur = 6; g.fillText(text, 128, y);
  }
  if (text === '6' || text === '9') { g.shadowBlur = 0; g.fillStyle = st.ink; g.fillRect(100, 208, 56, 9); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  // a web font not loaded yet (Special Elite): draw with the fallback now, but not for keeps
  let ready = true; try { ready = !document.fonts || document.fonts.check(g.font); } catch (e) { /* old browser */ }
  return ((ready ? NUMS : {})[key] = st.glow ? new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, blending: st.solid ? THREE.NormalBlending : THREE.AdditiveBlending })
    : new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: .75, polygonOffset: true, polygonOffsetFactor: -2 }));
}
const PLANE = new THREE.PlaneGeometry(1, 1);
function numeral(text, size, st, styleId) { const m = new THREE.Mesh(PLANE, numTex(text, st, styleId)); m.scale.set(size, size, 1); return m; }
function orient(m, n, up) { m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, n), up, n)); }

// One die: { group, top: { n, up } for each value, radius }.
function makeDie(id, st, styleId, mat) {
  // grp is where the die is (the physics body); core, inside it, carries
  // the numbering and turns by one of the die's own symmetries so the
  // chosen number ends up where the throw landed (see roll()).
  const def = DICE[id], size = def.size || 1, grp = new THREE.Group(), core = new THREE.Group(), tops = {};
  grp.add(core);
  const body = new THREE.Mesh(bodyGeo(def.shape, size), mat); body.castShadow = true; body.receiveShadow = true; core.add(body);
  const sym = def.shape === 'd6' ? 4 : def.shape === 'd12' ? 5 : (def.shape === 'd8' || def.shape === 'd20') ? 3 : 1;
  const put = (m, at, n) => {
    const ray = new THREE.Raycaster(at.clone().addScaledVector(n, 3), n.clone().negate()), hit = ray.intersectObject(body)[0];
    m.position.copy(hit ? hit.point : at).addScaledVector(n, .003); m.userData.num = true; m.userData.sym = sym; core.add(m);
  };
  if (def.shape === 'd6') {
    // [normal, the way its number's top points, which label]: opposite sides add to 7
    const F = [[[0, 1, 0], [0, 0, -1], 0], [[0, -1, 0], [0, 0, 1], 5], [[1, 0, 0], [0, 1, 0], 1], [[-1, 0, 0], [0, 1, 0], 4], [[0, 0, 1], [0, 1, 0], 2], [[0, 0, -1], [0, 1, 0], 3]];
    F.forEach(([nn, uu, li]) => {
      const n = new THREE.Vector3(...nn), up = new THREE.Vector3(...uu), lab = def.labels[li];
      const m = numeral(lab, 1.05 * size, st, styleId); orient(m, n, up); m.userData.lab = lab;
      put(m, n.clone().multiplyScalar(.75 * size), n); tops[lab] = { n, up };
    });
  } else if (def.read === 'vertex') {
    // a d4: each face carries the three corner numbers; the top corner counts
    const s = shapeOf(def.shape);
    s.faces.forEach(f => f.pts.forEach(p => {
      const lab = def.labels[s.verts.indexOf(p)], at = f.c.clone().lerp(p, .52).multiplyScalar(size);
      const up = new THREE.Vector3().subVectors(p, f.c).projectOnPlane(f.n).normalize();
      const m = numeral(lab, f.r * size * 1.15, st, styleId); orient(m, f.n, up); put(m, at, f.n); m.userData.sym = 0; m.userData.lab = lab;
    }));
    s.verts.forEach((p, i) => { tops[def.labels[i]] = { n: p.clone().normalize(), up: null }; });
  } else {
    const s = shapeOf(def.shape), labs = labelFaces(s.faces, def.labels);
    s.faces.forEach((f, i) => {
      const lab = labs[i], up = def.shape === 'd10' ? new THREE.Vector3().subVectors(f.apex, f.far).projectOnPlane(f.n).normalize()
        : new THREE.Vector3().subVectors(f.pts[0], f.c).projectOnPlane(f.n).normalize();
      const at = def.shape === 'd10' ? f.c.clone().lerp(f.far, .2) : f.c.clone();
      const k = def.shape === 'd10' ? (lab.length > 1 ? .78 : .7) : f.r * (lab.length > 1 ? 1.75 : 1.55);
      const m = numeral(lab, k * size, st, styleId); orient(m, f.n, up); put(m, at.multiplyScalar(size), f.n); m.userData.lab = lab; tops[lab] = { n: f.n.clone(), up };
    });
  }
  return { group: grp, core, tops, def, size, radius: size * (def.shape === 'd6' ? 1.3 : 1.1) };
}

/* ── physics (cannon-es) ── */
// The die's collision shape, and the corners its symmetries must map onto
// each other.
const HULLS = {};
function hullOf(def) {
  const key = def.shape + '@' + (def.size || 1);
  if (HULLS[key]) return HULLS[key];
  const k = def.size || 1;
  if (def.shape === 'd6') {
    const c = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) c.push(new THREE.Vector3(x, y, z).multiplyScalar(.75 * k));
    return (HULLS[key] = { shape: () => new CANNON.Box(new CANNON.Vec3(.75 * k, .75 * k, .75 * k)), corners: c });
  }
  const sh = shapeOf(def.shape), verts = sh.verts.map(v => v.clone().multiplyScalar(k));
  const faces = sh.faces.map(f => {
    const idx = f.pts.map(p => sh.verts.indexOf(p));
    const a = verts[idx[0]], b = verts[idx[1]], c = verts[idx[2]];
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    return n.dot(f.n) < 0 ? idx.reverse() : idx;
  });
  return (HULLS[key] = {
    shape: () => new CANNON.ConvexPolyhedron({ vertices: verts.map(v => new CANNON.Vec3(v.x, v.y, v.z)), faces }),
    corners: verts
  });
}
// A turn of the die onto itself that takes direction `from` to `to`.
function symmetry(corners, from, to) {
  const r0 = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  const eps = corners[0].length() * .02;
  for (let k = 0; k < 120; k++) {
    const q = new THREE.Quaternion().setFromAxisAngle(to.clone().normalize(), k * Math.PI / 60).multiply(r0);
    if (corners.every(c => { const m = c.clone().applyQuaternion(q); return corners.some(o => o.distanceTo(m) < eps); })) return q;
  }
  return r0;
}
// The four walls of what the camera sees of the floor, a little inset.
function floorBounds(cam, want) {
  cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const pts = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => {
    const v = new THREE.Vector3(x, y, .5).unproject(cam), d = v.sub(cam.position).normalize();
    return cam.position.clone().addScaledVector(d, -cam.position.y / d.y);
  });
  const far = Math.min(pts[2].z, pts[3].z), near = Math.max(pts[0].z, pts[1].z);
  const hw = Math.min(Math.abs(pts[2].x), Math.abs(pts[3].x));
  // no further than the area framed for the dice (a far-off camera sees
  // almost to the horizon)
  return { x: Math.min(hw, want.x) - .9, z0: Math.max(far, want.z0) + 1.5, z1: Math.min(near, want.z1) - 1.0 };   // a die's height shows above its spot, most of all at the back; the front keeps clear of the look toggle
}
export function simulate(dice, B) {   // exported for tests
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -42, 0) });
  world.allowSleep = true;
  world.defaultContactMaterial.friction = .3; world.defaultContactMaterial.restitution = .3;
  const mDie = new CANNON.Material('die'), mFloor = new CANNON.Material('floor'), mWall = new CANNON.Material('wall');
  world.addContactMaterial(new CANNON.ContactMaterial(mDie, mFloor, { friction: .32, restitution: .34 }));
  world.addContactMaterial(new CANNON.ContactMaterial(mDie, mWall, { friction: .1, restitution: .55 }));
  world.addContactMaterial(new CANNON.ContactMaterial(mDie, mDie, { friction: .15, restitution: .45 }));
  const plane = (pos, axis, ang, mat) => { const b = new CANNON.Body({ mass: 0, material: mat }); b.addShape(new CANNON.Plane()); b.position.set(...pos); b.quaternion.setFromAxisAngle(new CANNON.Vec3(...axis), ang); world.addBody(b); };
  plane([0, 0, 0], [1, 0, 0], -Math.PI / 2, mFloor);
  plane([-B.x, 0, 0], [0, 1, 0], Math.PI / 2, mWall);
  plane([B.x, 0, 0], [0, 1, 0], -Math.PI / 2, mWall);
  plane([0, 0, B.z0], [0, 1, 0], 0, mWall);
  plane([0, 0, B.z1], [0, 1, 0], Math.PI, mWall);
  plane([0, 9, 0], [1, 0, 0], Math.PI / 2, mWall);   // a lid: nothing leaves the tray
  const side = Math.random() < .5 ? -1 : 1, mid = (B.z0 + B.z1) / 2, span = (B.z1 - B.z0) / 2;
  // They start well apart (overlapping bodies fling each other out): a
  // grid of 2.9 from the throwing side across the tray, a second layer
  // higher up when the tray is full.
  const G = 2.9, cols = Math.max(1, Math.floor((B.x * 2 - .6) / G)), rows = Math.max(1, Math.floor((B.z1 - B.z0 - .6) / G));
  const spots = [];
  for (let layer = 0; spots.length < dice.length; layer++) for (let c = 0; c < cols && spots.length < dice.length + cols * rows; c++) for (let r = 0; r < rows; r++)
    spots.push([side * (B.x - .3 - G / 2 - c * G), 2.2 + layer * G, mid + (r - (rows - 1) / 2) * G]);
  const bodies = dice.map((d, i) => {
    const b = new CANNON.Body({ mass: 1, material: mDie, allowSleep: true, sleepSpeedLimit: .35, sleepTimeLimit: .2, linearDamping: .1, angularDamping: .15 });
    b.addShape(hullOf(d.def).shape());
    const sp = spots[i];
    b.position.set(sp[0] + (Math.random() - .5) * .3, sp[1] + Math.random() * .4, sp[2] + (Math.random() - .5) * .3);
    b.quaternion.setFromEuler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3);
    b.velocity.set(-side * (6 + Math.random() * 5), -1 - Math.random() * 2, (Math.random() - .5) * 4);
    b.angularVelocity.set((Math.random() - .5) * 30, (Math.random() - .5) * 30, (Math.random() - .5) * 30);
    world.addBody(b);
    return b;
  });
  // Recorded at 60 frames a second until every die sleeps (or 5 s).
  const frames = [];
  for (let s = 0; s < 240; s++) {
    world.step(1 / 60);
    frames.push(bodies.map(b => [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w]));
    if (s > 30 && bodies.every(b => b.sleepState === CANNON.Body.SLEEPING)) break;
  }
  return { frames, bodies };
}
// The d10s keep their face order; the rest get opposite faces adding up
// to one more than the count, as on real dice.
function labelFaces(faces, labels) {
  if (faces.length !== labels.length) return labels;
  if (faces.length === 10) return labels;
  const out = new Array(faces.length), N = faces.length; let k = 0;
  faces.forEach((f, i) => {
    if (out[i]) return;
    out[i] = labels[k];
    const j = faces.findIndex((g, jj) => !out[jj] && g.n.dot(f.n) < -.99);
    if (j >= 0) out[j] = labels[N - 1 - k];
    k++;
  });
  return out.map((v, i) => v || labels[i]);
}

/* ── the tray ── */
export function createTray(host, opts) {
  opts = opts || {};
  const canvas = document.createElement('canvas');
  canvas.className = 'd3-canvas';
  canvas.style.cssText = 'display:block;width:100%;height:100%;';
  host.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer), envTex = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  const cam = new THREE.PerspectiveCamera(30, 2, .1, 100);
  let styleId = STYLES[opts.style] ? opts.style : 'glass', scene = null, dice = [], raf = 0, last = null, lastList = null, gone = false;

  function buildScene() {
    const st = STYLES[styleId], sc = new THREE.Scene();
    sc.background = new THREE.Color(0x000000); sc.environment = envTex; sc.environmentIntensity = st.env;
    renderer.toneMappingExposure = st.exposure;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.MeshStandardMaterial(st.floor()));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
    const L = st.lamp, lamp = new THREE.SpotLight(L.color, L.power, 30, .62, .75, 1.6);
    lamp.position.set(...L.pos); lamp.target.position.set(.4, 0, -.2); lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.radius = 9; lamp.shadow.blurSamples = 16; lamp.shadow.bias = -.0004;
    sc.add(lamp, lamp.target);
    const fill = new THREE.DirectionalLight(st.fill[0], st.fill[1]); fill.position.set(5, 4, -4); sc.add(fill);
    if (st.back) { const b = new THREE.SpotLight(st.back.color, st.back.power, 20, .28, .9, 1.5); b.position.set(...st.back.pos); b.target.position.set(0, .7, 0); sc.add(b, b.target); }
    st._mat = st._mat || st.body();
    return sc;
  }
  function size() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false); cam.aspect = w / h; return { w, h };
  }
  // The camera backs off until every die (and room for its tumble) fits.
  function frame(n, rows) {
    const { w, h } = size(), need = Math.max(7.5, Math.min(n, 5) * 2.6 + 1.4), needD = rows * 2.6 + 2.6;
    cam.fov = w / h > 2 ? 26 : 32; cam.updateProjectionMatrix();
    const t = Math.tan(cam.fov * Math.PI / 360), dist = Math.max(need / (2 * t * cam.aspect), needD / (2 * t)) * 1.02;
    const dir = new THREE.Vector3(0, 9, 6.6).normalize();
    cam.position.copy(dir.multiplyScalar(dist)); cam.lookAt(0, .5, -.1);
    framed = { x: Math.max(need / 2 + 1, 4.2), z0: -needD / 2 - 1.2, z1: needD / 2 + .8 };
  }
  let framed = { x: 4.2, z0: -3, z1: 3 };
  function layout(n) {
    const per = n <= 5 ? n : Math.ceil(n / 2), rows = Math.ceil(n / per), out = [];
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / per), col = i % per, inRow = Math.min(per, n - row * per);
      out.push([(col - (inRow - 1) / 2) * 2.6 + (Math.random() - .5) * .35, (row - (rows - 1) / 2) * 2.6 + (Math.random() - .5) * .3]);
    }
    return { pos: out, rows };
  }
  // Final orientation: the value's face (or corner) up, its number turned
  // to read from the viewer, a little off square.
  function restQuat(die, value) {
    const t = die.tops[String(value)] || Object.values(die.tops)[0];
    const q = new THREE.Quaternion().setFromUnitVectors(t.n.clone().normalize(), new THREE.Vector3(0, 1, 0));
    let yaw = (Math.random() - .5) * .7;
    if (t.up) { const u = t.up.clone().applyQuaternion(q); yaw += -(Math.atan2(u.x, u.z) - Math.PI); } else yaw = Math.random() * Math.PI * 2;
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(q);
  }
  // A number on a side facing the viewer never reads upside down.
  // Numbers read the right way: on the top face pointing away from the
  // viewer, on a side facing the viewer upright -- turned only by the
  // face's own symmetry (a quarter on a d6, a third on a d8 or d20, a
  // fifth on a d12), or half round on a d10 side; a d4's corner numbers
  // stay put.
  function tidy(die, q) {
    const qc = q.clone().multiply(die.core.quaternion);
    die.core.children.forEach(m => {
      if (!m.userData.num) return;
      if (!m.userData.q0) m.userData.q0 = m.quaternion.clone(); else m.quaternion.copy(m.userData.q0);
      const wq = qc.clone().multiply(m.quaternion), n = new THREE.Vector3(0, 0, 1).applyQuaternion(wq);
      const top = n.y > .75, front = !top && n.z > .3;
      if (!top && !front) return;
      const want = top ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0), sym = m.userData.sym;
      if (sym === 0) return;
      const steps = sym === 1 ? (top ? 1 : 2) : sym;
      let best = 0, bv = -9;
      for (let k = 0; k < steps; k++) { const u = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), k * 2 * Math.PI / steps).applyQuaternion(wq); const v = u.dot(want); if (v > bv) { bv = v; best = k; } }
      m.rotateZ(best * 2 * Math.PI / steps);
    });
  }
  function restY(group, q) {
    group.quaternion.copy(q); group.position.set(0, 0, 0); group.updateMatrixWorld(true);
    return -new THREE.Box3().setFromObject(group.children[0]).min.y;
  }
  function place(list, style) {
    if (style && STYLES[style] && style !== styleId) { styleId = style; scene = null; }
    if (!scene) scene = buildScene();
    dice.forEach(d => { scene.remove(d.group); scene.remove(d.shadow); });
    const st = STYLES[styleId], L = layout(list.length);
    frame(list.length, L.rows);
    dice = list.map((x, i) => {
      const d = makeDie(DICE[x.die] ? x.die : 'd6', st, styleId, st._mat);
      d.value = String(x.value); d.core.quaternion.identity();
      d.q1 = restQuat(d, x.value); tidy(d, d.q1); d.y1 = restY(d.group, d.q1);
      d.p1 = new THREE.Vector3(L.pos[i][0], d.y1, L.pos[i][1]);
      d.shadow = new THREE.Mesh(new THREE.PlaneGeometry(d.radius * 1.75, d.radius * 1.75), new THREE.MeshBasicMaterial({ map: contactTex(), transparent: true, depthWrite: false }));
      d.shadow.rotation.x = -Math.PI / 2;
      scene.add(d.group, d.shadow);
      return d;
    });
    lastList = list;
  }
  function pose(d, t) {
    // t: 0 thrown .. 1 at rest
    const e = 1 - Math.pow(1 - t, 3);
    const p = d.p0.clone().lerp(d.p1, e);
    const hop = 3 * Math.pow(1 - t, 2) * Math.abs(Math.cos(Math.PI * 2.5 * t));
    p.y = d.p1.y + hop + (d.radius - d.p1.y) * (1 - e) * .6;
    d.group.position.copy(p);
    d.group.quaternion.copy(d.q1).multiply(new THREE.Quaternion().setFromAxisAngle(d.axis, d.spin * (1 - e)));
    d.shadow.position.set(p.x + .12, .004, p.z + .1);
    d.shadow.material.opacity = Math.max(0, 1 - (p.y - d.p1.y) / 2.5);
  }
  function draw() { if (!gone && scene) renderer.render(scene, cam); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  const api = {
    roll(list, style) {
      stop(); place(list, style);
      // Throw them for real, then turn each die's numbering (by one of its
      // own symmetries) so the chosen value sits on the face that landed up.
      // A die left leaning on another (or a wall) is thrown again, unseen,
      // up to a few times: every throw shown ends flat.
      const B = floorBounds(cam, framed);
      // (A crowded tray can take more tries; the best one is kept.)
      let frames = null, bestBad = 1e9;
      for (let tries = 0; tries < 12; tries++) {
        const r = simulate(dice, B);
        const bad = r.bodies.filter((b, i) => {
          const q = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
          return !(Math.max(...Object.values(dice[i].tops).map(t => t.n.clone().normalize().applyQuaternion(q).y)) > .96 && b.position.y < dice[i].radius * 1.3);
        }).length;
        if (bad < bestBad) { bestBad = bad; frames = r.frames; }
        if (!bad) break;
      }
      const end = frames[frames.length - 1];
      dice.forEach((d, i) => {
        const f = end[i], qF = new THREE.Quaternion(f[3], f[4], f[5], f[6]);
        let upKey = null, best = -9;
        Object.keys(d.tops).forEach(k => { const y = d.tops[k].n.clone().applyQuaternion(qF).y; if (y > best) { best = y; upKey = k; } });
        const want = d.tops[d.value] || d.tops[upKey];
        d.core.quaternion.copy(symmetry(hullOf(d.def).corners, want.n, d.tops[upKey].n));
        tidy(d, qF);
      });
      return new Promise(resolve => {
        const t0 = performance.now();
        const at = (k) => dice.forEach((d, i) => {
          const f = frames[k][i];
          d.group.position.set(f[0], f[1], f[2]); d.group.quaternion.set(f[3], f[4], f[5], f[6]);
          d.shadow.position.set(f[0] + .12, .004, f[2] + .1);
          d.shadow.material.opacity = Math.max(0, 1 - (f[1] - d.radius * .7) / 2.5);
        });
        at(0); draw();
        last = resolve;
        const tick = (now) => {
          const k = Math.max(0, Math.min(frames.length - 1, Math.floor((now - t0) / (1000 / 60))));   // a frame's time can be a hair before t0
          at(k); draw();
          if (k >= frames.length - 1) { raf = 0; last = null; resolve(); } else raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      });
    },
    show(list, style) {
      stop(); if (last) { last(); last = null; }
      place(list, style); dice.forEach(d => { d.p0 = d.p1.clone(); d.axis = new THREE.Vector3(0, 1, 0); d.spin = 0; pose(d, 1); }); draw();
    },
    // The rolled numbers light up: the value on each die glows, a small
    // light over it.
    highlight(on) {
      if (!scene) return;
      // each look's own glow: painted on a light body (ivory, brass), added on a dark one
      const st = STYLES[styleId], lit = st.lit || { ink: '#c8ffd8', halo: 'rgba(150,255,190,1)', lamp: 0x7dffa8 };
      dice.forEach(d => {
        if (d.lamp) { d.group.remove(d.lamp); d.lamp = null; }
        d.core.children.forEach(m => {
          if (!m.userData.num) return;
          if (m.userData.mat0) { m.material = m.userData.mat0; m.userData.mat0 = null; }
          if (!on || m.userData.lab !== d.value) return;
          m.userData.mat0 = m.material;
          m.material = numTex(m.userData.lab, { glow: true, solid: !!lit.solid, ink: lit.ink, halo: lit.halo, font: st.font }, styleId + '-lit');
        });
        if (on && dice.length <= 4) { d.lamp = new THREE.PointLight(lit.lamp, 6, 3.2, 2); d.lamp.position.set(0, d.radius * 1.6, 0); d.group.add(d.lamp); }
      });
      draw();
    },
    // Slide the settled dice apart (as if swept by a hand) to clear the
    // middle for the result: w is half the width to clear, in tray units.
    // w: the half-width to clear, as a share of the tray's half-width.
    clearMiddle(w, ms) {
      if (!scene || !dice.length) return Promise.resolve();
      w = (w || .45) * floorBounds(cam, framed).x; ms = ms == null ? 380 : ms;
      // Half the dice to each side (by where they lie), spaced out from the
      // cleared middle and kept inside the tray.
      const xMax = floorBounds(cam, framed).x + .15, all = dice.slice().sort((a, b) => a.group.position.x - b.group.position.x);
      const half = Math.floor(all.length / 2), sides = [[all.slice(0, half).reverse(), -1], [all.slice(half), 1]], moves = [];
      if (all.length === 1) sides[1][0] = [];   // one die: it moves aside, to whichever side is nearer
      if (all.length === 1) sides[all[0].group.position.x < 0 ? 0 : 1][0] = all;
      sides.forEach(([arr, sgn]) => {
        if (!arr.length) return;
        const need = arr.reduce((t, d) => t + d.radius * 1.7, 0), room = Math.max(.5, xMax - w);
        const k = need > room ? room / need : 1;
        let edge = w;
        arr.forEach(d => { const r = d.radius * .85 * k; const x1 = sgn * Math.min(xMax - r, edge + r); edge = Math.abs(x1) + r; moves.push([d, d.group.position.x, x1]); });
      });
      return new Promise(res => {
        const t0 = performance.now();
        const tick = (now) => {
          const t = ms ? Math.max(0, Math.min(1, (now - t0) / ms)) : 1, e = 1 - Math.pow(1 - t, 3);
          moves.forEach(([d, x0, x1]) => { d.group.position.x = x0 + (x1 - x0) * e; d.shadow.position.x = d.group.position.x + .12; });
          draw();
          if (t < 1) raf = requestAnimationFrame(tick); else { raf = 0; res(); }
        };
        raf = requestAnimationFrame(tick);
      });
    },
    setStyle(id) { if (!STYLES[id] || id === styleId) return; styleId = id; scene = null; if (lastList) api.show(lastList); },
    style: () => styleId,
    // for tests: each die's value and how squarely that face (or corner) is up
    _check: () => dice.map(d => { const q = d.group.quaternion.clone().multiply(d.core.quaternion), t = d.tops[d.value];
      return { die: d.def.shape, value: d.value, up: t ? +t.n.clone().normalize().applyQuaternion(q).y.toFixed(3) : null, y: +d.group.position.y.toFixed(2), x: +d.group.position.x.toFixed(2), z: +d.group.position.z.toFixed(2) }; }),
    resize() { if (!scene || raf) return; frame(dice.length || 1, dice.length > 5 ? 2 : 1); draw(); },
    destroy() { gone = true; stop(); if (last) last(); try { ro && ro.disconnect(); } catch (e) { /* gone */ } renderer.dispose(); pmrem.dispose(); canvas.remove(); },
    canvas
  };
  const ro = window.ResizeObserver ? new ResizeObserver(() => api.resize()) : null;
  if (ro) ro.observe(host);
  return api;
}

export function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}
