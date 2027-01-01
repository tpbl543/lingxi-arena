import type {Battle,Fighter,Point} from './battle.ts';
import {HALF,CENTER} from './maps.ts';
import * as math from './simulation/math.ts';
import {runGiftPlan} from './gift-bot.ts';

type Parcel=Point & {value:number;count:number};
export type Gifts={ground:Parcel[];bags:number[];counts:number[];next:number;wave:number};
export const giftDuration = 300;
export const depotRadius = 140;
export const depot=(team:number)=>({x:HALF+(team?1020:-1020),y:HALF});
const dist=(a:Point,b:Point)=>math.hypot(a.x-b.x,a.y-b.y);
const nodes=[[0,0],[-430,-345],[430,345],[-430,345],[430,-345],[0,525],[0,-525],[-360,0],[360,0]];
function spawn(g:Gifts,n:number) {
  const [x,y]=nodes[n%nodes.length],p={x:HALF+x,y:HALF+y};
  if (g.ground.length<25 && !g.ground.some(v=>dist(p,v)<70)) g.ground.push({...p,value:n%9===0?5:1,count:1});
}
export function initGifts(b:Battle) {
  b.timer=giftDuration;
  const g:Gifts={ground:[],bags:b.fighters.map(()=>0),counts:b.fighters.map(()=>0),next:4,wave:0};
  for(let i=0;i<nodes.length;i++) spawn(g,i);
  b.gifts=g;
  b.giftDrops=b.fighters.map(()=>0);
}
export function dropGifts(b:Battle,f:Fighter) {
  delete f.giftPlan;
  const g=b.gifts!;
  if(!g.bags[f.id])return;
  const dropped = b.giftDrops ??= b.fighters.map(()=>0);
  dropped[f.id] += g.counts[f.id];
  g.ground.push({x:f.x,y:f.y,value:g.bags[f.id],count:g.counts[f.id]});
  g.bags[f.id]=g.counts[f.id]=0;
}
export function giftBot(b:Battle,f:Fighter) {
  if (b.strategy > 0) return runGiftPlan(b, f);
  const g=b.gifts!;
  let goal:Point=CENTER;
  if(g.bags[f.id]) goal=depot(f.team);
  else {
    let best=Infinity;
    for(const p of g.ground) {
      const cost=dist(f,p)-Math.min(p.value,5)*45+Math.abs(p.y-HALF-((f.id>>1)-1.5)*255)*.42;
      if(cost<best) {goal=p;best=cost}
    }
  }
  const target=b.waypoint(f,goal),d=Math.max(1,dist(target,f));
  f.mx=(target.x-f.x)/d;f.my=(target.y-f.y)/d;
}
export function tickGifts(b:Battle,dt:number) {
  const g=b.gifts!,prev=b.timer;
  b.timer=Math.max(0,giftDuration-b.time);
  if(prev>30 && b.timer<=30)b.hint('零点狂欢 · 送达双倍得分');
  if(b.time>=g.next) {
    g.next+=b.timer<=30?2:4;
    for(let i=0;i<3;i++) spawn(g,g.wave++);
  }
  // 5 秒减去 300 个固定步后可能残留极小的浮点误差。
  for (const f of b.fighters) if (f.dead && (f.respawn -= dt) <= 1e-8) b.revive(f);
  for(let i=g.ground.length-1;i>=0;i--) {
    const p=g.ground[i];
    let near:Fighter|undefined,d=47;
    for(let j=0;j<b.fighters.length;j++) {
      const f=b.fighters[(j+g.wave)%b.fighters.length];
      if(f.dead || f.ghost)continue;
      const r=dist(f,p);
      if(r<d){near=f;d=r}
    }
    if(!near)continue;
    g.bags[near.id]+=p.value;g.counts[near.id]+=p.count;
    b.ring(near,'#ffdf68',52);
    g.ground.splice(i,1);
  }
  for(const f of b.fighters) {
    if(f.dead || !g.bags[f.id] || dist(f,depot(f.team))>depotRadius)continue;
    const points=g.bags[f.id]*(b.timer<=30?2:1);
    b.score[f.team]+=points;
    f.objectives+=points;
    f.delivered=(f.delivered??0)+g.counts[f.id];
    g.counts[f.id]=g.bags[f.id]=0;
    b.ring(f,'#fff1a1',155);
    if(f===b.me)b.hint('成功送达　+'+points+' 分');
  }
  if (b.timer || b.score[0]===b.score[1]) return;
  b.winner=b.score[0]>b.score[1]?0:1;
  b.reason=(b.winner?'红':'蓝')+'队胜利　'+b.score.join(' ∶ ');
  for(const f of b.fighters) f.rank=f.team===b.winner?1:2;
  b.rank=b.me.rank;
}
export function validGifts(g?:Gifts) {
  const good=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<1000000;
  return !!g && Array.isArray(g.ground) && g.ground.length<=33 && g.ground.every(p=>p && Number.isFinite(p.x)&&Number.isFinite(p.y)&&good(p.count)&&good(p.value)) &&
    [g.bags,g.counts].every(v=>Array.isArray(v)&&v.length===8&&v.every(good))&&Number.isFinite(g.next)&&good(g.wave);
}
