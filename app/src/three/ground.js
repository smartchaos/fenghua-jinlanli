import * as THREE from 'three';
import { WORLD_HALF } from './constants.js';
import SURROUNDINGS from './surroundings.json';
import { drawMeadow } from './siteTexture.js';
import { waterMat, regFade } from './theme.js';
import { communityHolePolygon } from './community.js';

export { communityHolePolygon };

/* 在地面平面上按小区台地轮廓开洞（旋转与 UV 已烘焙进 geometry，可直接使用）。
 * 台地内的园林/下沉庭院/门楼由 building_3d 环境模型绘制。 */
export function groundPlaneWithHole(w, h, holePts, uvSpan){
  const shape = new THREE.Shape([
    new THREE.Vector2(-w / 2, h / 2), new THREE.Vector2(w / 2, h / 2),
    new THREE.Vector2(w / 2, -h / 2), new THREE.Vector2(-w / 2, -h / 2),
  ]);
  const hole = new THREE.Path(holePts.map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.holes.push(hole);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for(let i = 0; i < pos.count; i++){
    uv.setXY(i, pos.getX(i) / uvSpan + 0.5, 0.5 - pos.getZ(i) / uvSpan);
  }
  uv.needsUpdate = true;
  return geo;
}

/* 原 site 底图移除后丢失的两条路名，改为路面贴花保留 */
function makeRoadLabel(text, w, h){
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 192;
  const g = cv.getContext('2d');
  g.font = '600 118px "PingFang SC",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(235,230,210,0.85)';
  g.fillText(text, 512, 100);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(w, h);
  geo.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
}

/* 地面: 台地外草甸(y=-0.04, 台地处开洞) + 外围旷野草甸 + 路名贴花 + 电厂河水面 */
export function createGround(scene, buildings, renderer){
  const hole = communityHolePolygon();

  const outerNightTex = drawMeadow(false);
  const outerDayTex = drawMeadow(true);
  const outerSize = WORLD_HALF * 2;

  // site 用 Standard 材质保留台地外阴影接收，UV 与 outer 同尺度保证接缝连续
  const siteMat = regFade(
    new THREE.MeshStandardMaterial({ map: outerNightTex, roughness: 0.96, metalness: 0.02 }),
    outerNightTex, outerDayTex);
  const site = new THREE.Mesh(groundPlaneWithHole(240, 360, hole, outerSize), siteMat);
  site.name = 'site-ground';
  site.position.y = -0.04;
  site.receiveShadow = true;
  scene.add(site);

  const meadowMat = regFade(new THREE.MeshBasicMaterial({ map: outerNightTex }), outerNightTex, outerDayTex);
  const outer = new THREE.Mesh(
    groundPlaneWithHole(outerSize, outerSize, hole, outerSize),
    meadowMat
  );
  outer.name = 'meadow';
  outer.position.y = -0.35;
  scene.add(outer);

  const lblEast = makeRoadLabel('顾 扬 路', 22, 4.2);
  lblEast.position.set(110, 0.14, 10);
  lblEast.rotation.y = Math.PI / 2;
  lblEast.renderOrder = 1;
  scene.add(lblEast);

  const lblSouth = makeRoadLabel('朱 家 坝 路', 24, 4.2);
  lblSouth.position.set(-60, 0.22, 152);
  lblSouth.renderOrder = 1;
  scene.add(lblSouth);

  const riverMat = waterMat(0x0a2e44, 0x4e8099);
  /* 电厂河按卫星折线: 西段沿小区北侧, 出顾扬路后向东南弯; 桥位(x 100..120)留洞避免叠层。 */
  const riverGrp = new THREE.Group();
  SURROUNDINGS.waters.forEach((w, i)=>{
    const dx = w.x1 - w.x0, dz = w.z1 - w.z0, len = Math.hypot(dx, dz);
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(w.w, len), riverMat);
    seg.rotation.x = -Math.PI/2;
    seg.rotation.z = Math.atan2(-dx, -dz);
    seg.position.set((w.x0 + w.x1)/2, i % 2 === 0 ? 0.06 : -0.10, (w.z0 + w.z1)/2);
    riverGrp.add(seg);
  });
  scene.add(riverGrp);

  return { treeSpots: [] };
}
