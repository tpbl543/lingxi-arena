import { titles, type Look } from '../../../shared/festival';
export const pigments = [
 ['#c7dcff','#a6c4ed'],['#72deff','#d5fbff'],['#ff526b','#ffbfa9'],['#42eba5','#c6ffca'],['#ffd76a','#fff9ce'],
 ['#5bfff1','#b280ff','#ff93da'],['#ff6860','#ffbf43','#fffcef'],['#a37b31','#ffdb70','#ffffff','#ffe9a2'],
 ['#ffa0c1','#fff2f8'],['#58a0ff','#72fffc','#edfaff'],['#ff6724','#ffd670','#ffffed'],
];
export function tint(el:HTMLElement,look?:Look) {
  el.dataset.ink=String(look?.ink||0);
  el.classList.toggle('ename',!!look?.ink);
  if (look?.title) el.title=titles[look.title];
}
let sequence=0;
const gems=[
  ['#93b3d9','#435d82','#fff'],['#c8f8ff','#4087ca','#fcffff'],['#ffbd51','#107068','#ff3855'],
  ['#ffce77','#644024','#fff4d8'],['#7afff4','#7451dd','#ff96fb'],['#ffda69','#552840','#fff3b1'],
  ['#ffda74','#775026','#49dcff'],['#ff8c45','#982531','#ffea84'],['#83fafa','#1940b5','#62aaff'],['#e2b9ff','#442268','#fe76e9'],
  ['#8bffeb','#166873','#ffd598'],
];
export function frameArt(i:number) {
  const id='gem'+(++sequence),[a,b,c]=gems[i]||gems[0];
  const dial=i===3||i===6;
  const wing=i===6||i===9;
  const repeat=(n:number,style:string,shape:(n:number)=>string)=>`<g class="${style}">${Array.from({length:n},(_,k)=>`<g transform="rotate(${k*360/n})">${shape(k)}</g>`).join('')}</g>`;
  const star=`<path d="M0 -7L1.6 -2 6 0 1.6 2 0 7 -1.6 2 -6 0 -1.6 -2Z" fill="${c}"/>`;
  const arms=wing?[-1,1].map(side=>`<g transform="scale(${side} 1)"><g class="plume">${[0,1,2,3].map(n=>`<g transform="rotate(${n*11} 40 4)"><path d="M36 18Q47 2 72 -27L68 -6Q62 7 36 18Z" fill="url(#${id})" stroke="${a}"/><path d="M42 13L72 -27 61 -4Z" fill="${c}"/></g>`).join('')}</g></g>`).join(''):'';
  const sprig=`<path d="M-9 -44L-2 -51 5 -42 0 -43 6 -37Z" fill="#1d9762" stroke="#95ffc8" stroke-width=".6"/><circle cy="-46" r="2.6" fill="#ff485b"/>`;
  const snow=repeat(6,'',()=>'<path d="M0 0V-8M-3 -6L0 -3 3 -6" stroke="#fff" stroke-width="1.2"/>');
  const motif=i===1?repeat(6,'turn',()=>`<g transform="translate(0 -44)">${snow}</g>`):
    i===2?repeat(18,'',()=>sprig)+`<path fill="${c}" stroke="#ffc278" d="M0 43L-16 34 -14 47 -24 58 -8 54 0 45 8 54 24 58 14 47 16 34Z"/>`:
    dial?repeat(36,'turn',()=>`<path d="M-2 -46v-4h4v4" fill="${a}"/>`)+repeat(12,'',n=>`<text fill="#fff8dc" font-family="Georgia" font-weight="bold" font-size="7.6" text-anchor="middle" y="-40">${['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'][n]}</text>`)+
    `<path class="hand" d="M-2 -37L0 -49 2 -37Z" fill="${c}"/>`:
    i===4||i===8?repeat(3,'turn',()=>`<path d="M-44 6Q-47 -70 38 -27Q-34 -52 -44 6" fill="${c}"/><g transform="translate(0 -45)">${star}</g>`):
    i===5?repeat(5,'',()=>`<g transform="translate(0 -45)" class="sparkle">${repeat(10,'',()=>`<path stroke="${a}" stroke-width="1.2" d="M0 -3V-11"/>`)}${star}</g>`):
    i===10?repeat(30,'',n=>`<circle cy="-43" r="${n%5===0?2.6:1.4}" fill="${n%5===0?c:a}"/>`)+
      `<g transform="translate(0 45)"><rect x="-16" y="-9" width="32" height="19" rx="3" fill="${b}" stroke="${a}"/><path d="M-15 -8L0 3 15 -8" fill="none" stroke="${c}" stroke-width="2"/></g>`:
    repeat(12,'',()=>`<path d="M-8 -42L0 -53 7 -42 0 -46Z" fill="url(#${id})"/>`);
  if(!i)return '';
  return `<svg viewBox="-76 -65 152 130" class="regalia" aria-hidden="true"><defs>
   <linearGradient id="${id}" x2=".35" y2="1"><stop stop-color="white"/><stop offset=".24" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset=".75" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
   ${arms}<circle r="42" fill="none" stroke="url(#${id})" stroke-width="11"/><circle r="43" fill="none" stroke="#06132c" stroke-width="7"/>
   <circle r="36" fill="none" stroke="${a}" stroke-width="1.6"/>${motif}
   <circle r="46" class="turn" fill="none" stroke="${c}" stroke-width="1.7" stroke-dasharray="1 5 2 5 24 59"/>
   ${repeat(4,'sparkle',()=>`<g transform="translate(0 -47)">${star}</g>`)}
   ${wing||i===7?`<g class="jewel"><path d="M-17 -57L-9 -52 0 -64 9 -52 17 -57 12 -45H-12Z" fill="url(#${id})" stroke="${a}"/><path d="M0 -61L6 -54 0 -47 -6 -54Z" fill="${c}" stroke="white"/></g>`:''}
   </svg>`;
}
export const portraitRing=(id:number)=>`<span class="medallion"><canvas width="192" height="192"></canvas>${frameArt(id)}</span>`;
