<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import {artUrl,players} from './portraits';
import {POWERS} from '../../shared/powers';
import {skinIndex,skinFor,grades,traitText} from '../../shared/skins';
import {dailyGold,signMilestones,streakBonus,type CollectionCommand} from '../../shared/collection';
import {book,selectedPower,revision,equipped,refreshCollection,openDaily,openLook,showDaily,owns,pending,errorNotice,selectFreeTrait} from './loadout';
import {stories} from './skin-stories';
import {use3D,enable3D} from './render/actors/stage';
import {previewHeading} from './render/actors/pose';
import {previewSkin} from './render/skins';
import {navigation} from './lobby';
import './wardrobe.css';

const closet=ref<HTMLDialogElement>(),daily=ref<HTMLDialogElement>(),stage=ref<HTMLCanvasElement>();
const power=ref(0),skin=ref(0),slot=ref(0),pose=ref(0),inRoom=ref(false),notice=ref('');
const order=ref('all'),filter=ref(-1);
const selected=computed(()=>{void revision.value;return equipped(selectedPower.value)});
const hero=computed(()=>players.find(c=>c.p===power.value)!);
const story=computed(()=>stories[skinIndex(power.value)]);
const item=computed(()=>skinFor(power.value,skin.value)!);
const skill=computed(()=>skinFor(power.value,slot.value+1)!.trait);
const choices=computed(()=>['旋转','待机','移动',...POWERS[power.value].skills.map(x=>x[0])]);
const usable=computed(()=>{void revision.value;return owns(power.value,skin.value)});
const complete=computed(()=>[1,2,3].every(t=>book.value?.owned.some(r=>r.power===power.value&&r.skin===t)));
const trial=computed(()=>book.value?.trials.find(t=>t.power===power.value&&t.skin===skin.value));
const ticket=computed(()=>book.value?.tickets.find(t=>t.skin===skin.value&&(t.power===null||t.power===power.value)));
const rows=computed(()=>{
  void revision.value;
  const list=players.flatMap(h=>grades.map((label,k)=>({power:h.p,t:k,label,alias:h.alias,...skinFor(h.p,k)!})))
    .filter(r=>(filter.value<0||r.t===filter.value)&&(order.value!=='owned'||owns(r.power,r.t))&&(order.value!=='missing'||!owns(r.power,r.t)));
  if(order.value==='low'||order.value==='high')list.sort((a,b)=>(a.diamonds-b.diamonds)*(order.value==='low'?1:-1));
  return list;
});
const preview3D=ref(true),inBattle=ref(use3D()),rendered=ref(false);
let elevation=0,lastX=0,lastY=0;
let frame=0,began=0,manual:number|undefined;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
function draw(now:number){
  if(!closet.value?.open)return;
  const c=stage.value?.getContext('2d');
  if(c&&!document.hidden)rendered.value=previewSkin(c,power.value,skin.value,pose.value,reduce.matches?0:(now-began)/1000,manual,elevation,preview3D.value);
  frame=requestAnimationFrame(draw);
}
function turn(e:PointerEvent){
  if(e.type==='pointerdown' && e.button!==0)return;
  const el=stage.value!;
  if(e.type==='pointerdown'){
    el.setPointerCapture(e.pointerId);
    const elapsed=reduce.matches?0:(performance.now()-began)/1000;
    manual??=previewHeading(pose.value,elapsed);
    lastX=e.clientX;lastY=e.clientY;
    return;
  }
  if(!el.hasPointerCapture(e.pointerId)||manual===undefined)return;
  const rect=el.getBoundingClientRect();
  manual-=(e.clientX-lastX)*Math.PI*2/rect.width;
  elevation=Math.max(-.26,Math.min(.36,elevation+(e.clientY-lastY)*2/rect.height));
  lastX=e.clientX;lastY=e.clientY;
}
function compareSkin(){
  if(pose.value===0&&manual===undefined)manual=previewHeading(0,reduce.matches?0:(performance.now()-began)/1000);
  preview3D.value=!preview3D.value;
}
function reset(){elevation=0;manual=undefined;began=performance.now()}
function choose(p:number,t:number){
  power.value=p;skin.value=t;notice.value='';reset();
  slot.value=t>=1&&t<=3?t-1:equipped(p).trait??0;
}
function next(delta:number){
  const i=players.indexOf(hero.value);
  choose(players[(i+delta+players.length)%players.length].p,skin.value);
}
openLook.value=(p,t=equipped(p).skin,room=false)=>{
  if(!skinFor(p,t))return;
  inRoom.value=room;pose.value=0;order.value='all';filter.value=-1;
  choose(p,t);closet.value!.showModal();cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);
  void refreshCollection();
};
function close(){cancelAnimationFrame(frame);notice.value=''}
function login(){closet.value?.close();daily.value?.close();document.getElementById('accountBtn')?.click()}
async function send(cmd:CollectionCommand){
  if(pending.value)return;
  notice.value='';
  if(cmd.op==='equip'&&!book.value){
    if(cmd.skin!==0)return;
    selectFreeTrait(cmd.power,cmd.trait);revision.value++;window.dispatchEvent(new Event('loadout-change'));
  }else if(!await refreshCollection(cmd))return;
  if(cmd.op==='equip'){
    if(!inRoom.value)window.dispatchEvent(new CustomEvent('wear-power',{detail:cmd.power}));
    closet.value?.close();
  }else if(cmd.op==='buy'||cmd.op==='trial'||cmd.op==='fragments'){
    choose(cmd.power,cmd.op==='fragments'?2:cmd.skin);
    notice.value=cmd.op==='buy'?'已购买，点击穿戴即可出战':'已开始计时，点击穿戴即可出战';
  }else notice.value=cmd.op==='sign'?'今日奖励已入账':'已补签昨天，连续天数已更新';
}
function purchase(currency:'coins'|'diamonds'){
 const cost=item.value[currency],balance=book.value![currency];
 if(!cost||balance<cost)return;
 if(confirm('确定购买「'+hero.value.alias+' · '+item.value.name+'」？'+(currency==='coins'?'金币':'钻石')+'余额 '+balance+' → '+(balance-cost)))
   void send({op:'buy',power:power.value,skin:skin.value,currency});
}
function startTrial(){
 const card=ticket.value;
 if(!card||!confirm('使用体验卡后立即开始计时，持续 '+card.days+' 天。确认使用？'))return;
 void send({op:'trial',power:power.value,skin:skin.value,ticket:card.ticket});
}
function spend(){
 if(confirm('使用 5 个灵犀碎片立即开始 3 天体验？'))void send({request:crypto.randomUUID(),op:'fragments',power:power.value});
}
openDaily.value=()=>{notice.value='';showDaily.value=false;daily.value!.showModal();void refreshCollection()};
watch(book,(page,old)=>{if(!page&&old){closet.value?.close();daily.value?.close()}});
const nextDay=computed(()=>dailyGold[(book.value?.streak??0)%7]);
</script>
<template>
 <section v-if="navigation.step==='home'" id="skinWall">
  <img :src="artUrl(selectedPower,selected.skin)" alt="">
  <button id="openLooks" @click="openLook?.(selectedPower)">
   <small>{{grades[selected.skin]}}　/　{{players.find(h=>h.p===selectedPower)?.alias}}</small>
   <b>{{selected.skin?skinFor(selectedPower,selected.skin)?.name:'角色衣橱'}}</b>
   <span>皮肤图鉴　↗</span>
  </button>
  <aside v-if="showDaily&&book" id="signReminder"><button @click="openDaily?.()">签到领 {{nextDay}} 金币{{book.streak%7===6?' + 1 钻石':''}}</button><button aria-label="关闭签到提醒" @click="showDaily=false">×</button></aside>
 </section>
 <Teleport defer to="#pickSkin">
  <div class="pickLabel">出战皮肤　·　{{skinFor(selectedPower,selected.skin)?.name}} <small>{{selected.trait!=null?traitText[skinFor(selectedPower,selected.trait+1)!.trait]:'点击选择属性'}}</small></div>
  <div class="skinChoices"><button v-for="(label,i) in grades" :key="i" :aria-pressed="selected.skin===i" @click="openLook?.(selectedPower,i)">
   <img :src="artUrl(selectedPower,i)" alt=""><span>{{label}}</span>
  </button></div>
 </Teleport>
 <Teleport to="body">
 <dialog ref="closet" class="costumeDialog" id="closet" aria-label="角色皮肤图鉴" @close="close">
  <div class="wardBar"><strong>角色衣橱</strong>
    <template v-if="!inRoom">
    <button aria-label="上一位" @click="next(-1)">‹</button>
    <select aria-label="图鉴角色" :value="power" @change="choose(+($event.target as HTMLSelectElement).value,skin)">
      <option v-for="h in players" :key="h.p" :value="h.p">{{h.alias}}</option>
    </select><button aria-label="下一位" @click="next(1)">›</button>
    </template>
    <span v-if="book">{{book.coins}} 金币　{{book.diamonds}} 钻石　{{book.fragments}} 碎片</span>
    <button @click="closet?.close()">返回</button>
  </div>
  <div class="wardBody">
    <img :src="artUrl(power,skin)" :alt="hero.alias+' · '+item.name" class="wardPrint" :data-inspect="power" draggable="false" :class="{rare:skin>=3}">
    <div class="wardModel"><canvas ref="stage" :data-inspect="power" width="560" height="510" aria-label="左右旋转角色，上下调整视角" title="左右旋转，上下调整视角" @pointerdown="turn" @pointermove="turn"></canvas>
     <div id="poseSelect"><button v-for="(label,i) in choices" :key="i" :aria-pressed="pose===i" @click="pose=i;reset()">{{label}}</button></div>
     <div class="modelOptions">
      <button :aria-pressed="preview3D" @click="compareSkin">{{preview3D?'对照原图':'查看 3D'}}</button>
      <label><input type="checkbox" :checked="inBattle" @change="enable3D(inBattle=!inBattle)"> 对局使用 3D</label>
     </div>
     <small>{{preview3D&&rendered?'左右旋转 · 上下调整视角':'原图 · 八向显示'}}</small>
    </div>
    <article><small>{{hero.alias}}　/　{{grades[skin]}} {{complete?'　✦ 签名卡':''}}</small>
     <h2>{{item.name}}</h2><p>{{story[0]}}</p><p>{{pose>=3?story[2][skin]:story[1][skin]}}</p>
     <p v-if="skin===4">100 级 · 60,000 熟练度独享，旧版资格保留。{{story[3]}}</p>
     <b>对局金币 +{{item.bonus}}%　·　{{skill}}</b>
     <select v-if="skin===0||skin===4" v-model.number="slot" aria-label="选择出战属性">
       <option v-for="n in 3" :key="n" :value="n-1">{{skinFor(power,n)!.trait}} · {{traitText[skinFor(power,n)!.trait]}}</option>
     </select><p v-else>{{traitText[skill]}}</p>
     <p v-if="trial">体验至 {{new Date(trial.expires).toLocaleString()}}</p>
     <button v-if="usable" class="wearNow" :disabled="pending" @click="send({op:'equip',power,skin,trait:slot})">{{inRoom?'本角色穿戴':'穿戴并选择角色'}}</button>
     <template v-else>
      <template v-for="currency in (['coins','diamonds'] as const)" :key="currency">
        <button v-if="item[currency]" :disabled="!book||pending||book[currency]<item[currency]" @click="purchase(currency)">
          {{item[currency]}} {{currency==='coins'?'金币':'钻石'}}{{book&&book[currency]<item[currency]?' · 差 '+(item[currency]-book[currency]):' 兑换'}}
        </button>
      </template>
      <button v-if="ticket" :disabled="pending" @click="startTrial">使用 {{ticket.days}} 天体验卡</button>
      <button v-if="skin===2&&book" :disabled="pending||book.fragments<5" @click="spend">5 碎片体验 3 天</button>
      <button v-if="!book&&!pending&&!inRoom" @click="login">登录查看收藏</button>
     </template>
     <p role="status">{{errorNotice||notice}}</p>
    </article>
  </div>
  <div class="skinChoices" id="tierSelect">
    <button v-for="(label,i) in grades" :key="i" :aria-pressed="i===skin" @click="choose(power,i)">
      <img :src="artUrl(power,i)" alt=""><span>{{label}} · {{skinFor(power,i)?.name}}</span>
    </button>
  </div>
  <details v-if="!inRoom"><summary>全部款式　·　按品质、价格和拥有状态筛选</summary>
    <select aria-label="筛选品质" v-model.number="filter"><option :value="-1">全部品质</option><option v-for="(label,i) in grades" :key="i" :value="i">{{label}}</option></select>
    <select aria-label="筛选或排序" v-model="order"><option value="all">全部</option><option value="owned">可穿戴</option><option value="missing">未拥有</option><option value="low">钻石从低到高</option><option value="high">钻石从高到低</option></select>
    <button v-for="r in rows" :data-inspect="r.power" :key="r.power*5+r.t" @click="choose(r.power,r.t);closet?.scrollTo(0,0)">{{r.alias}} · {{r.name}} {{r.diamonds?r.diamonds+' 钻':''}}</button>
  </details>
 </dialog>
 <dialog ref="daily" id="dailyDiary" class="costumeDialog" aria-label="每日签到">
  <div class="wardBar"><strong>每日签到</strong><button @click="daily?.close()">返回</button></div>
  <template v-if="book">
   <h2>连续 {{book.streak}} 天　·　对局金币 +{{book.signed?streakBonus(book.streak):0}}%</h2>
   <div class="week"><b v-for="(n,i) in dailyGold" :key="n" :class="{lit:i<((book.streak-1)%7)+1}">第 {{i+1}} 天<br>{{n}} 金{{i===6?' +1 钻':''}}</b></div>
   <p>今日对局金币 {{book.dailyCoins}} / 100　·　余额 {{book.coins}} 金币　{{book.diamonds}} 钻石　{{book.fragments}} 碎片</p>
   <button v-if="book.canMakeup" :disabled="pending" @click="send({op:'makeup'})">补签昨天 · 本月一次</button>
   <button class="wearNow" :disabled="book.signed||pending" @click="send({op:'sign'})">{{book.signed?'今日已签，明日':'签到领取'}} {{nextDay}} 金币{{book.streak%7===6?' +1 钻石':''}}</button>
   <p>北京时间零点刷新。每七天重新开始一轮，连续天数保留。每个里程碑只能领取一次。</p>
   <div v-if="book.milestones.includes(100)" class="souvenir"><img :src="artUrl(0,4)" alt="百日同行纪念头像">百日同行 <b v-if="book.milestones.includes(730)">✦ 两年同行 ✦</b></div>
   <p v-for="[day,reward] in signMilestones" :key="day">{{book.milestones.includes(day)?'✓':'◇'}} {{day}} 天　{{reward}}</p>
  </template>
  <button v-else-if="!pending" @click="login">登录后签到</button>
  <p role="status">{{errorNotice||notice}}</p>
 </dialog>
 </Teleport>
</template>
