import type { AnimationClip } from 'three';
import { moves, clipName, type Skin } from './catalog';
import { createStage } from './stage';

const byId = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T;
const canvas = document.querySelector('canvas')!;
const status = byId<HTMLOutputElement>('status');
const hero = byId<HTMLSelectElement>('hero'), skin = byId<HTMLSelectElement>('skin');
const progress = byId<HTMLInputElement>('progress'), speed = byId<HTMLSelectElement>('speed');
const play = byId('play'), clock = byId<HTMLOutputElement>('clock');
const notice = byId<HTMLDivElement>('notice');
const compare = byId('compare');
let original = byId<HTMLImageElement>('reference');
let comparing = false;
function showComparison() {
  original.hidden = !comparing || compare.hidden;
  compare.setAttribute('aria-pressed', String(!original.hidden));
}
compare.onclick = () => { comparing = !comparing; showComparison(); };
function showReference(item: Skin) {
  // A reused image can keep the previous portrait until the new one decodes.
  // Its URL must also remain valid when the thumbnail list changes.
  const next = new Image();
  next.id = original.id;
  next.alt = original.alt;
  next.onerror = () => {
    if (original !== next) return;
    compare.hidden = true;
    showComparison();
  };
  const photo = files.get(item.key + '.jpg');
  if (photo) next.src = URL.createObjectURL(photo);
  else if (!offline && item.id >= 0) next.src = '/looks/' + item.key + '.jpg';
  if (original.src.startsWith('blob:')) URL.revokeObjectURL(original.src);
  original.replaceWith(next);
  original = next;
  compare.hidden = !original.src;
  showComparison();
}
function message(value: string) {
  notice.textContent = value;
  notice.hidden = !value;
}
if (!canvas.getContext('webgl2', { alpha: true, antialias: true })) {
  message('当前浏览器无法显示 3D 模型，请开启硬件加速或更换浏览器。');
  throw Error('WebGL 2 unavailable');
}
const stage = createStage(canvas, value => { byId('reset').textContent = Math.round(value * 100) + '%'; });
function frame(degrees: number, face = false) {
  stage.controls.autoRotate = false;
  byId('rotate').setAttribute('aria-pressed', 'false');
  stage.frame(degrees, face);
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-angle]')) {
  btn.onclick = () => frame(Number(btn.dataset.angle));
}
canvas.ondblclick = byId('reset').onclick = () => frame(0);
byId('focus').onclick = () => frame(0, true);
byId('in').onclick = () => stage.magnify(1.25);
byId('out').onclick = () => stage.magnify(.8);
byId('rotate').onclick = () => {
  stage.controls.autoRotate = !stage.controls.autoRotate;
  byId('rotate').setAttribute('aria-pressed', String(stage.controls.autoRotate));
};

let duration = 0, time = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = new URLSearchParams(location.search);
const initialClip = query.get('clip');
let selected = initialClip && Object.hasOwn(moves, initialClip) ? initialClip : 'idle';
function setPlaying(value: boolean) {
  playing = value;
  play.setAttribute('aria-label', value ? '暂停' : '播放');
  play.querySelector('path')!.setAttribute('d', value ? 'M3 2h3.5v12H3zm6.5 0H13v12H9.5z' : 'M3 1v14L15 8Z');
}
function seek(value: number) {
  time = value;
  progress.valueAsNumber = value;
  clock.value = `${value.toFixed(2)} / ${duration.toFixed(2)} s`;
}
function bindClips(clips: AnimationClip[]) {
  const box = byId<HTMLDivElement>('clips');
  box.replaceChildren();
  const actions = new Map(clips.map(clip => [clipName(clip.name), clip]));
  duration = 0;
  seek(0);
  play.disabled = progress.disabled = speed.disabled = !actions.size;
  setPlaying(playing);
  const entries = new Map<string, string>(Object.entries(moves));
  for (const id of actions.keys()) if (!entries.has(id)) entries.set(id, id);
  for (const [id, name] of entries) {
    const clip = actions.get(id);
    const button = document.createElement('button');
    button.textContent = name;
    button.disabled = !clip;
    button.dataset.clip = id;
    button.onclick = () => {
      if (!clip) return;
      selected = id;
      for (const item of box.children) item.setAttribute('aria-pressed', String(item === button));
      duration = clip.duration;
      progress.max = String(duration);
      seek(0);
      stage.select(clip);
    };
    box.append(button);
    if (clip && id === selected) button.click();
  }
  if (!duration) box.querySelector<HTMLButtonElement>('button:enabled')?.click();
}
play.onclick = () => setPlaying(!playing);
progress.oninput = () => { setPlaying(false); seek(progress.valueAsNumber); };
document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || event.target !== document.body || event.repeat || play.disabled) return;
  event.preventDefault();
  play.click();
});
let previous = 0;
function loop(now: number) {
  const dt = Math.min((now - previous) / 1000, .15);
  previous = now;
  if (playing && duration) seek((time + dt * Number(speed.value)) % duration);
  stage.render(dt, time);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

const catalogue: Skin[] = import.meta.env.ARENA_CATALOG;
const offline = location.protocol === 'file:';
const files = new Map<string, File>();
const previews: string[] = [];
type Selection = { item: Skin; file?: File };
let current: Selection | undefined;
let pending: (Selection & { controller: AbortController }) | undefined;
let list = offline ? [] : catalogue;
let group: Skin[] = [];

function displaySkin(item: Skin, clips: AnimationClip[]) {
  byId('title').textContent = item.alias + ' · ' + item.skin;
  status.value = item.grade + '　·　' + (clips.length ? clips.length + ' 段动作' : '静态模型');
  showReference(item);
  bindClips(clips);
  stage.render(0, time);
}

async function show(item: Skin) {
  const file = files.get(item.key + '.glb');
  // A newly imported file may replace a skin under the same catalogue key.
  const same = (entry: Selection) => entry.item.key === item.key && entry.file === file;
  if (pending && same(pending)) return;
  pending?.controller.abort();
  if (current && same(current)) {
    pending = undefined;
    message('');
    return;
  }
  const controller = new AbortController();
  pending = { item, file, controller };
  const { signal } = controller;
  if (!current) bindClips([]);
  message('正在载入「' + item.alias + ' · ' + item.skin + '」…');
  try {
    let data: ArrayBuffer;
    if (file) data = await file.arrayBuffer();
    else {
      if (offline) throw Error('未导入');
      const response = await fetch('/models/' + item.key + '.glb', { signal });
      if (!response.ok) throw Error('无法加载');
      data = await response.arrayBuffer();
    }
    if (signal.aborted) return;
    const clips = await stage.load(data, signal);
    if (!clips || signal.aborted) return;
    current = { item, file };
    displaySkin(item, clips);
    message('');
  } catch (error) {
    if (signal.aborted) return;
    if (current) {
      const active = current.item;
      hero.value = String(active.id);
      rebuildSkins();
      markSkin(group.findIndex(row => row.key === active.key));
    }
    message('未能载入该模型。请检查文件，或重新导入含贴图的 GLB。');
    console.error(error);
  } finally {
    if (!signal.aborted) pending = undefined;
  }
}

function markSkin(index: number) {
  skin.selectedIndex = index;
  const buttons = byId('skins').children;
  for (const [i, btn] of Array.from(buttons).entries()) btn.setAttribute('aria-pressed', String(index === i));
}
function changeSkin(index: number) {
  markSkin(index);
  void show(group[index]);
}
function rebuildSkins() {
  group = list.filter(x => x.id === Number(hero.value));
  for (const url of previews.splice(0)) URL.revokeObjectURL(url);
  const box = byId<HTMLDivElement>('skins');
  box.replaceChildren();
  skin.replaceChildren();
  group.forEach((row, index) => {
    const button = document.createElement('button');
    const name = document.createElement('b'), tag = document.createElement('small');
    tag.textContent = row.grade;
    if (row.grade !== row.skin) name.append(tag);
    name.append(row.skin);
    if (row.id >= 0) {
      const file = files.get(row.key + '.jpg');
      const img = new Image();
      img.alt = '';
      img.onerror = () => img.remove();
      if (file) {
        img.src = URL.createObjectURL(file);
        previews.push(img.src);
      } else if (!offline) img.src = '/looks/' + row.key + '.jpg';
      if (img.src) button.append(img);
    }
    button.append(name);
    button.onclick = () => changeSkin(index);
    box.append(button);
    skin.add(new Option(row.grade === row.skin ? row.skin : row.grade + ' · ' + row.skin, row.key));
  });
}
function changeHero(tier = group[skin.selectedIndex]?.tier ?? 4) {
  rebuildSkins();
  changeSkin(Math.max(0, group.findIndex(row => row.tier === tier)));
}
function populate(start?: Skin) {
  hero.replaceChildren();
  const aliases = new Map(list.map(item => [item.id, item.alias]));
  for (const [id, alias] of aliases) hero.add(new Option(alias, String(id)));
  hero.disabled = skin.disabled = !hero.length;
  byId('next').disabled = byId('prev').disabled = hero.length < 2;
  if (!hero.length) {
    bindClips([]);
    message('请选择「打开目录」载入角色文件夹\n或直接导入一个或多个 GLB 文件');
    return;
  }
  if (start) hero.value = String(start.id);
  changeHero(start?.tier);
}
hero.onchange = () => changeHero();
skin.onchange = () => changeSkin(skin.selectedIndex);
for (const direction of [-1, 1]) byId(direction < 0 ? 'prev' : 'next').onclick = () => {
  hero.selectedIndex = (hero.selectedIndex + direction + hero.length) % hero.length;
  changeHero();
};

function importModels(input: HTMLInputElement) {
  const incoming = Array.from(input.files ?? []);
  input.value = '';
  const models = incoming.filter(file => /\.glb$/i.test(file.name));
  if (!models.length) {
    if (incoming.length) alert('此目录中未找到 GLB 模型。');
    return;
  }
  for (const file of incoming) {
    if (/\.(jpg|glb)$/i.test(file.name)) files.set(file.name.toLowerCase(), file);
  }
  list = offline ? catalogue.filter(row => files.has(row.key + '.glb')) : [...catalogue];
  for (const key of files.keys()) {
    if (!key.endsWith('.glb') || list.some(item => item.key + '.glb' === key)) continue;
    const name = key.slice(0, -4);
    list.push({ id: -1, key: name, tier: list.length, skin: name, alias: '本机导入', grade: 'GLB' });
  }
  populate(list.find(item => item.key + '.glb' === models[0].name.toLowerCase()));
}
for (const [button, field] of [['open', 'files'], ['folder', 'directory']]) {
  const input = byId<HTMLInputElement>(field);
  byId(button).onclick = () => input.click();
  input.onchange = () => importModels(input);
}
const target = query.get('model') ?? 'a5-4';
populate(list.find(item => item.key === target));
