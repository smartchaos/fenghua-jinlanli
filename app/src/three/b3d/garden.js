import * as THREE from 'three';
import {localPoint,dressCourt} from './court.js';

/* 风华锦澜里 · 地块内园林
   坐标：米；+x 东，+z 南；地面 y = 0；布局坐标由外层适配宗地。
   内容：地面铺装 / 环路 / 围墙 / 集中绿地 / 浮岛嬉水池 / 风雨连廊 / 植栽 / 灯具。
   约定：garden() 提供整块场地地面（y=0），不要再另建地面。 */

const HX = 84, HZ = 125;
const ENTRY = [25, HX, -1, 26];
const Y = { lawn: 0, asphalt: 0.012, dark: 0.024, plaza: 0.036, slab: 0.036, mulch: 0.048 };
const S = { lawn: 1 / 6, asphalt: 1 / 4, dark: 1 / 2.4, plaza: 1 / 2.4, slab: 1 / 2.4, mulch: 1 / 3, wood: 1 / 1.2, stone: 1 / 2.4, hedge: 1 };

/* ------------------------------------------------------------------ 基础工具 */

function mulberry(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function hash3(x, y, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1440662683)) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}

function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, iy, iz), b = hash3(ix + 1, iy, iz), c = hash3(ix, iy + 1, iz), d = hash3(ix + 1, iy + 1, iz);
  const e = hash3(ix, iy, iz + 1), f = hash3(ix + 1, iy, iz + 1), g = hash3(ix, iy + 1, iz + 1), h = hash3(ix + 1, iy + 1, iz + 1);
  const x0 = a + (b - a) * u, x1 = c + (d - c) * u, x2 = e + (f - e) * u, x3 = g + (h - g) * u;
  const y0 = x0 + (x1 - x0) * v, y1 = x2 + (x3 - x2) * v;
  return y0 + (y1 - y0) * w;
}

function valueNoise(size, cells, rnd) {           // 周期值噪声
  const lat = new Float32Array(cells * cells);
  for (let i = 0; i < lat.length; i++) lat[i] = rnd();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = y / size * cells, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
    const y0 = (iy % cells) * cells, y1 = ((iy + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const fx = x / size * cells, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
      const x0 = ix % cells, x1 = (ix + 1) % cells;
      const a = lat[y0 + x0], b = lat[y0 + x1], c = lat[y1 + x0], d = lat[y1 + x1];
      out[y * size + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return out;
}

function fbm(size, cells, oct, seed) {
  const rnd = mulberry(seed), out = new Float32Array(size * size);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = valueNoise(size, cells << o, rnd);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function white(size, seed) {
  const r = mulberry(seed), a = new Float32Array(size * size);
  for (let i = 0; i < a.length; i++) a[i] = r();
  return a;
}

function rectMinus(r, h) {
  const [x0, x1, z0, z1] = r;
  if (!h || h[0] >= x1 || h[1] <= x0 || h[2] >= z1 || h[3] <= z0) return [r];
  const out = [];
  if (h[0] > x0) out.push([x0, h[0], z0, z1]);
  if (h[1] < x1) out.push([h[1], x1, z0, z1]);
  const a = Math.max(x0, h[0]), b = Math.min(x1, h[1]);
  if (h[2] > z0) out.push([a, b, z0, h[2]]);
  if (h[3] < z1) out.push([a, b, h[3], z1]);
  return out;
}

/* ------------------------------------------------------------------ 程序纹理 */

function tex(size, fill, after) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), d = img.data, o = [0, 0, 0];
  for (let i = 0, n = size * size; i < n; i++) {
    fill(i, o);
    d[i * 4] = o[0]; d[i * 4 + 1] = o[1]; d[i * 4 + 2] = o[2]; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  if (after) after(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function wrapped(s, x, y, r, fn) {               // 画布边缘回绕绘制
  for (let ox = -1; ox <= 1; ox++) {
    if ((ox < 0 && x + r < s) || (ox > 0 && x - r >= 0)) continue;
    for (let oy = -1; oy <= 1; oy++) {
      if ((oy < 0 && y + r < s) || (oy > 0 && y - r >= 0)) continue;
      fn(x + ox * s, y + oy * s);
    }
  }
}

function paverTex(size, cols, rows, bond, base, joint, seed, vary, jw, mott) {
  const w = white(size, seed), pr = mulberry(seed * 7 + 1), tone = new Float32Array(cols * rows);
  for (let i = 0; i < tone.length; i++) tone[i] = 1 + (pr() - 0.5) * 2 * vary;
  const pw = size / cols, ph = size / rows;
  return tex(size, (i, o) => {
    const x = i % size, y = (i / size) | 0, row = (y / ph) | 0;
    let xx = x + (bond && (row & 1) ? pw / 2 : 0);
    if (xx >= size) xx -= size;
    let k = tone[row * cols + ((xx / pw) | 0)];
    let c = base;
    if ((xx % pw) < jw || (y % ph) < jw) c = joint;
    else {
      const v = w[i];
      if (v < 0.07) k *= 0.76; else if (v > 0.94) k *= 1.1;
      k *= 0.95 + v * 0.1;
      if (mott) k *= 0.9 + mott[i] * 0.2;
    }
    o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k;
  });
}

function makeTextures() {
  const T = {};

  { // 草地
    const n = fbm(1024, 4, 5, 101), w = white(1024, 102);
    T.grass = tex(1024, (i, o) => {
      const t = n[i] * 0.7 + w[i] * 0.3, k = 0.8 + w[(i * 7 + 13) % w.length] * 0.35;
      o[0] = (44 + 62 * t) * k; o[1] = (82 + 58 * t) * k; o[2] = (28 + 30 * t) * k;
    }, (ctx, s) => {
      const r = mulberry(5);
      ctx.lineWidth = 1;
      for (let i = 0; i < 26000; i++) {
        const x = r() * s, y = r() * s, l = 3 + r() * 7, a = (r() - 0.5) * 1.3;
        const dx = Math.sin(a) * l, dy = -Math.cos(a) * l, g = 96 + r() * 78;
        ctx.strokeStyle = `rgba(${(g * 0.58) | 0},${g | 0},${(g * 0.32) | 0},0.5)`;
        wrapped(s, x, y, l, (X, Y) => { ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + dx, Y + dy); ctx.stroke(); });
      }
    });
  }

  { // 沥青
    const n = fbm(512, 4, 4, 201), w = white(512, 202);
    T.asphalt = tex(512, (i, o) => {
      const v = w[i], k = 0.9 + n[i] * 0.22;
      const c=(v < .035 ? 68 : 13+v*14)*k;
      o[0]=c;o[1]=c+1;o[2]=c+2;
    });
  }

  T.plaza = paverTex(1024, 4, 4, false, [201, 197, 189], [142, 138, 131], 301, 0.035, 3);          // 芝麻白 600×600
  T.slab = paverTex(1024, 2, 4, true, [190, 186, 178], [136, 132, 126], 311, 0.03, 3);            // 1200×600 错缝
  T.dark = paverTex(1024, 4, 8, true, [104, 101, 98], [70, 68, 66], 321, 0.05, 3);                // 600×300 深灰
  T.clad = paverTex(512, 2, 4, true, [182, 174, 160], [128, 122, 112], 331, 0.04, 2, fbm(512, 4, 4, 332)); // 石材干挂

  { // 树皮覆盖土
    const n = fbm(512, 8, 4, 401), w = white(512, 402);
    T.mulch = tex(512, (i, o) => {
      const k = 0.7 + n[i] * 0.6 + (w[i] - 0.5) * 0.2;
      o[0] = 74 * k; o[1] = 55 * k; o[2] = 41 * k;
    }, (ctx, s) => {
      const r = mulberry(403);
      ctx.lineWidth = 2;
      for (let i = 0; i < 5200; i++) {
        const x = r() * s, y = r() * s, a = r() * 6.28, l = 3 + r() * 7, v = 50 + r() * 60;
        ctx.strokeStyle = `rgba(${v | 0},${(v * 0.74) | 0},${(v * 0.55) | 0},0.6)`;
        wrapped(s, x, y, l, (X, Y) => { ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); ctx.stroke(); });
      }
    });
  }

  { // 木平台（板条沿 x）
    const size = 512, rows = 8, ph = size / rows, w = white(size, 77), r = mulberry(78);
    const tone = [], off = [], line = [];
    for (let p = 0; p < rows; p++) {
      tone.push(0.86 + r() * 0.28); off.push(r() * size);
      const a = new Float32Array(size);
      let v = r(), v2 = r();
      for (let x = 0; x < size; x++) {
        const t = (x % 32) / 32;
        if (x % 32 === 0) { v = v2; v2 = r(); }
        const e = t * t * (3 - 2 * t);
        a[x] = v + (v2 - v) * e;
      }
      line.push(a);
    }
    T.deck = tex(size, (i, o) => {
      const x = i % size, y = (i / size) | 0, p = (y / ph) | 0;
      let k = tone[p] * (0.84 + line[p][x] * 0.26) * (0.96 + w[i] * 0.08);
      if ((y % ph) < 2 || Math.abs(x - off[p]) < 1) k *= 0.5;
      o[0] = 152 * k; o[1] = 112 * k; o[2] = 76 * k;
    });
  }

  { // 绿篱
    const w = white(256, 31);
    T.hedge = tex(256, (i, o) => {
      const k = 0.8 + w[i] * 0.4;
      o[0] = 36 * k; o[1] = 70 * k; o[2] = 30 * k;
    }, (ctx, s) => {
      const r = mulberry(32), pal = ['#2c5424', '#3c6e2e', '#4f8a3a', '#244a1e', '#5f9a44'];
      ctx.globalAlpha = 0.75;
      for (let i = 0; i < 2400; i++) {
        const x = r() * s, y = r() * s, rad = 2 + r() * 4, rot = r() * 3;
        ctx.fillStyle = pal[(r() * pal.length) | 0];
        wrapped(s, x, y, rad, (X, Y) => { ctx.beginPath(); ctx.ellipse(X, Y, rad, rad * 0.6, rot, 0, 6.2832); ctx.fill(); });
      }
    });
  }

  { // 树冠 / 灌木叶簇（亮度图，色相由实例色决定）
    const w = white(256, 41);
    T.leaf = tex(256, (i, o) => {
      const k = 196 + w[i] * 40;
      o[0] = k; o[1] = k; o[2] = k;
    }, (ctx, s) => {
      const r = mulberry(42);
      ctx.globalAlpha = 0.8;
      for (let i = 0; i < 2600; i++) {
        const x = r() * s, y = r() * s, rad = 1.5 + r() * 3.2, v = (140 + r() * 115) | 0, rot = r() * 3;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        wrapped(s, x, y, rad, (X, Y) => { ctx.beginPath(); ctx.ellipse(X, Y, rad, rad * 0.55, rot, 0, 6.2832); ctx.fill(); });
      }
    });
  }

  { // 树皮
    const n = fbm(128, 16, 3, 55), w = white(128, 56);
    T.bark = tex(128, (i, o) => {
      const x = i % 128, y = (i / 128) | 0, k = 0.62 + n[((y >> 3) % 128) * 128 + x] * 0.55 + w[i] * 0.15;
      o[0] = 150 * k; o[1] = 132 * k; o[2] = 114 * k;
    });
  }

  { // 围墙金属格栅
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = '#2e2a26';
    for (let i = 0; i < 4; i++) ctx.fillRect(i * 32 + 12, 0, 7, 128);
    ctx.fillRect(0, 0, 128, 10); ctx.fillRect(0, 118, 128, 10); ctx.fillRect(0, 60, 128, 5);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    T.grille = t;
  }

  { // 门头标识
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1024, 256);
    ctx.fillStyle = '#ffdf9e';
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.font = '600 132px "Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","SimSun",serif';
    '风华锦澜里'.split('').forEach((ch, i) => ctx.fillText(ch, 512 + (i - 2) * 176, 112));
    ctx.font = '500 30px "Helvetica Neue",Arial,sans-serif';
    ctx.fillText('F E N G H U A   J I N L A N L I', 512, 222);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    T.sign = t;
  }

  return T;
}

function makeMaterials(T) {
  const std = (map, roughness) => new THREE.MeshStandardMaterial({ map, roughness, metalness: 0 });
  const off = f => ({ polygonOffset: true, polygonOffsetFactor: -f, polygonOffsetUnits: -f });
  return {
    lawn: std(T.grass, 0.95),
    running: new THREE.MeshStandardMaterial({color:0x65aabc,roughness:.91}),
    champagne: new THREE.MeshStandardMaterial({color:0xb38b61,metalness:.45,roughness:.42}),
    palm: new THREE.MeshLambertMaterial({color:0x38602c,side:THREE.DoubleSide}),
    splash: new THREE.MeshPhysicalMaterial({color:0x67c4ca,roughness:.15,metalness:.32}),
    asphalt: Object.assign(std(T.asphalt, .98), off(1), {envMapIntensity:.12}),
    dark: Object.assign(std(T.dark, 0.8), off(2)),
    plaza: Object.assign(std(T.plaza, 0.78), off(3)),
    slab: Object.assign(std(T.slab, 0.75), off(3)),
    mulch: Object.assign(std(T.mulch, 1), off(4)),
    wood: std(T.deck, 0.7),
    stone: std(T.clad, 0.85),
    hedge: std(T.hedge, 0.95),
    metal: new THREE.MeshStandardMaterial({ color: 0x4d453c, roughness: 0.45, metalness: 0.22 }),
    white: new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.6 }),
    fabric: new THREE.MeshStandardMaterial({ color: 0xf3f0ea, roughness: 0.9, side: THREE.DoubleSide }),
    plaster: new THREE.MeshStandardMaterial({ color: 0xe9dfcd, roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0xaec4cf, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.3, depthWrite: false,
      side: THREE.DoubleSide, emissive: 0x3d5566, emissiveIntensity: 0.25,
    }),
    emit: new THREE.MeshBasicMaterial({ color: 0xffe0a8 }),
    foam: new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.55, depthWrite: false }),
    grille: new THREE.MeshStandardMaterial({ map: T.grille, transparent: true, depthWrite: false, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }),
    sign: new THREE.MeshStandardMaterial({
      map: T.sign, transparent: true, alphaTest: 0.15, roughness: 0.6, metalness: 0.2,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }),
    leaf: new THREE.MeshStandardMaterial({ map: T.leaf, vertexColors: true, roughness: 0.85 }),
    bark: std(T.bark, 0.95),
    flower: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }),
    tuft: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
    bamboo: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
  };
}

/* ------------------------------------------------------------------ 合批 */

class Batch {
  constructor() {
    this.parts = new Map();
  }

  part(key) {
    let p = this.parts.get(key);
    if (!p) { p = { pos: [], nor: [], uv: [], idx: [], n: 0 }; this.parts.set(key, p); }
    return p;
  }

  quad(key, a, b, c, d, n, uvs) {
    const p = this.part(key);
    p.pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) {
      p.nor.push(...n);
      p.uv.push(...uvs[i]);
    }
    p.idx.push(p.n, p.n + 1, p.n + 2, p.n, p.n + 2, p.n + 3);
    p.n += 4;
  }

  top(key, x0, x1, z0, z1, y, s) {
    this.quad(key, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0],
      [[x0 * s, z1 * s], [x1 * s, z1 * s], [x1 * s, z0 * s], [x0 * s, z0 * s]]);
  }

  box(key, x0, x1, y0, y1, z0, z1, s = 1, skip = 'y') {
    if (!skip.includes('x')) this.quad(key, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[z0 * s, y0 * s], [z1 * s, y0 * s], [z1 * s, y1 * s], [z0 * s, y1 * s]]);
    if (!skip.includes('X')) this.quad(key, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[z1 * s, y0 * s], [z0 * s, y0 * s], [z0 * s, y1 * s], [z1 * s, y1 * s]]);
    if (!skip.includes('z')) this.quad(key, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[x1 * s, y0 * s], [x0 * s, y0 * s], [x0 * s, y1 * s], [x1 * s, y1 * s]]);
    if (!skip.includes('Z')) this.quad(key, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[x0 * s, y0 * s], [x1 * s, y0 * s], [x1 * s, y1 * s], [x0 * s, y1 * s]]);
    if (!skip.includes('Y')) this.quad(key, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[x0 * s, z1 * s], [x1 * s, z1 * s], [x1 * s, z0 * s], [x0 * s, z0 * s]]);
    if (!skip.includes('y')) this.quad(key, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [[x0 * s, z0 * s], [x1 * s, z0 * s], [x1 * s, z1 * s], [x0 * s, z1 * s]]);
  }

  cyl(key, cx, cz, y0, y1, r0, r1, seg = 10, cap = true) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * 6.283185307, a1 = (i + 1) / seg * 6.283185307, am = (a0 + a1) / 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const u0 = i / seg * 2, u1 = (i + 1) / seg * 2;
      this.quad(key, [cx + c1 * r0, y0, cz + s1 * r0], [cx + c0 * r0, y0, cz + s0 * r0],
        [cx + c0 * r1, y1, cz + s0 * r1], [cx + c1 * r1, y1, cz + s1 * r1],
        [Math.cos(am), 0, Math.sin(am)], [[u1, y0], [u0, y0], [u0, y1], [u1, y1]]);
      if (cap) this.quad(key, [cx, y1, cz], [cx, y1, cz], [cx + c1 * r1, y1, cz + s1 * r1], [cx + c0 * r1, y1, cz + s0 * r1],
        [0, 1, 0], [[0, 0], [0, 0], [c1, s1], [c0, s0]]);
    }
  }

  build(parent, mats, flags) {
    for (const [key, p] of this.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setIndex(p.idx);
      const mesh = new THREE.Mesh(g, mats[key]);
      mesh.name = 'garden:' + key;
      const f = flags[key] || {};
      mesh.castShadow = f.cast !== false;
      mesh.receiveShadow = f.receive !== false;
      if (f.order) mesh.renderOrder = f.order;
      parent.add(mesh);
    }
  }
}

/* ------------------------------------------------------------------ 几何工具 */

function weld(geo) {
  const pos = geo.attributes.position, map = new Map(), np = [], idx = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = Math.round(x * 1e4) + '_' + Math.round(y * 1e4) + '_' + Math.round(z * 1e4);
    let j = map.get(k);
    if (j === undefined) { j = np.length / 3; np.push(x, y, z); map.set(k, j); }
    idx.push(j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(np, 3));
  g.setIndex(idx);
  return g;
}

function mergeGeos(list) {
  const pos = [], nor = [], uv = [], idx = [];
  let off = 0;
  for (const g of list) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
      uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < P.count; i++) idx.push(i + off);
    off += P.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

// 若干噪声位移的球团合成一个树冠 / 灌木体，带顶点 AO 与斜投影 UV
function cluster(blobs, seed) {
  const cache = {}, pos = [], idx = [], col = [], uv = [];
  let lo = 1e9, hi = -1e9, rmax = 1e-6;
  for (const b of blobs) {
    const g = cache[b.d] || (cache[b.d] = weld(new THREE.IcosahedronGeometry(1, b.d)));
    const P = g.attributes.position, off = pos.length / 3, f = b.f || 2.4;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const k = 1 + (vnoise3(x * f + seed, y * f + 3.1, z * f - seed) - 0.5) * 0.55
        + (vnoise3(x * f * 2.9 + 9, y * f * 2.9, z * f * 2.9 + 4) - 0.5) * 0.25;
      const X = b.p[0] + x * k * b.r * b.s[0], Y = b.p[1] + y * k * b.r * b.s[1], Z = b.p[2] + z * k * b.r * b.s[2];
      pos.push(X, Y, Z);
      uv.push((X + Y * 0.7) * 0.9, (Z + Y * 0.7) * 0.9);
      if (Y < lo) lo = Y;
      if (Y > hi) hi = Y;
      const rr = Math.hypot(X, Z);
      if (rr > rmax) rmax = rr;
    }
    for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
  }
  for (let i = 0; i < pos.length; i += 3) {
    const h = (pos[i + 1] - lo) / (hi - lo), rad = Math.hypot(pos[i], pos[i + 2]) / rmax;
    const c = (0.6 + 0.4 * h * h * (3 - 2 * h)) * (0.84 + 0.16 * rad) * (0.92 + 0.16 * hash3(i, 7, seed));
    col.push(c, c, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeCanopies() {
  const sat = (n, rad, y0, y1, r0, r1, sc, seed, f) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.2832 + seed * 0.37 + Math.sin(i * 12.9898 + seed) * 0.35;
      const rr = rad * (0.8 + 0.4 * hash3(i, seed, 3));
      out.push({ d: 1, f, r: r0 + (r1 - r0) * hash3(i, seed, 5), p: [Math.cos(a) * rr, y0 + (y1 - y0) * hash3(i, seed, 9), Math.sin(a) * rr], s: sc });
    }
    return out;
  };
  const pad = (x, y, z, r) => ({ d: 1, f: 3, r, p: [x, y, z], s: [1.25, 0.36, 1.25] });
  return {
    round: cluster([{ d: 2, f: 2.3, r: 0.74, p: [0, 0.62, 0], s: [1, 0.86, 1] }, ...sat(5, 0.56, 0.4, 0.85, 0.44, 0.56, [1, 0.85, 1], 1, 2.6)], 11),
    upright: cluster([{ d: 2, f: 2.6, r: 0.6, p: [0, 0.98, 0], s: [0.92, 1.72, 0.92] }, ...sat(4, 0.3, 0.45, 1.5, 0.36, 0.44, [0.85, 1.35, 0.85], 2, 2.8)], 23),
    spread: cluster([{ d: 2, f: 2.5, r: 0.7, p: [0, 0.52, 0], s: [1.12, 0.74, 1.12] }, ...sat(5, 0.6, 0.3, 0.66, 0.44, 0.54, [1.05, 0.72, 1.05], 3, 2.8)], 37),
    pine: cluster([pad(0.12, 1.25, 0.05, 0.42), pad(-0.48, 0.95, 0.2, 0.4), pad(0.5, 0.78, -0.3, 0.38), pad(-0.2, 0.52, -0.5, 0.36), pad(0.36, 0.46, 0.46, 0.33)], 51),
  };
}

function trunkGeo() {                             // 单位树干：底半径 1、高 1，带 3 根枝
  const main = new THREE.CylinderGeometry(0.5, 1, 1, 8, 3, true).translate(0, 0.5, 0);
  const P = main.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i), k = y < 0.01 ? 1.55 : y < 0.34 ? 1.12 : 1;
    P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k);
  }
  const parts = [main];
  for (let a = 0; a < 3; a++) {
    const ang = a * 2.094 + 0.4;
    const dir = new THREE.Vector3(Math.cos(ang) * 2.2, 0.5, Math.sin(ang) * 2.2), len = dir.length();
    const g = new THREE.CylinderGeometry(0.1, 0.2, len, 5, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    g.translate(0, 0.8, 0);
    parts.push(g);
  }
  return mergeGeos(parts);
}

function headsGeo() {                             // 花头：9 个小八面体
  const oct = new THREE.OctahedronGeometry(1, 0), P = oct.attributes.position, r = mulberry(606);
  const pos = [], nor = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996, rad = 0.05 + 0.2 * Math.sqrt(i / 9), y = 0.3 + (1 - rad / 0.26) * 0.22 + r() * 0.05;
    const cx = Math.cos(a) * rad, cz = Math.sin(a) * rad;
    for (let j = 0; j < P.count; j++) {
      pos.push(cx + P.getX(j) * 0.05, y + P.getY(j) * 0.07, cz + P.getZ(j) * 0.05);
      nor.push(P.getX(j), P.getY(j), P.getZ(j));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

function tuftGeo() {                              // 观赏草：16 片叶
  const r = mulberry(77), pos = [], col = [], nor = [], idx = [];
  let n = 0;
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28, rr = r() * 0.1, h = 0.45 + r() * 0.5, lean = 0.1 + r() * 0.35, w = 0.022;
    const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr, tx = bx + Math.cos(a) * lean * h, tz = bz + Math.sin(a) * lean * h;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, tx, h, tz);
    col.push(0.16, 0.28, 0.08, 0.16, 0.28, 0.08, 0.62 + r() * 0.2, 0.6 + r() * 0.15, 0.32);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    idx.push(n, n + 1, n + 2);
    n += 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

function bambooGeo() {                            // 竹丛：6 竿 + 4 团叶
  const r = mulberry(404), pos = [], nor = [], col = [], idx = [];
  let n = 0;
  const add = (g, c) => {
    const P = g.attributes.position, N = g.attributes.normal, off = n;
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
      const sh = typeof c === 'function' ? c(P.getY(i)) : 1;
      col.push(c[0] * sh, c[1] * sh, c[2] * sh);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < P.count; i++) idx.push(i + off);
    n += P.count;
  };
  for (let i = 0; i < 6; i++) {
    const a = r() * 6.28, rr = r() * 0.3, h = 3.6 + r() * 1.6, lean = 0.03 + r() * 0.07;
    const g = new THREE.CylinderGeometry(0.014, 0.024, h, 4, 1, true);
    g.translate(0, h / 2, 0); g.rotateZ(lean); g.rotateY(a); g.translate(Math.cos(a) * rr, 0, Math.sin(a) * rr);
    add(g, [0.5 + r() * 0.1, 0.62 + r() * 0.08, 0.26]);
  }
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.28, rr = 0.15 + r() * 0.4, y = 3.0 + i * 0.55 + r() * 0.3, rad = 0.5 + r() * 0.15;
    const g = new THREE.IcosahedronGeometry(1, 1), P = g.attributes.position, N = g.attributes.normal;
    for (let j = 0; j < P.count; j++) {
      const x = P.getX(j), yy = P.getY(j), z = P.getZ(j);
      const k = 1 + (vnoise3(x * 3 + i * 5, yy * 3, z * 3) - 0.5) * 0.6;
      P.setXYZ(j, x * k * rad, yy * k * rad * 0.55, z * k * rad);
      N.setXYZ(j, x, yy * 1.6, z);
    }
    g.translate(Math.cos(a) * rr, y, Math.sin(a) * rr);
    add(g, [0.34, 0.52, 0.18]);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

function inst(geo, mat, n, fill) {
  const m = new THREE.InstancedMesh(geo, mat, n), d = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1);
    fill(i, d, c);
    d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
    m.setColorAt(i, c);
  }
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return m;
}

/* ------------------------------------------------------------------ 水面 */

function makeWater() {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.75, 0.45).normalize() },
      uSkyTop: { value: new THREE.Color(0x6fa3d8) },
      uSkyHor: { value: new THREE.Color(0xdfe9f2) },
      uDeep: { value: new THREE.Color(0x105367) },
      uShallow: { value: new THREE.Color(0x4baab4) },
    }]),
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uSunDir, uSkyTop, uSkyHor, uDeep, uShallow;
      varying vec3 vWorld;
      #include <common>
      #include <fog_pars_fragment>
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float hgt(vec2 p, float t) {
        float footprint = length(fwidth(p));
        float h = .5 + (vn(p * 1.7 + vec2(t * 0.35, t * 0.22))-.5) * 0.5;
        h += (vn(p * 3.9 - vec2(t * 0.5, -t * 0.31))-.5) * 0.28*(1.-smoothstep(.09,.25,footprint));
        h += (vn(p * 8.3 + vec2(-t * 0.7, t * 0.6))-.5) * 0.14*(1.-smoothstep(.04,.12,footprint));
        return h;
      }
      void main() {
        vec2 p = vWorld.xz;
        float e = 0.06, h = hgt(p, uTime);
        float amp = 0.056;
        vec3 n = normalize(vec3(-(hgt(p + vec2(e, 0.0), uTime) - h) / e * amp, 1.0, -(hgt(p + vec2(0.0, e), uTime) - h) / e * amp));
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
        vec3 R = reflect(-V, n);
        vec3 sky = mix(uSkyHor, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.45));
        float sd = max(dot(R, uSunDir), 0.0);
        float sp = pow(sd, 120.0) * .78 + pow(sd, 32.0) * .18;
        float ca = pow(1.0 - abs(hgt(p * 1.3 + 7.0, uTime * 0.6) * 2.0 - 1.0), 6.0);
        vec3 body = mix(uDeep, uShallow, 0.32 + 0.36 * h);
        vec2 tile=abs(fract(p*5.)-.5);
        float grout=smoothstep(.456,.5,max(tile.x,tile.y));
        body += vec3(.036,.046,.06)*grout*(1.-smoothstep(5.,26.,distance(cameraPosition,vWorld)));
        body = mix(body, vec3(0.55, 0.8, 1.0), ca * 0.065);
        float shade=smoothstep(2.,6.,length((vWorld.xz-vec2(4.1,29.7))*vec2(1.,.84))+1.6*n.z);
        vec3 reflection=mix(vec3(.095,.058,.027),sky,shade);
        float bank=smoothstep(12.1,15.7,p.x+1.3*n.x);
        reflection=mix(reflection,vec3(.035,.086,.043),bank*.68);
        gl_FragColor=vec4(mix(body,reflection,fres*.65)+sp*.66,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/* ------------------------------------------------------------------ 主体 */

export function garden(buildings = [], opts = {}) {
  const root = new THREE.Group();
  root.name = 'garden';
  const rnd = mulberry(0x1f2e3d4c);
  const rand = (a, b) => a + (b - a) * rnd();
  const T = makeTextures(), M = makeMaterials(T), B = new Batch();

  /* ---- 布局（随楼栋数据自适应） ---- */
  const blds = buildings.map(b => ({ x: b.x, z: b.z, w: b.w || 36, d: b.d || 14 }));
  // The cross street belongs between the villa and tower rows, not behind the villas.
  const wx0=-83, wx1=-79, ex0=79, ex1=83;
  const nz0=-87, nz1=-83, sz0=115.5, sz1=119.5;

  const hardscape = [], canopyNo = [];
  const clearances=buildings.map(b=>b.clearance);
  const entryRects = opts.entryRects || [ENTRY];
  const G = (key, r, hole) => {
    let pieces = rectMinus(r, hole);
    for (const h of entryRects) pieces = pieces.flatMap(p => rectMinus(p, h));
    if(key==='slab'||key==='dark'||key==='mulch'){
      for(const exclusion of [...clearances,...hardscape])pieces=pieces.flatMap(p=>rectMinus(p,exclusion));
    }
    for(const q of pieces)B.top(key,...q,Y[key],S[key]);
    if(key!=='lawn')hardscape.push(...pieces);
    return pieces;
  };

  /* ---- 植栽收集器 ---- */
  const flowers = [], grasses = [], balls = [], bamboos = [];
  const PAL = [0xf29ab8, 0xa678d6, 0xf4cf4a, 0xfafafa, 0x6d8fe6, 0xe2604e, 0xf7b0c8, 0x9ad0e8];
  const plantBed = (x0, x1, z0, z1, y, dens = 0.55) => {
    const area = (x1 - x0) * (z1 - z0), n = Math.round(area * dens), alongX = (x1 - x0) > (z1 - z0);
    for (let i = 0; i < n; i++) {
      const x = rand(x0 + 0.25, x1 - 0.25), z = rand(z0 + 0.25, z1 - 0.25), u = alongX ? x : z, v = alongX ? z : x;
      flowers.push({ x, y, z, s: rand(0.85, 1.35), r: rnd() * 6.28, c: PAL[(((u * 0.42 + v * 0.9) | 0) + 100) % PAL.length] });
    }
    const ng = Math.round(area * 0.18);
    for (let i = 0; i < ng; i++) grasses.push({ x: rand(x0 + 0.2, x1 - 0.2), y, z: rand(z0 + 0.2, z1 - 0.2), s: rand(0.7, 1.25), r: rnd() * 6.28 });
  };
  const ball = (x, z, d, y = 0) => balls.push({ x, y, z, d, r: rnd() * 6.28 });
  const bed = (x0, x1, z0, z1) => {
    for(const q of G('mulch',[x0,x1,z0,z1]))plantBed(...q,Y.mulch);
  };

  /* ---- 地面 ---- */
  G('lawn', [-HX, HX, -HZ, HZ]);
  // Residential deck: unmarked stone lanes, inset corner landings and narrow garden walks.
  for(const [lo,hi] of [[nz0,nz1],[sz0,sz1]])G('slab',[wx0,ex1,lo,hi]);
  for(const [lo,hi] of [[wx0,wx1],[ex0,ex1]])G('slab',[lo,hi,nz1,sz0]);
  for(const x of [wx1,ex0])for(const z of [nz1,sz0]){
    const sx=Math.sign(x),sz=Math.sign(z);
    for(let j=0;j<8;j++){
      const width=4-Math.sqrt(16-(3.75-j*.5)**2);
      const a=x-sx*j*.5,b=a-sx*.5,c=z-sz*width;
      G('slab',[Math.min(a,b),Math.max(a,b),Math.min(z,c),Math.max(z,c)]);
    }
  }
  G('dark', [wx1, -19, 12, 14]);
  G('dark', [wx1, ex0, 80, 82]);
  // 1440×1080 model, north left. Pixels (581,656)–(590,563) project to
  // z≈−56.5. Set back slightly to clear the south aprons of 9/10.
  G('dark',[wx1,ex0,-57.4,-54.2]);
  // (741,714)–(736,809): west branch stops at the staggered central spine.
  G('dark',[wx1,-17,-28.8,-26.4]);
  // (1093,488)–(1128,667): south garden axis beside the east court.
  G('dark',[16,ex0,50.4,53.3]);
  G('dark',[-20,16,50.4,52.8]);
  // Keep the approach west of the sunken court, then turn onto the 6th building's walk.
  G('slab',[21,25,7,18]);
  G('slab',[21,23.5,-5.25,7]);
  G('dark',[23.5,33,-5.25,-2.75]);
  bed(19,20.8,-11,3);bed(-15.2,-11.8,26,31);

  // Sand-table routes: link the villa forecourt and the two garden spines to each lobby.
  const allees=[];
  // Break the long sightlines at the forecourts rather than extending a uniform grid.
  for(const [x,start,end] of [[-22,-83,-55],[-17,-55,12],[32,-83,-55],[34,-55,-1],[-20,14,53],[-25,53,80],[27,26,53],[31,53,80],[3,82,115.5],[0,-122,-87]]){
    G('slab',[x-1.35,x+1.35,start,end]);
    for(let z=start+4;z<end-2;z+=6)for(const side of [-1,1])allees.push([x+side*3.4,z]);
  }
  for(const [start,end,z] of [[wx1,-17,-5],[33,ex0,-4],[wx1,-20,53],[-17,34,-26]]){
    G('dark',[start,end,z-1.25,z+1.25]);
  }
  const paths=[117,117,81,52,53,-4,-5,-26,-55.8,-55.8,-85,-85];
  blds.forEach(({x,z,w,d},i)=>{
    const road=paths[i],sign=Math.sign(road-z),front=clearances[i][sign>0?3:2];
    const centers=i>=10?[x-w*.25,x,x+w*.25]:[x];
    for(const cx of centers){
      const threshold=buildings[i].threshold;
      const landing=Math.min(front,road);
      for(const piece of hardscape.reduce((pieces,h)=>pieces.flatMap(q=>rectMinus(q,h)),[[cx-1.55,cx+1.55,threshold,landing]])){
        if(piece[3]>piece[2])G('plaza',piece);
      }
      if(road>front)G('slab',[cx-1.55,cx+1.55,front,road]);
      const edge=z+sign*(d*.5+1.1);
      for(const s of [-1,1]){
        const bx=cx+s*8.4;
        for(const q of G('mulch',[bx-5.5,bx+5.5,edge-.76,edge+.76])){
          plantBed(...q,Y.mulch);
          if(q[3]-q[2]>1)for(let t=q[0]+.55;t<q[1]-.5;t++)ball(t,(q[2]+q[3])/2,.65+rnd()*.32,.14);
        }
        for(const offset of [-4,0,4])allees.push([bx+offset,edge+sign*2.1]);
      }
    }
  });

  const curb = (x0, z0, x1, z1) => {
    if (Math.abs(x1 - x0) > Math.abs(z1 - z0)) B.box('plaza', x0, x1, 0, 0.11, z0 - 0.07, z0 + 0.07, S.plaza);
    else B.box('plaza', x0 - 0.07, x0 + 0.07, 0, 0.11, z0, z1, S.plaza);
  };
  curb(wx0, nz0, ex1, nz0); curb(wx1, nz1, ex0, nz1);
  curb(wx0, sz1, ex1, sz1); curb(wx1, sz0, ex0, sz0);
  curb(wx0, nz0, wx0, sz1); curb(wx1, nz1, wx1, sz0);
  for (const edge of [ex0, ex1]) {
    curb(edge, nz1, edge, -1); curb(edge, 26, edge, sz0);
  }

  /* ---- 围墙 ---- */
  const wall = (x0, z0, x1, z1) => {
    const horiz = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = horiz ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const n = Math.max(1, Math.round(len / 6));
    if (horiz) B.box('stone', Math.min(x0, x1), Math.max(x0, x1), 0, 0.55, z0 - 0.15, z0 + 0.15, S.stone);
    else B.box('stone', x0 - 0.15, x0 + 0.15, 0, 0.55, Math.min(z0, z1), Math.max(z0, z1), S.stone);
    for (let i = 0; i <= n; i++) {
      const px = x0 + (x1 - x0) * i / n, pz = z0 + (z1 - z0) * i / n;
      B.box('stone', px - 0.22, px + 0.22, 0.55, 1.95, pz - 0.22, pz + 0.22, S.stone);
      B.box('stone', px - 0.27, px + 0.27, 1.95, 2.04, pz - 0.27, pz + 0.27, S.stone, '');
      if (i < n) {
        const qx = x0 + (x1 - x0) * (i + 1) / n, qz = z0 + (z1 - z0) * (i + 1) / n, u = Math.hypot(qx - px, qz - pz) / 0.4;
        if (horiz) {
          B.quad('grille', [px, 0.55, pz], [qx, 0.55, qz], [qx, 1.86, qz], [px, 1.86, pz], [0, 0, 1], [[0, 0], [u, 0], [u, 1], [0, 1]]);
          B.box('metal', px, qx, 1.86, 1.92, pz - 0.03, pz + 0.03);
        } else {
          B.quad('grille', [px, 0.55, pz], [qx, 0.55, qz], [qx, 1.86, qz], [px, 1.86, pz], [-1, 0, 0], [[0, 0], [u, 0], [u, 1], [0, 1]]);
          B.box('metal', px - 0.03, px + 0.03, 1.86, 1.92, pz, qz);
        }
      }
    }
  };
  wall(-HX, HZ - 0.15, HX, HZ - 0.15);
  wall(-HX, -HZ + 0.15, HX, -HZ + 0.15);
  wall(-HX + 0.15, -HZ, -HX + 0.15, HZ);
  wall(HX - 0.15, -HZ, HX - 0.15, -25);
  wall(HX - 0.15, 51, HX - 0.15, HZ);
  hardscape.push(...entryRects);

  dressCourt(B,ball);
  hardscape.push([-24,23,-27,46]);
  // Roofed walk runs east–west below block 8, rather than down the west pool edge.
  for(let i=0;i<=20;i++){
    const x=-33+i*3;
    for(const z of [-31,-28])B.box('metal',x-.09,x+.09,0,3.1,z-.09,z+.09);
  }
  B.box('metal',-33.5,27.5,3.12,3.35,-31.45,-27.55,1,'');
  B.box('wood',-33.4,27.4,3.06,3.12,-31.33,-27.67,S.wood,'Y');
  B.box('emit',-33,27,3.02,3.06,-28.06,-27.97,1,'Y');
  G('slab',[-33.5,27.5,-31.45,-27.55]);

  /* ---- 绿篱 ---- */
  const hedge = (x0, x1, z0, z1, h) => { B.box('hedge', x0, x1, 0, h, z0, z1, S.hedge); hardscape.push([x0, x1, z0, z1]); };
  const run = (axis, a, b, c, gaps, w, h) => {
    const emit = (p, q) => { if (axis === 'x') hedge(p, q, c - w / 2, c + w / 2, h); else hedge(c - w / 2, c + w / 2, p, q, h); };
    let s = a;
    for (const g of gaps.filter(g => g[0] < b && g[1] > a).sort((p, q) => p[0] - q[0])) {
      if (g[0] - s > 0.5) emit(s, g[0]);
      s = Math.max(s, g[1]);
    }
    if (b - s > 0.5) emit(s, b);
  };
  run('x', -83.3, 83.3, HZ - 0.65, [], 0.5, 0.9);
  run('x', -83.3, 83.3, -HZ + 0.65, [], 0.5, 0.9);
  run('z', -HZ + 0.9, HZ - 0.9, -HX + 0.65, [], 0.5, 0.9);
  run('z', -HZ + 0.9, -25, HX - 0.65, [], 0.5, 0.9);
  run('z', 51, HZ - 0.9, HX - 0.65, [], 0.5, 0.9);
  run('x', wx1 + 1.2, ex0 - 1.2, sz0 - 1.0, [[-31.3, -28.7], [28.7, 31.3]], 0.6, 0.55);
  run('x', wx1 + 1.2, ex0 - 1.2, nz1 + 0.9, [], 0.6, 0.55);
  run('z', nz1 + 1.2, sz0 - 1.4, wx1 - 1.0, [[-66.3, -63.7], [11.7, 14.3], [66.2, 68.8]], 0.6, 0.55);
  run('z', nz1 + 1.2, sz0 - 1.4, ex0 + 1.0, [[-66.3, -63.7], [5.4, 20.6], [66.2, 68.8]], 0.6, 0.55);

  /* ---- 乔木 ---- */
  canopyNo.push(
    [-24,23,-27,46],                     // 中庭
    [-33.5,27.5,-31.45,-27.55],         // 8 幢南廊
    [74, HX, -26, 53],                   // 门庭
  );
  const SPEC = {
    camphor: { geo: 'round', s: [2.5, 3.1], h: [3.2, 4.0], tr: [0.17, 0.22], col: [0x7fb04e, 0x8cba58, 0x74a446], bark: 0x8a7a6a, cy: 0.9 },
    zelkova: { geo: 'round', s: [2.2, 2.8], h: [3.0, 3.6], tr: [0.15, 0.2], col: [0xc9ae52, 0xb99c48, 0xd2b860], bark: 0x8a7c6e, cy: 0.9 },
    ginkgo: { geo: 'upright', s: [1.7, 2.1], h: [3.2, 3.8], tr: [0.13, 0.17], col: [0xe6c63e, 0xd9b836, 0xcfc04a], bark: 0xa89a8a, cy: 0.92 },
    maple: { geo: 'spread', s: [1.5, 2.0], h: [1.5, 2.0], tr: [0.09, 0.12], col: [0xc8502c, 0xd86a30, 0xb8402a], bark: 0x6e5c50, cy: 0.9 },
    tallow: { geo: 'spread', s: [1.8, 2.3], h: [1.9, 2.4], tr: [0.1, 0.13], col: [0xd0603a, 0xc24a30, 0xdc7a3c], bark: 0x7a6a5e, cy: 0.9 },
    osmanthus: { geo: 'round', s: [1.3, 1.7], h: [1.6, 2.0], tr: [0.08, 0.11], col: [0x5f8f44, 0x6a9a4c, 0x568640], bark: 0x7c6e62, cy: 0.9 },
    pine: { geo: 'pine', s: [1.2, 1.5], h: [1.9, 2.3], tr: [0.1, 0.13], col: [0x4f7f48, 0x5a8a50], bark: 0x7a5a48, cy: 0.62 },
  };
  const REACH = { round: 1.05, upright: 0.8, spread: 1.1, pine: 1.0 };
  const trees = [];
  const treeOK = (x, z, reach, force) => {
    if (Math.abs(x) > HX - 0.8 || Math.abs(z) > HZ - 0.8) return false;
    for (const b of blds) if (Math.abs(x - b.x) < b.w / 2 + reach + 0.5 && Math.abs(z - b.z) < b.d / 2 + reach + 0.5) return false;
    for (const r of hardscape) if (x > r[0] - 0.4 && x < r[1] + 0.4 && z > r[2] - 0.4 && z < r[3] + 0.4) return false;
    if (!force) for (const r of canopyNo) if (x > r[0] - reach && x < r[1] + reach && z > r[2] - reach && z < r[3] + reach) return false;
    return true;
  };
  const plant = (name, x, z, k = 1, force = false) => {
    const sp = SPEC[name], s = rand(sp.s[0], sp.s[1]) * k, reach = s * REACH[sp.geo];
    if (!treeOK(x, z, reach, force)) return false;
    trees.push({ x, z, s, h: rand(sp.h[0], sp.h[1]), tr: rand(sp.tr[0], sp.tr[1]), rot: rnd() * 6.2832, sp });
    return true;
  };
  const scatter = (x0, x1, z0, z1, n, minD, list, k = 1) => {
    let c = 0, t = 0;
    while (c < n && t++ < n * 80) {
      const x = rand(x0, x1), z = rand(z0, z1);
      if (trees.some(q => Math.hypot(q.x - x, q.z - z) < minD)) continue;
      if (plant(list[(rnd() * list.length) | 0], x, z, k)) c++;
    }
  };

  for(const [x,z] of allees)plant(rnd()<.55?'osmanthus':'ginkgo',x,z,.78);
  for(const z of [-93,-80,85,114])for(let x=-74;x<77;x+=5.8)plant('zelkova',x,z,.78);
  // 外围林带
  for (let x = -78; x <= 78.1; x += 7.5) plant(rnd() < 0.65 ? 'camphor' : 'zelkova', x + rand(-0.5, 0.5), sz1 + 1.25 + rand(-0.15, 0.15));
  for (let z = -93; z <= 93.1; z += 7.5) plant(rnd() < 0.65 ? 'camphor' : 'zelkova', wx0 - 1.15 + rand(-0.15, 0.15), z + rand(-0.5, 0.5));
  for (let z = -93; z <= 93.1; z += 7.5) plant(rnd() < 0.65 ? 'camphor' : 'zelkova', ex1 + 1.15 + rand(-0.15, 0.15), z + rand(-0.5, 0.5));
  for (let x = -80; x <= 80.1; x += 2.5) bamboos.push({ x: x + rand(-0.3, 0.3), y: 0, z: -HZ + 1.55 + rand(-0.1, 0.1), s: rand(0.85, 1.1) });   // 北侧竹带
  // 环路内侧
  for (let z = -86; z <= 86; z += 12) {
    plant(rnd() < 0.5 ? 'ginkgo' : 'osmanthus', ex0 - 3.0, z + rand(-1.5, 1.5));
    plant(rnd() < 0.5 ? 'ginkgo' : 'osmanthus', wx1 + 3.0, z + rand(-1.5, 1.5));
  }
  for (let x = -64; x <= 64; x += 12) plant(rnd() < 0.5 ? 'ginkgo' : 'osmanthus', x + rand(-1.5, 1.5), sz0 - 3.6);
  // 中央花园
  for(const [x,z] of [[-9,14],[-7,34],[-12,44],[-16,51],[-4,50],[2,55],[15,55],[21,45],[-12,5],[20,8],[20,13]]){
    const p=localPoint(x,z);
    trees.push({x:p.x,z:p.y,s:1.95,h:2.65,tr:.135,rot:rnd()*6.28,sp:SPEC.camphor});
  }
  scatter(23.6, 32.4, -27, -9, 5, 4.2, ['tallow', 'maple', 'maple', 'osmanthus', 'zelkova']);
  scatter(23.6, 32.4, 21.5, 45.4, 6, 4.5, ['ginkgo', 'ginkgo', 'zelkova', 'maple', 'tallow']);
  scatter(-32.4, -23.6, -27, 10, 6, 4.5, ['zelkova', 'camphor', 'tallow', 'maple', 'osmanthus']);
  scatter(-32.4, -23.6, 15.5, 45.4, 6, 4.5, ['zelkova', 'camphor', 'ginkgo', 'maple', 'tallow']);
  // 其余宅间绿地
  scatter(-25, 25, 64.2, 65.9, 3, 6, ['osmanthus', 'maple'], 0.8);
  scatter(34, 68, 69.3, 71.2, 3, 6, ['osmanthus', 'tallow'], 0.8);
  scatter(-68, -34, 69.3, 71.2, 3, 6, ['osmanthus', 'tallow'], 0.8);
  scatter(-27, 27, 70, 90, 6, 5, ['camphor', 'zelkova', 'ginkgo', 'tallow']);
  scatter(34, 68, 43.5, 65.5, 3, 5.5, ['camphor', 'zelkova', 'ginkgo']);
  scatter(-68, -34, 43.5, 65.5, 3, 5.5, ['camphor', 'zelkova', 'ginkgo']);
  scatter(34, 68, -42, -17, 4, 5, ['camphor', 'zelkova', 'ginkgo', 'maple']);
  scatter(-68, -34, -42, -17, 4, 5, ['camphor', 'zelkova', 'ginkgo', 'maple']);
  scatter(34, 68, -63.2, -58.5, 2, 6, ['osmanthus', 'tallow'], 0.8);
  scatter(-68, -34, -63.2, -58.5, 2, 6, ['osmanthus', 'tallow'], 0.8);
  scatter(-27, 27, -62.5, -45.5, 6, 5, ['camphor', 'zelkova', 'ginkgo', 'maple', 'tallow']);
  scatter(-70, 70, -77.5, -67.2, 9, 5.5, ['camphor', 'zelkova', 'ginkgo', 'tallow']);
  scatter(-22, 22, -93, -80.5, 3, 5, ['camphor', 'zelkova', 'ginkgo']);
  scatter(-68, -34, -1, 10.5, 3, 5, ['zelkova', 'camphor', 'maple']);
  scatter(-68, -34, 15.5, 27, 3, 5, ['zelkova', 'camphor', 'ginkgo']);

  /* ---- 灌木 / 花境 ---- */
  for (let x = -74.25; x <= 74.3; x += 7.5) ball(x, sz1 + 1.5, rand(1.0, 1.4));
  for (let z = -89.25; z <= 89.3; z += 7.5) { ball(wx0 - 1.4, z, rand(1.0, 1.4)); if (z < -3 || z > 29) ball(ex1 + 1.4, z, rand(1.0, 1.4)); }

  /* ---- 灯具 ---- */
  const posts = [], bol = [];
  const lampOK = (x,z) => !(x>24&&z>-3&&z<28) && !blds.some(b=>Math.abs(x-b.x)<b.w/2&&Math.abs(z-b.z)<b.d/2) && !trees.some(t=>Math.hypot(t.x-x,t.z-z)<1.6);
  for (let i = 0; i < 12; i++) {
    const x = -74.75 + i * 13;
    posts.push([x, sz1 + 0.45]); posts.push([x, nz0 - 0.45]);
  }
  for (let i = 0; i < 14; i++) {
    const z = -89.75 + i * 13;
    posts.push([wx0 - 0.45, z]);
    if (z < -2.5 || z > 28.5) posts.push([ex1 + 0.45, z]);
  }
  for (const z of [-22, -6, 10, 26, 42]) posts.push([-23.3, z]);
  for (const z of [-22, -6, 26, 42]) posts.push([23.3, z]);
  for (let z = -11.5; z <= 34; z += 6.4) if (z < 7 || z > 19) bol.push([15.4, z]);
  const postsOK = posts.filter(p => lampOK(p[0], p[1]));

  /* ---- 生成网格 ---- */
  B.build(root, M, {
    lawn: { cast: false }, asphalt: { cast: false }, dark: { cast: false }, plaza: { cast: false },
    slab: { cast: false }, mulch: { cast: false },
    glass: { cast: false, receive: false, order: 2 }, emit: { cast: false, receive: false },
    foam: { cast: false, receive: false, order: 3 }, grille: { cast: false, receive: false, order: 1 },
  });

  const canopies = makeCanopies(), byGeo = { round: [], upright: [], spread: [], pine: [] };
  for (const t of trees) byGeo[t.sp.geo].push(t);
  for (const k in byGeo) {
    const list = byGeo[k];
    if (!list.length) continue;
    const m = inst(canopies[k], M.leaf, list.length, (i, d, c) => {
      const t = list[i];
      d.position.set(t.x, t.h * t.sp.cy, t.z); d.rotation.y = t.rot; d.scale.setScalar(t.s);
      c.setHex(t.sp.col[(rnd() * t.sp.col.length) | 0]);
    });
    m.name = 'garden:tree_' + k; m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  if (trees.length) {
    const m = inst(trunkGeo(), M.bark, trees.length, (i, d, c) => {
      const t = trees[i];
      d.position.set(t.x, 0, t.z); d.rotation.y = t.rot; d.scale.set(t.tr, t.h, t.tr);
      c.setHex(t.sp.bark);
    });
    m.name = 'garden:trunks'; m.castShadow = m.receiveShadow = true;
    root.add(m);
  }

  if (balls.length) {
    const g = cluster([{ d: 1, f: 2.6, r: 0.5, p: [0, 0.42, 0], s: [1, 0.84, 1] }], 9), pal = [0x6f9c4a, 0x5c8a40, 0x86a850, 0x4f7c3a];
    const m = inst(g, M.leaf, balls.length, (i, d, c) => {
      const b = balls[i];
      d.position.set(b.x, b.y, b.z); d.rotation.y = b.r; d.scale.setScalar(b.d);
      c.setHex(pal[(rnd() * pal.length) | 0]);
    });
    m.name = 'garden:shrubs'; m.castShadow = m.receiveShadow = true;
    root.add(m);
  }

  if (flowers.length) {
    const g = cluster([{ d: 0, f: 1.5, r: 0.3, p: [0, 0.17, 0], s: [1, 0.7, 1] }], 5), pal = [0x6c9a48, 0x5a8840, 0x7aa652];
    const m = inst(g, M.leaf, flowers.length, (i, d, c) => {
      const f = flowers[i];
      d.position.set(f.x, f.y, f.z); d.rotation.y = f.r; d.scale.setScalar(f.s);
      c.setHex(pal[(rnd() * pal.length) | 0]);
    });
    m.name = 'garden:flower_leaves'; m.castShadow = m.receiveShadow = true;
    root.add(m);
    const h = inst(headsGeo(), M.flower, flowers.length, (i, d, c) => {
      const f = flowers[i];
      d.position.set(f.x, f.y, f.z); d.rotation.y = f.r; d.scale.setScalar(f.s);
      c.setHex(f.c);
    });
    h.name = 'garden:flowers'; h.castShadow = false; h.receiveShadow = true;
    root.add(h);
  }

  if (grasses.length) {
    const m = inst(tuftGeo(), M.tuft, grasses.length, (i, d, c) => {
      const f = grasses[i];
      d.position.set(f.x, f.y, f.z); d.rotation.y = f.r; d.scale.setScalar(f.s);
      c.setRGB(1, 1, 1);
    });
    m.name = 'garden:grasses'; m.castShadow = false; m.receiveShadow = true;
    root.add(m);
  }

  if (bamboos.length) {
    const m = inst(bambooGeo(), M.bamboo, bamboos.length, (i, d, c) => {
      const b = bamboos[i], k = rand(0.82, 1.05);
      d.position.set(b.x, b.y, b.z); d.rotation.y = rnd() * 6.28; d.scale.set(b.s, b.s * rand(0.9, 1.1), b.s);
      c.setRGB(k, k, k);
    });
    m.name = 'garden:bamboo'; m.castShadow = m.receiveShadow = true;
    root.add(m);
  }

  if (postsOK.length) {
    const pole = mergeGeos([
      new THREE.CylinderGeometry(0.04, 0.065, 3.8, 6).translate(0, 1.9, 0),
      new THREE.CylinderGeometry(0.36, 0.36, 0.07, 12).translate(0, 3.84, 0),
    ]);
    const m = inst(pole, M.metal, postsOK.length, (i, d, c) => { d.position.set(postsOK[i][0], 0, postsOK[i][1]); c.setRGB(1, 1, 1); });
    m.name = 'garden:lamp_posts'; m.castShadow = true;
    root.add(m);
    const g = inst(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 12).translate(0, 3.795, 0), M.emit, postsOK.length, (i, d, c) => { d.position.set(postsOK[i][0], 0, postsOK[i][1]); c.setRGB(1, 1, 1); });
    g.name = 'garden:lamp_glow';
    root.add(g);
  }

  if (bol.length) {
    const body = mergeGeos([
      new THREE.CylinderGeometry(0.075, 0.075, 0.62, 8).translate(0, 0.31, 0),
      new THREE.CylinderGeometry(0.09, 0.09, 0.04, 8).translate(0, 0.78, 0),
    ]);
    const m = inst(body, M.metal, bol.length, (i, d, c) => { d.position.set(bol[i][0], 0, bol[i][1]); c.setRGB(1, 1, 1); });
    m.name = 'garden:bollards'; m.castShadow = true;
    root.add(m);
    const g = inst(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 8).translate(0, 0.69, 0), M.emit, bol.length, (i, d, c) => { d.position.set(bol[i][0], 0, bol[i][1]); c.setRGB(1, 1, 1); });
    g.name = 'garden:bollard_glow';
    root.add(g);
  }

  const water = makeWater();

  let draws = 0, tris = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    draws++;
    const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3;
    tris += n * (o.isInstancedMesh ? o.count : 1);
  });
  root.userData = {
    streetMaterial:M.asphalt,
    entryMaterials: { stone: M.stone, sign: M.sign, slab: M.slab, wood: M.wood },
    stats: { draws, tris, trees: trees.length, flowers: flowers.length, shrubs: balls.length, bamboo: bamboos.length },
    water,
    update(t) { water.uniforms.uTime.value = t; },
    setSun(dir) { water.uniforms.uSunDir.value.copy(dir).normalize(); },
    setSky(top, horizon) { water.uniforms.uSkyTop.value.copy(top); water.uniforms.uSkyHor.value.copy(horizon); },
  };
  return root;
}
