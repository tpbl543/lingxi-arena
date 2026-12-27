import { giftScore, pickedCoins } from '../../../shared/gift-score';
import type {Battle,Fighter} from '../../../shared/battle';
import {HALF as H,WORLD} from '../../../shared/maps';
import {phase} from '../../../shared/festival';
import {depot} from '../../../shared/gifts';
import {INK,basic,monoCaption,circle,glow,label,path,rect} from './brush';
import {raisedTreasure} from './props';

type C=CanvasRenderingContext2D;
type InView = (x: number, y: number, radius: number) => boolean;
const gold='#ffe399',ice='#92edff',blue='#59afff',red='#ff647d',ink='#0a152c';
function pine(c:C,x:number,y:number,r:number,lit=false) {
  c.save();c.translate(x,y);c.scale(r,r);
  circle(c,0,9,26,'#0e133f50');
  rect(c,-4,-1,8,12,'#553233');
  for(let n=0;n<3;n++) {
    const w=31-n*6,h=-n*20;
    path(c,[-w,h,0,h-42,w,h,0,h+6],'#14605b','#0f343e',2);
    path(c,[-w+6,h-9,0,h-45,w-6,h-9,4,h-15,-4,h-6],'#c9f4ff');
    if(lit)for(let j=-1;j<=1;j++)circle(c,j*w*.57,h-3+j*3,2.4,[red,gold,ice][j+1]);
  }
  if(lit)label(c,'★',0,-86,19,gold);
  c.restore();
}
function parcel(c:C,x:number,y:number,n:number) {
  const a=n>=5?gold:'#fe5979';
  rect(c,x-14,y-12,28,28,ink);rect(c,x-13,y-10,26,24,a);
  rect(c,x-16,y-14,32,6,n>=5?'#ffb130':'#c7335d');
  rect(c,x-3,y-14,6,28,n>=5?'#fffbe5':gold);
  for(const s of [-1,1])circle(c,x+s*5,y-18,5,null,gold,3);
}
function tracks(c:C,y:number) {
  for(let x=0;x<WORLD;x+=42)rect(c,x,y-38,16,76,'#41304a');
  for(const s of [-1,1])rect(c,0,y+s*23,WORLD,5,'#97a6d9');
}
function frozenRiver(c: C) {
  rect(c, 0, H-95, WORLD, 190, '#307394');
  for (const s of [-1,1]) rect(c, 0, H+s*92, WORLD, 4, '#aaf3ffab');
}
function clockFace(c: C) {
  for (const r of [167,154,131,107]) circle(c,H,H,r,'#11213ad9',r>150?'#bb894e':gold,r>150?5:1.5);
}
export function winterFloor(c:C, simple = false) {
  const year=phase(Date.now())===2;
  rect(c,0,0,WORLD,WORLD,year?'#201e46':'#172e46');
  if (simple) {
    // The ice affects movement. Keep it and the central landmark even without a cached surface.
    frozenRiver(c);
    clockFace(c);
    return;
  }
  for(let j=0;j<3;j++) {
    const hue=year?['#775fff','#ff83dc','#76acff'][j]:['#2ddab5','#79f89a','#6debff'][j];
    for(let x=0;x<WORLD;x+=9) {
      const y=H-585+j*62+Math.sin(x/241+2*j)*96;
      const g=c.createLinearGradient(x,y-152,x,y);
      g.addColorStop(0,hue+'00');g.addColorStop(.9,hue+'32');g.addColorStop(1,hue+'09');
      c.fillStyle=g;c.fillRect(x,y-152,10,152);
    }
  }
  for(let k=0;k<4400;k++) circle(c,k*263%WORLD,(k*937+k*k)%WORLD,k%3+.6,'#bce8ff32');
  for(const s of [-1,1]) {
    for(let n=0;n<11;n++) {
      pine(c,H-1250+n*244,H+s*(812+n%2*80),1.8,true);
      pine(c,H+s*(1340+n%2*80),H-707+n*142,1.5,true);
    }
    path(c,[H+s*1020,H,H+s*900,H-588,H,H-680,H-s*900,H-588,H-s*1020,H],null,'#a2deff22',92);
    path(c,[H+s*1020,H,H+s*870,H+500,H,H+652,H-s*870,H+500,H-s*1020,H],null,'#a2deff22',92);
  }
  tracks(c,H+718);
  frozenRiver(c);
  for(let n=0;n<44;n++) {
    const x=n*91,y=H+(-1)**n*90;
    path(c,[x,y,x+43,H+32,x+28,H+4,x+74,H-27],null,'#a7e5ff65',2);
    path(c,[x+28,H+4,x-30,H-8],null,'#c2eaff55',1);
  }
  for(const [x,y,name] of [[-480,-470,'圣诞广场'],[510,-470,'驯鹿森林'],[-505,485,'零点车站'],[464,484,'烟花天台'],[-673,57,'冰封河道'],[0,-185,'雪夜钟楼']] as const) {
    label(c,name,H+x,H+y,22,'#cbeaffaa','center',3);
  }
  pine(c,H-553,H-500,2.2,true);
  for(let k=0;k<4;k++)parcel(c,H-606+k*37,H-485-k%2*17,k%2?5:1);
  for(let k=0;k<5;k++)pine(c,H+340+k*78,H-525-k%2*50,1.3,true);
  for(let k=0;k<3;k++) {
    const x=H+385+k*75,y=H+541;
    rect(c,x,y,29,35,'#a03467');rect(c,x,y,29,5,gold);
    path(c,[x-4,y,x+14,y-27,x+33,y],'#ff647e');
  }
  clockFace(c);
  for(let n=0;n<60;n++) {
    c.save();c.translate(H,H);c.rotate(n*Math.PI/30);
    rect(c,-1,-151,2,n%5?7:16,gold);c.restore();
  }
  for(let n=1;n<=12;n++)label(c,n,H+Math.sin(n*Math.PI/6)*119,H-Math.cos(n*Math.PI/6)*119,16,gold);
  label(c,year?'2027':'✦',H,H+64,30,ice);
}
export function burst(c:C,x:number,y:number,t:number,color:string,r=88) {
  c.save();c.translate(x,y);c.globalAlpha*=Math.max(0,1-t);
  for(let n=0;n<24;n++){
    c.rotate(Math.PI/12);const v=r*(1-(1-t)**3)*(n%2?.7:1);
    path(c,[0,v*.78,0,v],null,n%3?color:'#fff',2.2);
    circle(c,0,v+4,2,color);
  }
  c.restore();
}
function train(c:C,t:number,year:boolean,inView:InView) {
  const x = H-1590+(t*176)%3500;
  if (!inView(x-246,H+718,330)) return;
  c.save();c.translate(x,H+718);
  for(let i=0;i<4;i++) {
    const x=-i*164;
    rect(c,x-78,-38,156,76,ink);rect(c,x-75,-35,150,69,year?'#7332ae':'#b63349');
    for(const s of [-1,1])for(let j=0;j<5;j++)rect(c,x-65+j*28,s*24-5,18,10,gold);
    rect(c,x-73,-15,146,30,year?'#473d93':'#1a6363');
    if(!i)label(c,year?'2027 · 迎新':'零点列车',x,0,17,gold);
  }
  circle(c,58,0,16,ink,gold,3);
  for(let k=0;k<6;k++) {
    const u=(k/6+t*.55)%1;
    circle(c,58-u*250,-u*65,15+u*35,'#defbff38');
  }
  c.restore();
}
function clockHands(c: C, b: Battle, t: number) {
  c.save();c.translate(H,H);
  for(const s of [-1,1]) {
    c.save();c.translate(s*44,0);c.rotate(s*t*(b.timer<30?1.5:.23));
    circle(c,0,0,37,null,'#e5c78692',5);
    for(let k=0;k<16;k++){c.rotate(Math.PI/8);rect(c,-4,38,8,6,'#d5975dbc')}
    c.restore();
  }
  c.rotate((b.timer>30?t/30:(t-270)/3)*Math.PI*2);
  path(c,[-4,0,0,-105,4,0,0,19],gold);circle(c,0,0,7,ice);
  c.restore();
}
const traces=new WeakMap<Battle,{last:number;feet:{x:number;y:number;t:number}[]}>();
export function town(c:C,b:Battle,visible:Fighter[],reduced:boolean,inView:InView) {
  if (basic(c))return;
  const t=reduced?0:b.time,year=phase(Date.now())===2;
  train(c,t,year,inView);
  if (inView(H,H,110)) clockHands(c,b,t);
  const flash=b.news.some(v=>b.time-v.time<.55);
  for(let j=0;j<17;j++) {
    const x=H-612+j*76,y=H-654+Math.sin(j*1.4)*12;
    if (!inView(x,y,80)) continue;
    if(j!==16)path(c,[x,y,x+76,H-654+Math.sin((j+1)*1.4)*12],null,'#0d1930',2);
    const color=[gold,year?'#c799ff':red,ice][j%3];
    glow(c,x,y,flash?72:30,color+'66');circle(c,x,y,flash?9:5,color);
  }
  if(reduced)return;
  if (year || b.timer<=10) for (let n=0;n<4;n++) {
    const x=H-560+350*n, y=H-367+(n%2)*672;
    if (inView(x,y,140)) burst(c,x,y,(t*.72+n*.25)%1,[red,gold,ice,'#de9cff'][n],132);
  }
  const trail=traces.get(b)??{last:0,feet:[]};
  if(t-trail.last>.14) {
    trail.last=t;
    trail.feet=trail.feet.filter(p=>t-p.t<1.45);
    for(const f of visible)if(f.id>=0 && Math.abs(f.vx)+Math.abs(f.vy)>35)trail.feet.push({x:f.x,y:f.y+14,t});
    traces.set(b,trail);
  }
  for(const p of trail.feet) {
    if (!inView(p.x,p.y,10)) continue;
    circle(c,p.x-4,p.y,3,'#c0e6ff52');circle(c,p.x+4,p.y-6,3,'#c0e6ff52');
  }
  for(let n=0;n<420;n++) {
    const x=H-1450+(n*673+t*12)%2900,y=H-850+(n*319+t*(23+n%31))%1700;
    const streak = year && n%30===0;
    if (!inView(x,y,streak ? 43 : 3)) continue;
    if(streak)path(c,[x,y,x+41,y-28],null,'#acb5ff80',2);
    else circle(c,x,y,.7+n%3*.75,'#efffff80');
  }
}
export function treasures(c:C,b:Battle,unit=1,inView?:InView,depth=false) {
  const mini=unit!==1,holiday=phase(Date.now()),raised=depth&&!mini&&!basic(c);
  for(const team of [0,1]){
    const {x,y}=depot(team),color=team?red:blue;
    if (inView && !inView(x,y,145)) continue;
    circle(c,x*unit,y*unit,140*unit,color+'39',color,mini?2:5);
    if(!mini) {
      circle(c,x,y,123,null,color,1);
      label(c,team===b.me.team?'己方 · 交付区':'敌方车站',x,y-112,21,color,'center',5);
    }
  }
  for(const p of b.gifts!.ground) {
    const {x,y,value}=p;
    if(mini){circle(c,x*unit,y*unit,value>=5?4:2.4,value>=5?gold:'#fff');continue}
    if (inView && !inView(x,y,raised?78:50)) continue;
    glow(c,x,y,46,value>=5?'#ffbe589e':'#ef86af8a');
    if(raised)raisedTreasure(c,x,y,value,!!holiday,b.time);
    else if(holiday&&!basic(c))parcel(c,x,y,value);
    else circle(c,x,y,16,value>=5?'#f9b82f':'#9ab6cf',gold,3);
    label(c,'+'+value,x,y-(raised?66:34),17,gold,'center',4);
  }
  const me=b.me;
  if(!mini && !me.dead && b.gifts!.bags[me.id]) {
    const dest=depot(me.team);
    c.save();c.translate(me.x,me.y);c.rotate(Math.atan2(dest.y-me.y,dest.x-me.x));
    path(c,[60,-9,78,0,60,9,64,0],gold,ink,1.6);c.restore();
  }
}
export function giftHud(c:C,b:Battle,x:number) {
  const n=Math.ceil(b.timer),m=b.me;
  rect(c,x-135,15,270,64,basic(c) ? INK : '#081730ce');
  const clock = n ? Math.floor(n/60)+':'+String(n%60).padStart(2,'0') : '加时';
  const score = giftScore(b, m), picked = pickedCoins(score), carried = score.carried;
  const line = m.dead ? '复活 '+Math.ceil(m.respawn)+' 秒　拾取 '+picked+' 枚　送回 '+score.delivered+' 枚' :
    (n<=30?'双倍　':'')+'拾取 '+picked+'　携带 '+carried+' 枚 / '+b.gifts!.bags[m.id]+' 分　送达 '+m.objectives+' 分';
  if (basic(c)) {
    monoCaption(c,line,x,64,13,260);
    monoCaption(c,'蓝 '+b.score[0]+'　' + clock + '　红 '+b.score[1],x,35,18,260);
  } else {
    label(c,b.score[0],x-94,35,25,blue);
    label(c,b.score[1],x+94,35,25,red);
    label(c,clock,x,35,22,n<=30?gold:'#fff');
    label(c,line,x,64,13,gold);
  }
  if(n>0&&n<=10){burst(c,x,159,1-b.timer%1,gold,55);label(c,n,x,159,34,gold,'center',5)}
}
