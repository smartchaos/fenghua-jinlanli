import * as THREE from 'three';
import { regNum } from './theme.js';
import { toWorldXZ } from './community.js';
import { facadeParts, windowSlots, towerCornerRadius } from './b3d/facade.js';
import { TOWER_SPECS } from './b3d/towerData.js';

/* 楼名+入群率标签 Sprite（样式与原站一致，位置跟随实测重建后的楼体包围盒） */
function makeLabel(b){
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(6,12,20,.72)';
  g.beginPath(); g.roundRect(18, 12, 476, 152, 22); g.fill();
  g.strokeStyle = 'rgba(246,178,107,.32)'; g.lineWidth = 2; g.stroke();
  g.textAlign = 'center';
  g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 14;
  g.fillStyle = '#f2f5fa'; g.font = '600 70px "PingFang SC",sans-serif';
  g.fillText(b.name, 256, 82);
  g.shadowBlur = 8;
  g.fillStyle = 'rgba(246,178,107,.95)'; g.font = '500 30px "SF Mono",Menlo,monospace';
  g.fillText(`${b.joined}/${b.total}  ·  ${(b.rate*100).toFixed(0)}%`, 256, 136);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(30, 10.5, 1);
  return sp;
}

const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
const crownMats = {
  gold: new THREE.MeshStandardMaterial({ color: lin(0xdab892), metalness: 0.58, roughness: 0.32 }),
  cream: new THREE.MeshStandardMaterial({ color: lin(0xf2e5ce), metalness: 0.3, roughness: 0.36 }),
  bronze: new THREE.MeshStandardMaterial({ color: lin(0x805739), metalness: 0.52, roughness: 0.36 }),
  stone: new THREE.MeshStandardMaterial({ color: lin(0xc6b39b), metalness: 0.05, roughness: 0.8 }),
  dark: new THREE.MeshStandardMaterial({ color: lin(0x393939), metalness: 0.35, roughness: 0.5 }),
  roof: new THREE.MeshStandardMaterial({ color: lin(0xa8a59e), metalness: 0.05, roughness: 0.85 }),
};

// 弧形转角外轮廓点（供 Extrude 环带使用）
function roundedPts(w, d, r){
  const s = new THREE.Shape(), hw = w / 2, hd = d / 2;
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd); s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s.getPoints(10);
}
function ringGeo(w, d, r, t, h){
  const outer = roundedPts(w, d, r), inner = roundedPts(w - 2 * t, d - 2 * t, Math.max(.2, r - t)).reverse();
  const shape = new THREE.Shape(outer), hole = new THREE.Path(inner);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);
  return g;
}
function slabGeo(w, d, r){
  const g = new THREE.ShapeGeometry(new THREE.Shape(roundedPts(w, d, r)), 10);
  g.rotateX(-Math.PI / 2);
  return g;
}

// 屋顶女儿墙、香槟塔冠线脚与机房（去掉突兀的大片蓝色光伏阵，贴近实拍住宅天际线）
function buildCrown(spec){
  const g = new THREE.Group(), topY = (spec.base > 0.5 ? spec.base : spec.step) + (spec.floors - 1) * spec.step;
  g.position.y = topY;
  const w = spec.w, d = spec.d, hi = spec.base > 0.5, R = towerCornerRadius(spec);
  const add = (geo, mat, y = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  add(slabGeo(w, d, R), crownMats.roof, 0.02);
  add(ringGeo(w, d, R, 0.28, 1.04), crownMats.gold, -0.05);
  add(ringGeo(w + .06, d + .06, R + .03, 0.32, .12), crownMats.cream, 0.99);
  add(ringGeo(w + .05, d + .05, R + .025, 0.3, .07), crownMats.bronze, 0.74);
  if (hi) {
    // 轻盈的屋顶香槟金框线
    add(ringGeo(w - .3, d - .3, R - .15, 0.24, .42), crownMats.gold, 3.48);
    add(ringGeo(w - .24, d - .24, R - .12, 0.28, .1), crownMats.cream, 3.9);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.24, 2.56, .24), crownMats.gold);
      post.position.set(sx * (w / 2 - R + .18), 2.25, sz * (d / 2 - R + .18));
      post.castShadow = true; g.add(post);
      const post2 = new THREE.Mesh(new THREE.BoxGeometry(.24, 2.56, .24), crownMats.gold);
      post2.position.set(sx * (w / 2 - R + .18), 2.25, sz * (d * .16));
      post2.castShadow = true; g.add(post2);
    }
  }
  // 北偏布置的浅灰机房与百叶（南向街景视线不被设备遮挡）
  const centers = hi ? [0] : [-w / 4, w / 4];
  for (const cx of centers) {
    const room = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.4, 4.8), crownMats.stone);
    room.position.set(cx, 1.2, -d * 0.12); room.castShadow = true; room.receiveShadow = true; g.add(room);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(8.5, .18, 5.1), crownMats.cream);
    cap.position.set(cx, 2.46, -d * 0.12); g.add(cap);
    const louv = new THREE.Mesh(new THREE.BoxGeometry(7.6, .9, .08), crownMats.dark);
    louv.position.set(cx, 1.3, -d * 0.12 + 2.42); g.add(louv);
  }
  return { group: g, topY };
}

// 夜间暖窗内透：按每层已入群户数占比点亮暖色室内窗，未亮窗压暗玻璃，日间 opacity=0 完全隐藏
function makeWarmRoomTexture(){
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const g = cv.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#f8d38c'); grd.addColorStop(.22, '#f2b55a'); grd.addColorStop(.62, '#dc9237'); grd.addColorStop(1, '#9e5b22');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 256);
  // 顶部灯槽与纱帘竖向褶皱
  g.fillStyle = 'rgba(255,240,200,.38)'; g.fillRect(0, 6, 128, 8);
  for (let x = 0; x < 128; x += 8) {
    g.fillStyle = x % 16 === 0 ? 'rgba(255,238,200,.14)' : 'rgba(120,58,18,.12)';
    g.fillRect(x, 0, 4, 256);
  }
  // 窗框中梃与横档（让亮窗更像真实室内窗洞）
  g.fillStyle = 'rgba(72,38,18,.62)';
  g.fillRect(41, 0, 4, 256); g.fillRect(84, 0, 4, 256); g.fillRect(0, 78, 128, 4);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const litWinMat = new THREE.MeshBasicMaterial({ map: makeWarmRoomTexture(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
const darkWinMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x263241).convertSRGBToLinear(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
regNum(litWinMat, 'opacity', 0.88, 0);
regNum(darkWinMat, 'opacity', 0.8, 0);

function buildWinGlow(spec, b, roomsByB){
  const slots = windowSlots(spec), allRooms = roomsByB[b.id] || [];
  const nSlots = slots.length;
  if (!nSlots) return null;
  const lit = { pos: [], uv: [], col: [], idx: [] }, dark = { pos: [], idx: [] };
  const floorNums = [];
  if (spec.base <= 0.5) floorNums.push(1);
  for (let f = 2; f <= spec.floors; f++) floorNums.push(f);
  for (const f of floorNums) {
    const fr = allRooms.filter(r => r.f === f);
    if (!fr.length) continue;
    const ratio = fr.filter(r => r.joined > 0).length / fr.length;
    const rank = slots.map((_, i) => ({ i, h: Math.sin((f * 131 + i * 17 + b.id * 53) * 12.9898) * 43758.5453 % 1 }))
      .sort((a, c) => a.h - c.h);
    const litSet = new Set(rank.slice(0, Math.round(ratio * nSlots)).map(x => x.i));
    const dy = (f - 2) * spec.step;
    slots.forEach((s, i) => {
      const isLit = litSet.has(i), target = isLit ? lit : dark;
      const hw = s.w / 2, hh = s.h / 2, tx = s.nz, tz = -s.nx, cx = s.x, cy = s.y + dy, cz = s.z;
      const base = target.pos.length / 3;
      const corners = isLit ? [[-hw, -hh, 0, 1], [hw, -hh, 1, 1], [hw, hh, 1, 0], [-hw, hh, 0, 0]] : [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
      const shade = 0.84 + ((f * 7 + i * 13) % 9) * 0.025;
      for (const [u, v, tu, tv] of corners) {
        target.pos.push(cx + tx * u, cy + v, cz + tz * u);
        if (isLit) { target.uv.push(tu, tv); target.col.push(shade, shade * 0.96, shade * 0.9); }
      }
      target.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
  }
  const group = new THREE.Group();
  const makeMesh = (d, mat, order, withUv) => {
    if (!d.pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
    if (withUv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(d.col, 3));
    }
    g.setIndex(d.idx);
    const m = new THREE.Mesh(g, mat); m.renderOrder = order; group.add(m);
  };
  makeMesh(dark, darkWinMat, 5, false);
  makeMesh(lit, litWinMat, 6, true);
  return group;
}

export function createBuildings(scene, buildings, roomsByB, community) {
  const groups = [], pickMeshes = [], labels = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const podiumY = community ? community.offsetY : 4.8;

  buildings.forEach((b, i) => {
    const baseSpec = TOWER_SPECS.find(s => s.id === b.id) || TOWER_SPECS[i];
    const spec = { ...baseSpec, floors: b.floors };
    const [wx, wz] = toWorldXZ(spec.x, spec.z);
    const holder = new THREE.Group();
    holder.name = 'Block_' + b.id;

    const { podium, storey } = facadeParts(spec);
    holder.add(podium);

    // 标准层按层数实例化：每栋楼每种材质一次 draw call
    const storeyCount = Math.max(1, spec.floors - 1);
    const m4 = new THREE.Matrix4();
    for (const child of storey.children) {
      const im = new THREE.InstancedMesh(child.geometry, child.material, storeyCount);
      for (let k = 0; k < storeyCount; k++) {
        m4.makeTranslation(0, k * spec.step, 0);
        im.setMatrixAt(k, m4);
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = child.castShadow; im.receiveShadow = child.receiveShadow;
      if (child.renderOrder) im.renderOrder = child.renderOrder;
      im.computeBoundingBox(); im.computeBoundingSphere();
      holder.add(im);
    }

    const { group: crown, topY } = buildCrown(spec);
    holder.add(crown);

    const glow = buildWinGlow(spec, b, roomsByB || {});
    if (glow) holder.add(glow);

    // 先在原点、scale=1 下测量本地包围盒，再落位
    holder.position.set(0, 0, 0); holder.scale.set(1, 1, 1); holder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(holder);
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());

    const proxy = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial());
    proxy.position.copy(center);
    proxy.scale.copy(size);
    proxy.visible = false;
    proxy.userData.b = b;
    holder.add(proxy);

    holder.position.set(wx, podiumY, wz);
    holder.scale.y = 0.001;
    scene.add(holder);
    groups.push(holder);
    pickMeshes.push(proxy);

    const label = makeLabel(b);
    label.position.set(wx, podiumY + topY + 9, wz);
    scene.add(label);
    labels.push(label);
    b.sceneX = wx; b.sceneZ = wz; b.sceneY = podiumY;
  });

  const detailMesh = new THREE.Object3D();
  return { groups, pickMeshes, labels, detailMesh, ensureFacadeMaps() {}, ready: Promise.resolve() };
}
