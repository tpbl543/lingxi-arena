import {sheetId,sheetDirection} from '../../../models/shared/directions'
export {octant} from '../../../models/shared/directions'
import {drawModel} from './actors/stage'
import {captureBody, type BodyMask} from './occlusion'
import {modelHeading,bodyHeight,groundScale,upright} from './projection'
import {motion} from '../../../models/runtime/motion'
export {motion} from '../../../models/runtime/motion'
import {coords,courierFrames} from '../../../models/shared/atlas'
import type {Battle,Fighter,Point} from '../../../shared/battle'
import {skinIndex} from '../../../shared/skins'
import {path, circle, glow, INK} from './brush'
import { asset } from '../dispatch/assets';
const urls=coords.map((_,i)=>import.meta.env.MODE==='dispatch'?asset('/looks/'+i+'.webp'):'./looks/'+i+'.webp')
const warmFrames = new Map<number, HTMLCanvasElement>()
function reflection(img:HTMLImageElement,index:number,fx:number,fy:number) {
 let canvas=warmFrames.get(index)
 if(canvas)return canvas
 const [x,y,w,h,cx,cy]=courierFrames[index]
 canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const b=canvas.getContext('2d')!
 b.drawImage(img,x,y,w,h,0,0,w,h)
 b.globalCompositeOperation='source-in'
 const px=cx+fx-x,py=cy+fy-y
 const light=b.createRadialGradient(px,py,10,px,py,155)
 light.addColorStop(0,'#ffbf6980');light.addColorStop(.45,'#ff963544');light.addColorStop(1,'#ef7c1700')
 b.fillStyle=light;b.fillRect(0,0,w,h)
 warmFrames.set(index,canvas)
 return canvas
}
function contact(c:CanvasRenderingContext2D,index:number){
 const feet=[[151],[-25],[],[-5],[-51,44],[-14,55],[-89,96],[-113,143]][index]
 for(const x of feet){
  c.save()
  c.translate(x,-4)
  c.scale(1,.21)
  const g=c.createRadialGradient(0,0,5,0,0,62)
  g.addColorStop(0,index===0?'#06041370':'#060413e0');g.addColorStop(1,'#06041300')
  c.fillStyle=g;c.fillRect(-62,-62,124,124)
  c.restore()
 }
}
function courier(c:CanvasRenderingContext2D,img:HTMLImageElement,index:number,t:number,height:number,flip:boolean,bodyOnly:boolean){
 const [x,y,w,h,cx,cy]=courierFrames[index]
 c.save()
 const scale=height/426
 c.scale((flip?-1:1)*scale,scale)
 if(!bodyOnly)contact(c,index)
 const lift=[8,0,32,0,0,0,0,0][index]
 c.drawImage(img,x,y,w,h,x-cx,y-cy-lift,w,h)
 if(!bodyOnly&&index>=5){
  const [fx,fy]=[[69,-342],[52,-290],[173,-347]][index-5]
  c.save()
  c.globalAlpha*=.39+.15*Math.cos(t*11)+.08*Math.sin(t*17)
  c.globalCompositeOperation='screen'
  c.drawImage(reflection(img,index,fx,fy),x-cx,y-cy)
  c.restore()
  c.globalCompositeOperation='lighter'
  const aura=c.createRadialGradient(fx,fy,1,fx,fy,65+9*Math.sin(t*14))
  aura.addColorStop(0,'#ffa23464');aura.addColorStop(1,'#ff8b0000')
  c.fillStyle=aura;c.fillRect(fx-76,fy-76,152,152)
  for(let j=0;j<8;j++){
   const u=(t*1.6+j*.316)%1
   c.fillStyle='rgba(255,208,112,'+(1-u)+')'
   c.beginPath();c.arc(fx+Math.sin(j*7.35+t*3)*36,fy-u*66,1.7+1.6*(1-u),0,2*Math.PI);c.fill()
  }
 }
 c.restore()
}

const glints=['#ffbf4f','#bf96ff','#ffa448','#aeecff','#fce87f','#ffdc95','#fcf89a','#ffcb67','#ffda9c','#ffbe51','#9ed5ff','#f8e8be','#ff8433','#8eb1ff','#fff28f','#ffca68','#8bcaff','#ffdd77','#a99aff','#bbbaff','#ffc576','#ffda71','#b990ff','#ffdf78','#f5c8ff']
// Keep the grade accent identical on the wardrobe stage and visible casts.
export function castAccent(id: number, tier: number) {
  return tier === 4 ? glints[id] : ['','#95e6c9','#bda6ff','#ffbd74'][tier];
}
const lightCenter=[[0,0],[.78,.26],[.82,.26],[.64,.27],[.85,.25],[.78,.15],[.84,.25],[.81,.19],[.8,.17],[.8,.23],[.86,.25],[.77,.26],[.8,.23],[.74,.22],[.76,.2],[.81,.18],[.84,.2],[.83,.29],[.82,.27],[.84,.23],[.76,.24],[.83,.35],[.84,.26],[.82,.29],[.84,.25]]
const cache=new Map<number,HTMLImageElement>()
export function spriteFor(id:number,tier:number){
 const n=sheetId(id,tier)
 let image=cache.get(n)
 if(!image){
   image=new Image()
   image.src=urls[n]
   cache.set(n,image)
   if(cache.size>24)cache.delete(cache.keys().next().value!)
 }else if(cache.size>=24){cache.delete(n);cache.set(n,image)}
 return image
}
export function starPose(c:CanvasRenderingContext2D,image:HTMLImageElement,id:number,pose:number,t:number,height:number,flip:boolean,phase:number,tier:number,bodyOnly:boolean){
 if(id===0&&tier===4){courier(c,image,pose,t,height,flip,bodyOnly);return}
 const row=tier===4?(id-1)%4:tier
 const sheet=coords[sheetId(id,tier)]
 const [x,y,w,h,xmin,ymin,xmax,foot]=sheet[row*4+pose]
 const standing=sheet[row*4]
 const body=Math.max(standing[7]-standing[5],image.naturalHeight*.216,foot-ymin-6)
 const size=height/body
 const run=pose===1||pose===2
 const air=run&&id!==3?Math.sin(Math.PI*(phase%1)):0
 const center=(xmin+xmax)*.5
 const anchor=center+(pose===3?-w*.04:pose===2?-w*.045:0)
 c.save()
 c.scale(flip?-size:size,size)
 if(!bodyOnly){
  const shadow=c.createRadialGradient(0,0,7,0,0,117)
  shadow.addColorStop(0,'#030611de');shadow.addColorStop(1,'#05061e00')
  c.save();c.globalAlpha*=1-air*.45;c.scale(1,.13);c.fillStyle=shadow;c.fillRect(-120,-120,240,240);c.restore()
 }
 c.translate(x-anchor,y-foot-air*10)
 c.drawImage(image,x,y,w,h,0,0,w,h)
 if(!bodyOnly&&pose===3){
  const [u,v]=tier===4?lightCenter[id]:[.81,.3]
  const cx=u*w,cy=v*h,r=35+Math.sin(t*12)*5
  const light=glints[id],glow=c.createRadialGradient(cx,cy,0,cx,cy,r)
  glow.addColorStop(0,light+'68');glow.addColorStop(.54,light+'22');glow.addColorStop(1,light+'00')
  c.globalCompositeOperation='lighter'
  c.fillStyle=glow;c.fillRect(cx-r,cy-r,r*2,r*2)
  for(let j=0;j<3+tier;j++){
   const a=j*2.4+t*1.5,q=(t*1.86+j*.337)%1
   c.fillStyle=light;c.beginPath();c.arc(cx+Math.cos(a)*q*45,cy+Math.sin(a)*q*41,(1-q)*2.8,0,2*Math.PI);c.fill()
  }
 }
 c.restore()
}

const turns=new Map<number,HTMLImageElement>()
export function readyTurn(id:number){
 let image=turns.get(id)
 if(!image){
  image=new Image()
  image.src=urls[32+id]
  if(turns.size>=18)turns.delete(turns.keys().next().value!)
 }else turns.delete(id)
 turns.set(id,image)
 return image
}

export function drawOriented(c:CanvasRenderingContext2D,id:number,tier:number,pose:number,t:number,height:number,heading:number,phase:number,running:boolean,kick:number,bodyOnly=false){
 const image=readyTurn(id)
 const action=spriteFor(id,tier)
 const actionReady=action.complete && action.naturalWidth>0
 const {row,flip}=sheetDirection(heading,actionReady)
 if(row<0||!image.complete||!image.naturalWidth){
   if(actionReady)starPose(c,action,id,pose,t,height,Math.cos(heading)<0,phase,tier,bodyOnly)
   return
 }
 const [x,y,w,h,xmin,ymin,xmax,foot]=coords[32+id][row*5+tier]
 const scale=height/(foot-ymin+1)
 const hop=id===3||!running?0:Math.sin((phase%1)*Math.PI)
 const recoil=height*kick*.025
 c.save()
 c.translate(-Math.cos(heading)*recoil,-Math.sin(heading)*recoil)
 c.scale(flip?-scale:scale,scale)
 const bodyH=height/scale
 if(!bodyOnly){
  const r=bodyH*.38
  const contact=c.createRadialGradient(0,0,0,0,0,r)
  contact.addColorStop(0,'#02061ade');contact.addColorStop(1,'#05061e00')
  c.save();c.globalAlpha*=1-hop*.45;c.scale(1,.13);c.fillStyle=contact;c.fillRect(-r,-r,r*2,r*2);c.restore()
 }
 c.drawImage(image,x,y,w,h,x-(xmin+xmax)/2,y-foot-hop*bodyH*.042,w,h)
 c.restore()
}

export function battleSkin(b:Battle,f:Fighter){
 const owner=f.owner==null?f:b.fighters[f.owner]??f
 return {id:skinIndex(owner.profile?.p??owner.p),tier:owner.skin??0}
}
export function drawFighter(
  c: CanvasRenderingContext2D, f: Fighter, t: number, starId: number, tier: number, fr: string,
  moving: boolean, reduced: boolean, {act, heading, dist, pose, unit}: ReturnType<typeof motion>,
  covered?: Point, hurt = 0, mask?: BodyMask,
) {
  // Project the ring with the ground, but keep the actual body upright.
  c.save();
  c.save();
  c.translate(12, 9);
  c.rotate(.65);
  c.scale(1.38, .85);
  glow(c, 0, 0, 24, '#02051252');
  c.restore();
  // Keep the ground marker hollow so the floor and map texture remain visible.
  circle(c, 0, 0, 25, null, fr, 1.6);
  circle(c, 0, 0, 22, null, '#ffdc8988', .7);
  upright(c);
  heading = modelHeading(heading);
  pose = { ...pose, heading: modelHeading(pose.heading) };
  const kick = reduced ? 0 : Math.max(0, 1 - act / .14);
  if (reduced) pose = {...pose, heading, speed: 0, charge: 0, strike: 0, evade: 0, time: Math.floor(t * 6) / 6};
  const body = (c: CanvasRenderingContext2D) => {
    if (!drawModel(c, starId, tier, pose, unit)) {
      const special = starId === 0 && tier === 4;
      const phase = dist / (special ? 15 : 28);
      const idx = special
        ? (f.windup ? 6 : act < .22 ? 7 : moving ? Math.floor(phase) % 4 : 5)
        : (f.windup || act < .22 ? 3 : moving ? 1 + Math.floor(phase) % 2 : 0);
      c.save();
      // Maintain the same foot position and approximate on-screen height while
      // loading a model or using the directional fallback on a 3D field.
      c.scale(1, 1 / groundScale);
      drawOriented(c, starId, tier, idx, t, bodyHeight, heading, phase, moving && !f.windup, kick, !!covered || hurt > 0);
      c.restore();
    }
  };
  if (covered || hurt > 0) captureBody(c, covered, fr, body, hurt, mask);
  else body(c);
  c.save();
  c.rotate(heading);
  const reach = 40 + Math.max(0, -Math.sin(heading)) ** 4 * (bodyHeight / groundScale - 40);
  if (kick) glow(c, reach, 0, 13 * kick, '#ffe4aaca');
  path(c, [reach - 6, -4, reach + 4, 0, reach - 6, 4, reach - 4, 0], fr, INK, 1);
  c.restore();
  c.restore();
  if (f.fury) circle(c, 0, 0, 30 + Math.sin(t * 10) * 3, null, f.color, 3);
}
