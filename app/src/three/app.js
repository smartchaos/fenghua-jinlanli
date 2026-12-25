import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { B, D, roomsByB } from '../data/index.js';
import { regColor, regNum, applyFaders, dayMix } from './theme.js';
import { makeNightSky, makeSkyDome, makeDaySkyDome } from './sky.js';
import { sunState, DEFAULT_HOUR, DEFAULT_SEASON } from './sunlight.js';
import { createGround } from './ground.js';
import { createCanal } from './canal.js';
import { createRoadFurniture } from './roads.js';
import { createCanalTrees, createWilds, createBoats, createCanalLabel } from './wilds.js';
import { createCommunity } from './community.js';
import { createBuildings } from './buildings.js';
import { createInteraction } from './interaction.js';
import { createCityscape } from './cityscape.js';

/* 保持 r128 时代的色彩解析：Color.setHex 不做 sRGB→线性转换，
 * 让既有配色/贴图校准值在升级后仍然成立。 */
THREE.ColorManagement.enabled = false;

export const THEME_KEY = 'spax-theme-v2';

/* 程序化环境贴图: 天空/地面/暖阳的等距柱状渐变, 供玻璃与水面产生真实反射 */
function makeEnvironment(renderer){
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#7ea6d0');
  grd.addColorStop(.45, '#cfdfeb');
  grd.addColorStop(.5, '#e9e2cc');
  grd.addColorStop(.54, '#8e9c7c');
  grd.addColorStop(1, '#414b39');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
  const glow = g.createRadialGradient(340, 66, 4, 340, 66, 118);
  glow.addColorStop(0, 'rgba(255,246,214,.95)');
  glow.addColorStop(.35, 'rgba(255,232,180,.42)');
  glow.addColorStop(1, 'rgba(255,232,180,0)');
  g.fillStyle = glow; g.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose(); tex.dispose();
  return env;
}

/* 场景总装: renderer/camera/lights/sky/ground/canal/wilds/buildings/interaction。
 * 返回命令式 API 供 React 调用; 事件经 callbacks 回传 React。 */
export function createModelApp(canvas, { initialDay, onSelect, onHover }){
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x071019);
  scene.fog = new THREE.Fog(0x071019, 450, 2300);

  regColor(scene.background, 0x071019, 0xbcd6ea);
  regColor(scene.fog.color, 0x071019, 0xc2d9ea);
  regNum(scene.fog, 'near', 450, 560);
  regNum(scene.fog, 'far', 2300, 2900);
  regNum(renderer, 'toneMappingExposure', 1.08, 0.9);
  scene.environment = makeEnvironment(renderer);
  regNum(scene, 'environmentIntensity', 0.03, 0.4);

  const camera = new THREE.PerspectiveCamera(40, innerWidth/innerHeight, 1, 8000);
  const HOME_POS = new THREE.Vector3(-190, 265, 340);
  const HOME_TARGET = new THREE.Vector3(-70, 5, 0);
  camera.position.copy(HOME_POS);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(HOME_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 80;
  controls.maxDistance = 1000;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.autoRotateSpeed = 0.55;
  controls.enablePan = false;
  controls.update();

  /* 灯光：r155 起取消 legacy 光强模式，旧的 0.62/1.45 等值需乘 π 才能复现原亮度 */
  const PI = Math.PI;
  const hemi = new THREE.HemisphereLight(0x9db3d6, 0x0a0e15, 0.62*PI);
  regColor(hemi.color, 0x9db3d6, 0xd8e6f5);
  regColor(hemi.groundColor, 0x0a0e15, 0x9aa78c);
  regNum(hemi, 'intensity', 0.62*PI, 0.36*PI);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2c0, 1.45*PI);
  regColor(sun.color, 0xffe2c0, 0xffd9a8);
  regNum(sun, 'intensity', 1.45*PI, 1.05*PI);
  sun.position.set(-160, 108, 135);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -230; sun.shadow.camera.right = 230;
  sun.shadow.camera.top = 230; sun.shadow.camera.bottom = -230;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 680;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x6a8dff, 0.34*PI);
  regColor(rim.color, 0x6a8dff, 0xaac8ee);
  regNum(rim, 'intensity', 0.34*PI, 0.12*PI);
  rim.position.set(160, 90, -180);
  scene.add(rim);
  const warm = new THREE.PointLight(0xffb45c, 0.5*PI, 260, 0);
  regNum(warm, 'intensity', 0.5*PI, 0);
  warm.position.set(0, 40, 30);
  scene.add(warm);

  /* 天空穹顶：夜=星空贴图, 日=大气着色器+程序化云层 */
  const skyNight = makeSkyDome(scene, makeNightSky());
  const skyDay = makeDaySkyDome(scene);

  /* 场景内容 */
  createGround(scene, B, renderer);
  const { canalGrp } = createCanal(scene, renderer);
  const community = createCommunity(scene);
  createCanalTrees(canalGrp);
  createWilds(canalGrp);
  const cityscape = createCityscape(scene, renderer);
  createRoadFurniture(scene);   // 全路网路灯 + 信号灯(实例化)
  createBoats(canalGrp);
  createCanalLabel(canalGrp);
  const buildings = createBuildings(scene, B, roomsByB, community);
  buildings.ready.then(()=>{ needsRender = true; renderer.shadowMap.needsUpdate = true; });
  community.ready.then(()=>{ needsRender = true; renderer.shadowMap.needsUpdate = true; });
  const interaction = createInteraction(canvas, scene, camera, controls, buildings.pickMeshes,
    { onSelect, onHover, onChange: ()=>{ needsRender = true; } });

  /* ---------- day / night 主题 ---------- */
  let themeT = 0, themeTarget = 0;
  let needsRender = true;   // 按需渲染: 仅相机变动/动画/主题过渡时重绘, 闲置时零 GPU 占用
  function applyTheme(day, instant){
    try{ localStorage.setItem(THEME_KEY, day ? 'day' : 'night'); }catch(_){}
    themeTarget = day ? 1 : 0;
    /* 贴图不再硬切：只确保日版本立面贴图已生成并绑定到 cross-fade uniform，
     * 真正的混合比例 dayMix 与 themeT 共用同一进度，避免「白天贴图 + 夜间曝光」过曝。 */
    buildings.ensureFacadeMaps(day);
    if(instant){ themeT = themeTarget; dayMix.value = themeT; }
    needsRender = true;
  }
  applyTheme(initialDay, true);

  /* ---------- 日间日照 ----------
   * 太阳方向由「时刻 + 节气」求得；方向光/阴影/天空霞光同步跟随。
   * applyFaders 每帧重置日夜基线，日照修正只在其后按 themeT 加权叠加，
   * 因此夜间(themeT=0)完全不受影响，也不会逐帧累积。 */
  const SUN_DIST = 320;
  const WARM_FOG = new THREE.Color(0xe8c9a4);
  const WARM_BG = new THREE.Color(0xf0d9bb);
  let sunHour = DEFAULT_HOUR, sunSeason = DEFAULT_SEASON;
  let sunInfo = sunState(sunHour, sunSeason);
  scene.add(sun.target);

  function setSunTime(hour, season = sunSeason){
    sunHour = hour; sunSeason = season;
    sunInfo = sunState(hour, season);
    sun.position.copy(sunInfo.dir).multiplyScalar(SUN_DIST);
    const u = skyDay.material.uniforms;
    u.uSunDir.value.copy(sunInfo.dir);
    u.uSkyTint.value.copy(sunInfo.skyTint).convertSRGBToLinear();
    u.uWarm.value = sunInfo.warm;
    u.uHaze.value = sunInfo.haze;
    renderer.shadowMap.needsUpdate = true;  // 静态阴影贴图按新日照重算一次
    needsRender = true;
  }
  function modulateDaylight(t){
    if(t < 0.001) return;
    const s = sunInfo;
    sun.intensity *= 1 + (s.strength - 1) * t;
    sun.color.lerp(s.lightTint, t);
    hemi.intensity *= 1 + (0.80 + 0.20 * s.strength - 1) * t;
    scene.fog.color.lerp(WARM_FOG, s.warm * t * 0.32);
    scene.background.lerp(WARM_BG, s.warm * t * 0.26);
    scene.environmentIntensity *= 1 - 0.18 * s.warm * t;
  }
  setSunTime(DEFAULT_HOUR, DEFAULT_SEASON);

  /* ---------- intro 生长动画 ---------- */
  const INTRO_POS = new THREE.Vector3(-220, 290, 390);
  const t0 = performance.now();
  let introDone = false;
  function updateIntro(now){
    if(introDone) return;
    const t = (now - t0) / 820;
    let done = true;
    buildings.groups.forEach((g, i)=>{
      const local = Math.min(1, Math.max(0, (t - i*0.022) / 0.72));
      const e = 1 - Math.pow(1-local, 3);
      g.scale.y = Math.max(0.001, e);
      const l = Math.min(1, Math.max(0, (local - 0.25) / 0.75));
      buildings.labels[i].material.opacity = l;
      if(local < 1) done = false;
    });
    /* 相机飞入：首帧若被着色器编译阻塞超过 820ms，t 会一次性跨过 1，
     * 必须在该帧直接落到 HOME_POS，否则相机会永久停在入场起点。 */
    const k = easeInOut(Math.min(1, t));
    if(k < 1) camera.position.lerpVectors(INTRO_POS, HOME_POS, k);
    else camera.position.copy(HOME_POS);
    /* 立面细部是全局实例化网格，不随逐栋生长；入场完成后一次性显现 */
    if(k >= 1 && !buildings.detailMesh.visible){
      buildings.detailMesh.visible = true;
      needsRender = true;
    }
    if(done && t > 1.05){ introDone = true; }
  }
  function easeInOut(t){ return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2; }

  /* ---------- 主循环（按需渲染） ---------- */
  controls.addEventListener('change', ()=>{ needsRender = true; });
  renderer.shadowMap.autoUpdate = false;   // 场景静态: 阴影贴图只在生长动画期重算
  let raf = 0;
  function animate(){
    raf = requestAnimationFrame(animate);
    const now = performance.now();
    updateIntro(now);
    const animating = interaction.update(now);
    themeT += (themeTarget - themeT) * 0.065;
    if(Math.abs(themeTarget - themeT) < 0.0015) themeT = themeTarget;
    applyFaders(themeT);
    dayMix.value = themeT;          /* 贴图混合与颜色/曝光/光强严格同帧同步 */
    modulateDaylight(themeT);
    skyNight.material.opacity = 1 - themeT;
    skyDay.material.uniforms.uOpacity.value = themeT;
    skyNight.position.copy(camera.position);
    skyDay.position.copy(camera.position);
    controls.update();
    if(needsRender || animating || !introDone || themeT !== themeTarget){
      if(!introDone) renderer.shadowMap.needsUpdate = true;
      community.update(now * 0.001, sunInfo, themeT, camera.position);
      renderer.render(scene, camera);
      needsRender = false;
    }
  }
  animate();

  const onResize = ()=>{
    camera.aspect = innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    needsRender = true;
  };
  addEventListener('resize', onResize);

  /* ---------- 对外命令式 API（同步回传 React 状态） ---------- */
  function openPanelById(b){ interaction.openPanel(b); onSelect(b || null); needsRender = true; }
  function resetView(){ interaction.flyHome(HOME_POS, HOME_TARGET); onSelect(null); needsRender = true; }
  function closePanel(){ interaction.closePanel(); onSelect(null); needsRender = true; }
  function setTour(on){ controls.autoRotate = on; }
  function dispose(){
    cancelAnimationFrame(raf);
    removeEventListener('resize', onResize);
    interaction.dispose();
    controls.dispose();
    renderer.dispose();
  }

  const api = {
    D, openPanel: openPanelById, closePanel, resetView, setTour, applyTheme, dispose,
    setSunTime,
    getThemeState: () => ({ t: themeT, target: themeTarget, mix: dayMix.value }),
    getSunInfo: () => ({
      hour: sunHour, season: sunSeason,
      elevationDeg: sunInfo.elevationDeg, azimuthDeg: sunInfo.azimuthDeg,
      warm: sunInfo.warm, strength: sunInfo.strength,
      dir: sunInfo.dir.toArray().map(v => +v.toFixed(4)),
    }),
    scene, canalGrp, renderer, camera, controls, cityscape
  };
  window.__MODEL = api;
  return api;
}
