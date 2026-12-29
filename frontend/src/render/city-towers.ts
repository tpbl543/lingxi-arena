import { cityRules, scoreWait, type City } from '../../../shared/city/objectives';
import { basic, circle, label, rect, TEAM_COLORS, WHITE, INK } from './brush';
import { raisedTower, flatTower } from './props';
import { upright } from './projection';

type Brush = CanvasRenderingContext2D;
type Visible = (x:number,y:number,r:number)=>boolean;
export function cityTowerBases(c:Brush,city:City,time:number,team:number,depth:boolean,visible:Visible) {
  for(const t of city.towers) {
    if(t.back || !visible(t.x,t.y,165))continue;
    const color=TEAM_COLORS[t.team];
    circle(c,t.x,t.y,t.r+5,null,color,4);
    if(t.carrier>=0)continue;
    if(basic(c))rect(c,t.x-19,t.y-19,38,38,t.team===team?WHITE:INK);
    else if(depth)raisedTower(c,t,t.down?'#8792a3':color,time);
    else flatTower(c,t.x,t.y,color);
  }
}
export function cityTowerTags(c:Brush,city:City,team:number,depth:boolean,visible:Visible) {
  for(const t of city.towers) {
    if(t.back||!visible(t.x,t.y,165))continue;
    const color=TEAM_COLORS[t.team];
    const name=(t.stolen?'被夺':t.team===team?'我方':'敌方')+'塔';
    const state=t.down?(t.team===team?'停机 ':'可夺 ')+Math.ceil(t.down)+'秒':t.scoreTime?(t.stolen?'俘获 ':'部署 ')+Math.ceil(scoreWait(t)-t.scoreTime):'';
    c.save();
    c.translate(t.x,t.y);
    if(depth)upright(c);
    const y=t.carrier>=0?-174:-79;
    rect(c,-38,y,76,7,INK);
    if(t.hp)rect(c,-37,y+1,74*t.hp/t.max,5,color);
    label(c,name+' '+state,0,y-12,14,color,'center',4);
    if (t.lock) {
      const shield = '#ffdc83';
      label(c, '防夺保护 '+Math.ceil(t.lock)+'秒', 0, y-36, 14, shield, 'center', 4);
      rect(c, -38, y-27, 76, 5, INK);
      rect(c, -37, y-26, 74*t.lock/cityRules.protection, 3, shield);
    }
    if(t.scoreTime)rect(c,-38,y+9,76*t.scoreTime/scoreWait(t),4,'#ffda75');
    c.restore();
  }
}
export function towerRadar(c:Brush,city:City,team:number,unit:number) {
  for(const t of city.towers)if(!t.back)
    circle(c,t.x*unit,t.y*unit,4,t.down?INK:TEAM_COLORS[t.team],team===t.team?WHITE:'#ffb690',1.5);
}
