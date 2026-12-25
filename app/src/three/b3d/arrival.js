import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {overWater,street} from './waterfront.js'
import {clubAccess,poolLevel} from './club.js'

// Landscape datum = 0. Road level follows the difference between planning levels 9.4 and ~4.6.
const court=-8
export const axis=35.25
const flights=[{east:66,west:58,from:street,to:court,n:20},{east:44,west:35,from:court,to:-4,n:25},{east:33,west:24,from:-4,to:0,n:25}]
export function arrivalLevel(x){
 for(const f of flights){
  if(x>=f.east)return f.from
  if(x>f.west)return f.from+Math.ceil((f.east-x)/(f.east-f.west)*f.n)*(f.to-f.from)/f.n
 }
 return 0
}
const artworkX=84.1
export function approachZ(x){
 const t=T.MathUtils.clamp(1-Math.abs(x-artworkX)/6,0,1)
 return axis+2.52*t*t*(3-2*t)
}
export function ground(x,z,eyeY=0){
 if(eyeY< -5 && z<axis-2.55 && x>31.8 && x<64.2 && z>3.9){
  return clubAccess(x,z)?poolLevel:null
 }
 if(overWater(x,z))return null
 if(Math.hypot(x-artworkX,(z-axis)*.78)<1.49)return null
 const side=Math.abs(z-axis)
 if(x>=23&&side<12.2){
  if(x<24)return 0
  if(x>=82)return street
  if(x>=66&&side<2.35)return street
  if(x>=66)return null
  if(side>2.7)return null
  return arrivalLevel(x)
 }
 if(x>72+.087*z||z>126||z< -111+.15*x||x< -72+.087*z)return street
 return 0
}

// Front silhouette from the published gate view. Section thickness and twist are inferred.
function sculpture(){
 const curve=new T.CatmullRomCurve3([
  [-.12,.18,-.27],[.02,.61,.41],[.42,.94,1.02],[.39,1.41,1.18],
  [.13,2.14,.76],[-.18,2.76,.05],[-.35,2.98,-.32],[-.38,2.76,-.92],
  [-.18,2.14,-1.16],[.2,1.44,-.89],[.36,1.15,-.44],[.22,1.07,.05],[-.31,1.19,.61]
 ].map(p=>new T.Vector3(...p)))
 const steps=160,sides=24,frame=curve.computeFrenetFrames(steps,false)
 const pos=[],indices=[],centre=new T.Vector3(),v=new T.Vector3()
 for(let i=0;i<=steps;i++){
  const t=i/steps,twist=t*5.75-.82,rad=.12+.21*Math.sin(t*3.6)**2
  curve.getPointAt(t,centre)
  for(let j=0;j<sides;j++){
   const a=j*2*Math.PI/sides,w=rad*Math.cos(a),h=(.067+.038*Math.sin(12*t))*Math.sin(a)
   v.copy(centre).addScaledVector(frame.normals[i],w*Math.cos(twist)-h*Math.sin(twist))
    .addScaledVector(frame.binormals[i],w*Math.sin(twist)+h*Math.cos(twist))
   pos.push(v.x,v.y,v.z)
   const b=i*sides+j,c=i*sides+(j+1)%sides
   if(i)indices.push(b-sides,c-sides,b,c-sides,c,b)
  }
 }
 const end=steps*sides
 for(let j=1;j<sides-1;j++)indices.push(0,j+1,j,end,end+j,end+j+1)
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));geometry.setIndex(indices);geometry.computeVertexNormals()
 const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color:0xedeff1,metalness:.98,roughness:.115,side:T.DoubleSide,envMapIntensity:1.28}))
 mesh.name='入口银环 · 形态推演';mesh.position.set(artworkX,street+.26,0);mesh.castShadow=true
 return mesh
}

// Repeated masonry, fins and light fittings share one instanced draw per finish.
export function arrival({stone,slab,wood,sign}){
 const root=new T.Group();root.name='鎏光锦门';root.position.z=axis
 const metal=(color,metalness=.25,roughness=.38)=>new T.MeshStandardMaterial({color,metalness,roughness})
 const bronze=metal(0x64361c,.52),gold=metal(0xf0b463,.58,.3),charcoal=metal(0x39231a),ivory=metal(0xcba57a),mica=metal(0x93623e,.4,.31)
 const soffit=wood.clone();soffit.color.set(0xaf6234);soffit.emissive.set(0x331602)
 const paving=slab.clone();paving.polygonOffset=false;paving.color.set(0xdbcab8)
 const glass=new T.MeshPhysicalMaterial({color:0x83a9b0,metalness:.28,roughness:.08,transparent:true,opacity:.41,depthWrite:false})
 const light=new T.MeshBasicMaterial({color:new T.Color(2.6,1.55,.66)})
 const tile=metal(0xbd7332,.34,.24);tile.emissive.set(0x622802)
 const amber=metal(0xeaa253,.49,.29);amber.emissive.set(0x87420d)
 const pool=metal(0x266266,.48,.1),leaves=metal(0x31532c,0,.85),sage=metal(0x688044,0,.83)
 const clock={value:0};root.userData.time=clock
 const wetSlate=metal(0x485159,.24,.23)
 const curtain=new T.ShaderMaterial({
  uniforms:{clock},transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`varying vec2 flow;
   void main(){flow=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 flow; uniform float clock;
   float noise(float n){return fract(sin(n*34.3)*373.73);}
   void main(){
    float column=floor(flow.x*260.);
    float y=flow.y+clock*(.62+.27*noise(column));
    float threads=noise(column)*(.55+.45*sin(39.*y+column));
    float foam=(1.-smoothstep(0.,.07,flow.y))*(.7+threads);
    vec3 silver=mix(vec3(.23,.31,.36),vec3(.8,.88,.93),threads);
    vec3 col=mix(silver,vec3(1.16,1.21,1.24),clamp(foam+threads*.38,0.,1.));
    gl_FragColor=vec4(col,min(1.,.62+threads*.31+foam));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`})
 const batches=new Map(),helper=new T.Object3D(),cube=new T.BoxGeometry(),ball=new T.IcosahedronGeometry(1,1),trunk=new T.CylinderGeometry(.68,1,1,9)
 function place(mat,x,y,z,w,h,d,geom=cube,rx=0,ry=0,rz=0){
  helper.position.set(x,y,z);helper.scale.set(w,h,d);helper.rotation.set(rx,ry,rz);helper.updateMatrix()
  if(!batches.has(mat))batches.set(mat,new Map())
  const parts=batches.get(mat)
  if(!parts.has(geom))parts.set(geom,[])
  parts.get(geom).push(helper.matrix.clone())
 }
 function curved(mat,x,y,z,w,h,d,r){
  const g=new RoundedBoxGeometry(w,h,d,3,r),m=new T.Mesh(g,mat)
  m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;root.add(m)
 }
 function pine(x,y,z,s){
  place(wood,x,y+1.34*s,z,.14*s,2.9*s,.15*s,trunk,0,0,-.18)
  for(let j=0;j<11;j++){
   const a=j*2.4,r=(1.32-.1*j)*s,dx=Math.cos(a)*r,dz=Math.sin(a)*r,h=y+s*(1.1+.19*j)
   place(bronze,x+.1*s+dx/2,h-.19*s,z+dz/2,r+.12,.075*s,.08*s,cube,0,-a,.26)
   for(let k=0;k<13;k++){
    const t=k*2.4;place(k%4?leaves:sage,x+.12*s+dx+Math.cos(t)*.38*s,h+Math.sin(t*4)*.14*s,z+dz+Math.sin(t)*.36*s,.46*s,.18*s,.38*s,ball,0,t)
   }
  }
 }
 // Continuous pavement through the timber-lined porte-cochère.
 place(paving,78.5,street-.17,0,25,.34,24.5)
 for(let i=0;i<17;i++)place(mica,66.4+i*1.5,street+.003,0,.023,.01,24)
 for(let j=-8;j<=8;j++)place(mica,78.5,street+.009,j*1.45,25,.012,.023)
 for(const s of [-1,1]){
  for(let i=0;i<21;i++){
   const x=85.5+i*.29
   place(i%4===0?bronze:mica,x,street+.016,6.6*s,.22,.024,.9)
  }
  for(const z of [9.75,22.3,31.7]){
   place(charcoal,87.35,street+.35,z*s,.24,.7,.24)
   place(light,87.35,street+.72,z*s,.21,.09,.21)
  }
 }
 place(charcoal,77,3.47,0,15,.64,68)
 place(bronze,77,3.85,0,15.6,.22,68)
 place(gold,77,3.7,0,15.64,.052,68.04)
 place(soffit,77,3.1,0,14.8,.12,67.8)
 for(let j=-111;j<=111;j++)place(bronze,77,3.005,j*.3,14.7,.084,.078)
 for(let i=0;i<5;i++){
  place(i===4?gold:bronze,84.52-i*.14,3.64-.135*i,0,.22,.13,67.92-i*.26)
 }
 for(const x of [70,76,83.9])place(light,x,2.966,0,.056,.036,67.7)
 for(const s of [-1,1]){
  // Tall stone end walls and a recessed, illuminated woven screen.
  place(stone,75,-1.015,s*22.8,5,7.87,22.4)
  place(paving,82.5,street-.18,s*23.5,17,.36,22.5)
  place(ivory,79,-.95,s*28,3.72,7.65,11.9)
  for(let j=0;j<7;j++)place(mica,80.88,-.95,s*(22.3+j*1.86),.052,7.65,.035)
  place(charcoal,79,-1,s*16.75,2,7.53,10.5)
  for(let row=0;row<15;row++)for(let col=0;col<22;col++){
   const z=s*(11.85+col*.46),y=street+.44+row*.46
   if((col+row)%5===0)continue
   const twist=Math.cos(row*.76+col*.47)
   place((col+row)%7?tile:amber,80.26,y,z,.26,.404,.365,cube,0,twist*.35)
   place(gold,80.49,y-.19,z,.07,.036,.39)
  }
  for(const z of [5.45,11.25,21.92,33.25]){
   place(bronze,80,-.88,s*z,2.16,7.84,.82)
   place(gold,81.11,-.89,s*(z-.35),.09,7.76,.085)
   place(light,81.13,-1,s*(z+.31),.06,7.44,.044)
  }
  // Dark centre portal with a deep stepped reveal, glass lobby and reception.
  place(charcoal,75,-.94,s*5.06,10.6,7.72,.32)
  place(mica,74,-1.3,s*10.92,11,7.1,.24)
  place(glass,78,-1.6,s*3.75,.07,6.34,2.32)
  for(const z of [2.54,3.75,4.93])place(bronze,78,-1.6,s*z,.17,6.4,.082)
  place(gold,78.13,-3.6,s*2.65,.05,1.33,.045)
  place(wood,73,-4.27,s*3.83,3.7,1,.89);place(ivory,73,-3.72,s*3.83,3.85,.12,1.04)
  place(light,73,-4.68,s*3.36,3.59,.06,.04)
  for(let i=0;i<3;i++){
   const edge=4.72-i*.16
   place(gold,80.64-i*.28,-1.34,s*edge,.12,6.92,.055)
   if(s===1)place(gold,80.64-i*.28,2.12-i*.11,0,.13,.085,edge*2)
  }
  // Islands sit in shallow reflecting water outside the screen.
  place(stone,84,street+.16,s*16,5,.34,13);place(pool,84,street+.37,s*16,4.7,.06,12.7)
  place(charcoal,84,street+.43,s*16,2.6,.3,4.9);pine(84,street+.55,s*16,1.32)
  for(let j=0;j<15;j++)place(j%3?leaves:sage,84+Math.sin(j)*.88,street+.67,s*16+Math.cos(j*2.1)*2,.48,.33,.52,ball)
  for(let j=0;j<13;j++){
   const z=s*(5.95+j*.4)
   place(bronze,78.65,-.82,z,.72,7.48,.18,cube,0,.32*s)
   place(amber,79.08,-1.06,z,.06,6.81,.095)
  }
  place(soffit,77,1.65,s*8.2,6.6,.13,6.1)
  for(const x of [74,77,80])place(light,x,1.56,s*8.2,.09,.06,5.7)
 }
 const name=new T.Mesh(new T.PlaneGeometry(8.8,2.2),sign);name.rotation.y=Math.PI/2;name.position.set(80.98,-1.2,27.85);root.add(name)
 place(bronze,80,2.59,0,2,.88,10.6)
 for(let i=-12;i<=12;i++){
  const len=.38+1.12*(1+Math.sin(i*.46))*.5
  place(gold,73,2.83-len/2,i*.29,.04,len,.04)
  place(light,73,2.83-len,i*.29,.105,.25,.105,ball)
 }
 const artwork=sculpture();root.add(artwork);root.userData.artwork=artwork
 curved(charcoal,artworkX,street+.135,0,2.16,.27,3.22,.13)
 curved(gold,artworkX,street+.29,0,1.98,.044,3.04,.02)
 curved(mica,artworkX,street+.348,0,1.92,.072,2.99,.032)
 // A lowered, open-air garden carved through the deck. The stair axis stays clear.
 place(slab,45,court-.18,0,44,.36,24.8)
 place(stone,23.38,-3.967,0,1.24,8.066,24.8)
 for(const f of flights){
  const run=(f.east-f.west)/f.n
  for(let i=0;i<f.n;i++){
   const x=f.east-run*(i+.5),y=f.from+(f.to-f.from)*(i+1)/f.n
   if(y!==court)place(slab,x,y-.13,0,run,.26,6.2)
   place(light,x+(f.to>f.from?1:-1)*run*.496,y-.042,0,.028,.028,5.95)
   for(const s of [-1,1])place(mica,x,y-.52,s*3.22,run,1.22,.24)
  }
  const dy=f.to-f.from,dx=f.east-f.west
  for(const s of [-1,1]){
   const tilt=-Math.atan2(dy,dx),length=Math.hypot(dx,dy)
   for(const [mat,off,h] of [[glass,.56,1.04],[gold,1.06,.055]])place(mat,f.east-dx/2,f.from+dy/2+off,s*3.03,length,h,.065,cube,0,0,tilt)
  }
 }
 place(slab,34,-4.14,0,2,.28,6.5)
 for(const s of [-1,1]){
  if(s===1){
   place(stone,45,-4.025,12.19,44.8,7.95,.48)
   place(mica,48,-4,11.89,32,7.78,.21)
   place(charcoal,49,-4.85,11.75,24,5.95,.2)
   place(glass,49,-4.85,11.59,24,5.95,.09)
  }else{
   place(stone,45,-1.48,-12.19,44.8,2.9,.48)
   place(stone,28,-5.465,-12.19,11.6,5.07,.48)
   place(stone,65.6,-5.465,-12.19,3.8,5.07,.48)
   for(const x of [46.48,49.52])place(light,x,-5.5,-11.72,.085,4.95,.12)
   place(light,48,-3.04,-11.72,3.15,.1,.12)
   place(wood,48,-8.09,-7.4,3.45,.22,10.34)
   for(const x of [46.37,49.63])place(gold,x,-7.97,-7.4,.055,.025,10.32)
  }
  if(s===1)for(let j=0;j<13;j++)place(bronze,37+2*j,-4.85,s*11.5,.12,6,.22)
  for(const [y,w] of [[-.42,5.2],[-1.14,4.45]]){
   curved(wood,48,y,s*10.8,34,.58,w,.25)
   place(light,48,y-.304,s*(10.84-w/2),33,.04,.064)
  }
  place(glass,46,.55,s*11.83,44,1.12,.05);place(gold,46,1.14,s*11.83,44,.06,.08)
  for(let j=0;j<8;j++){
   const x=31+j*4.52
   place(stone,x,.05,s*11.42,4.48,.44,1.3)
   for(let k=0;k<9;k++)place(k%4?leaves:sage,x-2+k*.49,.3,s*11.22,.52,.39+Math.sin(k+j)*.17,.5,ball)
  }
  if(s===1)place(pool,46,court+.025,6.47,30,.035,5.8)
  else{
   place(pool,38.58,court+.025,-6.47,15.16,.035,5.8)
   place(pool,55.42,court+.025,-6.47,11.16,.035,5.8)
  }
  for(const x of [42,54]){
   place(stone,x,court+.33,s*6.4,3.8,.68,3.5);pine(x,court+.67,s*6.4,1.2)
  }
  for(let j=0;j<6;j++){
   const x=58+j*1.45
   place(stone,x,-6.52,s*8,1.45,3.29,9.3)
   place(wood,x,-1.4,s*10.28,1.45,.22,3.5)
  }
  for(const x of [60,64]){
   place(wood,x,-4.54,s*8,2.6,.53,.9);place(ivory,x,-4.15,s*8.36,2.6,.75,.22)
  }
  place(stone,27.45,-4,s*7.68,7.52,7.98,8.76)
  place(stone,31.12,-1.105,s*7.36,.24,2.27,8.1)
  const falls=new T.Mesh(new T.PlaneGeometry(6.84,6.36),curtain)
  falls.position.set(31.49,-4.77,s*6.96);falls.rotation.y=Math.PI/2;root.add(falls)
  place(gold,31.43,-1.58,s*6.96,.28,.1,6.89)
  for(let i=0;i<22;i++){
   const h=6.3+.24*Math.cos(i*1.71)
   place(wetSlate,31.26,court+h/2,s*(3.7+i*.31),.09,h,.305)
   place(light,31.4,-7.92,s*(3.7+i*.31),.12,.04,.26)
  }
 }
 // Skylit bridge across the reflecting court with timber soffit and slender glass guards.
 curved(wood,53,-.53,0,4,.72,24.5,.34)
 place(slab,53,-.077,0,3.96,.246,24.42)
 for(const x of [51.13,54.87]){
  place(light,x,-.896,0,.06,.024,23.9);place(glass,x,.55,0,.052,1.1,24);place(gold,x,1.1,0,.07,.04,24)
 }
 for(const x of [71,77,81]){const lamp=new T.PointLight(0xffd198,58,12);lamp.position.set(x,1.95,0);root.add(lamp)}
 for(const [material,parts] of batches)for(const [geom,items] of parts){
  const batch=new T.InstancedMesh(geom,material,items.length)
  items.forEach((m,i)=>batch.setMatrixAt(i,m));batch.receiveShadow=true;batch.castShadow=!material.transparent&&material!==light;root.add(batch)
 }
 return root
}
