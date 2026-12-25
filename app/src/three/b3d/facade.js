// facade.js — 滨江越秀风格：铝板 + 大玻璃 + 弧形转角 现代豪宅立面
// 约定：局部原点 = 建筑中心地面 (0,0,0)；+x 东，+z 南；外墙南侧 z = +d/2；单位米。
// b = { id, x, z, w, d, floors, base, step }：base = 首个住宅层地面高度（高层 4.88 / 洋房 0）。
// 高层住宅层 = floors-1 层（自 base 起，层高 step，2 层起）；洋房住宅层 = floors 层（1 层起）。
// Blender 构件库：首层、通高立柱与一个标准层；层数、屋面与塔冠由 Blender 组装。
import * as THREE from 'three';

const PI = Math.PI;
const TAU = PI * 2;

/* ------------------------------------------------------------------ utils */
function rng32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const C = (hex) => {
  const c = new THREE.Color(hex);
  c.convertSRGBToLinear();
  return [c.r, c.g, c.b];
};

/* ---------------------------------------------------------------- palette */
const PAL = {
  alu: C(0xf3e8d4), aluS: C(0xd8c3a5), dark: C(0x302927), steel: C(0xd8c4a8), champagne: C(0xd4ae7e),
  stone: C(0xa69c8e), stoneDark: C(0x6f6a64), stoneFloor: C(0xb8b1a6), lobbyFloor: C(0xd8d2c8),
  soffit: C(0xe9e3d8), wood: C(0x9c7147), tile: C(0xc9c4bb),
  core: C(0x15171a),
  lobbyWall: C(0xc6b79f), desk: C(0x2b2724), bronze: C(0x4a3b2e),
  // 玻璃：线性 RGB + alpha（alpha = 室内被遮挡比例；反射由着色器叠加）
  glass: [0.042, 0.072, 0.1, 0.7], rail: [0.08, 0.16, 0.22, 0.32], lobbyGlass: [0.04, 0.075, 0.105, 0.34],
  curtains: [0xd0c5b8, 0x868b93, 0xc1b5a7, 0x88939e, 0x586579, 0xac9c8b].map(C),
  sheer: C(0xbac3cd),
  glowWarm: [1.15, 0.88, 0.58], glowWall: [0.78, 0.56, 0.34], glowSoft: [0.3, 0.24, 0.18], glowRed: [3.0, 0.25, 0.1],
};

/* --------------------------------------------------- procedural textures */
function dataTex(size, fn, srgb) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const g = Math.max(0, Math.min(1, fn(x, y, size))) * 255;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = g;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
// 铝板：一块贴图 = 一个开间宽 × 3m 高；板缝在 u=0、v=0（楼层线）与 v=0.2（窗台线 0.6m）
const aluPixel = (x, y, n) => {
  const u = x / n, v = y / n;
  const dj = Math.min(Math.min(u, 1 - u) * n, Math.min(v, 1 - v, Math.abs(v - 0.2)) * n);
  let g = 0.925 + (hash2(x, y) - 0.5) * 0.03 + (hash2(0, y) - 0.5) * 0.025 + (hash2(x >> 3, y >> 3) - 0.5) * 0.02;
  if (dj < 1.0) g = 0.3;
  else if (dj < 2.2) g *= 0.6 + 0.4 * (dj - 1.0) / 1.2;
  return g;
};
// 窗帘：竖向褶皱
const curtainPixel = (x, y, n) => {
  const u = x / n, v = y / n;
  const ph = TAU * (5 * u + 0.18 * Math.sin(TAU * v * 0.5) + 0.07 * Math.sin(TAU * u * 2));
  let g = 0.6 + 0.4 * Math.pow(0.5 + 0.5 * Math.sin(ph), 0.8);
  g *= 0.84 + 0.16 * sstep(1.0, 0.75, v);
  return g + (hash2(x, y) - 0.5) * 0.03;
};
// 石材 / 木饰面：细颗粒 + 横向纹理
const mattePixel = (x, y, n) =>
  0.9 + (hash2(x, y) - 0.5) * 0.07 + (hash2(x >> 2, y) - 0.5) * 0.05 + (hash2(x >> 4, y >> 4) - 0.5) * 0.04;

let _res = null;
function resources() {
  if (_res) return _res;
  const alu = dataTex(512, aluPixel, true);
  const matteTex = dataTex(256, mattePixel, true);
  const curTex = dataTex(256, curtainPixel, true);

  const metal = new THREE.MeshStandardMaterial({ map: alu, vertexColors: true, metalness: 0.32, roughness: 0.4 });
  const matte = new THREE.MeshStandardMaterial({ map: matteTex, vertexColors: true, metalness: 0, roughness: 0.85 });
  const curtain = new THREE.MeshStandardMaterial({ map: curTex, vertexColors: true, metalness: 0, roughness: 0.95 });
  const glass = new THREE.MeshPhysicalMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
    metalness: 0.28, roughness: 0.23, ior: 1.55, envMapIntensity: 0.62,
  });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  _res = { metal, matte, curtain, glass, glow, textures: [alu, matteTex, curTex] };
  return _res;
}

/* ------------------------------------------------------- geometry builder */
function puv(p, n, k) {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  if (ay >= ax && ay >= az) return [p[0] * k, p[2] * k];
  if (ax >= az) return [p[2] * k, p[1] * k];
  return [p[0] * k, p[1] * k];
}
class Buf {
  constructor(k) { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.n = 0; this.k = k; }
  v(p, n, u, v, c) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.col.push(c[0], c[1], c[2], c.length > 3 ? c[3] : 1);
    return this.n++;
  }
  // a,b,c,d 沿周向；dir = 期望朝向（自动纠正绕序）
  quad(a, b, c, d, dir, col, uv) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
    const vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const flip = nx * dir[0] + ny * dir[1] + nz * dir[2] < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const n = [nx, ny, nz];
    if (!uv) {
      const k = this.k;
      uv = [...puv(a, n, k), ...puv(b, n, k), ...puv(c, n, k), ...puv(d, n, k)];
    }
    const i0 = this.v(a, n, uv[0], uv[1], col), i1 = this.v(b, n, uv[2], uv[3], col);
    const i2 = this.v(c, n, uv[4], uv[5], col), i3 = this.v(d, n, uv[6], uv[7], col);
    if (flip) this.idx.push(i0, i2, i1, i0, i3, i2); else this.idx.push(i0, i1, i2, i0, i2, i3);
  }
  tri(a, b, c, dir, col, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const flip = nx * dir[0] + ny * dir[1] + nz * dir[2] < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const n = [nx, ny, nz];
    if (!uv) {
      const k = this.k;
      uv = [...puv(a, n, k), ...puv(b, n, k), ...puv(c, n, k)];
    }
    const i0 = this.v(a, n, uv[0], uv[1], col), i1 = this.v(b, n, uv[2], uv[3], col), i2 = this.v(c, n, uv[4], uv[5], col);
    if (flip) this.idx.push(i0, i2, i1); else this.idx.push(i0, i1, i2);
  }
  // 带显式法线（曲面）
  quadN(a, b, c, d, na, nb, nc, nd, col) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
    const vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const flip = nx * (na[0] + nc[0]) + ny * (na[1] + nc[1]) + nz * (na[2] + nc[2]) < 0;
    const i0 = this.v(a, na, 0, 0, col), i1 = this.v(b, nb, 1, 0, col), i2 = this.v(c, nc, 1, 1, col), i3 = this.v(d, nd, 0, 1, col);
    if (flip) this.idx.push(i0, i2, i1, i0, i3, i2); else this.idx.push(i0, i1, i2, i0, i2, i3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 4));
    g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/* ----------------------------------------------------------- primitives */
// 沿轮廓（带外法线）的竖向带；off>0 向内收
function strip(buf, pts, i0, i1, y0, y1, off, col, uv, flip = false) {
  const s = flip ? -1 : 1;
  for (let i = i0; i < i1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (Math.hypot(b.x - a.x, b.z - a.z) < 1e-6) continue; // 轮廓共享点
    const ax = a.x - a.nx * off, az = a.z - a.nz * off, bx = b.x - b.nx * off, bz = b.z - b.nz * off;
    const ua = uv.uk === 'u' ? a.u : a.l * uv.um, ub = uv.uk === 'u' ? b.u : b.l * uv.um;
    const va = (y0 - uv.vref) * uv.vs, vb = (y1 - uv.vref) * uv.vs;
    const iA = buf.v([ax, y0, az], [a.nx * s, 0, a.nz * s], ua, va, col);
    const iB = buf.v([bx, y0, bz], [b.nx * s, 0, b.nz * s], ub, va, col);
    const iC = buf.v([bx, y1, bz], [b.nx * s, 0, b.nz * s], ub, vb, col);
    const iD = buf.v([ax, y1, az], [a.nx * s, 0, a.nz * s], ua, vb, col);
    if (flip) buf.idx.push(iA, iC, iB, iA, iD, iC); else buf.idx.push(iA, iB, iC, iA, iC, iD);
  }
}
// 沿轮廓的水平环带（offA/offB 两个偏移之间）
function hstrip(buf, pts, i0, i1, y, offA, offB, col, up, uv) {
  const ny = up ? 1 : -1, n = [0, ny, 0];
  const outerFirst = offA < offB;
  for (let i = i0; i < i1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (Math.hypot(b.x - a.x, b.z - a.z) < 1e-6) continue;
    const ua = uv.uk === 'u' ? a.u : a.l * uv.um, ub = uv.uk === 'u' ? b.u : b.l * uv.um;
    const va = offA * uv.hs, vb = offB * uv.hs;
    const A = [a.x - a.nx * offA, y, a.z - a.nz * offA], B = [b.x - b.nx * offA, y, b.z - b.nz * offA];
    const Cc = [b.x - b.nx * offB, y, b.z - b.nz * offB], D = [a.x - a.nx * offB, y, a.z - a.nz * offB];
    const iA = buf.v(A, n, ua, va, col), iB = buf.v(B, n, ub, va, col), iC = buf.v(Cc, n, ub, vb, col), iD = buf.v(D, n, ua, vb, col);
    if (outerFirst === up) buf.idx.push(iA, iB, iC, iA, iC, iD); else buf.idx.push(iA, iC, iB, iA, iD, iC);
  }
}
// 凸多边形扇形（屋面、楼板、吊顶）
function fan(buf, cx, cz, poly, y, up, col) {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    buf.tri([cx, y, cz], [a.x, y, a.z], [b.x, y, b.z], [0, up ? 1 : -1, 0], col);
  }
}
const shift = (pts, off) => pts.map((p) => ({ x: p.x - p.nx * off, z: p.z - p.nz * off, nx: p.nx, nz: p.nz, l: p.l, u: p.u }));
function box(buf, x0, x1, y0, y1, z0, z1, col, faces) {
  if (faces.includes('E')) buf.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], col);
  if (faces.includes('W')) buf.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], col);
  if (faces.includes('S')) buf.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col);
  if (faces.includes('N')) buf.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], col);
  if (faces.includes('T')) buf.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], col);
  if (faces.includes('B')) buf.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col);
}
function cyl(buf, cx, cz, r, y0, y1, n, col) {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    buf.quadN([cx + r * c0, y0, cz + r * s0], [cx + r * c1, y0, cz + r * s1], [cx + r * c1, y1, cz + r * s1], [cx + r * c0, y1, cz + r * s0],
      [c0, 0, s0], [c1, 0, s1], [c1, 0, s1], [c0, 0, s0], col);
  }
}
// 沿立面局部坐标 (s 沿墙, off 向内) 的盒体；faces: f 外 / b 内 / l / r / t / d
function sbox(G, buf, side, s0, s1, o0, o1, y0, y1, col, faces, us = 0, ua = 0) {
  const P = (s, o, y) => G.P(side, s, o, y);
  const t = side.t, n = side.n, metal = buf === G.B.metal, k = 1 / 1.5;
  const uv = (ax, s, y, o) => {
    if (metal) {
      if (ax === 's') return [(s - us) / side.bw + ua, (y - G.base) / 3];
      if (ax === 'o') return [o / side.bw + 0.37, (y - G.base) / 3];
      return [(s - us) / side.bw + ua, o / side.bw + 0.61];
    }
    if (ax === 's') return [s * k, y * k];
    if (ax === 'o') return [o * k, y * k];
    return [s * k, o * k];
  };
  const q = (a, b, c, d, dir, ax, sa, sb, ya, yb, oa, ob) =>
    buf.quad(a, b, c, d, dir, col, [...uv(ax, sa, ya, oa), ...uv(ax, sb, ya, ob), ...uv(ax, sb, yb, ob), ...uv(ax, sa, yb, oa)]);
  if (faces.includes('f')) q(P(s0, o0, y0), P(s1, o0, y0), P(s1, o0, y1), P(s0, o0, y1), [n[0], 0, n[1]], 's', s0, s1, y0, y1, o0, o0);
  if (faces.includes('b')) q(P(s0, o1, y0), P(s1, o1, y0), P(s1, o1, y1), P(s0, o1, y1), [-n[0], 0, -n[1]], 's', s0, s1, y0, y1, o1, o1);
  if (faces.includes('l')) q(P(s0, o0, y0), P(s0, o1, y0), P(s0, o1, y1), P(s0, o0, y1), [-t[0], 0, -t[1]], 'o', o0, o1, y0, y1, s0, s0);
  if (faces.includes('r')) q(P(s1, o0, y0), P(s1, o1, y0), P(s1, o1, y1), P(s1, o0, y1), [t[0], 0, t[1]], 'o', o0, o1, y0, y1, s1, s1);
  if (faces.includes('t')) q(P(s0, o0, y1), P(s1, o0, y1), P(s1, o1, y1), P(s0, o1, y1), [0, 1, 0], 'y', s0, s1, o0, o1, y1, y1);
  if (faces.includes('d')) q(P(s0, o0, y0), P(s1, o0, y0), P(s1, o1, y0), P(s0, o1, y0), [0, -1, 0], 'y', s0, s1, o0, o1, y0, y0);
}
// 以 (x,z) 为中心、沿切向 (tx,tz) 定向的小柱
function obox(buf, x, z, tx, tz, hl, hw, y0, y1, col) {
  const nx = -tz, nz = tx;
  const c = (a, b) => [x + tx * a * hl + nx * b * hw, z + tz * a * hl + nz * b * hw];
  const [ax, az] = c(-1, -1), [bx, bz] = c(1, -1), [cx, cz] = c(1, 1), [dx, dz] = c(-1, 1);
  buf.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [-nx, 0, -nz], col);
  buf.quad([dx, y0, dz], [cx, y0, cz], [cx, y1, cz], [dx, y1, dz], [nx, 0, nz], col);
  buf.quad([ax, y0, az], [dx, y0, dz], [dx, y1, dz], [ax, y1, az], [-tx, 0, -tz], col);
  buf.quad([bx, y0, bz], [cx, y0, cz], [cx, y1, cz], [bx, y1, bz], [tx, 0, tz], col);
}

/* -------------------------------------------------------- building setup */
function buildOutline(G) {
  const { w, d, R } = G, AS = 12, pts = [], segs = [], sec = {};
  const defs = [
    { key: 'S', o: [-w / 2 + R, d / 2], t: [1, 0], n: [0, 1] },
    { key: 'E', o: [w / 2, d / 2 - R], t: [0, -1], n: [1, 0] },
    { key: 'N', o: [w / 2 - R, -d / 2], t: [-1, 0], n: [0, -1] },
    { key: 'W', o: [-w / 2, -d / 2 + R], t: [0, 1], n: [-1, 0] },
  ];
  const arcs = [
    { key: 'SE', c: [w / 2 - R, d / 2 - R], a0: PI / 2, a1: 0, east: true },
    { key: 'NE', c: [w / 2 - R, -d / 2 + R], a0: 0, a1: -PI / 2, east: true },
    { key: 'NW', c: [-w / 2 + R, -d / 2 + R], a0: -PI / 2, a1: -PI, east: false },
    { key: 'SW', c: [-w / 2 + R, d / 2 - R], a0: PI, a1: PI / 2, east: false },
  ];
  const sides = {};
  const push = (x, z, nx, nz, u) => { pts.push({ x, z, nx, nz, l: 0, u }); return pts.length - 1; };
  for (let si = 0; si < 4; si++) {
    const sd = defs[si], L = si % 2 === 0 ? w - 2 * R : d - 2 * R;
    const nb = Math.max(1, Math.round(L / G.bayTarget)), bw = L / nb;
    Object.assign(sd, { L, nb, bw });
    sides[sd.key] = sd;
    const first = pts.length;
    for (let k = 0; k <= nb; k++) {
      const s = k * bw, i = push(sd.o[0] + sd.t[0] * s, sd.o[1] + sd.t[1] * s, sd.n[0], sd.n[1], s / bw);
      if (k > 0) segs.push({ i0: i - 1, i1: i, side: sd.key, bay: k - 1, s0: s - bw, s1: s });
    }
    sec[sd.key] = [first, pts.length - 1];
    const ar = arcs[si], aFirst = pts.length - 1, arcLen = (R * PI) / 2;
    for (let j = 1; j <= AS; j++) {
      const a = ar.a0 + ((ar.a1 - ar.a0) * j) / AS, nx = Math.cos(a), nz = Math.sin(a);
      const i = push(ar.c[0] + R * nx, ar.c[1] + R * nz, nx, nz, (L + (arcLen * j) / AS) / bw);
      segs.push({ i0: i - 1, i1: i, side: 'arc', arc: si, bay: -1, east: ar.east });
    }
    sec[ar.key] = [aFirst, pts.length - 1];
    ar.i0 = aFirst; ar.i1 = pts.length - 1;
  }
  let l = 0;
  for (let i = 1; i < pts.length; i++) {
    l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    pts[i].l = l;
  }
  G.pts = pts; G.segs = segs; G.sec = sec; G.sides = sides; G.arcs = arcs;
  G.P = (side, s, off, y) => [side.o[0] + side.t[0] * s - side.n[0] * off, y, side.o[1] + side.t[1] * s - side.n[1] * off];
}
function halfOutline(G, sign) {
  const { pts, sec } = G, out = [];
  const take = (r, skipFirst) => {
    for (let i = r[0] + (skipFirst ? 1 : 0); i <= r[1]; i++) if (pts[i].x * sign > 1e-6) out.push(pts[i]);
  };
  if (sign > 0) { take(sec.S); take(sec.SE, true); take(sec.E, true); take(sec.NE, true); take(sec.N, true); }
  else { take(sec.N); take(sec.NW, true); take(sec.W, true); take(sec.SW, true); take(sec.S, true); }
  return out;
}

export function towerCornerRadius(b) {
  return (b.base ?? 0) > 0.5 ? 3.2 : 2.0;
}
function setup(b) {
  const hi = (b.base ?? 0) > 0.5;
  const w = b.w ?? (hi ? 36 : 54), d = b.d ?? 14;
  const floors = Math.max(2, Math.round(b.floors ?? (hi ? 26 : 6)));
  const base = b.base ?? (hi ? 4.88 : 0), step = b.step ?? 3;
  const nres = hi ? floors - 1 : floors;
  const id = b.id ?? 0;
  const G = {
    id, hi, w, d, floors, base, step, nres, H: base + nres * step,
    R: towerCornerRadius(b), sp: 0.88, pw: 1.45, gOff: 0.2, rc: 1.25, bayTarget: 3.85,
    stilt: !hi && (id === 11 || id === 12) ? (id === 11 ? -1 : 1) : 0,
    rng: rng32(id * 7919 + Math.round(w * 31 + d * 17 + floors * 101)),
    pal: PAL,
    B: { metal: new Buf(1 / 3), matte: new Buf(1 / 1.5), curtain: new Buf(1 / 1.2), glass: new Buf(1), glow: new Buf(1) },
  };
  G.uvM = { vref: base, vs: 1 / 3, uk: 'u', um: 0, hs: 1 / 3 };
  G.uvT = { vref: 0, vs: 1 / 1.5, uk: 'l', um: 1 / 1.5, hs: 1 / 1.5 };
  G.uvC = { vref: 0, vs: 1 / 2.4, uk: 'l', um: 1 / 1.2, hs: 1 / 2.4 };
  G.uvG = { vref: 0, vs: 0, uk: 'l', um: 0, hs: 0 };
  buildOutline(G);
  const { sides } = G, infill = hi ? 0.9 : 0.5;
  G.infill = { S: 0, N: 0, E: infill, W: infill };
  const nb = sides.S.nb, mid = Math.floor(nb / 2);
  G.balcs = hi
    ? [['N', 1, 1, 1.3], ['N', nb - 2, nb - 2, 1.3]]
    : [['S', 1, 2, 1.7], ['S', mid - 1, mid, 1.7], ['S', nb - 3, nb - 2, 1.7],
      ['N', 1, 1, 1.2], ['N', Math.floor(nb / 4), 1, 1.2], ['N', nb - 1 - Math.floor(nb / 4), 1, 1.2], ['N', nb - 2, 1, 1.2]];
  G.balcs = G.balcs.filter(([, ka, kb]) => ka >= 0 && kb < sides.S.nb && ka <= kb);
  G.isBalc = (key, bay) => G.balcs.some(([k, ka, kb]) => k === key && bay >= ka && bay <= kb);
  G.ci = 0.7 + 0.3 * G.R; // 内核盒内收（避开弧形转角）
  return G;
}

/* ------------------------------------------------------------- curtains */
function curtains(G, side, a, b, y0, y1, off = G.gOff + 0.16) {
  const rng = G.rng, buf = G.B.curtain, w = b - a;
  let c = PAL.curtains[(rng() * PAL.curtains.length) | 0];
  const r = rng();
  let fa, fb;
  if (r < 0.34) { fa = 0.08 + rng() * 0.1; fb = 0.08 + rng() * 0.1; }
  else if (r < 0.6) { fa = 0.4 + rng() * 0.3; fb = 0.06 + rng() * 0.1; }
  else if (r < 0.8) { fa = 0.85 + rng() * 0.15; fb = 0; }
  else { fa = 1; fb = 0; c = PAL.sheer; }
  const yb = y0 + 0.02, yt = y1 - 0.04, u0 = rng() * 7, n = [side.n[0], 0, side.n[1]];
  const q = (s0, s1) => {
    if (s1 - s0 < 0.05) return;
    const ua = u0 + s0 / 1.2, ub = u0 + s1 / 1.2;
    buf.quad(G.P(side, s0, off, yb), G.P(side, s1, off, yb), G.P(side, s1, off, yt), G.P(side, s0, off, yt), n, c,
      [ua, 0, ub, 0, ub, (yt - yb) / 2.4, ua, (yt - yb) / 2.4]);
  };
  q(a, a + fa * w);
  q(b - fb * w, b);
  if (fa + fb < 0.62 && rng() < 0.4) { // 窗帘缝隙里的室内反光（白天弱）
    const g0 = a + fa * w + 0.12, g1 = b - fb * w - 0.12;
    if (g1 - g0 > 0.5) {
      const o2 = off + 0.14;
      G.B.glow.quad(G.P(side, g0, o2, y1 - 0.5), G.P(side, g1, o2, y1 - 0.5), G.P(side, g1, o2, y1 - 0.34), G.P(side, g0, o2, y1 - 0.34), n, PAL.glowSoft);
    }
  }
}
function arcCurtain(G, sg, y0, y1) {
  const rng = G.rng, buf = G.B.curtain, off = G.gOff + 0.16, r = rng();
  if (r > 0.8) return; // 转角敞开，可见弧形玻璃内侧
  const col = r < 0.55 ? PAL.curtains[(rng() * PAL.curtains.length) | 0] : PAL.sheer;
  strip(buf, G.pts, sg.i0, sg.i1, y0 + 0.02, y1 - 0.04, off, col, G.uvC);
}

/* -------------------------------------------------------------- balcony */
function balconyPts(G, side, sa, sb, depth, rc) {
  const AS = 5, loc = [];
  loc.push([sa, -G.gOff, -1, 0], [sa, depth - rc, -1, 0]);
  for (let j = 1; j <= AS; j++) {
    const a = PI - ((PI / 2) * j) / AS;
    loc.push([sa + rc + rc * Math.cos(a), depth - rc + rc * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  for (let j = 1; j <= AS; j++) {
    const a = PI / 2 - ((PI / 2) * j) / AS;
    loc.push([sb - rc + rc * Math.cos(a), depth - rc + rc * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  loc.push([sb, depth - rc, 1, 0], [sb, -G.gOff, 1, 0]);
  let l = 0, prev = null;
  return loc.map(([s, o, ns, no]) => {
    const x = side.o[0] + side.t[0] * s + side.n[0] * o, z = side.o[1] + side.t[1] * s + side.n[1] * o;
    const p = { x, z, nx: ns * side.t[0] + no * side.n[0], nz: ns * side.t[1] + no * side.n[1], l: 0, u: 0 };
    if (prev) l += Math.hypot(x - prev.x, z - prev.z);
    p.l = l; p.u = l / 3; prev = p;
    return p;
  });
}
function balcony(G, side, sa, sb, depth, rc, F) {
  const { B, pal } = G, pts = balconyPts(G, side, sa, sb, depth, rc), n = pts.length;
  const yb = F - 0.26, yt = F + 0.02, yr = F + 1.15, yh = F + 1.21;
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p.x; cz += p.z; }
  cx /= n; cz /= n;
  fan(B.matte, cx, cz, pts, yt, true, pal.tile);
  fan(B.matte, cx, cz, pts, yb, false, pal.soffit);
  strip(B.metal, pts, 0, n - 1, yb, yt, 0, pal.alu, G.uvM);
  // 玻璃栏板（内外两面）+ 扶手
  strip(B.glass, pts, 0, n - 1, yt, yr, 0.05, pal.rail, G.uvG);
  strip(B.glass, pts, 0, n - 1, yt, yr, 0.062, pal.rail, G.uvG, true);
  strip(B.metal, pts, 0, n - 1, yr, yh, 0.03, pal.dark, G.uvM);
  strip(B.metal, pts, 0, n - 1, yr, yh, 0.09, pal.dark, G.uvM, true);
  hstrip(B.metal, pts, 0, n - 1, yh, 0.03, 0.09, pal.dark, true, G.uvM);
  hstrip(B.metal, pts, 0, n - 1, yr, 0.03, 0.09, pal.dark, false, G.uvM);
  // 立柱
  let acc = 0, next = 0.6;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-6) continue;
    const tx = (b.x - a.x) / len, tz = (b.z - a.z) / len;
    while (next <= acc + len) {
      const t = (next - acc) / len;
      obox(B.metal, a.x + (b.x - a.x) * t - a.nx * 0.056, a.z + (b.z - a.z) * t - a.nz * 0.056, tx, tz, 0.02, 0.02, yt, yr, pal.dark);
      next += 1.9;
    }
    acc += len;
  }
}

/* --------------------------------------------------- standard resi floor */
function frames(G, side, a, b, yb, yt) {
  const { B, pal, gOff } = G, M = B.metal;
  sbox(G, M, side, a, b, gOff - 0.07, gOff, yb, yb + 0.06, pal.dark, 'ft');
  sbox(G, M, side, a, b, gOff - 0.07, gOff, yt - 0.07, yt, pal.dark, 'fd');
  const clear = b - a, sm = a + clear * (clear > 3.5 ? 0.66 : 0.5);
  sbox(G, M, side, sm - 0.03, sm + 0.03, gOff - 0.06, gOff, yb, yt, pal.dark, 'flr');
  sbox(G, M, side, a, b, gOff - 0.055, gOff, yt - 0.63, yt - 0.58, pal.dark, 'fd');
}
// South elevation follows the plan's room grid rather than equal curtain-wall bays.
const frontages = { A:[3.5,2.85], B:[3.15,3.7,3,3.3], C:[3.05,3,3.5], D:[3.4,3,3.55] };
function southBays(G,b) {
  const units=b.units.filter(u=>u.f===b.start).reverse();
  const total=units.reduce((n,u)=>n+frontages[u.code].reduce((a,v)=>a+v,0),0);
  const bays=[];
  let edge=(G.w-total)/2-G.R;
  for(const [i,u] of units.entries()){
    const widths=i===2?[...frontages[u.code]].reverse():frontages[u.code];
    const divider=u.code==='B'&&![1,4,6,9].includes(b.id);
    for(const [k,width] of widths.entries()){
      const start=edge;edge+=width;
      const open=u.code==='B'&&k===1;
      const joint=i===2?k===1:k===2;
      const last=bays.at(-1);
      if((u.code==='C'||u.code==='D')&&joint){last.split=last.end;last.end=edge;continue;}
      bays.push({start,end:edge,open,divider:open&&divider});
    }
  }
  return bays;
}
// 圆角弧形凸窗轮廓：两端贴墙内根，正面圆弧玻璃 + 两侧圆角过渡
function bayWindowPts(G, sa, sb, depth) {
  const S = G.sides.S, x0 = S.o[0] + sa, x1 = S.o[0] + sb, zWall = S.o[1];
  const rc = Math.min(.56, depth * .5, (sb - sa) * .14), zFront = zWall + depth;
  const raw = [[x0, zWall - .1]];
  const AS = 5;
  for (let j = 0; j <= AS; j++) {
    const a = PI - (PI / 2) * j / AS;
    raw.push([x0 + rc + rc * Math.cos(a), zFront - rc + rc * Math.sin(a)]);
  }
  for (let j = 0; j <= AS; j++) {
    const a = PI / 2 - (PI / 2) * j / AS;
    raw.push([x1 - rc + rc * Math.cos(a), zFront - rc + rc * Math.sin(a)]);
  }
  raw.push([x1, zWall - .1]);
  let l = 0;
  const pts = raw.map(([x, z], i) => {
    if (i) l += Math.hypot(x - raw[i - 1][0], z - raw[i - 1][1]);
    const prev = raw[Math.max(0, i - 1)], next = raw[Math.min(raw.length - 1, i + 1)];
    const tx = next[0] - prev[0], tz = next[1] - prev[1], len = Math.hypot(tx, tz) || 1;
    return { x, z, nx: -tz / len, nz: tx / len, l, u: l / 3 };
  });
  return pts;
}
function polyAt(pts, s) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (s <= a.l + len || i === pts.length - 2) {
      const t = len > 1e-6 ? Math.max(0, Math.min(1, (s - a.l) / len)) : 0;
      const tx = (b.x - a.x) / (len || 1), tz = (b.z - a.z) / (len || 1);
      return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, tx, tz];
    }
  }
}
function bayStorey(G,F){
  const {B,pal,sides:{S},step}=G,top=F+step;
  let left=0;
  for(const [i,p] of G.bays.entries()){
    const a=p.start+.093,b=p.end-.093;
    const depth=p.open?1.25:1.0;
    const sill=F+(p.open ? .1 : .72);
    if(a>left){
      if(a-left>.62){
        // 凸窗之间的竖向深色百叶凹槽（与香槟实墙交错，贴近实拍立面的深浅节奏）
        sbox(G,B.matte,S,left+.06,a-.06,.28,.34,F,top,pal.dark,'f');
        sbox(G,B.metal,S,left,left+.06,-.02,.3,F,top,pal.champagne,'flr');
        sbox(G,B.metal,S,a-.06,a,-.02,.3,F,top,pal.champagne,'flr');
        for(let y=F+.1;y<top-.1;y+=.21)sbox(G,B.metal,S,left+.05,a-.05,-.1,.28,y,y+.05,pal.bronze,'flrtd');
      }else{
        sbox(G,B.metal,S,left,a,-.06,.36,F,top,pal.alu,'flr');
      }
    }
    if(i===0&&a<0)sbox(G,B.metal,S,a,0,-.08,.55,F,top,pal.alu,'l');
    if(i===G.bays.length-1&&b>S.L)sbox(G,B.metal,S,S.L,b,-.08,.55,F,top,pal.alu,'r');
    left=b;
    if(p.open){
      balcony(G,S,a,b,depth,.28,F);
      if(p.divider)sbox(G,B.metal,S,b-.12,b,-depth,.1,F,top,pal.alu,'flr');
      sbox(G,B.glass,S,a,b,.18,.18,sill,top,pal.glass,'f');
      frames(G,S,a,b,sill,top);
    }else{
      const bpts = bayWindowPts(G, a, b, depth), L = bpts.at(-1).l;
      strip(B.metal, bpts, 0, bpts.length - 1, F, sill, 0, pal.alu, G.uvM);
      hstrip(B.metal, bpts, 0, bpts.length - 1, sill, -.05, .14, pal.aluS, true, G.uvM);
      strip(B.glass, bpts, 0, bpts.length - 1, sill, top - .1, 0, pal.glass, G.uvG);
      strip(B.metal, bpts, 0, bpts.length - 1, top - .1, top, 0, pal.alu, G.uvM);
      const stations = p.split
        ? [.06, Math.max(.12, Math.min(.88, (p.split - a) / (b - a))), .94]
        : [0.08, i % 2 ? .5 : .5, .92];
      for (const u of [...new Set(stations.map(v => +v.toFixed(3)))]) {
        const [mx, mz, tx, tz] = polyAt(bpts, L * u);
        obox(B.metal, mx, mz, tx, tz, .026, .045, sill - .06, top - .1, pal.dark);
      }
    }
    curtains(G,S,Math.max(a,.36-G.R),Math.min(b,S.L+G.R-.36),sill,top);
  }
  if(left<S.L)sbox(G,B.metal,S,left,S.L,-.03,.36,F,top,pal.alu,'flr');
}
function endWindows(G,side,F){
  const {B,pal}=G,top=F+G.step,sill=F+.72;
  const count=Math.max(2,Math.round(side.L/4.5)),pitch=side.L/count, louverIdx=count>=3?Math.floor(count/2):-1;
  for(let i=0;i<count;i++){
    const a=i*pitch+.13,b=(i+1)*pitch-.13;
    sbox(G,B.metal,side,i*pitch,a,-.05,.35,F,top,pal.alu,'fr');
    sbox(G,B.metal,side,b,(i+1)*pitch,-.05,.35,F,top,pal.alu,'fl');
    if(i===louverIdx){
      // 竖向深色百叶格栅带：上下贯通的通风百叶分缝与香槟收边
      sbox(G,B.matte,side,a,b,.26,.32,F,top,pal.dark,'f');
      sbox(G,B.metal,side,a-.1,a,-.12,.28,F,top,pal.bronze,'flr');
      sbox(G,B.metal,side,b,b+.1,-.12,.28,F,top,pal.bronze,'flr');
      for(let y=F+.12;y<top-.12;y+=.2)sbox(G,B.metal,side,a,b,-.1,.26,y,y+.055,pal.dark,'flrtd');
      sbox(G,B.metal,side,a-.1,b+.1,-.18,.3,F,F+.42,pal.alu,'flrtd');
      continue;
    }
    sbox(G,B.metal,side,a,b,-.64,.22,F,sill,pal.alu,'flrtd');
    sbox(G,B.metal,side,a,b,-.66,-.64,sill-.06,sill,pal.champagne,'flrt');
    sbox(G,B.glass,side,a,b,-.6,.12,sill,top-.12,pal.glass,'flr');
    sbox(G,B.metal,side,a,b,-.64,.22,top-.12,top,pal.dark,'flrd');
    for(const m of [a+.04,a+.71,b-.71,b-.04])sbox(G,B.metal,side,m-.028,m+.028,-.65,-.56,sill,top-.12,pal.dark,'flr');
    curtains(G,side,a,b,sill,top-.12);
  }
}
function stdFloor(G, F) {
  const { B, pal, pts, segs, sides, step, sp, pw, gOff } = G, yT = F + step;
  for (const sg of segs) {
    if(sg.side==='E'||sg.side==='W'||(G.hi&&sg.side==='S'))continue;
    const arc = sg.side === 'arc', balc = !arc && G.isBalc(sg.side, sg.bay);
    if(arc){
      // 弧形转角：整圈外挑香槟弧面眉板 + 大面弧形玻璃
      strip(B.metal, pts, sg.i0, sg.i1, F, F + .46, -.44, pal.alu, G.uvM);
      hstrip(B.metal, pts, sg.i0, sg.i1, F + .46, -.44, gOff, pal.alu, true, G.uvM);
      hstrip(B.metal, pts, sg.i0, sg.i1, F, -.44, gOff, pal.aluS, false, G.uvM);
      strip(B.glass, pts, sg.i0, sg.i1, F + .46, yT, gOff, pal.glass, G.uvG);
      for(const idx of [sg.i0, sg.i1]){
        const p = pts[idx], a = pts[Math.max(0, idx - 1)], b = pts[Math.min(pts.length - 1, idx + 1)];
        const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
        obox(B.metal, p.x - p.nx * (gOff - .03), p.z - p.nz * (gOff - .03), dx / len, dz / len, .03, .04, F + .46, yT, pal.dark);
      }
      arcCurtain(G, sg, F + .46, yT);
      continue;
    }
    if (!balc) {
      strip(B.metal, pts, sg.i0, sg.i1, F, F + sp, 0, pal.alu, G.uvM);
      hstrip(B.metal, pts, sg.i0, sg.i1, F + sp, 0, gOff, pal.aluS, false, G.uvM);
    }
    const yb = balc ? F + 0.1 : F + sp;
    strip(B.glass, pts, sg.i0, sg.i1, yb, yT, gOff, pal.glass, G.uvG);
    if (arc) { arcCurtain(G, sg, yb, yT); continue; }
    const side = sides[sg.side], inf = G.infill[sg.side];
    const a = sg.s0 + pw / 2 + inf, b = sg.s1 - pw / 2 - inf;
    if (inf > 0) {
      sbox(G, B.metal, side, sg.s0 + pw / 2, a, 0, gOff, F + sp, yT, pal.alu, 'fr');
      sbox(G, B.metal, side, b, sg.s1 - pw / 2, 0, gOff, F + sp, yT, pal.alu, 'fl');
    }
    frames(G, side, a, b, yb, yT);
    curtains(G, side, a, b, yb, yT);
  }
  if(G.hi)bayStorey(G,F);
  endWindows(G,sides.E,F);
  endWindows(G,sides.W,F);
  for (const [key, ka, kb, depth] of G.balcs) {
    const side = sides[key];
    balcony(G, side, ka * side.bw, (kb + 1) * side.bw, depth, G.rc, F);
  }
}
function piers(G, y0, y1) {
  const { B, pal, sides, pw } = G;
  for (const key of 'SENW') {
    const sd = sides[key];
    if(key==='E'||key==='W'||(G.hi&&key==='S'))continue;
    for (let k = 0; k <= sd.nb; k++) {
      const s = k * sd.bw, s0 = k === 0 ? 0 : s - pw / 2, s1 = k === sd.nb ? sd.L : s + pw / 2;
      sbox(G, B.metal, sd, s0, s1, -0.085, G.gOff, y0, y1, pal.alu, 'flr', s0, 0.004);
      if (k === 0 || k === sd.nb || k === Math.round(sd.nb / 2)) {
        sbox(G, B.metal, sd, s0 + .045, s1 - .045, -.125, -.07, y0, y1, pal.champagne, 'flr');
      }
    }
  }
}

/* -------------------------------------------------- high-rise lobby floor */
function lobbyHi(G) {
  const { B, pal, pts, sides, w, d, R, base } = G, n = pts.length - 1;
  const cy = base - 0.33, fy = 0.12, Lg = Math.min(2.2, R - 0.4), ci = 5.0;
  strip(B.matte, pts, 0, n, 0, fy, -0.35, pal.stoneDark, G.uvT);
  fan(B.matte, 0, 0, shift(pts, -0.35), fy, true, pal.lobbyFloor);
  fan(B.matte, 0, 0, pts, cy, false, pal.soffit);
  strip(B.metal, pts, 0, n, cy, base, 0, pal.alu, G.uvM);
  // 柱
  for (const key of 'SENW') {
    const sd = sides[key];
    for (let k = 0; k <= sd.nb; k++) {
      if (key === 'S' && k * 2 === sd.nb) continue; // 入口中轴不落柱
      const s = k * sd.bw, hw = k === 0 || k === sd.nb ? 0.3 : 0.45;
      sbox(G, B.matte, sd, k === 0 ? 0 : s - hw, k === sd.nb ? sd.L : s + hw, -0.05, 0.85, fy, cy, pal.stone, 'flr');
    }
  }
  for (const ar of G.arcs) cyl(B.matte, ar.c[0], ar.c[1], 0.5, fy, cy, 16, pal.stone);
  // 玻璃幕墙
  strip(B.glass, pts, 0, n, fy + 0.08, cy - 0.1, Lg, pal.lobbyGlass, G.uvG);
  strip(B.metal, pts, 0, n, fy, fy + 0.08, Lg - 0.08, pal.dark, G.uvM);
  hstrip(B.metal, pts, 0, n, fy + 0.08, Lg - 0.08, Lg, pal.dark, true, G.uvM);
  strip(B.metal, pts, 0, n, cy - 0.1, cy, Lg - 0.08, pal.dark, G.uvM);
  hstrip(B.metal, pts, 0, n, cy - 0.1, Lg - 0.08, Lg, pal.dark, false, G.uvM);
  const S = sides.S, c = S.L / 2;
  for (const key of 'SENW') {
    const sd = sides[key];
    for (let j = 0; j <= sd.nb * 2; j++) {
      const s = (j * sd.bw) / 2;
      if (key === 'S' && Math.abs(s - c) < 1.9) continue;
      sbox(G, B.metal, sd, j === 0 ? 0 : s - 0.035, j === sd.nb * 2 ? sd.L : s + 0.035, Lg - 0.08, Lg, fy, cy, pal.dark, 'flr');
    }
    sbox(G, B.metal, sd, 0, sd.L, Lg - 0.07, Lg, 2.86, 2.93, pal.dark, 'fd');
    G.B.glow.quad(G.P(sd, 0.6, 1.2, cy - 0.06), G.P(sd, sd.L - 0.6, 1.2, cy - 0.06), G.P(sd, sd.L - 0.6, 1.34, cy - 0.06), G.P(sd, 0.6, 1.34, cy - 0.06), [0, -1, 0], pal.glowWarm);
    G.B.glow.quad(G.P(sd, 0.6, 3.4, cy - 0.06), G.P(sd, sd.L - 0.6, 3.4, cy - 0.06), G.P(sd, sd.L - 0.6, 3.52, cy - 0.06), G.P(sd, 0.6, 3.52, cy - 0.06), [0, -1, 0], pal.glowSoft);
  }
  // 大堂内核、背景墙、前台
  box(B.matte, -(w / 2 - ci), w / 2 - ci, fy, cy, -(d / 2 - ci), d / 2 - ci, pal.lobbyWall, 'EWSN');
  G.B.glow.quad(G.P(S, c - 3.2, ci - 0.1, 0.6), G.P(S, c + 3.2, ci - 0.1, 0.6), G.P(S, c + 3.2, ci - 0.1, 3.8), G.P(S, c - 3.2, ci - 0.1, 3.8), [0, 0, 1], pal.glowWall);
  sbox(G, B.matte, S, c - 1.7, c + 1.7, 3.7, 4.5, fy, fy + 1.05, pal.desk, 'flrt');
  // 入口门斗 + 雨篷
  const vo = Lg - 1.3, vy = 3.0;
  sbox(G, B.glass, S, c - 1.9, c + 1.9, vo, vo, fy, vy, pal.lobbyGlass, 'f');
  sbox(G, B.glass, S, c - 1.9, c - 1.9, vo, Lg, fy, vy, pal.lobbyGlass, 'l');
  sbox(G, B.glass, S, c + 1.9, c + 1.9, vo, Lg, fy, vy, pal.lobbyGlass, 'r');
  for (const s of [c - 1.9, c - 0.95, c, c + 0.95, c + 1.9]) sbox(G, B.metal, S, s - 0.04, s + 0.04, vo - 0.05, vo + 0.03, fy, vy, pal.dark, 'flr');
  sbox(G, B.metal, S, c - 1.9, c + 1.9, vo - 0.05, vo + 0.03, vy - 0.1, vy, pal.dark, 'fdt');
  sbox(G, B.metal, S, c - 0.14, c - 0.1, vo - 0.14, vo - 0.05, 0.95, 1.6, pal.steel, 'flr');
  sbox(G, B.metal, S, c + 0.1, c + 0.14, vo - 0.14, vo - 0.05, 0.95, 1.6, pal.steel, 'flr');
  sbox(G, B.metal, S, c - 3.4, c + 3.4, -1.7, vo + 0.05, vy, vy + 0.28, pal.alu, 'flrt');
  sbox(G, B.matte, S, c - 3.3, c + 3.3, -1.6, vo, vy - 0.03, vy, pal.wood, 'd');
  G.B.glow.quad(G.P(S, c - 3, -1.0, vy - 0.09), G.P(S, c + 3, -1.0, vy - 0.09), G.P(S, c + 3, -0.88, vy - 0.09), G.P(S, c - 3, -0.88, vy - 0.09), [0, -1, 0], pal.glowWarm);
}

/* -------------------------------------------------- low-rise ground floor */
function wallOpen(G, side, sa, sb, y0, y1, ops, col, dep) {
  const buf = G.B.matte, P = (s, o, y) => G.P(side, s, o, y);
  const n = [side.n[0], 0, side.n[1]], t = [side.t[0], 0, side.t[1]], tn = [-t[0], 0, -t[1]];
  const wall = (s0, s1, ya, yb) => {
    if (s1 - s0 < 1e-4 || yb - ya < 1e-4) return;
    buf.quad(P(s0, 0, ya), P(s1, 0, ya), P(s1, 0, yb), P(s0, 0, yb), n, col);
  };
  let cur = sa;
  for (const o of ops) {
    wall(cur, o.a, y0, y1);
    wall(o.a, o.b, y0, o.y0);
    wall(o.a, o.b, o.y1, y1);
    buf.quad(P(o.a, 0, o.y0), P(o.a, dep, o.y0), P(o.a, dep, o.y1), P(o.a, 0, o.y1), t, col);
    buf.quad(P(o.b, 0, o.y0), P(o.b, dep, o.y0), P(o.b, dep, o.y1), P(o.b, 0, o.y1), tn, col);
    if (o.y0 > y0 + 1e-4) buf.quad(P(o.a, 0, o.y0), P(o.b, 0, o.y0), P(o.b, dep, o.y0), P(o.a, dep, o.y0), [0, 1, 0], col);
    if (o.y1 < y1 - 1e-4) buf.quad(P(o.a, 0, o.y1), P(o.b, 0, o.y1), P(o.b, dep, o.y1), P(o.a, dep, o.y1), [0, -1, 0], col);
    cur = o.b;
  }
  wall(cur, sb, y0, y1);
}
function doorLo(G, side, c, hw, hgt, canopy) {
  const { B, pal } = G, dep = 0.22, lw = Math.min(1.0, hw - 0.55);
  sbox(G, B.matte, side, c - lw, c - 0.015, dep - 0.06, dep, 0.02, hgt - 0.35, pal.bronze, 'f');
  sbox(G, B.matte, side, c + 0.015, c + lw, dep - 0.06, dep, 0.02, hgt - 0.35, pal.bronze, 'f');
  sbox(G, B.metal, side, c - 0.13, c - 0.09, dep - 0.12, dep - 0.06, 0.9, 1.5, pal.steel, 'flr');
  sbox(G, B.metal, side, c + 0.09, c + 0.13, dep - 0.12, dep - 0.06, 0.9, 1.5, pal.steel, 'flr');
  sbox(G, B.glass, side, c - hw, c - lw, dep, dep, 0.02, hgt, pal.glass, 'f');
  sbox(G, B.glass, side, c + lw, c + hw, dep, dep, 0.02, hgt, pal.glass, 'f');
  sbox(G, B.glass, side, c - lw, c + lw, dep, dep, hgt - 0.35, hgt, pal.glass, 'f');
  const f = (s0, s1, y0, y1) => sbox(G, B.metal, side, s0, s1, dep - 0.06, dep, y0, y1, pal.dark, 'flrt');
  f(c - hw, c - hw + 0.06, 0.02, hgt);
  f(c + hw - 0.06, c + hw, 0.02, hgt);
  f(c - lw - 0.05, c - lw, 0.02, hgt);
  f(c + lw, c + lw + 0.05, 0.02, hgt);
  f(c - hw, c + hw, hgt - 0.06, hgt);
  f(c - hw, c + hw, 0.02, 0.1);
  f(c - lw, c + lw, hgt - 0.4, hgt - 0.35);
  sbox(G, B.matte, side, c - hw, c + hw, 0, dep, 0, 0.02, pal.stoneDark, 't');
  if (canopy) {
    sbox(G, B.metal, side, c - hw - 0.9, c + hw + 0.9, -1.5, 0, hgt + 0.08, hgt + 0.26, pal.alu, 'flrt');
    sbox(G, B.matte, side, c - hw - 0.8, c + hw + 0.8, -1.4, 0, hgt + 0.05, hgt + 0.08, pal.wood, 'd');
    const y = hgt - 0.01;
    G.B.glow.quad(G.P(side, c - hw - 0.4, -0.9, y), G.P(side, c + hw + 0.4, -0.9, y), G.P(side, c + hw + 0.4, -0.78, y), G.P(side, c - hw - 0.4, -0.78, y), [0, -1, 0], pal.glowWarm);
  }
}
function baseLo(G) {
  const { B, pal, pts, sides, segs, w, d, R, base, step, stilt } = G;
  const n = pts.length - 1, y1 = base + step, cy = y1 - 0.14, fy = 0.12, dep = 0.22, ci = G.ci;
  const x0 = -(w / 2 - ci), x1 = w / 2 - ci, z0 = -(d / 2 - ci), z1 = d / 2 - ci;
  // 二层楼板底
  if (!stilt) fan(B.matte, 0, 0, pts, cy, false, pal.soffit);
  else {
    fan(B.matte, 0, 0, [...halfOutline(G, -stilt), { x: 0, z: stilt * d / 2 }], cy, false, pal.soffit);
    fan(B.matte, 0, 0, [...halfOutline(G, stilt), { x: 0, z: -stilt * d / 2 }], cy, false, pal.wood);
  }
  // 石材基座层（住宅部分）
  for (const key of 'SENW') {
    const sd = sides[key], isNS = key === 'S' || key === 'N';
    let k0 = 0, k1 = sd.nb - 1;
    if (stilt) {
      const ks = [];
      for (let k = 0; k < sd.nb; k++) if (G.P(sd, (k + 0.5) * sd.bw, 0, 0)[0] * stilt < 0) ks.push(k);
      if (!ks.length) continue;
      k0 = ks[0]; k1 = ks[ks.length - 1];
    }
    const sa = k0 * sd.bw, sb = (k1 + 1) * sd.bw, ops = [];
    const dC = stilt ? ((stilt < 0 ? k0 : k1) + 0.5) * sd.bw : sd.L / 2;
    const dHw = stilt ? 0.95 : key === 'S' ? 1.6 : 1.2, dH = stilt ? 2.45 : 2.55;
    const hasDoor = key === 'S' || (key === 'N' && !stilt);
    for (let k = k0; k <= k1; k++) {
      const c = (k + 0.5) * sd.bw, hw = isNS ? 1.2 : 0.9;
      if (hasDoor && Math.abs(c - dC) < hw + dHw + 0.15) continue;
      ops.push({ a: c - hw, b: c + hw, y0: 0.9, y1: 2.5, kind: 'win' });
    }
    if (hasDoor) ops.push({ a: dC - dHw, b: dC + dHw, y0: 0, y1: dH, kind: 'door' });
    ops.sort((p, q) => p.a - q.a);
    wallOpen(G, sd, sa, sb, 0, y1, ops, pal.stone, dep);
    sbox(G, B.matte, sd, sa, sb, -0.06, 0, 0, 0.45, pal.stoneDark, 'ft');
    sbox(G, B.metal, sd, sa, sb, -0.1, 0, cy, y1, pal.alu, 'fdt');
    for (const o of ops) {
      if (o.kind === 'door') { doorLo(G, sd, (o.a + o.b) / 2, (o.b - o.a) / 2, o.y1, key === 'S'); continue; }
      sbox(G, B.glass, sd, o.a, o.b, dep, dep, o.y0, o.y1, pal.glass, 'f');
      sbox(G, B.metal, sd, o.a, o.b, dep - 0.05, dep, o.y0, o.y0 + 0.06, pal.dark, 'ft');
      sbox(G, B.metal, sd, o.a, o.b, dep - 0.05, dep, o.y1 - 0.06, o.y1, pal.dark, 'fd');
      sbox(G, B.metal, sd, o.a, o.a + 0.06, dep - 0.05, dep, o.y0, o.y1, pal.dark, 'flr');
      sbox(G, B.metal, sd, o.b - 0.06, o.b, dep - 0.05, dep, o.y0, o.y1, pal.dark, 'flr');
      const m = (o.a + o.b) / 2;
      sbox(G, B.metal, sd, m - 0.03, m + 0.03, dep - 0.045, dep, o.y0, o.y1, pal.dark, 'flr');
      curtains(G, sd, o.a, o.b, o.y0, o.y1, dep + 0.16);
    }
  }
  for (const sg of segs) {
    if (sg.side !== 'arc' || (stilt && sg.east === stilt > 0)) continue;
    strip(B.matte, pts, sg.i0, sg.i1, 0, y1, 0, pal.stone, G.uvT);
    strip(B.matte, pts, sg.i0, sg.i1, 0, 0.45, -0.06, pal.stoneDark, G.uvT);
    hstrip(B.matte, pts, sg.i0, sg.i1, 0.45, -0.06, 0, pal.stoneDark, true, G.uvT);
    strip(B.metal, pts, sg.i0, sg.i1, cy, y1, -0.1, pal.alu, G.uvM);
    hstrip(B.metal, pts, sg.i0, sg.i1, cy, -0.1, 0, pal.aluS, false, G.uvM);
    hstrip(B.metal, pts, sg.i0, sg.i1, y1, -0.1, 0, pal.alu, true, G.uvM);
  }
  if (!stilt) {
    box(B.metal, x0, x1, 0, cy, z0, z1, pal.core, 'EWSN');
    return;
  }
  // ---- 架空半栋
  const ho = halfOutline(G, stilt), m = ho.length, poly = [...ho, { x: 0, z: -stilt * d / 2 }];
  let cx = 0, cz = 0;
  for (const p of poly) { cx += p.x; cz += p.z; }
  cx /= poly.length; cz /= poly.length;
  strip(B.matte, ho, 0, m - 1, 0, fy, -0.3, pal.stoneDark, G.uvT);
  hstrip(B.matte, ho, 0, m - 1, fy, -0.3, 0, pal.stoneFloor, true, G.uvT);
  fan(B.matte, cx, cz, poly, fy, true, pal.stoneFloor);
  for (const key of 'SENW') {
    const sd = sides[key];
    for (let k = 0; k <= sd.nb; k++) {
      const s = k * sd.bw;
      if (G.P(sd, s, 0, 0)[0] * stilt <= 0) continue;
      sbox(G, B.matte, sd, k === 0 ? 0 : s - 0.3, k === sd.nb ? sd.L : s + 0.3, -0.02, 0.58, fy, cy, pal.stone, 'flr');
    }
  }
  for (const ar of G.arcs) if (ar.east === stilt > 0) cyl(B.matte, ar.c[0], ar.c[1], 0.4, fy, cy, 14, pal.stone);
  // 背墙 / 分隔墙 / 住宅内核
  const bz = d / 2 - 3.2, bx = w / 2 - 3.2, dir = [stilt, 0, 0];
  box(B.matte, stilt < 0 ? -bx : 0, stilt < 0 ? 0 : bx, fy, cy, -bz, bz, pal.lobbyWall, stilt < 0 ? 'WSN' : 'ESN');
  B.matte.quad([0, 0, z0], [0, cy, z0], [0, cy, z1], [0, 0, z1], dir, pal.lobbyWall);
  B.matte.quad([0, 0, z1], [0, cy, z1], [0, cy, d / 2], [0, 0, d / 2], dir, pal.stone);
  B.matte.quad([0, 0, -d / 2], [0, cy, -d / 2], [0, cy, z0], [0, 0, z0], dir, pal.stone);
  box(B.metal, stilt < 0 ? 0 : x0, stilt < 0 ? x1 : 0, 0, cy, z0, z1, pal.core, stilt < 0 ? 'ESN' : 'WSN');
  // 架空层玻璃大堂
  const S = sides.S, sc = (stilt * w) / 4 + w / 2 - R;
  sbox(G, B.glass, S, sc - 3, sc + 3, 1.4, 1.4, fy, 2.6, pal.lobbyGlass, 'f');
  sbox(G, B.glass, S, sc - 3, sc - 3, 1.4, bz, fy, 2.6, pal.lobbyGlass, 'l');
  sbox(G, B.glass, S, sc + 3, sc + 3, 1.4, bz, fy, 2.6, pal.lobbyGlass, 'r');
  for (const s of [sc - 3, sc - 1, sc + 1, sc + 3]) sbox(G, B.metal, S, s - 0.04, s + 0.04, 1.36, 1.44, fy, 2.6, pal.dark, 'flr');
  sbox(G, B.metal, S, sc - 3.04, sc + 3.04, 1.36, 1.44, 2.6, 2.68, pal.dark, 'ftd');
  G.B.glow.quad(G.P(S, sc - 2.5, bz - 0.06, 0.5), G.P(S, sc + 2.5, bz - 0.06, 0.5), G.P(S, sc + 2.5, bz - 0.06, 2.3), G.P(S, sc - 2.5, bz - 0.06, 2.3), [0, 0, 1], pal.glowWall);
  for (let x = stilt * 2.1; Math.abs(x) < w / 2 - 4.2; x += stilt * 4.17) {
    for (const z of [-(d / 2 - 1.6), d / 2 - 1.6]) {
      B.glow.quad([x - 0.12, cy - 0.06, z - 0.12], [x + 0.12, cy - 0.06, z - 0.12], [x + 0.12, cy - 0.06, z + 0.12], [x - 0.12, cy - 0.06, z + 0.12], [0, -1, 0], pal.glowWarm);
    }
  }
}

/* 窗洞外表面中心/朝向（供夜间亮窗内透层定位，坐标与一层 storey 几何一致） */
export function windowSlots(b) {
  const G = setup(b);
  if (G.hi) G.bays = southBays(G, b);
  const F = G.hi ? G.base : G.step, top = F + G.step, out = [];
  if (G.hi) {
    const S = G.sides.S, sill = F + .72, depth = 1.0;
    for (const p of G.bays) {
      if (p.open) continue;
      const a = p.start + .14, bb = p.end - .14, y0 = sill + .06, y1 = top - .16;
      out.push({ x: S.o[0] + (a + bb) / 2, y: (y0 + y1) / 2, z: S.o[1] + depth + .03, nx: 0, nz: 1, w: Math.max(.4, bb - a), h: Math.max(.4, y1 - y0) });
    }
  }
  for (const key of ['E', 'W']) {
    const side = G.sides[key], sill = F + .72, count = Math.max(2, Math.round(side.L / 4.5)), pitch = side.L / count, li = count >= 3 ? Math.floor(count / 2) : -1;
    for (let i = 0; i < count; i++) {
      if (i === li) continue;
      const a = i * pitch + .3, bb = (i + 1) * pitch - .3, y0 = sill + .06, y1 = top - .14, P = G.P(side, (a + bb) / 2, -.63, (y0 + y1) / 2);
      out.push({ x: P[0], y: P[1], z: P[2], nx: side.n[0], nz: side.n[1], w: bb - a, h: y1 - y0 });
    }
  }
  for (const sg of G.segs) {
    if ((sg.side !== 'N' && sg.side !== 'S') || (G.hi && sg.side === 'S') || G.isBalc(sg.side, sg.bay)) continue;
    const side = G.sides[sg.side], a = sg.s0 + G.pw / 2 + G.infill[sg.side] + .06, bb = sg.s1 - G.pw / 2 - G.infill[sg.side] - .06, y0 = F + G.sp + .06, y1 = top - .1;
    if (bb <= a) continue;
    const P = G.P(side, (a + bb) / 2, G.gOff - .03, (y0 + y1) / 2);
    out.push({ x: P[0], y: P[1], z: P[2], nx: side.n[0], nz: side.n[1], w: bb - a, h: y1 - y0 });
  }
  return out;
}

export function facadeParts(b) {
  const G = setup(b), { B, pal, pts, H, step, hi, base } = G;
  const start = hi ? base : step;
  if (hi) {
    G.bays = southBays(G,b);
    lobbyHi(G);
  } else baseLo(G);
  piers(G, hi ? base - .33 : step, H);
  const x = G.w / 2 - G.ci, z = G.d / 2 - G.ci;
  box(B.metal, -x, x, hi ? base - .33 : step - .14, H, -z, z, pal.core, 'EWSN');
  strip(B.metal, pts, 0, pts.length - 1, start, H - .05, .45, pal.core, G.uvM, true);
  fan(B.metal, 0, 0, shift(pts, .45), H - .05, false, pal.core);
  const podium = parts(B, 'Podium_' + b.id);
  for (const key in B) B[key] = new Buf(B[key].k);
  stdFloor(G, start);
  return {podium, storey: parts(B, 'Storey_' + b.id)};
}

function parts(B,name) {
  const res = resources(), group = new THREE.Group();
  group.name = name;
  const flags = {
    metal: [true, true], matte: [true, true], curtain: [false, true], glass: [false, false], glow: [false, false],
  };
  for (const key of ['metal', 'matte', 'curtain', 'glass', 'glow']) {
    const buf = B[key];
    if (!buf.n) continue;
    const mesh = new THREE.Mesh(buf.geometry(), res[key]);
    mesh.name = res[key].name = key;
    mesh.castShadow = flags[key][0];
    mesh.receiveShadow = flags[key][1];
    if (key === 'glass') mesh.renderOrder = 2;
    group.add(mesh);
  }
  return group;
}
