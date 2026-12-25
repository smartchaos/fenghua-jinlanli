import * as T from 'three'

// Relative to the east court: terrace finish -8 m, garden finish 0 m.
export const poolLevel=-8
export function clubAccess(x,z){
 if(z>=22.8)return Math.abs(x-48)<1.33
 if(x<32.9||x>63.1||z<4.9||z>22.8)return false
 return !(x>35.24&&x<60.76&&z>7.1&&z<18.95)
}
export function club(){
 const group=new T.Group();group.name='地下会所 · 恒温泳池'
 const hall=new T.Group();group.add(hall);group.userData.hall=hall
 const body=[],light=[],glass=[]
 const wall=0xc4b6a4,wood=0x82583b,trim=0x493321,tile=0x4c9298,white=0xe8e2d7
 function box(x,y,z,w,h,d,c,set=body){set.push([x,y,z,w,h,d,c])}
 box(48,-8.61,13,25,1,11,tile)
 for(const z of [5.9,20.7])box(48,-8.16,z,31,.32,z<10?3.2:4.4,wall)
 for(const x of [34,62])box(x,-8.16,13,3,.32,11,wall)
 for(const z of [7.47,18.53])box(48,-8.025,z,25.3,.086,.26,white)
 for(const x of [35.47,60.53])box(x,-8.025,13,.26,.086,11,white)
 box(48,-5.42,4.27,31,.3+4.86,.28,trim)
 for(const x of [32.43,63.57])box(x,-5.46,13.7,.24,5.2,19.2,wall)
 for(let i=0;i<14;i++){
  const x=33.7+i*2.2
  box(x,-5.48,4.46,2.14,4.76,.21,i%3?wood:0x966849)
  box(x+1.08,-5.48,4.6,.036,4.58,.04,0xffdfa2,light)
 }
 for(const x of [32.65,63.35])for(let j=0;j<18;j++)box(x,-5.55,5+j, .09,4.82,.042,trim)
 box(48,-2.86,13.68,31.3,.28,19.3,trim)
 for(let j=0;j<73;j++)box(48,-3.04,4.52+j*.253,30.87,.14,.16,j%4?wood:0x9b724d)
 for(const z of [5.7,8.8,12.8,16.8,21.3])box(48,-3.13,z,30.6,.036,.053,0xffe9c5,light)
 for(let i=0;i<4;i++){
  const x=37+i*7.3
  const lamp=new T.PointLight(0xffecce,80,14);lamp.position.set(x,-3.5,12);group.add(lamp)
 }
 for(const x of [33,36,40,44,52,56,60,63]){
  box(x,-5.47,22.17,.34,5.12,.43,trim)
  box(x,-5.47,21.93,.065,4.81,.018,0xffd999,light)
 }
 for(const x of [34.3,61.7]){
  for(let i=0;i<4;i++){
   const z=9+i*2.55
   box(x,-7.76,z,1.9,.42,.84,wood);box(x,-7.49,z,1.98,.16,.87,white)
   box(x+(x<48?-.72:.72),-7.31,z,.44,.22,.8,0xd1c9b6)
  }
 }
 for(let lane=1;lane<4;lane++)for(let j=0;j<100;j++)box(35.63+j*.25,-8.044,7.5+lane*2.75,.225,.116,.104,(j%10<5)?0xf4f0d7:0x315578)
 for(const x of [40.3,55.7]){
  box(x,-5.44,22.62,12.4,4.95,.07,0xb5dbe8,glass)
  box(x,-5.44,22.42,12.4,.09,.11,0xc29b61)
 }
 const cube=new T.BoxGeometry()
 for(const [parts,material] of [[body,new T.MeshStandardMaterial({roughness:.47})],[light,new T.MeshBasicMaterial({toneMapped:false})],[glass,new T.MeshStandardMaterial({transparent:true,opacity:.19,depthWrite:false,roughness:.09})]]){
  const mesh=new T.InstancedMesh(cube,material,parts.length)
  parts.forEach(([x,y,z,w,h,d,c],i)=>{mesh.setMatrixAt(i,new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z));mesh.setColorAt(i,new T.Color(c))})
  hall.add(mesh)
 }
 const clock={value:0};group.userData.clock=clock
 const water=new T.Mesh(new T.PlaneGeometry(25,11),new T.ShaderMaterial({
  uniforms:{clock},vertexShader:`varying vec2 p; void main(){p=uv*vec2(25.,11.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float clock;varying vec2 p;
   void main(){
    vec2 ripple=vec2(sin(p.x*2.3+p.y*4.1+clock),cos(p.x*1.4-p.y*5.+clock*.84));
    vec2 uv=p+.035*ripple;
    vec2 g=abs(fract(uv*4.)-.5);
    float grid=smoothstep(.455,.5,max(g.x,g.y));
    float c=sin(uv.x*5.+uv.y*3.+clock+2.*ripple.y)+sin(uv.y*6.-uv.x*1.9-clock+ripple.x);
    vec3 col=mix(vec3(.025,.24,.28),vec3(.12,.55,.62),.5+c*.17);
    float line=abs(mod(uv.y,2.75)-1.375);
    col*=mix(.28,1.,smoothstep(.07,.12,line));
    col+=.09*grid+.27*pow(max(0.,1.-abs(c)),5.);
    col+=.65*pow(abs(cos(uv.y*1.58+.14*ripple.x)),90.);
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`}))
 water.rotation.x=-Math.PI/2;water.position.set(48,-8.09,13);water.name='恒温泳池水面';hall.add(water)
 return group
}
