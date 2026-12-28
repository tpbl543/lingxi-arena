<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import type { Difficulty } from '../../shared/city/match';
import { currentMode } from './render/display';

const emit = defineEmits<{ close: [] }>();
const menu = ref<HTMLDialogElement>();
const frame = ref<HTMLIFrameElement>();
const start = ref<HTMLButtonElement>();
const guideButton = ref<HTMLButtonElement>();
const backButton = ref<HTMLButtonElement>();
const reading = ref(false);
function showRules(open: boolean) {
  reading.value = open;
  void nextTick(() => (open ? backButton : guideButton).value?.focus());
}
const size = ref<3 | 5>(3);
const level = ref<Difficulty>('easy');
const choices = [
  ['practice', '自由练习', 'AI 原地待命，可手动换桥。'],
  ['easy', '轻松对战', '敌方射速较慢，适合熟悉路线。'],
  ['normal', '标准对战', '双方 AI 全力进攻，可指挥队友分路。'],
] as const;
const src = ref('');
const ready = ref(false);
function launch() {
  ready.value = false;
  src.value = './city.html?size=' + size.value + '&level=' + level.value + '&wire=' + Number(currentMode.value === 'wire');
}
function reset() {
  src.value = '';
  ready.value = false;
  void nextTick(() => start.value?.focus());
}
function receive(event: MessageEvent) {
  if (!frame.value || event.source !== frame.value.contentWindow || event.origin !== location.origin) return;
  if (event.data === 'city-ready') {
    ready.value = true;
    frame.value.focus();
  } else if (event.data === 'city-menu') reset();
  else if (event.data === 'city-leave') menu.value?.close();
}
onMounted(() => {
  window.addEventListener('message', receive);
  menu.value?.showModal();
});
onUnmounted(() => window.removeEventListener('message', receive));
</script>

<template>
  <Teleport to="body">
    <dialog ref="menu" id="cityMenu" :class="{ inBattle: src, reading }" aria-label="迁城之战" @keydown.stop
      @close="emit('close')" @cancel.prevent="reading ? showRules(false) : src ? reset() : menu?.close()">
      <template v-if="reading">
        <div class="guideBar">
          <button ref="backButton" @click="showRules(false)">← 返回设置</button>
          <a href="./city-rules.html" target="_blank" rel="noopener">独立打开 ↗</a>
        </div>
        <iframe title="迁城之战详细规则" src="./city-rules.html" />
      </template>
      <template v-else-if="!src">
        <div class="port">
          <div class="eyebrow">潮汐双港　/　单人练习</div>
          <div class="heading">
            <h2>迁城之战</h2>
            <button class="more" ref="guideButton" @click="showRules(true)">详细规则</button>
          </div>
          <svg viewBox="0 0 200 90" aria-hidden="true">
            <g transform="translate(14 4) skewX(-12)">
              <path d="M25 19L166 61M25 61L166 19" stroke="#536687" stroke-width="11"/>
              <path d="M25 19L166 61M25 61L166 19" stroke="#c9d4e7" stroke-dasharray="5 5" stroke-width="2"/>
              <g v-for="(color,i) in ['#60dbff','#ff7c92']" :key="i" :transform="'translate('+i*141+',0)'" :stroke="color">
                <rect x="2" y="2" width="46" height="76" rx="7" fill="#182c49" stroke-width="2"/>
                <circle v-for="y in [19,61]" :key="y" cx="25" :cy="y" r="9" :fill="color" fill-opacity=".4" stroke-width="3"/>
                <path d="M19 40h12" stroke-width="3"/>
              </g>
            </g>
          </svg>
        </div>
        <div class="rules">
          <span><b>+2</b> 送蓝塔到对岸，守 8 秒</span>
          <span><b>+1</b> 夺红塔回家，守 5 秒</span>
        </div>
        <div class="setting"><b>双方人数</b>
          <div role="group" aria-label="双方人数">
            <button v-for="n in ([3, 5] as const)" :key="n" :aria-pressed="size === n" @click="size=n">{{n}}v{{n}}</button>
          </div>
        </div>
        <div class="setting"><b>对战难度</b>
          <div role="group" aria-label="对战难度">
            <button v-for="[value,name] in choices" :key="value" :aria-pressed="level === value" @click="level=value">{{name}}</button>
          </div>
        </div>
        <p aria-live="polite">{{choices.find(c => c[0] === level)?.[2]}}</p>
        <div class="buttons">
          <button @click="menu?.close()">返回大厅</button>
          <button ref="start" class="primary" @click="launch">开始对战</button>
        </div>
        <small>1 名玩家 + {{size * 2 - 1}} 名 AI　·　先得 6 分　·　限时 8 分钟</small>
      </template>
      <template v-else>
        <iframe ref="frame" title="迁城之战对局" :src="src" :hidden="!ready" />
        <div v-if="!ready" class="loading">正在进入潮汐双港…<button @click="reset">返回设置</button></div>
      </template>
    </dialog>
  </Teleport>
</template>

<style scoped>
#cityMenu { width:min(94vw,550px); padding:26px; background:linear-gradient(140deg,#202d4b,#13162f 72%); border-color:#52698b; color:white; }
.port { position:relative; padding:2px 0 18px; }
.port svg { position:absolute; right:0; top:0; width:29%; height:78px; pointer-events:none; fill:none; }
.eyebrow { font-size:13px; letter-spacing:.12em; color:#81deff; font-weight:800; }
#cityMenu h2 { font:900 italic 38px/1.2 var(--headline); margin:6px 0 0; }
.rules,.buttons,.setting,.setting div { display:flex; align-items:center; gap:8px; }
.rules { border-block:1px solid #91bfea38; justify-content:space-between; padding:14px 0; color:#d7e6fc; font-size:14px; margin-bottom:20px; }
.rules b { color:#ffda75; font:bold 18px Arial; margin-right:4px; }
.setting { margin-top:12px; font-size:15px; }
.setting b { min-width:5em; }
.setting div { flex:1; }
#cityMenu button { font-weight:800; padding:8px 3px; border-radius:7px; min-height:42px; }
#cityMenu button:not(.primary) { color:#c8d8f1; background:#0e1429; border:1px solid #465271; }
#cityMenu button[aria-pressed=true] { color:#93e6ff; background:#173c58; border-color:#67d9ff; }
#cityMenu button:hover,#cityMenu button:focus-visible { outline:2px solid var(--lime); outline-offset:1px; }
#cityMenu p { font-size:13px; margin:10px 0 20px; }
.buttons .primary { width:160%; background:var(--lime); color:var(--ink); }
#cityMenu small { display:block; text-align:center; margin-top:13px; font-size:12px; color:#b6c6e2; }
.heading,.guideBar { display:flex; align-items:center; gap:12px; }
#cityMenu .more { width:auto; min-height:36px; padding:6px 10px; font-size:13px; color:#93e6ff; margin-top:6px; }
.guideBar { justify-content:space-between; padding:6px 14px; font-size:14px; }
.guideBar a { color:#a8eaff; padding:10px 4px; text-underline-offset:4px; }
#cityMenu .guideBar button { width:auto; padding-inline:12px; }
#cityMenu.reading[open] {
  display:grid; grid-template-rows:auto minmax(0,1fr); overflow:hidden;
  width:min(96vw,880px); height:min(94dvh,900px); max-height:100dvh; padding:0;
}
#cityMenu.reading iframe { min-width:0; }
@media(max-width:445px), (max-height:500px) {
  #cityMenu.reading[open] { width:100vw; max-width:100vw; height:100dvh; border:0; border-radius:0; }
  .port svg { display:none; }
  .heading { justify-content:space-between; }
}
#cityMenu.inBattle { width:100vw; height:100dvh; max-width:none; max-height:none; padding:0; margin:0; border:0; border-radius:0; overflow:hidden; filter:none; backdrop-filter:none; }
iframe { height:100%; width:100%; border:none; display:block; }
iframe[hidden] {display:none}
.loading { display:grid; justify-content:center; align-content:center; gap:16px; height:100%; }
@media(max-width:510px) {
  #cityMenu { padding:17px; }
  #cityMenu h2 { font-size:30px; }
  .rules {flex-direction:column; align-items:flex-start; margin-bottom:10px}
  .setting { display:block; font-size:13px; }
  .setting div {margin-top:6px}
  #cityMenu small {font-size:11px}
}
@media(max-height:500px) and (orientation:landscape) {
  #cityMenu {padding:12px 22px; max-height:98dvh}
  .port { padding-bottom:6px; }
  .port svg { height:52px; }
  #cityMenu h2 {font-size:23px; margin-top:2px}
  .rules { padding:6px 0; margin-bottom:6px; }
  .setting { margin-top:7px; font-size:13px; }
  #cityMenu button { min-height:34px; padding:5px 2px; }
  #cityMenu p, #cityMenu small { margin:6px 0; }
}
</style>
