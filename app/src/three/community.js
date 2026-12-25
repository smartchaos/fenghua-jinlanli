import * as THREE from 'three';
import { garden } from './b3d/garden.js';
import { arrival } from './b3d/arrival.js';
import { club } from './b3d/club.js';
import { B3D_BUILDINGS } from './b3d/siteData.js';

/* 将 building_3d 的「warp 后宗地坐标」映射进 spax 世界：
 * 去掉 x 向 shear(0.087*z)，使东/西两条长边严格竖直、与东侧顾扬路(x=110)平行；
 * 内部园林、东门与下沉庭院放在带同一矩阵的环境组里保持对齐，楼体在组外按映射中心点摆放以保证比例不变。 */
export const COMMUNITY_TRANSFORM = {
  ax: 1.08,
  az: 0.92,
  shear: 0.087,
  ox: 81 - 1.08 * 72.24,
  oy: 4.8,
  oz: 112 - 0.92 * 125.72,
};

export function toWorldXZ(x, z){
  const { ax, az, shear, ox, oz } = COMMUNITY_TRANSFORM;
  return [ax * (x - shear * z) + ox, az * z + oz];
}

// 与 building_3d/world.js 完全一致的园林模板变形
function warp(x, z){
  const t = x / 84;
  const zz = z < -30 ? -3 + (z + 30) * (1.14 - .126 * t)
    : z < 48 ? 24 + z * .9
    : 67.2 + (z - 48) * .76;
  return [x * .86 + zz * .087, zz];
}

function buildGrounds(){
  const lawn = garden(B3D_BUILDINGS.map(b => {
    const x = (b.x - b.z * .087) / .86;
    const z = b.z < -3 ? -30 + (b.z + 3) / (1.14 - .126 * x / 84)
      : b.z < 67.2 ? (b.z - 24) / .9
      : 48 + (b.z - 67.2) / .76;
    const corners = [];
    for(const sx of [-1, 1]) for(const sz of [-1, 1]){
      const v = b.z + sz * (b.d / 2 + 2);
      const u = (b.x + sx * (b.w / 2 + 1.3) - v * .087) / .86;
      corners.push([u, v < -3 ? -30 + (v + 3) / (1.14 - .126 * u / 84) : v < 67.2 ? (v - 24) / .9 : 48 + (v - 67.2) / .76]);
    }
    const xs = corners.map(p => p[0]), zs = corners.map(p => p[1]);
    const v = b.z + b.d / 2 + .25;
    const threshold = v < -3 ? -30 + (v + 3) / (1.14 - .126 * x / 84) : v < 67.2 ? (v - 24) / .9 : 48 + (v - 67.2) / .76;
    return { ...b, x, z, threshold, w: b.w / .86 + 3, d: b.d * 1.38,
      clearance: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
  }));
  const mat = new THREE.Matrix4();
  for(const obj of lawn.children){
    if(obj.isInstancedMesh){
      for(let i = 0; i < obj.count; i++){
        obj.getMatrixAt(i, mat);
        const e = mat.elements;
        [e[12], e[14]] = warp(e[12], e[14]);
        obj.setMatrixAt(i, mat);
      }
    }else if(obj.geometry?.attributes?.position){
      const p = obj.geometry.attributes.position;
      for(let i = 0; i < p.count; i++){
        const [x, z] = warp(p.getX(i), p.getZ(i));
        p.setXYZ(i, x, p.getY(i), z);
      }
      obj.geometry.computeBoundingSphere();
    }
  }
  return lawn;
}

/* 宗地外沿台地挡土墙（取自 building_3d/waterfront.js 的 perimeter trim，剔除其外围水系） */
const PERIMETER = [[-84,-125],[84,-125],[84,-30],[84,-1],null,[84,26],[84,48],[84,125],[-84,125],[-84,48],[-84,-30],[-84,-125]];
function buildPodiumTrim(){
  const pieces = [];
  const beam = (a, b, y, h, w, color) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    pieces.push([(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.hypot(dx, dz) + .01, h, w, -Math.atan2(dz, dx), color]);
  };
  for(let i = 1; i < PERIMETER.length; i++){
    if(!PERIMETER[i] || !PERIMETER[i - 1]) continue;
    const a = warp(...PERIMETER[i - 1]), b = warp(...PERIMETER[i]);
    beam(a, b, -2.55, 5.14, .37, 0x8c8174);
    beam(a, b, -.35, .18, .46, 0xcac2b6);
    beam(a, b, -4.38, .92, .65, 0x50594b);
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), pieces.length);
  mesh.castShadow = mesh.receiveShadow = true;
  pieces.forEach(([x, y, z, w, h, d, angle, c], i) => {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(angle).scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z));
    mesh.setColorAt(i, new THREE.Color(c));
  });
  return mesh;
}

/* spax 关闭了 ColorManagement，为保持 building_3d 原有材质明度，将 hex 颜色从 sRGB 转回线性（只转一次） */
function srgbToLinear(v){ return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function normalizeColors(root){
  const mats = new Set(), instArrays = new Set();
  root.traverse(o => {
    const list = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    list.forEach(m => {
      if(!m || mats.has(m)) return;
      mats.add(m);
      for(const key of ['color', 'emissive', 'specular']){
        const c = m[key];
        if(c && c.r <= 1 && c.g <= 1 && c.b <= 1){
          c.setRGB(srgbToLinear(c.r), srgbToLinear(c.g), srgbToLinear(c.b));
        }
      }
    });
    if(o.isInstancedMesh && o.instanceColor && !instArrays.has(o.instanceColor.array)){
      const arr = o.instanceColor.array;
      instArrays.add(arr);
      for(let i = 0; i < arr.length; i++) arr[i] = srgbToLinear(arr[i]);
      o.instanceColor.needsUpdate = true;
    }
    const colAttr = o.geometry?.attributes?.color;
    if(colAttr && o.material?.vertexColors && colAttr.array instanceof Float32Array && !instArrays.has(colAttr.array)){
      instArrays.add(colAttr.array);
      const arr = colAttr.array;
      for(let i = 0; i < arr.length; i++) arr[i] = srgbToLinear(arr[i]);
      colAttr.needsUpdate = true;
    }
  });
}

/* 供 ground.js 在既有外围地面开洞的多边形（世界 x,z 坐标）：
 * 台地外沿 + 东门前场铺装范围，确保下沉庭院(y=-3.2)不被旧地面盖住，同时外边界压在实体铺装下。 */
export function communityHolePolygon(){
  const ex = COMMUNITY_TRANSFORM.ox + COMMUNITY_TRANSFORM.ax * 72.24;   // 东台地边世界 x（定值）
  const sx = COMMUNITY_TRANSFORM.ox - COMMUNITY_TRANSFORM.ax * 72.24;   // 西台地边世界 x
  const northZ = u => COMMUNITY_TRANSFORM.az * warp(u, -125)[1] + COMMUNITY_TRANSFORM.oz;
  const pts = [];
  for(let i = 0; i <= 16; i++) pts.push([sx + (ex - sx) * i / 16, northZ(-84 + 168 * i / 16)]);
  // 东边从北墙向南到东门北侧铺装内缘 -> 前场铺装斜外缘内缩点 -> 回东墙 -> 南墙
  const [, southZ] = toWorldXZ(0, 125.72);
  const pTop = toWorldXZ(90.2, 8), pBot = toWorldXZ(90.2, 68);
  pts.push([ex, pTop[1]], pTop, pBot, [ex, pBot[1]], [ex, southZ]);
  for(let i = 1; i <= 16; i++) pts.push([ex - (ex - sx) * i / 16, southZ]);
  for(let i = 1; i < 16; i++) pts.push([sx, southZ - (southZ - northZ(-84)) * i / 16]);
  return pts;
}

export function createCommunity(scene){
  const t = COMMUNITY_TRANSFORM;
  const siteGroup = new THREE.Group();
  siteGroup.name = 'b3d-community';
  siteGroup.matrixAutoUpdate = false;
  siteGroup.matrix.set(
    t.ax, 0, -t.ax * t.shear, t.ox,
    0, 1, 0, t.oy,
    0, 0, t.az, t.oz,
    0, 0, 0, 1
  );
  siteGroup.matrixWorldNeedsUpdate = true;

  const lawn = buildGrounds();
  const entry = arrival(lawn.userData.entryMaterials);
  const trim = buildPodiumTrim();
  const basement = club();
  normalizeColors(lawn);
  normalizeColors(entry);
  normalizeColors(trim);
  normalizeColors(basement);

  siteGroup.add(lawn, trim, entry, basement);
  scene.add(siteGroup);

  // 东门前场到顾扬路路缘的过渡人行道：从映射后前场外沿内侧接到路缘 x≈100
  const walkColor = new THREE.Color(0xcac2b6).convertSRGBToLinear();
  const xStart = toWorldXZ(91, 70)[0] - 0.2;
  const zA = toWorldXZ(0, 2)[1], zB = toWorldXZ(0, 68)[1];
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(100.2 - xStart, 0.24, zB - zA),
    new THREE.MeshStandardMaterial({ color: walkColor, roughness: 0.9 })
  );
  apron.position.set((xStart + 100.2) / 2, -0.07, (zA + zB) / 2);
  apron.receiveShadow = true;
  scene.add(apron);

  const skyTop = new THREE.Color(), skyHor = new THREE.Color();
  const skyTopNight = new THREE.Color(0x101d33), skyHorNight = new THREE.Color(0x1b2b45);
  const camLocal = new THREE.Vector3(), invMatrix = new THREE.Matrix4();
  siteGroup.updateMatrixWorld(true);
  invMatrix.copy(siteGroup.matrixWorld).invert();

  /* 将 GLB 中庭物件（Pool/圆亭/斜向木桥/曲岸/水吧）按原坐标挂入同一宗地坐标系 */
  function attachCourtyard(gltfScene){
    const pool = gltfScene.getObjectByName('Pool');
    if(pool){
      pool.material.dispose();
      pool.material = lawn.userData.water;
    }
    for(const name of ['Pool', '东南 · 小圆亭', '北端 · 斜向木桥', '曲岸 · 三级压边', '西岸 · 水吧']){
      const obj = gltfScene.getObjectByName(name);
      if(obj) siteGroup.add(obj);
    }
  }

  function update(seconds, sunInfo, themeT, cameraPos){
    lawn.userData.update(seconds);
    lawn.userData.setSun(sunInfo.dir);
    skyTop.setHex(0x6fa3d8).lerp(skyTopNight, 1 - themeT);
    skyHor.setHex(0xdfe9f2).lerp(skyHorNight, 1 - themeT);
    lawn.userData.setSky(skyTop, skyHor);
    entry.userData.time.value = seconds;
    basement.userData.clock.value = seconds;
    if(cameraPos){
      camLocal.copy(cameraPos).applyMatrix4(invMatrix);
      basement.userData.hall.visible = camLocal.y < 0 && camLocal.x < 86 && camLocal.x > 15 && camLocal.z < 55 && camLocal.z > 0;
    }
  }

  return { siteGroup, attachCourtyard, update, offsetY: t.oy };
}
