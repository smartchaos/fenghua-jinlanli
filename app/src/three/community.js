import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import courtModelUrl from '../assets/jinlanli-court.glb?url';
import { garden } from './b3d/garden.js';
import { arrival, axis as ARRIVAL_AXIS } from './b3d/arrival.js';
import { club } from './b3d/club.js';
import { B3D_BUILDINGS } from './b3d/siteData.js';

/* 地块模板局部坐标 (u, v) ∈ [-84, 84] × [-125, 125] 到 spax 世界坐标的纯对角映射（无剪切、无旋转）：
 * 东西墙恒为 x = -92 / 82，南北墙恒为 z = -118 / 112，严格与东侧顾扬路(x=110)平行。
 * 园林、东门、下沉庭院、围墙、挡土墙全部轴对齐摆放，消除东门倾斜。 */
export const COMMUNITY_TRANSFORM = {
  sx: 174 / 168,
  ox: -5,
  sz: 0.92,
  oz: -3,
  oy: 4.8,
};

const PODIUM_Y = COMMUNITY_TRANSFORM.oy;
const WEST_X = -84 * COMMUNITY_TRANSFORM.sx + COMMUNITY_TRANSFORM.ox;   // -92
const EAST_X = 84 * COMMUNITY_TRANSFORM.sx + COMMUNITY_TRANSFORM.ox;    // 82
const NORTH_Z = -125 * COMMUNITY_TRANSFORM.sz + COMMUNITY_TRANSFORM.oz; // -118
const SOUTH_Z = 125 * COMMUNITY_TRANSFORM.sz + COMMUNITY_TRANSFORM.oz;  // 112

// 东门内界取 17.2：让开中心水池水面(东缘 x≈13.9)与池岸压边(约 14.7)，同时保留约 82m 的东西向门厅纵深
const GATE_INNER_X = 17.2;
const GATE = {
  axisZ: 7.5,
  sx: (99.2 - GATE_INNER_X) / (91 - 23),
  sz: 0.93,
  innerX: GATE_INNER_X,
};
GATE.ox = GATE.innerX - GATE.sx * 23;

const gateWorldX = gx => GATE.ox + GATE.sx * gx;
const gateWorldZ = gz => GATE.axisZ + GATE.sz * gz;

/* 与 building_3d/world.js 一致的园林模板变形及其精确逆变换 */
function warp(x, z){
  const t = x / 84;
  const zz = z < -30 ? -3 + (z + 30) * (1.14 - .126 * t)
    : z < 48 ? 24 + z * .9
    : 67.2 + (z - 48) * .76;
  return [x * .86 + zz * .087, zz];
}
export function inverseWarp(xw, zw){
  let u = xw / .86, v = (zw - 24) / .9;
  for(let i = 0; i < 24; i++){
    const [x, z] = warp(u, v), ex = x - xw, ez = z - zw;
    if(Math.hypot(ex, ez) < 1e-10) break;
    const e = 1e-4, [x1, z1] = warp(u + e, v), [x2, z2] = warp(u, v + e);
    const j11 = (x1 - x) / e, j12 = (x2 - x) / e, j21 = (z1 - z) / e, j22 = (z2 - z) / e;
    const det = j11 * j22 - j12 * j21;
    u -= (j22 * ex - j12 * ez) / det;
    v -= (-j21 * ex + j11 * ez) / det;
  }
  return [u, v];
}

// b3d 世界坐标 -> spax 世界坐标（供 buildings.js 初始标签/楼位使用）
export function toWorldXZ(x, z){
  const [u, v] = inverseWarp(x, z);
  return [COMMUNITY_TRANSFORM.sx * u + COMMUNITY_TRANSFORM.ox, COMMUNITY_TRANSFORM.sz * v + COMMUNITY_TRANSFORM.oz];
}
function localToWorldX(u){ return COMMUNITY_TRANSFORM.sx * u + COMMUNITY_TRANSFORM.ox; }
function localToWorldZ(v){ return COMMUNITY_TRANSFORM.sz * v + COMMUNITY_TRANSFORM.oz; }

// 东门低处铺装范围（arrival 局部 gx, gz），转成园林模板 (u, v) 矩形用于精确挖洞
function computeEntryHoleRects(){
  const boxes = [
    [23.2, 66.9, -12.2, 12.2],      // 下沉庭院底板及台阶
    [66.4, 91.5, -12.05, 12.05],    // 主门前车道铺装（与下沉庭院略重叠，保证连续）
    [74.2, 91.5, 11.9, 34.55],      // 南侧翼铺装
    [74.2, 91.5, -34.55, -11.9],    // 北侧翼铺装
  ];
  return boxes.map(([gx0, gx1, gz0, gz1]) => {
    const wx0 = gateWorldX(gx0), wx1 = gateWorldX(gx1), wz0 = gateWorldZ(gz0), wz1 = gateWorldZ(gz1);
    return [
      (wx0 - COMMUNITY_TRANSFORM.ox) / COMMUNITY_TRANSFORM.sx,
      (wx1 - COMMUNITY_TRANSFORM.ox) / COMMUNITY_TRANSFORM.sx,
      (wz0 - COMMUNITY_TRANSFORM.oz) / COMMUNITY_TRANSFORM.sz,
      (wz1 - COMMUNITY_TRANSFORM.oz) / COMMUNITY_TRANSFORM.sz,
    ];
  });
}

function buildGrounds(entryRectsLocal){
  const lawn = garden(B3D_BUILDINGS.map(b => {
    const [x, z] = inverseWarp(b.x, b.z);
    const corners = [];
    for(const sx of [-1, 1]) for(const sz of [-1, 1]){
      corners.push(inverseWarp(b.x + sx * (b.w / 2 + 1.3), b.z + sz * (b.d / 2 + 2)));
    }
    const xs = corners.map(p => p[0]), zs = corners.map(p => p[1]);
    const threshold = inverseWarp(b.x, b.z + b.d / 2 + .25)[1];
    return { ...b, x, z, threshold, w: b.w / .86 + 3, d: b.d * 1.38,
      clearance: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
  }), { entryRects: entryRectsLocal });

  const mat = new THREE.Matrix4();
  for(const obj of lawn.children){
    if(obj.isInstancedMesh){
      for(let i = 0; i < obj.count; i++){
        obj.getMatrixAt(i, mat);
        const e = mat.elements;
        e[12] = localToWorldX(e[12]);
        e[14] = localToWorldZ(e[14]);
        e[13] += PODIUM_Y;
        obj.setMatrixAt(i, mat);
      }
      obj.instanceMatrix.needsUpdate = true;
      obj.computeBoundingSphere();
    }else if(obj.geometry?.attributes?.position){
      const p = obj.geometry.attributes.position;
      for(let i = 0; i < p.count; i++){
        p.setXYZ(i, localToWorldX(p.getX(i)), p.getY(i) + PODIUM_Y, localToWorldZ(p.getZ(i)));
      }
      p.needsUpdate = true;
      obj.geometry.computeBoundingSphere();
      obj.geometry.computeBoundingBox();
    }
  }
  // 本场景关闭了 ColorManagement，ShaderMaterial 内 uDeep/uShallow 需手动转线性，避免输出二次 sRGB 发白
  lawn.userData.water.uniforms.uDeep.value.convertSRGBToLinear();
  lawn.userData.water.uniforms.uShallow.value.convertSRGBToLinear();
  return lawn;
}

/* 台地四周挡土墙（世界坐标直墙，东侧大门段留口） */
function buildPodiumTrim(){
  const z0 = gateWorldZ(-34.75), z1 = gateWorldZ(34.75);
  const segs = [
    [[WEST_X, NORTH_Z], [EAST_X, NORTH_Z]],
    [[WEST_X, SOUTH_Z], [EAST_X, SOUTH_Z]],
    [[WEST_X, NORTH_Z], [WEST_X, SOUTH_Z]],
    [[EAST_X, NORTH_Z], [EAST_X, z0]],
    [[EAST_X, z1], [EAST_X, SOUTH_Z]],
  ];
  const pieces = [];
  const beam = (a, b, y, h, w, color) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    pieces.push([(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.hypot(dx, dz) + .01, h, w, -Math.atan2(dz, dx), color]);
  };
  for(const [a, b] of segs){
    beam(a, b, 2.22, 5.16, .38, 0x8c8174);
    beam(a, b, PODIUM_Y - .08, .18, .48, 0xcac2b6);
    beam(a, b, .1, .4, .62, 0x50594b);
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ roughness: .6 }), pieces.length);
  mesh.castShadow = mesh.receiveShadow = true;
  pieces.forEach(([x, y, z, w, h, d, angle, c], i) => {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(angle).scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z));
    mesh.setColorAt(i, new THREE.Color(c));
  });
  return mesh;
}

function srgbToLinear(v){ return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function normalizeColors(root){
  const mats = new Set(), attrs = new Set();
  root.traverse(o => {
    if(!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for(const m of list) if(m) mats.add(m);
    if(o.isInstancedMesh && o.instanceColor) attrs.add(o.instanceColor);
    if(o.material?.vertexColors && o.geometry?.attributes?.color) attrs.add(o.geometry.attributes.color);
  });
  for(const m of mats){
    if(m.color && m.color.r <= 1.01 && m.color.g <= 1.01 && m.color.b <= 1.01) m.color.convertSRGBToLinear();
    if(m.emissive && m.emissive.r <= 1.01 && m.emissive.g <= 1.01 && m.emissive.b <= 1.01) m.emissive.convertSRGBToLinear();
  }
  for(const a of attrs){
    const arr = a.array;
    for(let i = 0; i < arr.length; i++) arr[i] = srgbToLinear(arr[i]);
    a.needsUpdate = true;
  }
}

/* 供 ground.js / cityscape.js 开洞的台地外沿矩形（轴对齐） */
export function communityHolePolygon(){
  return [[WEST_X, NORTH_Z], [EAST_X, NORTH_Z], [EAST_X, SOUTH_Z], [WEST_X, SOUTH_Z]];
}

/* 参考东门实景照片补充：曲面挑檐长屋顶、西向内望的大玻璃厅+吊灯、下沉庭院绿化、通往 4#/6# 的有顶连廊 */
function buildGateExtras(){
  const g = new THREE.Group();
  g.name = '鎏光锦门-增强';
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
  const std = (hex, roughness = .45, metalness = .1, emissive = 0, ei = 0) =>
    new THREE.MeshStandardMaterial({ color: lin(hex), roughness, metalness, emissive: lin(emissive), emissiveIntensity: ei });
  const bronze = std(0xd2ad78, .3, .62);
  const darkBronze = std(0x5c3d26, .4, .5);
  const wood = std(0x9b633a, .55, .05);
  const stone = std(0xd8cdbb, .78, .02);
  const darkStone = std(0x6c655d, .8, .02);
  const warmWall = std(0xb58856, .6, .05, 0x4a2608, .35);
  const lightMat = std(0xffe2b8, .4, 0, 0xffcf86, 1.6);
  const glass = new THREE.MeshStandardMaterial({ color: lin(0x9fc3d1), roughness: .12, metalness: .1, transparent: true, opacity: .3, depthWrite: false });

  const box = (w, h, d, x, y, z, mat, cast = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = cast && !mat.transparent; m.receiveShadow = true;
    g.add(m); return m;
  };

  // 2. 西向大玻璃厅（先定位置，长挑檐按玻璃厅至前场的跨度生成）
  const hall = {
    x0: gateWorldX(66.6) - 7.2, x1: gateWorldX(66.6),
    z0: GATE.axisZ - 10.4, z1: GATE.axisZ + 10.4, y0: -3.2, y1: 8.58
  };
  // 1. 加宽东西向的圆角长挑檐（从玻璃厅西缘一路盖到主门廊与前场）
  const roofX0 = hall.x0 - 1.5, roofX1 = Math.min(98.8, gateWorldX(92.0)), roofW = roofX1 - roofX0, roofCx = (roofX0 + roofX1) / 2;
  const roofGeo = new RoundedBoxGeometry(roofW, 0.68, 64.0, 4, 0.32);
  const roof = new THREE.Mesh(roofGeo, bronze);
  roof.position.set(roofCx, 9.05, GATE.axisZ); roof.castShadow = roof.receiveShadow = true;
  g.add(roof);
  const soffit = new THREE.Mesh(new RoundedBoxGeometry(roofW - 0.6, 0.14, 63.4, 3, 0.06), wood);
  soffit.position.set(roofCx, 8.66, GATE.axisZ); soffit.receiveShadow = true;
  g.add(soffit);
  for(let i = 0; i < 5; i++){
    box(0.08, 0.04, 60.5, roofX0 + 1.2 + (roofW - 2.4) * i / 4, 8.575, GATE.axisZ, lightMat, false);
  }

  // 2 续：大玻璃厅参数
  const hw = hall.x1 - hall.x0, hd = hall.z1 - hall.z0, hh = hall.y1 - hall.y0;
  const cx = (hall.x0 + hall.x1) / 2, cz = (hall.z0 + hall.z1) / 2, cy = (hall.y0 + hall.y1) / 2;
  box(hw + 0.4, 0.32, hd + 0.4, cx, hall.y0 - 0.12, cz, darkStone);
  // 夹层楼板（靠东半侧），留出西侧挑空让吊灯通透可见
  box(hw * 0.52, 0.24, hd - 0.3, hall.x1 - hw * 0.26, PODIUM_Y - 0.1, cz, stone);
  box(0.05, 1.05, hd - 0.4, cx + hw * 0.02, PODIUM_Y + 0.5, cz, glass, false);

  // 四面玻璃幕墙
  box(0.06, hh, hd, hall.x0, cy, cz, glass, false);
  box(0.06, hh, hd, hall.x1, cy, cz, glass, false);
  box(hw, hh, 0.06, cx, cy, hall.z0, glass, false);
  box(hw, hh, 0.06, cx, cy, hall.z1, glass, false);

  // 铜色竖向与横向龙骨
  for(let i = 0; i <= 10; i++){
    const x = hall.x0 + (hw * i) / 10;
    box(0.13, hh, 0.13, x, cy, hall.z0, darkBronze);
    box(0.13, hh, 0.13, x, cy, hall.z1, darkBronze);
  }
  for(let i = 0; i <= 10; i++){
    const z = hall.z0 + (hd * i) / 10;
    box(0.15, hh, 0.14, hall.x0 - 0.04, cy, z, darkBronze);
  }
  for(const y of [hall.y0 + 0.05, 1.0, PODIUM_Y - 0.12, hall.y1 - 0.1]){
    box(0.14, 0.12, hd, hall.x0 - 0.04, y, cz, bronze);
    box(hw, 0.12, 0.14, cx, y, hall.z0, bronze);
    box(hw, 0.12, 0.14, cx, y, hall.z1, bronze);
  }
  // 室内暖色背景墙与接待台（夜间透出暖光）
  box(0.32, hh - 0.3, hd - 0.8, hall.x1 - 0.3, cy, cz, warmWall);
  box(2.8, 1.05, 5.6, hall.x1 - 2.4, PODIUM_Y + 0.52, cz, wood);
  box(3.0, 0.12, 5.8, hall.x1 - 2.4, PODIUM_Y + 1.1, cz, stone);

  // 三层环形水晶吊灯（照片中央视觉焦点）
  const ringMat = std(0xffd58a, .28, .4, 0xf5b95c, 1.25);
  const rings = [[1.95, 6.3], [1.35, 5.0], [0.8, 3.8]];
  for(const [r, y] of rings){
    const torus = new THREE.Mesh(new THREE.TorusGeometry(r, 0.065, 10, 56), ringMat);
    torus.rotation.x = Math.PI / 2; torus.position.set(hall.x0 + 1.9, y, cz);
    g.add(torus);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, hall.y1 - y, 6), bronze);
    cable.position.set(hall.x0 + 1.9 + r * 0.7, (hall.y1 + y) / 2, cz);
    g.add(cable);
  }
  const beadGeo = new THREE.SphereGeometry(0.055, 8, 6);
  const beads = [];
  for(const [r, y] of rings){
    for(let i = 0; i < 40; i++){
      const a = (i / 40) * Math.PI * 2;
      beads.push([hall.x0 + 1.9 + Math.cos(a) * r, y - 0.22 - (i % 4) * 0.12, cz + Math.sin(a) * r]);
    }
  }
  const beadMesh = new THREE.InstancedMesh(beadGeo, ringMat, beads.length);
  const bm = new THREE.Matrix4();
  beads.forEach((p, i) => beadMesh.setMatrixAt(i, bm.makeTranslation(p[0], p[1], p[2])));
  g.add(beadMesh);

  // 门厅内雕塑
  box(1.8, 0.6, 1.8, hall.x0 + 1.7, PODIUM_Y + 0.3, cz + 6.8, stone);
  const art = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.13, 12, 48), std(0xd9b06c, .2, .85));
  art.position.set(hall.x0 + 1.7, PODIUM_Y + 1.75, cz + 6.8); art.rotation.y = .4; art.castShadow = true;
  g.add(art);

  // 3. 下沉庭院两侧绿化与花池（减少大片白铺装感，呼应照片里的庭院绿植）
  const shrubGeo = new THREE.SphereGeometry(1, 10, 8);
  const shrubMat = std(0x5d8c42, .85, 0);
  const spots = [];
  const plantX0 = gateWorldX(23.2) + 2.0, plantX1 = gateWorldX(66.0) - 2.0;
  for(const s of [-1, 1]){
    const zLine = GATE.axisZ + s * (12.2 * GATE.sz - 1.35);
    for(let x = plantX0; x <= plantX1; x += 1.35){
      spots.push([x, -2.7, zLine, .65 + ((x * 7) % 5) * .06]);
      if((x | 0) % 4 === 0) box(1.2, 0.45, 1.2, x, -3.0, zLine, wood);
    }
    // 下沉庭院侧墙底部暖色灯带
    box(plantX1 - plantX0, 0.06, 0.08, (plantX0 + plantX1) / 2, -3.05, zLine + s * 0.5, lightMat, false);
  }
  const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, spots.length * 3);
  let si = 0;
  for(const [x, y, z, r] of spots){
    for(const [dx, dz, k] of [[0, 0, 1], [0.35, 0.25, .72], [-0.3, -0.2, .75]]){
      bm.makeScale(r * k, r * k * .85, r * k).setPosition(x + dx, y, z + dz);
      shrubs.setMatrixAt(si++, bm);
    }
  }
  shrubs.castShadow = shrubs.receiveShadow = true;
  g.add(shrubs);

  // 4. 通往 6#（北）与 4#（南）的有顶连廊 + 步道（连廊外端贴 6#/4# 山墙外皮，内端接主大门挑檐）
  const linkEastX = gateWorldX(69.5) - 0.08;
  const linkSpecs = [
    { x0: 56.0, x1: linkEastX }, // 北连廊贴 6# 南面(-12.0)，东端接主大门挑檐
    { x0: 55.0, x1: linkEastX }, // 南连廊贴 4# 北面(24.6)，东端接主大门挑檐
  ];
  linkSpecs[0].z0 = -11.9; linkSpecs[0].z1 = -7.7;
  linkSpecs[1].z0 = 20.5;  linkSpecs[1].z1 = 24.6;
  for(const L of linkSpecs){
    const lw = L.x1 - L.x0, ld = L.z1 - L.z0, lx = (L.x0 + L.x1) / 2, lz = (L.z0 + L.z1) / 2;
    const top = new THREE.Mesh(new RoundedBoxGeometry(lw, 0.3, ld + 0.3, 3, 0.12), bronze);
    top.position.set(lx, 8.42, lz); top.castShadow = top.receiveShadow = true; g.add(top);
    box(lw - 0.2, 0.1, ld, lx, 8.22, lz, wood);
    box(lw - 0.5, 0.035, 0.06, lx, 8.16, lz - 1.2, lightMat, false);
    box(lw - 0.5, 0.035, 0.06, lx, 8.16, lz + 1.2, lightMat, false);
    box(lw, 0.06, ld + 0.4, lx, PODIUM_Y + 0.03, lz, stone);
    for(const x of [L.x0 + 0.4, lx, L.x1 - 0.4]){
      for(const z of [L.z0 + 0.3, L.z1 - 0.3]) box(0.18, 3.45, 0.18, x, PODIUM_Y + 1.72, z, darkBronze);
    }
  }

  return g;
}

export function createCommunity(scene){
  const t = COMMUNITY_TRANSFORM;
  const siteGroup = new THREE.Group();
  siteGroup.name = 'b3d-community';
  scene.add(siteGroup);

  const entryRectsLocal = computeEntryHoleRects();
  const lawn = buildGrounds(entryRectsLocal);
  siteGroup.add(lawn);

  const entry = arrival(lawn.userData.entryMaterials);
  entry.position.set(0, 0, 0); // 局部 z=0 即门轴，去掉内部 axis 偏移
  const entryXform = new THREE.Group();
  entryXform.position.set(GATE.ox, PODIUM_Y, GATE.axisZ);
  entryXform.scale.set(GATE.sx, 1, GATE.sz); // 纯轴对齐缩放，无剪切、无旋转 -> 不倾斜
  entryXform.add(entry);
  siteGroup.add(entryXform);

  const trim = buildPodiumTrim();
  siteGroup.add(trim);

  // club() 与 arrival 同属 b3d 场景坐标（z 以 axis 为参照偏移），放进 entryXform 并补偿 -axis 即与门头共享同一变换
  const basement = club();
  basement.position.set(0, 0, -ARRIVAL_AXIS);
  entryXform.add(basement);

  normalizeColors(lawn);
  normalizeColors(entry);
  normalizeColors(trim);
  normalizeColors(basement);

  const extras = buildGateExtras();
  siteGroup.add(extras);

  // 东门前场与路缘之间的过渡人行道（世界坐标，顶面 y=0 与前场铺装齐平）
  const apronX0 = gateWorldX(91) - 0.08, apronX1 = 100.25;
  const apronZ0 = gateWorldZ(-34.4), apronZ1 = gateWorldZ(34.4);
  const apronMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xcac2b6).convertSRGBToLinear(), roughness: .9, metalness: .02 });
  const apron = new THREE.Mesh(new THREE.BoxGeometry(apronX1 - apronX0, 0.18, apronZ1 - apronZ0), apronMat);
  apron.position.set((apronX0 + apronX1) / 2, -0.09, (apronZ0 + apronZ1) / 2);
  apron.receiveShadow = true;
  scene.add(apron);

  let courtyardAttached = false;
  function attachCourtyard(gltfScene){
    if(courtyardAttached) return;
    courtyardAttached = true;
    gltfScene.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(gltfScene.matrixWorld).invert();
    const nodeMat = new THREE.Matrix4(), p = new THREE.Vector3();
    let rootIdx = 0, addedMeshes = 0, poolMeshes = 0;
    for(const src of gltfScene.children){
      rootIdx++;
      const isPool = src.name === 'Pool';
      // 顶点烘在含剪切的 b3d warp 坐标里（部分根节点原点为零），逐顶点走 inverseWarp + 模板对角映射与 lawn 对齐
      src.traverse(o => {
        if(!o.isMesh || o.isInstancedMesh) return;
        nodeMat.multiplyMatrices(invRoot, o.matrixWorld);
        const geo = o.geometry.clone();
        const pos = geo.attributes.position;
        for(let i = 0; i < pos.count; i++){
          p.fromBufferAttribute(pos, i).applyMatrix4(nodeMat);
          const [u, v] = inverseWarp(p.x, p.z);
          pos.setXYZ(i, localToWorldX(u), p.y + PODIUM_Y, localToWorldZ(v));
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, isPool ? lawn.userData.water : o.material);
        mesh.name = `b3d-court-${rootIdx}-${mesh.name || 'm'}-${geo.attributes.position.count}`;
        mesh.castShadow = !isPool;
        mesh.receiveShadow = true;
        siteGroup.add(mesh);
        addedMeshes++;
        if(isPool) poolMeshes++;
      });
    }
    if(rootIdx !== 5 || addedMeshes < 10 || poolMeshes === 0){
      throw new Error(`中庭构件加载不完整: roots=${rootIdx}, meshes=${addedMeshes}, pool=${poolMeshes}`);
    }
  }

  const skyTop = new THREE.Color(), skyHor = new THREE.Color();
  const skyTopDay = new THREE.Color(0x6fa3d8).convertSRGBToLinear();
  const skyHorDay = new THREE.Color(0xdfe9f2).convertSRGBToLinear();
  const skyTopNight = new THREE.Color(0x101d33).convertSRGBToLinear(), skyHorNight = new THREE.Color(0x1b2b45).convertSRGBToLinear();
  const camLocal = new THREE.Vector3(), invMatrix = new THREE.Matrix4();
  entryXform.updateMatrixWorld(true);
  invMatrix.copy(entryXform.matrixWorld).invert();

  function update(seconds, sunInfo, themeT, cameraPos){
    lawn.userData.update(seconds);
    lawn.userData.setSun(sunInfo.dir);
    skyTop.copy(skyTopDay).lerp(skyTopNight, 1 - themeT);
    skyHor.copy(skyHorDay).lerp(skyHorNight, 1 - themeT);
    lawn.userData.setSky(skyTop, skyHor);
    if(entry.userData.time) entry.userData.time.value = seconds;
    if(basement.userData.clock) basement.userData.clock.value = seconds;
    if(cameraPos){
      camLocal.copy(cameraPos).applyMatrix4(invMatrix);
      const bz = camLocal.z + ARRIVAL_AXIS;
      if(basement.userData.hall) basement.userData.hall.visible = camLocal.y < 0 && camLocal.x < 86 && camLocal.x > 15 && bz < 55 && bz > 0;
    }
  }

  const ready = new GLTFLoader().loadAsync(courtModelUrl)
    .then((gltf) => { attachCourtyard(gltf.scene); return true; })
    .catch((err) => { console.error('庭院构件加载失败:', err); return false; });
  return { siteGroup, ready, update, offsetY: PODIUM_Y };
}
