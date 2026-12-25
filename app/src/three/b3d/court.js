import * as T from 'three'

// Approximate deck coordinates in metres, +x east, +z south. The scale-model photo has north on the left.
const outline=[
 [10.1,6.9],[11.35,9.3],[13.6,10.55],[16.45,12.4],[16.85,15.5],[15.1,17.6],
 [16.9,20.5],[17.55,22.3],[17.25,24.4],[17.65,26.3],[17.6,28.6],[18.1,33.5],
 [17.3,35.2],[14.8,36.7],[14.7,40.3],[13.8,43],[10,45.15],[8.25,44.9],
 [6.9,42.3],[6.4,37.8],[6.9,35.7],[7.2,32.4],[6.85,28.4],[6,24.4],[4.8,21.4],
 [1.95,18.4],[1.1,15.2],[1.6,10.8],[3,8.3],[5.6,7.5],[7.9,6.2]
]
export function curve(coords,closed=true,n=128){
 return new T.CatmullRomCurve3(coords.map(([x,z])=>new T.Vector3(x,0,z)),closed).getPoints(n).slice(0,closed?-1:undefined).map(p=>new T.Vector2(p.x,p.z))
}
export const pool=curve(outline,true,180)
export const bridge=[new T.Vector2(12.55,8.35),new T.Vector2(2.65,21.35)]
const dx=bridge[1].x-bridge[0].x,dz=bridge[1].y-bridge[0].y
export const bridgeLength=Math.hypot(dx,dz)
export function onBridge(x,z){
 const u=x-bridge[0].x,v=z-bridge[0].y
 const along=(u*dx+v*dz)/bridgeLength
 return along>=0&&along<=bridgeLength&&Math.abs(u*dz-v*dx)<bridgeLength*.94
}
export function poolContains(x,z){
 let inside=false
 for(let i=0,j=pool.length-1;i<pool.length;j=i++){
  const a=pool[i],b=pool[j]
  if((a.y>z)!==(b.y>z)&&x<(b.x-a.x)*(z-a.y)/(b.y-a.y)+a.x)inside=!inside
 }
 return inside
}
export const lounges=[[4.1,29.7,4.45],[15.6,40.9,2.25]]
export function courtyardBlocked(x,z){
 if(x< -4||x>19||z<4||z>46||onBridge(x,z))return false
 if(lounges.some(([cx,cz],i)=>Math.hypot(x-cx,z-cz)<(i?1.4:1.68)))return true
 return poolContains(x,z)
}

// Convert measured deck points to the garden builder's local grid. This area stays in its middle strip.
export function localPoint(x,z){return new T.Vector2((x-.087*z)/.86,(z-24)/.9)}
export function dressCourt(B,ball){
 function cylinder(mat,x,z,y,h,r,top=r,n=32){
  const p=localPoint(x,z);B.cyl(mat,p.x,p.y,y,y+h,r/.88,top/.88,n)
 }
 function strip(mat,points,width,y,closed=false){
  const l=[],r=[]
  const n=points.length
  points.forEach((p,i)=>{
   const start=points[i===0?(closed?n-1:0):i-1],end=points[i===n-1?(closed?0:n-1):i+1]
   const k=width*.5/start.distanceTo(end),a=(end.y-start.y)*k,b=(start.x-end.x)*k
   for(const side of [-1,1]){
    const v=localPoint(p.x+a*side,p.y+b*side);(side>0?r:l).push([v.x,y,v.y])
   }
  })
  let s=0
  for(let i=0;i<n-(closed?0:1);i++){
   const j=(i+1)%n,t=s+points[i].distanceTo(points[j])*.48
   B.quad(mat,l[i],l[j],r[j],r[i],[0,1,0],[[0,s],[0,t],[1,t],[1,s]]);s=t
  }
 }
 function walk(coords,w){strip('slab',curve(coords,false,68),w,.065)}
 walk([[-16,-2],[-8,1],[2,2.9],[11,5.5],[17,10],[20,16],[19,28],[22,35]],2.1)
 walk([[-16,3],[-12,13],[-5,20],[.7,23],[1,32],[-4,38],[-11,39],[-17,36]],2.35)
 walk([[-16,20],[-12,23],[-5,20],[-3,12],[.3,7],[2,2.9]],1.95)
 walk([[-4,38],[-3,45],[6,49],[12,47],[17,42],[22,35]],2.3)
 walk([[-10,39],[-13,48],[-5,56],[7,58],[16,52],[17,42]],2.1)
 walk([[3,49],[5,53],[10,57],[11,63]],2)
 // West jogging trail with a stone border.
 const trail=curve([[-21,-3],[-22,8],[-21.5,21],[-22.6,32],[-17.5,45.5],[-15.5,55],[-16.85,63]],false,75)
 strip('white',trail,3.15,.082);strip('running',trail,2.24,.093)
 // Smaller, stepped play pools on the north-west edge, beyond the bridge.
 for(const [x,z,r] of [[-1.7,6.6,2.12],[-3.36,9.8,1.8],[-1.95,12.26,1.25]]){
  cylinder('white',x,z,.06,.19,r);cylinder('splash',x,z,.252,.022,r-.17)
  cylinder('champagne',x,z,.27,1.18,.065);cylinder('splash',x,z,1.45,.13,.66,.12)
 }
 function palm(x,z,h){
  cylinder('wood',x,z,.06,h,.185,.105,12)
  for(let i=0;i<17;i++){
   const a=i*2.4,length=2.16+.54*Math.sin(i*4.1),ca=Math.cos(a),sa=Math.sin(a)
   const point=(u,w,fall=0)=>{
    const p=localPoint(x+u*length*ca-w*sa,z+u*length*sa+w*ca)
    return [p.x,h+2.12*u-2.54*u*u+.8*Math.sin(a*2)*u-fall,p.y]
   }
   const leaf=(a,b,c,d)=>B.quad('palm',a,b,c,d,[.15,.98,.1],[[0,0],[0,1],[1,1],[1,0]])
   for(let j=0;j<18;j++){
    const u=j/18,v=(j+1)/18
    leaf(point(u,-.025),point(v,-.025),point(v,.025),point(u,.025))
    for(const s of [-1,1]){
     const w=s*(.055+.38*Math.sin(u*Math.PI)),tip=u+.13*(1-u)
     leaf(point(u,0),point(v,0),point(tip+.01,w,.21),point(tip,w,.21))
    }
   }
  }
 }
 for(const [x,z,h] of [[2.55,23.6,4.8],[1.3,24.6,3.75],[3.24,35,4.5],[5,35.45,3.15],[12.32,9.32,3.78]])palm(x,z,h)
 for(const [x,z,r] of [[17,17.4,1.44],[19,26.1,1.3],[17.8,37.1,1.85],[-.8,17.3,1.62],[2.7,24,1.67],[3.52,35.15,1.7],[-4.3,30,2.9],[-8.2,12.1,2.7],[-9,47,2.1],[1,53,2.4],[14.5,50.6,2.48]]){
  cylinder('stone',x,z,.03,.25,r+.14);cylinder('lawn',x,z,.28,.06,r)
  for(let j=0;j<23;j++){
   const a=j*2.4,f=Math.sqrt(j/23)*r*.83,p=localPoint(x+Math.sin(a)*f,z+Math.cos(a)*f)
   ball(p.x,p.y,.55+(1-f/r)*.9,.33)
  }
 }
}
