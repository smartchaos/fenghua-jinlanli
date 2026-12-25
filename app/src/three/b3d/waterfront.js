import * as T from 'three'
export const street=-4.8
const northZ=x=>-139+Math.max(-90,x)*.145+Math.sin(x*.029)*2
const eastX=z=>137+Math.sin((z+124)*.02)*4
const northWidth=25,eastWidth=22
export function overWater(x,z){
 if(z< -103&&Math.abs(z-northZ(x))<northWidth/2+1.1&&x<=135){
  if(Math.abs(x-101)<9||Math.abs(x+91)<9)return false
  return true
 }
 return z>=-125&&Math.abs(x-eastX(z))<eastWidth/2+.65
}

export function waterfront(warp){
 const root=new T.Group(),pieces=[],plants=[]
 const beam=(a,b,y,h,w,color)=>{
  const dx=b[0]-a[0],dz=b[1]-a[1]
  pieces.push([(a[0]+b[0])/2,y,(a[1]+b[1])/2,Math.hypot(dx,dz)+.01,h,w,-Math.atan2(dz,dx),color])
 }
 // Side faces of the raised garden follow the same edges as the paving, leaving the entrance open.
 const perimeter=[[-84,-125],[84,-125],[84,-30],[84,-1],null,[84,26],[84,48],[84,125],[-84,125],[-84,48],[-84,-30],[-84,-125]]
 for(let i=1;i<perimeter.length;i++){
  if(!perimeter[i]||!perimeter[i-1])continue
  const a=warp(...perimeter[i-1]),b=warp(...perimeter[i])
  beam(a,b,-2.55,5.14,.37,0x8c8174);beam(a,b,-.35,.18,.46,0xcac2b6)
  beam(a,b,-4.38,.92,.65,0x50594b)
 }
 const time={value:0};root.userData.time=time
 const surface=new T.MeshStandardMaterial({color:0x347988,metalness:.36,roughness:.22,side:T.DoubleSide})
 surface.onBeforeCompile=s=>{
  s.uniforms.flowTime=time
  s.vertexShader='varying vec2 riverXZ;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n riverXZ=position.xz;')
  s.fragmentShader='uniform float flowTime; varying vec2 riverXZ;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`
   vec2 p=riverXZ;
   float amp=1.-smoothstep(.12,.85,length(fwidth(p)));
   normal=normalize(normal+mat3(viewMatrix)*vec3(0.03*sin(p.x*3.3+p.y+flowTime),0.,0.063*cos(5.1*p.y+sin(2.1*p.x+flowTime)+flowTime*1.8))*amp);`)
 }
 function reach(name,centres,width){
  const positions=[],idx=[]
  let prev
  centres.forEach(([x,z],i)=>{
   const [ax,az]=centres[Math.max(i-1,0)],[bx,bz]=centres[Math.min(i+1,centres.length-1)]
   const len=Math.hypot(bx-ax,bz-az),nx=(bz-az)/len,nz=(ax-bx)/len
   const banks=[-1,1].map(s=>[x+s*width*.5*nx,z+s*width*.5*nz])
   for(const [u,v] of banks)positions.push(u,street-.11,v)
   if(i){
    const k=2*i;idx.push(k-2,k,k-1,k-1,k,k+1)
    for(const j of [0,1]){
     const [u,v]=banks[j],a=prev[j],off=j?1:-1
     if(Math.abs(u-101)<13||Math.abs(u+91)<14||Math.abs(v-148)<14)continue
     beam(a,banks[j],street+.03,.42,1,0xb1a797)
     const lookout = Math.abs(u)<14 || Math.abs(v-35.25)<14
     if(i%2&&!lookout)plants.push([u+off*nx*3,v+off*nz*3,1.4+Math.sin(i*71)*.45])
    }
   }
   prev=banks
  })
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(idx);g.computeVertexNormals()
  const mesh=new T.Mesh(g,surface);mesh.name=name;mesh.receiveShadow=true;root.add(mesh)
 }
 reach('北侧电厂河',Array.from({length:105},(_,i)=>{const x=-490+i*6;return [x,northZ(x)]}),northWidth)
 reach('东侧河道示意',Array.from({length:85},(_,i)=>{const z=-124+6*i;return [eastX(z),z]}),eastWidth)
 const wetland=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshLambertMaterial(),plants.length)
 plants.forEach(([x,z,r],i)=>{wetland.setMatrixAt(i,new T.Matrix4().makeScale(r*1.5,r*1.4,r*1.5).setPosition(x,street+r,z));wetland.setColorAt(i,new T.Color(i%3?0x537440:0x839654))})
 const trim=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),pieces.length)
 pieces.forEach(([x,y,z,w,h,d,angle,c],i)=>{trim.setMatrixAt(i,new T.Matrix4().makeRotationY(angle).scale(new T.Vector3(w,h,d)).setPosition(x,y,z));trim.setColorAt(i,new T.Color(c))})
 wetland.receiveShadow=trim.receiveShadow=true;root.add(trim,wetland);return root
}
