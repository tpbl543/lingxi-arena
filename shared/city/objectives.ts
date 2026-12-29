import { closest, distance, type Battle, type Fighter, type Tower } from '../battle.ts';
import { cityCanCarry, face, gates, lanes, prisons, switchCityBridge, west } from './arena.ts';
import { goal, awards } from './rules.ts';

export const cityRules = { goal, seatRadius: 106, reach: 112, respawn: 6, warning: 5, duration: 480, hp: 100, protection: 10 };
export const orders = ['双路分推','集中上路','集中下路','留塔防守','绕后夺塔'];
// Tower ownership follows the captor. The original side is always id >> 1.
// All fields are deterministic match state, included in checkpoints and digests.
export type CityTower = Tower & {
  id:number; lane:number; carrier:number; last:number; stolen:boolean;
  down:number; lock:number; back:number; scoreTime:number;
};
export type City = {
  mode:number; next:number; switchAt:number; orders:number[];
  towers: CityTower[];
  objectives:{deployments:number;captures:number}[];
  players:{lane:number;focus:number;hold:number;pressed:boolean;pending:boolean;deployments:number;captures:number;recovers:number}[];
};
function schedule(b:Battle) {
  const c=b.city!;
  c.switchAt=b.time+25+Math.floor(b.rng.next()*11);
  c.next=(c.mode+1+Math.floor(b.rng.next()*2))%3;
}
function home(id:number):CityTower {
  const team=id>>1, lane=id%2;
  return {id,team,lane,x:face(team,west+515),y:lanes[lane],r:36,core:false,hp:cityRules.hp,max:cityRules.hp,
    reload:1,carrier:-1,last:-1,down:0,lock:0,back:0,stolen:false,scoreTime:0};
}
export function initCity(b:Battle) {
  const towers=[0,1,2,3].map(home);
  b.city={mode:0,next:1,switchAt:0,towers,orders:[0,0],
    objectives:[0,1].map(()=>({deployments:0,captures:0})),
    players:b.fighters.map(f=>({lane:+([1,4].includes(f.id>>1)),hold:0,focus:-1,pressed:false,pending:false,
      deployments:0,captures:0,recovers:0}))};
  b.towers=towers;
  b.minions=[];
  b.timer=cityRules.duration;
  schedule(b);
}
export const citySeats=(t:CityTower)=>t.stolen?[prisons[t.team]]:gates.filter(g=>g.team!==t.team);
export const cityPlaced=(t:CityTower)=>citySeats(t).some(p=>distance(t,p)<=cityRules.seatRadius);
export const scoreWait=(t:CityTower)=>t.stolen?5:8;
export const carryingCity=(b:Battle,f:Fighter)=>f.id<0?undefined:b.city!.towers.find(t=>t.carrier===f.id);
export function citySpeed(b:Battle,f:Fighter) {
  const t=carryingCity(b,f);
  if(!t)return 1;
  return (t.stolen?.6:.74)*(b.city!.towers.some(o=>o!==t&&!o.back&&distance(o,f)<85)?.58:1);
}
export function cityTarget(b: Battle, f: Fighter, search: 'available' | 'protected' = 'available') {
  if (f.dead || f.ghost || !cityCanCarry(b, f)) return;
  return closest(f, b.city!.towers.filter(t => {
    if (t.back || distance(f, t) > cityRules.reach || !b.clearLine(f, t)) return false;
    if (t.team === f.team) return search === 'available' && t.carrier < 0 && !t.down;
    if (search === 'protected') return t.lock > 0;
    return t.down > 0 || (t.stolen && !t.lock);
  }));
}
export const holdFor=(t:CityTower,f:Fighter)=>t.team===f.team?0:t.stolen?1.5:3;
function release(t:CityTower) {
  t.carrier=-1;
  t.reload=1;
}
export function dropCity(b:Battle,f:Fighter) {
  const t=carryingCity(b,f);
  if(t) release(t);
  const p=b.city!.players[f.id];
  if(p)Object.assign(p,{hold:0,focus:-1,pending:false,pressed:false});
}
export function disableCity(b:Battle,unit:Tower) {
  const t=b.city!.towers.find(o=>o===unit);
  if(!t)return;
  release(t);
  t.team=t.id>>1;
  t.stolen=false;
  // A disabling hit always opens a full capture window, including after repair or return.
  t.lock=0;
  t.down=10;
  t.scoreTime=0;
  t.last=-1;
}
export function cityCommand(b:Battle,f:Fighter,key:string) {
  const c=b.city!;
  if(key==='cityUse') c.players[f.id].pending=true;
  if(/^cityOrder[0-4]$/.test(key)) c.orders[f.team]=Number(key.slice(-1));
  if(key==='citySwitch'&&!b.online){switchCityBridge(b);schedule(b)}
}
export function cityUse(b:Battle,f:Fighter,held:boolean,dt:number) {
  const p=b.city!.players[f.id];
  const tap=p.pending||held&&!p.pressed;
  p.pending=false;
  p.pressed=held;
  const carried=carryingCity(b,f);
  if(carried && (f.ghost||tap&&!f.stun))release(carried);
  const t=!carried&&(tap||held)&&!f.stun?cityTarget(b,f):undefined;
  if(!t||p.focus!==t.id)p.hold=0;
  p.focus=t?.id??-1;
  if(!t)return;
  const need=holdFor(t,f);
  if(need) {
    if(!held)return;
    p.hold+=dt;
    if(p.hold+1e-8<need)return;
    if(t.stolen){p.recovers++;t.lock=cityRules.protection}
    t.hp=Math.max(55,t.hp);
  } else if(!tap)return;
  t.team=f.team;
  t.stolen=(t.id>>1)!==f.team;
  t.carrier=t.last=f.id;
  t.down=t.scoreTime=p.hold=0;
  f.route=null;
}
export function compareCity(b:Battle,a:Fighter,z:Fighter) {
  const p=b.city!.players;
  return z.objectives-a.objectives||p[z.id].recovers-p[a.id].recovers||z.total-a.total||a.id-z.id;
}
function bank(b:Battle,t:CityTower) {
  const c=b.city!,key=t.stolen?'captures':'deployments';
  b.score[t.team]+=awards[key];
  c.objectives[t.team][key]++;
  const f=b.fighters[t.last];
  if(f&&f.team===t.team){f.objectives+=awards[key];c.players[f.id][key]++}
  b.hint((t.team?'红队':'蓝队')+(t.stolen?'俘获':'部署')+' +'+awards[key]);
  release(t);
  t.back=t.stolen?15:10;
  t.scoreTime=0;
}
export function tickCity(b:Battle,dt:number) {
  const c=b.city!;
  b.timer=Math.max(0,cityRules.duration-b.time);
  if(b.time>=c.switchAt){switchCityBridge(b);schedule(b)}
  for(const f of b.fighters) {
    if(f.dead){if((f.respawn-=dt)<=1e-8)b.revive(f)}
    else if(face(f.team,f.x)<west+270)b.heal(f,dt*10);
  }
  for(const t of c.towers) {
    if(t.back){if((t.back-=dt)<=1e-8)Object.assign(t,home(t.id),{lock:cityRules.protection});continue}
    if (t.lock && (t.lock -= dt) <= 1e-8) t.lock = 0;
    if(t.down){if((t.down-=dt)<=1e-8){t.hp=t.max;t.lock=cityRules.protection;t.down=0}continue}
    t.reload=Math.max(0,t.reload-dt);
    if(cityPlaced(t)) {
      t.scoreTime+=dt;
      if(t.scoreTime+1e-8>=scoreWait(t))bank(b,t);
      continue;
    }
    t.scoreTime=0;
    if(t.carrier>=0||t.stolen||t.reload)continue;
    const enemy=closest(t,b.fighters.filter(f=>!f.dead&&!f.ghost&&f.team!==t.team&&b.clearLine(t,f)),254);
    if(enemy) {
      b.turretHit(enemy,t,14);
      for(const o of c.towers)if(t.team===o.team&&distance(t,o)<180)o.reload=.95;
    }
  }
  const [blue,red]=b.score;
  if(b.timer>1e-8&&Math.max(blue,red)<goal)return;
  b.winner=blue===red?-1:+(red>blue);
  b.reason='潮汐双港 · 蓝 '+blue+' ∶ '+red+' 红';
  for(const f of b.fighters) f.rank=f.team===b.winner?1:2;
  b.rank=b.me.rank;
}
export function validCity(c:City|undefined,count:number):c is City {
  const int=(n:number,hi:number,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=hi;
  const finite=(n:number)=>Number.isFinite(n)&&n>=0;
  return !!c&&int(c.mode,2)&&int(c.next,2)&&c.mode!==c.next&&finite(c.switchAt)&&
    Array.isArray(c.orders)&&c.orders.length===2&&c.orders.every(n=>int(n,4))&&
    Array.isArray(c.objectives)&&c.objectives.length===2&&c.objectives.every(o=>o&&int(o.deployments,4)&&int(o.captures,7))&&
    Array.isArray(c.players)&&c.players.length===count&&c.players.every(p=>p&&int(p.lane,1)&&int(p.focus,3,-1)&&finite(p.hold)&&p.hold<=3&&
      typeof p.pressed==='boolean'&&typeof p.pending==='boolean'&&int(p.deployments,4)&&int(p.captures,7)&&int(p.recovers,1000))&&
    Array.isArray(c.towers)&&c.towers.length===4&&c.towers.every((t,i)=>t&&t.id===i&&int(t.lane,1)&&int(t.team,1)&&
      t.stolen===(t.team!==(i>>1))&&int(t.carrier,count-1,-1)&&int(t.last,count-1,-1)&&t.max===cityRules.hp&&t.hp<=t.max&&(!t.down || !t.lock)&&
      [t.x,t.y,t.hp,t.reload,t.scoreTime,t.back,t.lock,t.down].every(finite));
}
