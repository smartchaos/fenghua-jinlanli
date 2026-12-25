import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toWorldXZ } from './community.js';
import { B3D_BUILDINGS } from './b3d/siteData.js';
import modelUrl from '../assets/jinlanli-site.glb?url';

/* 楼名+入群率标签 Sprite */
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

/* 楼盘楼体 + 中庭景观件：building_3d 重建模型，放在 community.siteGroup 内，
 * 与 building_3d 的园林路径、架空层、下沉水庭和东门保持原设计的相对关系。
 * 楼名标签/点击拾取/入场生长沿用 spax 机制（拾取走不可见代理盒）。 */
export function createBuildings(scene, buildings, roomsByB, community){
  const siteGroup = community.siteGroup;
  const groups = [];
  const pickMeshes = [];
  const labels = [];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const proxies = [];

  buildings.forEach((b, idx) => {
    const meta = B3D_BUILDINGS.find(m => m.id === b.id) || { x: 0, z: 0, w: 30, d: 15 };
    const [wx, wz] = toWorldXZ(meta.x, meta.z);
    b.sceneX = wx; b.sceneZ = wz; b.sceneY = community.offsetY;

    const holder = new THREE.Group();
    holder.position.set(wx, community.offsetY, wz);
    holder.scale.y = 0.001;
    holder.userData.idx = idx;

    const proxy = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial());
    const estH = (meta.floors || 16) * 3.3;
    proxy.position.set(0, estH / 2, 0);
    proxy.scale.set(meta.w, estH, meta.d);
    proxy.visible = false;   // 不可见但参与 Raycaster 求交
    proxy.userData.b = b;
    holder.add(proxy);
    pickMeshes.push(proxy);
    proxies.push(proxy);

    scene.add(holder);
    groups.push(holder);

    const label = makeLabel(b);
    label.position.set(wx, community.offsetY + estH + 10, wz);
    scene.add(label);
    labels.push(label);
  });

  const ready = new GLTFLoader().loadAsync(modelUrl).then(gltf => {
    community.attachCourtyard(gltf.scene);

    buildings.forEach((b, i) => {
      const src = gltf.scene.getObjectByName('Block_' + b.id);
      if(!src) return;
      // 保留 GLB 原生位置，与 garden/arrival 的坐标系对齐
      src.traverse(o => {
        if(!o.isMesh) return;
        const m = o.material;
        o.receiveShadow = !m.transparent && !m.isMeshBasicMaterial;
        o.castShadow = o.receiveShadow && m.name !== 'curtain';
        if(m.name === 'glass'){
          m.transparent = true;
          m.depthWrite = false;
          m.envMapIntensity = 0.62;
          o.renderOrder = 2;
        }else if(m.metalness > 0.3){
          m.envMapIntensity = 1.2;
        }
      });
      const holder = groups[i];
      const [wx, wz] = toWorldXZ(src.position.x, src.position.z);
      holder.position.set(wx, community.offsetY, wz);
      src.position.set(0, 0, 0);
      b.sceneX = wx; b.sceneZ = wz;
      const prevScaleY = holder.scale.y;
      holder.scale.y = 1;
      holder.add(src);
      holder.updateMatrixWorld(true);
      const worldBox = new THREE.Box3().setFromObject(src);
      const localMin = holder.worldToLocal(worldBox.min.clone());
      const localMax = holder.worldToLocal(worldBox.max.clone());
      const proxy = proxies[i];
      proxy.scale.set(localMax.x - localMin.x, localMax.y - localMin.y, localMax.z - localMin.z);
      proxy.position.set((localMin.x + localMax.x) / 2, (localMin.y + localMax.y) / 2, (localMin.z + localMax.z) / 2);
      holder.scale.y = prevScaleY;

      const wc = worldBox.getCenter(new THREE.Vector3());
      b.sceneX = wc.x; b.sceneZ = wc.z;
      labels[i].position.set(wc.x, worldBox.max.y + 9, wc.z);
    });
  }).catch(err => {
    console.error('楼体模型加载失败:', err);
  });

  /* 旧版立面细部实例网格占位（入场流程仅写 detailMesh.visible） */
  const detailMesh = new THREE.Object3D();

  return { groups, pickMeshes, labels, ensureFacadeMaps(){}, detailMesh, ready };
}
