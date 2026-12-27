import {sheetId,octant,skinView} from './actors/views'
export {octant} from './actors/views'
import {drawModel,use3D} from './actors/stage'
import {approachAngle, release, previewHeading, showcase, type Pose} from './actors/pose'
import {coords} from './atlas'
import type {Battle,Fighter} from '../../../shared/battle'
import {angle} from '../../../shared/battle'
import {skinIndex} from '../../../shared/skins'
import {path, circle, glow, INK} from './brush'
const urls=coords.map((_,i)=>'./looks/'+i+'.webp')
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
export const courierFrames=[
 [0,0,438,438,201,411],[444,0,438,438,641,421],[891,0,426,438,1080,387],[1332,0,442,438,1520,426],
 [0,443,438,444,218,878],[444,443,438,444,651,878],[891,443,424,444,1081,878],[1317,443,457,444,1512,878]
]
function courier(c:CanvasRenderingContext2D,img:HTMLImageElement,index:number,t:number,height:number,flip:boolean){
 const [x,y,w,h,cx,cy]=courierFrames[index]
 c.save()
 const scale=height/426
 c.scale((flip?-1:1)*scale,scale)
 contact(c,index)
 const lift=[8,0,32,0,0,0,0,0][index]
 c.drawImage(img,x,y,w,h,x-cx,y-cy-lift,w,h)
 if(index>=5){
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
export function starPose(c:CanvasRenderingContext2D,id:number,pose:number,t:number,height:number,flip:boolean,phase=0,tier=4){
 const image=spriteFor(id,tier)
 if(!image?.naturalWidth)return
 if(id===0&&tier===4){courier(c,image,pose,t,height,flip);return}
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
 const shadow=c.createRadialGradient(0,0,7,0,0,117)
 shadow.addColorStop(0,'#030611de');shadow.addColorStop(1,'#05061e00')
 c.save();c.globalAlpha*=1-air*.45;c.scale(1,.13);c.fillStyle=shadow;c.fillRect(-120,-120,240,240);c.restore()
 c.translate(x-anchor,y-foot-air*10)
 c.drawImage(image,x,y,w,h,0,0,w,h)
 if(pose===3){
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
function originalModel(c:CanvasRenderingContext2D,id:number,tier:number,idx:number,p:Pose,unit?:Fighter,elevation=0){
  const turn=readyTurn(id),sprite=spriteFor(id,tier)
  if(!turn.naturalWidth||!sprite.naturalWidth)return false
  const view=skinView(id,tier,p.heading,idx,turn,sprite,courierFrames)
  return drawModel(c,id,tier,p,view,unit,elevation)
}
export function drawOriented(c:CanvasRenderingContext2D,id:number,tier:number,pose:number,t:number,height:number,heading:number,phase:number,running:boolean,kick:number){
 const sector=octant(heading)
 const row=[-1,2,3,2,-1,1,0,1][sector]
 const flip=sector>=3&&sector<=5
 const image=readyTurn(id)
 if(row<0||!image.naturalWidth){
   starPose(c,id,pose,t,height,Math.cos(heading)<0,phase,tier)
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
 const r=bodyH*.38
 const contact=c.createRadialGradient(0,0,0,0,0,r)
 contact.addColorStop(0,'#02061ade');contact.addColorStop(1,'#05061e00')
 c.save();c.globalAlpha*=1-hop*.45;c.scale(1,.13);c.fillStyle=contact;c.fillRect(-r,-r,r*2,r*2);c.restore()
 c.drawImage(image,x,y,w,h,x-(xmin+xmax)/2,y-foot-hop*bodyH*.042,w,h)
 c.restore()
}

const steps = new WeakMap<Fighter, {yaw:number;speed:number;across:number;forward:number;charge:number;skill:number;time:number;dist:number;attack:number;cd:number[];released:number;lastShot:number;lastCast:boolean;heading:number;castAngle:number}>()
export function battleSkin(b:Battle,f:Fighter){
 const owner=f.owner==null?f:b.fighters[f.owner]??f
 return {id:skinIndex(owner.profile?.p??owner.p),tier:owner.skin??0}
}
export function motion(b:Battle,unit:Fighter,previewAngle?:number){
 const t=b.time,f=unit,self=unit===b.me
    const memo=steps.get(unit)??{yaw:f.angle,speed:0,across:0,forward:1,charge:0,skill:-1,time:t,dist:0,attack:0,cd:[0,0,0],released:-20,lastShot:-20,lastCast:false,heading:f.angle,castAngle:f.angle}
    let stamp=memo.lastShot,sx=0,sy=0,n=0
    for(const shot of b.shots){
      if(shot.f!==unit||shot.firedAt==null||shot.firedAt<=memo.lastShot||b.time-shot.firedAt>.12||shot.firedAt<stamp)continue
      const speed=Math.hypot(shot.vx,shot.vy)
      if(!speed)continue
      if(shot.firedAt>stamp){stamp=shot.firedAt;sx=sy=n=0}
      sx+=shot.vx/speed;sy+=shot.vy/speed;n++
    }
    const volley=n&&Math.hypot(sx,sy)>.1*n?Math.atan2(sy,sx):undefined
    memo.lastShot=stamp
    if(n||f.attack>memo.attack+.01||f.cd.some((v,i)=>v>memo.cd[i]+.05)||memo.lastCast&&!f.windup){
      memo.skill=f.cd.findIndex((v,i)=>v>memo.cd[i]+.05);memo.released=t;memo.heading=volley??(memo.lastCast?memo.castAngle:f.angle)
    }
    const elapsed=Math.max(0,Math.min(.12,t-memo.time))
    const velocity=Math.hypot(f.vx,f.vy)
    memo.dist+=velocity*elapsed
    memo.time=t;memo.attack=f.attack;memo.cd=f.cd.slice();memo.lastCast=!!f.windup
    const act=t-memo.released
    const charge=f.windup?.heading??(self&&f.windup?.aim?angle(f,f.windup.aim):undefined)
    memo.castAngle=charge??f.angle
    const heading=volley??charge??(act<.065?memo.heading:previewAngle??(act<.19?memo.heading:f.angle))
    memo.yaw=approachAngle(memo.yaw,heading,elapsed)
    const blend=1-Math.exp(-elapsed*17)
    memo.speed+=(Math.min(1,velocity/115)-memo.speed)*blend
    memo.charge+=((f.windup?1:0)-memo.charge)*blend
    if(velocity>1){
      const delta=memo.yaw-Math.atan2(f.vy,f.vx)
      memo.across+=(Math.sin(delta)-memo.across)*blend
      memo.forward+=(Math.cos(delta)-memo.forward)*blend
    }
    const pose:Pose={time:t,heading:memo.yaw,stride:memo.dist*Math.PI/26,speed:memo.speed,
      across:memo.across,forward:memo.forward,charge:memo.charge,strike:release(act),
      evade:f.evade?Math.max(0,Math.min(1,(f.evade.until-t)/.16)):0,skill:memo.skill}
    steps.set(unit,memo)

 return {act,heading,dist:memo.dist,pose,unit}
}
export function drawFighter(c:CanvasRenderingContext2D,f:Fighter,t:number,starId:number,tier:number,fr:string,moving:boolean,reduced:boolean,{act,heading,dist,pose,unit}:ReturnType<typeof motion>){
 const special=starId===0&&tier===4
    const phase=dist/(special?15:28)
    const idx=special?(f.windup?6:act<.22?7:moving?Math.floor(phase)%4:5):(f.windup||act<.22?3:moving?1+Math.floor(phase)%2:0)
    c.save()
    c.translate(0,23)
    c.scale(1,.29)
    circle(c,0,0,25,'#020c2480',fr,1.6)
    circle(c,0,0,22,null,'#ffdc8988',.7)
    c.restore()
    c.save()
    c.translate(0,25)
    const kick=reduced?0:Math.max(0,1-act/.14)
    if(reduced)pose={...pose,heading,speed:0,charge:0,strike:0,evade:0,time:Math.floor(t*6)/6}
    if(!use3D()||!originalModel(c,starId,tier,idx,pose,unit))drawOriented(c,starId,tier,idx,t,96,heading,phase,moving&&!f.windup,kick)
    c.restore()
    c.save()
    c.rotate(heading)
    const reach=40+Math.max(0,-Math.sin(heading))**4*29
    if(kick)glow(c,reach,0,13*kick,'#ffe4aaca')
    path(c,[reach-6,-4,reach+4,0,reach-6,4,reach-4,0],fr,INK,1)
    c.restore()

 if(f.fury)circle(c,0,0,30+Math.sin(t*10)*3,null,f.color,3)
}

import {sigil} from './power-effects';
export function previewSkin(c:CanvasRenderingContext2D,power:number,tier:number,mode:number,t:number,manual:number|undefined,elevation=0,showModel=true){
  const id=skinIndex(power),special=id===0&&tier===4;
  const phase=t*(special?10:6), walking=mode===2,casting=mode>=3;
  const heading=manual??previewHeading(mode,t);
  const frame=special?(walking?Math.floor(phase)%4:casting&&t%1<.35?6:casting?7:5)
    :walking?1+Math.floor(phase)%2:casting?3:0;

  c.clearRect(0,0,560,510);
  if(id<0)return false;
  c.save();c.translate(280,465);
  c.fillStyle='#090e22cc';c.strokeStyle='#ffdf8780';c.lineWidth=1.6;
  c.beginPath();c.ellipse(0,0,202,25,0,0,Math.PI*2);c.fill();c.stroke();
  const drawn=showModel&&originalModel(c,id,tier,frame,showcase(t,heading,mode),undefined,elevation)
  if(!drawn)drawOriented(c,id,tier,frame,t,390,heading,phase,walking,casting?Math.max(0,1-t%1*7):0);
  if(casting){
    c.translate(102,-237);c.scale(1.5,1.5);
    sigil(c,{x:0,y:0,msg:power*3+mode-3,color:castAccent(id,tier)||glints[id]},t%1,tier);
  }
  c.restore();
  if(mode===0){
    c.fillStyle='#ffe8aa';c.font='bold 27px system-ui';
    c.fillText(['→ 右','↘ 右下','↓ 下','↙ 左下','← 左','↖ 左上','↑ 上','↗ 右上'][octant(heading)],22,45);
  }
  return drawn
}
