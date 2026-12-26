import {heroPicker} from './hero-picker';
import {challenges,collection,crystals,effects,emptyStats,frames,midnight,missions,pass,phase,plain,shop,signAwards,titles,unlocked,
  type FestivalPage,type Look,type Slot} from '../../shared/festival';
import {festiveCast,winterStyles} from './render/solstice';
import {spell} from './render/spells';
import {POWERS} from '../../shared/powers';
import {tier} from '../../shared/career';
import {players,fillCanvas,paintPortrait} from './portraits';
import {portraitRing,tint} from './render/regalia';
import './festival.css';

export function remaining(now:number) {
  const seconds=Math.max(0,Math.ceil((midnight-now)/1000));
  if (!seconds) return phase(now)?'新年快乐 · 2027':'金币商店 · 常驻';
  return Math.floor(seconds/86400)+' 天 '+[seconds/3600,seconds/60%60,seconds%60].map(n=>String(Math.floor(n)).padStart(2,'0')).join(':');
}
export function celebration(box:HTMLElement,name:string,power:number,page:FestivalPage,done:()=>void) {
  const stage=document.createElement('div');
  stage.className='trainShow';
  stage.innerHTML=`<canvas></canvas><div class="midClock"></div><strong>2027</strong><div class="castRow">${players.map(()=>'<canvas width="90" height="140"></canvas>').join('')}</div><p></p><button>跳过</button>`;
  box.append(stage);
  const c=stage.querySelector('canvas')!,ctx=c.getContext('2d')!;
  const stamp=document.createElement('canvas');stamp.width=340;stamp.height=102;
  const shape=stamp.getContext('2d')!;
  shape.font='bold 110px Georgia';shape.textAlign='center';shape.fillText('2027',170,89);
  const pixels=shape.getImageData(0,0,340,102).data;
  const sparks:{x:number;y:number}[]=[];
  for(let y=0;y<102;y+=4)for(let x=0;x<340;x+=4)if(pixels[(y*340+x)*4+3]>120)sparks.push({x:x-170,y:y-51});
  const start=performance.now(),reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
  stage.querySelectorAll<HTMLCanvasElement>('.castRow canvas').forEach((v,i)=>fillCanvas(v,players[i]));
  const text=stage.querySelector('p')!;
  text.textContent=`${name}　·　${players.find(v=>v.p===power)?.alias}　·　${tier(page.year.peak)}　·　${page.year.games} 场\n2026，感谢有你。2027，灵犀宇宙见。`;
  const leave=()=>{stage.remove();done()};
  stage.querySelector('button')!.onclick=leave;
  function show(now:number) {
    if(!stage.isConnected) return;
    const time=(now-start)/1000;
    if(!stage.closest('dialog[open]'))return leave();
    if (time>9) return leave();
    if(!reduce) {
      c.width=stage.clientWidth;c.height=stage.clientHeight;
      ctx.globalCompositeOperation='lighter';
      if(time<3.2) {
        const k=Math.min(1,time/1.8),scale=Math.min(c.width*.22,c.height*.24)/110;
        ctx.globalAlpha=Math.min(1,3.2-time);ctx.fillStyle='#fff4bd';
        for(const [i,s] of sparks.entries()) {
          const d=(1-k)**2*c.width*.7;
          ctx.fillRect(c.width*.5+s.x*scale+Math.cos(i*11)*d,c.height*.44+s.y*scale+Math.sin(i*5)*d,2,2);
        }
      }
      for(let i=0;i<12;i++) {
        const t=time-1.3-i*.49;
        if(t<0||t>1.8) continue;
        ctx.fillStyle=['#ffc873','#87deff','#ed84f8'][i%3];ctx.globalAlpha=1-t/1.8;
        for(let k=0;k<90;k++) {
          const r=Math.min(c.width,600)*.32*(1-Math.exp(-t*3))*(.5+k%5/8);
          ctx.fillRect(c.width*(.12+i*.47% .76)+Math.cos(k*7)*r,c.height*(.24+i*.29% .4)+Math.sin(k*7)*r+t*t*55,3,3);
        }
      }
    }
    requestAnimationFrame(show);
  }
  requestAnimationFrame(show);
}

function memory(canvas:HTMLCanvasElement,name:string,page:FestivalPage) {
  const ctx=canvas.getContext('2d')!, y=page.year;
  const card=players.find(v=>v.p===y.power);
  const g=ctx.createLinearGradient(0,0,960,540);
  g.addColorStop(0,'#08112b');g.addColorStop(.58,'#183570');g.addColorStop(1,'#6a3486');
  ctx.fillStyle=g;ctx.fillRect(0,0,960,540);
  ctx.fillStyle='#b5e7ff';
  for(let k=0;k<270;k++) ctx.fillRect(k*133%960,k*k*17%540,1+k%3,1+k%3);
  if(card && card.image.complete && card.image.naturalWidth) paintPortrait(ctx,card,585,0,370,540);
  ctx.strokeStyle='#e5c38b';ctx.strokeRect(15,15,930,510);
  const line=(s:string,y:number,size:number,color='#fff')=>{ctx.fillStyle=color;ctx.font='bold '+size+'px sans-serif';ctx.fillText(s,54,y,530)};
  line('灵犀宇宙    /    2026 年度回忆',80,28,'#ffdb87');line(name,155,50);
  line((page.look.title && titles[page.look.title]||'灵犀旅人')+'   ·   最高 '+tier(y.peak),205,24,'#a2e8ff');
  line(y.games+' 场   '+y.kills+' 击败   '+y.mvp+' MVP',288,32);
  line('本命角色　'+(card?.alias||'等待初战'),350,25);
  line(y.rival?`宿敌　${y.rival}　${y.wins} 胜 ${y.losses} 负`:'宿敌　静候下一次相遇',395,25);
  line('愿我们在下一年的战场上，依然是彼此的对手。',480,21,'#ffe7b4');
}

type Load=(action:'festival'|'equip'|'buy',args:{id?:number;look?:Look})=>Promise<FestivalPage>;
// The portrait is a preview. The saved look belongs to the account, independently of the hero.
export function bindAccountFrames(box: HTMLElement, power: number, load: Load, current = 0) {
  const hero = players.find(v => v.p === power) || players[0];
  let page: FestivalPage | undefined;
  box.classList.add('accountFrames');
  box.innerHTML = `<button type="button" aria-expanded="false"></button>
    <div class="availableFrames" hidden></div><small aria-live="polite"></small>`;
  const toggle = box.querySelector('button')!;
  const choices = box.querySelector<HTMLElement>('.availableFrames')!;
  const note = box.querySelector('small')!;
  function header() {
    toggle.innerHTML = `${portraitRing(current)}<span><b>${frames[current]}</b>所有出战角色共用</span>
      <strong>${choices.hidden ? '更换头像框' : '收起'}</strong>`;
    toggle.setAttribute('aria-expanded', String(!choices.hidden));
    fillCanvas(toggle.querySelector('canvas')!, hero, true);
  }
  async function sync(frame?: number) {
    if (toggle.disabled) return;
    toggle.disabled = true;
    choices.inert = true;
    note.textContent = frame === undefined ? '正在读取头像框…' : '正在保存…';
    try {
      const data = frame === undefined
        ? await load('festival', {})
        : await load('equip', { look: { ...page!.look, frame } });
      if (!box.isConnected) return;
      page = data;
      current = data.look.frame;
      if (frame === undefined) {
        choices.innerHTML = frames.map((name, i) => unlocked(data, 'frame', i)
          ? `<button type="button" data-frame="${i}">${portraitRing(i)}${name}</button>`
          : '').join('');
        choices.querySelectorAll('canvas').forEach(canvas => fillCanvas(canvas, hero, true));
        choices.hidden = false;
      }
      for (const item of choices.querySelectorAll('button'))
        item.setAttribute('aria-pressed', String(Number(item.dataset.frame) === current));
      header();
      note.textContent = frame === undefined
        ? '点选已拥有的头像框即可穿戴，在主页面商店可试戴更多款式。'
        : '已穿戴 · ' + frames[current];
    } catch (error) {
      note.textContent = error instanceof Error ? error.message : '同步失败，请重试。';
    } finally {
      toggle.disabled = false;
      choices.inert = false;
    }
  }
  toggle.onclick = () => {
    if (!page) return void sync();
    choices.hidden = !choices.hidden;
    note.textContent = '';
    header();
  };
  choices.onclick = event => {
    const target = (event.target as Element).closest('button');
    if (target && Number(target.dataset.frame) !== current) void sync(Number(target.dataset.frame));
  };
  header();
}

export async function station(box:HTMLElement,name:string,power:number,load:Load|null,play:()=>void,auto=false) {
  let page:FestivalPage={now:Date.now(),points:0,stats:emptyStats(),look:plain(),coins:0,diamonds:0,owned:[],
    year:{games:0,kills:0,mvp:0,wins:0,losses:0,peak:0}};
  let tab=0,preview=page.look,busy=false,selected=-1;
  box.innerHTML='<div class="ticket"></div><nav></nav><div class="cargo"></div><small role="status"></small>';
  const head=box.querySelector<HTMLElement>('.ticket')!,nav=box.querySelector('nav')!,body=box.querySelector<HTMLElement>('.cargo')!,msg=box.querySelector<HTMLElement>('[role=status]')!;
  const hero=players.find(v=>v.p===power)||players[0];
  const tabs=['零点之旅','节日任务','称号','金币商店','年度回忆','招式预览'];
  function identity() {
    head.innerHTML=`${portraitRing(preview.frame)}<div><small>LINGXI　/　2027</small><strong></strong><em>${preview.title && titles[preview.title]||'零点列车'}</em>
      <div class="purse"><b>◉ ${page.coins} 金币</b><b>◆ ${page.diamonds} 钻石</b></div></div>
      <div class="journey"><b>✧ ${crystals(page.stats)} / 500</b><progress value="${page.points}" max="500"></progress>
      <button data-play>进入钟城</button><button data-show>跨年动画</button></div>`;
    fillCanvas(head.querySelector('canvas')!,hero,true);
    const label=head.querySelector('strong')!;
    label.textContent=name;tint(label,preview);
    head.querySelector<HTMLButtonElement>('[data-play]')!.onclick=play;
    head.querySelector<HTMLButtonElement>('[data-show]')!.onclick=()=>celebration(box,name,power,page,()=>{});
  }
  function tile(slot:Slot,i:number,sub:string,idx=-1) {
    const own=unlocked(page,slot,i),active=page.look[slot]===i;
    return `<button class="prize" data-slot="${slot}" data-item="${i}" data-index="${idx}" aria-pressed="${active}">
      ${slot==='frame'?portraitRing(i):''}<b class="${slot==='ink'?'ename':'gilt'}" data-ink="${slot==='ink'?i:0}">${collection[slot][i]}</b>
      <small>${active?'已穿戴':own?'穿戴':sub}</small></button>`;
  }
  function render() {
    identity();
    nav.innerHTML=tabs.map((s,i)=>`<button aria-pressed="${tab===i}" data-tab="${i}">${s}</button>`).join('');
    let html='';
    if(tab===0) html=`<p>12.25 – 01.03　北京时间　·　星雪结晶自动解锁永久外观，点击试穿</p><div class="crate">${pass.map(([v,k,i])=>
      k==='effect'?`<div class="prize"><b class="gilt">✦ ${effects[i]}</b><small>${page.points>=v?'已生效':v+' 结晶'}</small></div>`:tile(k,i,v+' 结晶')).join('')}</div>`;
    if(tab===1) html=`<p>登录后完成联机计战绩对局，至少 45 秒并造成伤害或送回礼物。单机与休闲不计。圣诞任务可补做。</p>${missions(page.stats).map(([s,v,t,p])=>`<div class="errand"><b>${s}</b><span>${t?Math.min(v,t)+' / '+t:v+' 次'}</span><em>✧ +${p}${t?'':' / 次'}</em></div>`).join('')}`;
    if(tab===2) html='<div class="crate">'+challenges(page.stats).map(([s,v,t],i)=>tile('title',i+1,s+' '+Math.min(v,t)+'/'+t)).join('')+'</div>';
    if(tab===0 || tab===2) html='<p>签到纪念 · 解锁后永久保留</p><div class="crate">'+
      signAwards.filter(([,key])=>key===(tab===0?'frame':'title')).map(([days,key,id])=>tile(key,id,'连续签到 '+days+' 天')).join('')+'</div>'+html;
    if(tab===3) html=`<p>常驻兑换　·　有效对局 8 金币，胜利 +4，金牌 +3 或银牌 +1，送达最多 +5，首局 +5。每日对局最多 100 金币。</p><div class="crate">${shop.map(([k,i,c,d],idx)=>tile(k,i,[c?c+' 金币':'',d?d+' 钻石':''].filter(Boolean).join(' + '),idx)).join('')}</div>`;
    if(tab===4) html='<canvas class="postcard" width="960" height="540"></canvas><button data-save>保存年度回忆 PNG</button>';
    if(tab===5)html='<div class="festSkills"><aside class="heroPicker"></aside><h3></h3><div></div></div>';
    body.innerHTML=html+'<div class="defaults"><button data-clear="frame">默认头像框</button><button data-clear="ink">默认昵称</button><button data-clear="title">隐藏称号</button></div>';
    body.querySelectorAll<HTMLCanvasElement>('.medallion canvas').forEach(c=>fillCanvas(c,hero,true));
    if(tab===5)gallery(body,power);
    if(tab===4) {
      const canvas=body.querySelector<HTMLCanvasElement>('.postcard')!;
      const draw=()=>memory(canvas,name,page);
      draw();
      const card=players.find(v=>v.p===page.year.power);
      if(card&&!card.image.complete) card.image.addEventListener('load',draw,{once:true});
      body.querySelector<HTMLButtonElement>('[data-save]')!.onclick=()=>{
        const a=document.createElement('a');a.href=canvas.toDataURL();a.download='灵犀宇宙-2026.png';a.click();
      };
    }
  }
  async function request(action:'festival'|'equip'|'buy',args:{id?:number;look?:Look}={}) {
    if (!load) {msg.textContent='登录后保存奖励和装扮';return}
    busy=true;
    for(const button of box.querySelectorAll<HTMLButtonElement>('[data-tab],[data-slot],[data-clear]'))
      button.disabled=true;
    msg.textContent='同步中…';
    try {
      page=await load(action,args);
      if(!box.isConnected)return;
      selected=-1;
      preview=page.look;
      if(action==='buy' && args.id!==undefined) {
        const [slot,id]=shop[args.id];
        preview={...page.look,[slot]:id};
        msg.textContent='已兑换 · '+collection[slot][id]+'　';
        const wear=document.createElement('button');
        wear.dataset.equip='';
        wear.textContent='立即穿戴';
        msg.append(wear);
      } else msg.textContent=action==='equip'?'装扮已保存':'';
      render();
    } catch(e) {
      preview=page.look;
      identity();
      msg.textContent=e instanceof Error?e.message:'请稍后再试';
    } finally {
      busy=false;
      for(const button of box.querySelectorAll<HTMLButtonElement>('[data-tab],[data-slot],[data-clear]'))
        button.disabled=false;
    }
  }
  box.onclick=e=>{
    const btn=(e.target as Element).closest('button');
    if (!btn||busy) return;
    const {slot,item,index,clear,tab:t,confirm,equip}=btn.dataset;
    if(equip!==undefined) return void request('equip',{look:preview});
    if(t!==undefined){tab=+t;preview=page.look;selected=-1;msg.textContent='';render();return}
    if(confirm!==undefined && selected>=0) return void request('buy',{id:selected});
    if (!slot&&!clear) return;
    const k=(slot||clear) as Slot,i=Number(item||0);
    preview={...page.look,[k]:i};identity();selected=-1;
    if (!load) {msg.innerHTML='试穿中　<button data-action="accounts">登录领取</button>';return}
    if(page.look[k]===i){msg.textContent='已穿戴 · '+collection[k][i];return}
    if(unlocked(page,k,i))return void request('equip',{look:preview});
    msg.textContent='试穿 · '+collection[k][i]+'　';
    if(index && +index>=0) {
      selected=+index;
      const button=document.createElement('button');button.dataset.confirm='';button.textContent='确认兑换 · '+btn.querySelector('small')!.textContent;
      msg.append(button);
    } else msg.append(btn.querySelector('small')!.textContent||'');
  };
  render();await request('festival');
  if(auto&&box.isConnected)celebration(box,name,power,page,()=>{});
}

function gallery(body:HTMLElement,power:number) {
  const list=body.querySelector<HTMLElement>('.festSkills div')!;
  const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
  let frame=0;
  function pick(p:number) {
    cancelAnimationFrame(frame);
    const card=players.find(v=>v.p===p)!;
    body.querySelector('.festSkills h3')!.textContent=card.alias+' · '+winterStyles[p][0];
    list.replaceChildren();
    const screens=POWERS[p].skills.map(([name],slot)=>{
      const figure=document.createElement('figure');
      const c=document.createElement('canvas');c.width=c.height=340;
      const caption=document.createElement('figcaption');
      caption.textContent='QER'[slot]+'  ·  '+name;
      figure.append(c,caption);list.append(figure);
      return c.getContext('2d')!;
    });
    const start=performance.now();
    function loop(now:number) {
      if(!list.isConnected||!list.closest('dialog[open]'))return;
      const t=reduce ? .45 : ((now-start+540)%2050)/2050;
      screens.forEach((c,i)=>{
        c.save();c.clearRect(0,0,340,340);c.translate(170,170);
        spell(c,{x:0,y:0,msg:p*3+i,r:79,color:card.color,dx:0,d:[.46,.58,1.05][i]},t);
        festiveCast(c,p*3+i,t);
        if(card.image.naturalWidth) {
          c.beginPath();c.arc(0,0,24,0,Math.PI*2);c.clip();
          paintPortrait(c,card,-24,-24,48,48,true);
        }
        c.restore();
      });
      if(!reduce)frame=requestAnimationFrame(loop);
    }
    loop(start);
  }
  const picker=heroPicker(body.querySelector('.heroPicker')!,power,pick);
  picker.reveal();
  pick(power);
}
