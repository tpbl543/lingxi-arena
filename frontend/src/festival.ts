import {frames,titles,unlocked,type FestivalPage,type Look} from '../../shared/festival';
import {tier} from '../../shared/career';
import {players,fillCanvas,paintPortrait} from './portraits';
import {portraitRing} from './render/regalia';
import './festival.css';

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

export function memory(canvas:HTMLCanvasElement,name:string,page:FestivalPage) {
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

export type LoadFestival = (action:'festival'|'equip'|'buy', args:{id?:number;look?:Look}) => Promise<FestivalPage>;
// The portrait is a preview. The saved look belongs to the account, independently of the hero.
export function bindAccountFrames(box: HTMLElement, power: number, load: LoadFestival, current = 0) {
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
