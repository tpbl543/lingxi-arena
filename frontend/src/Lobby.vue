<script setup lang="ts">
import Wardrobe from "./Wardrobe.vue";
import { computed, onMounted, onUnmounted, ref, watch, watchEffect } from 'vue';
import { unreadCount } from './notifications';
import { matchActivity, queueHint } from './match-activity';
import {phase} from '../../shared/festival';
import RoomBrowser from './RoomBrowser.vue';
import { statusPage } from './config';
import { directory } from './directory';
import { factions } from '../../shared/freight';
import Horizon from './Horizon.vue';
import RuleSlider from './RuleSlider.vue';
import './entry.css';
import './roster.css';
import { LEVELS } from '../../shared/powers';
import { capacity, quickLevel } from '../../shared/protocol';
import { allowsQueue } from '../../shared/modes';
import { menuModes, mainModes, secondaryModes } from './mode-menu';
import { navigation as nav, preferences as prefs, modeTitle } from './lobby';
const shortcuts = [
  {action:'suggestions', icon:'message', label:'建议反馈'},
  {action:'changelog', icon:'release', label:'更新日志'},
];
const matching = computed(() => nav.multi && nav.intent === 'quick' && nav.step === 'home');
const activity = computed(() => matchActivity(directory.online ? directory.rooms : [], nav.casual));
const entry = ref<HTMLElement>();
const hosted = location.protocol !== 'file:';
const shown = ref(false);
const visible = ref(!document.hidden);
const visibility = () => { visible.value = !document.hidden; };
const viewport = new IntersectionObserver(([item]) => { shown.value = item.isIntersecting; });
onMounted(() => {
  viewport.observe(entry.value!);
  document.addEventListener('visibilitychange', visibility);
});
watchEffect(() => {
  directory.previewing = matching.value && !nav.connected && visible.value && shown.value;
});
onUnmounted(() => {
  viewport.disconnect();
  document.removeEventListener('visibilitychange', visibility);
  directory.previewing = false;
});
const policies = {private:'私密房间',public:'公开房间',direct:'WebRTC 直连'};
const teams = [3, 5].map((value) => ({ value, text: value + 'v' + value }));
const totals = [5, 6, 7, 8, 9, 10].map((value) => ({ value, text: value + ' 人' }));
const sides = factions.map((text, value) => ({ value, text }));
const hints = { gift:'4v4 · 不计排位', solo: '八人混战', bomb: '攻防拆弹', tower: '摧毁敌塔', spy: '找出卧底', freight: '三方争夺', duel: '一对一决胜', city: '双港扩建 · 运塔渡桥' };
const formats = ref<HTMLElement>();
const secondary = computed(() => secondaryModes.filter(id => !matching.value || allowsQueue(id, nav.casual)));
const choices = computed(() => nav.otherModesOpen ? secondary.value :
  mainModes.filter(id => id === 'otherModes' || !matching.value || allowsQueue(id, nav.casual)));
function choose(id: keyof typeof menuModes) {
  prefs.mode = id;
  nav.step = 'ready';
}
watch(() => nav.otherModesOpen, open => {
  formats.value?.querySelector<HTMLButtonElement>(open ? '[data-format=bomb]' : '#otherModes')?.focus({preventScroll:true});
}, {flush:'post'});
</script>
<template>
  <div id="art" :hidden="nav.step !== 'ready'"><div id="splash"></div></div>
  <header class="entryBar">
    <div v-if="nav.atHome" class="brand">
      <svg><use href="#mark" /></svg>灵犀宇宙
    </div>
    <button v-else class="previous" data-action="previous" @click="nav.back()">
      <svg><use href="#arrow" /></svg>{{ nav.step === 'ready' ? '重选模式' : '服务器房间' }}
    </button>
    <nav v-if="nav.atHome" class="entryTools newsTools" aria-label="社区与动态">
      <button v-for="s in shortcuts" :key="s.action" :data-action="s.action" :aria-label="s.label"
        :title="s.label" aria-haspopup="dialog">
        <svg aria-hidden="true"><use :href="'#'+s.icon" /></svg><span>{{s.label}}</span>
      </button>
    </nav>
    <div class="entryTools">

      <button :disabled="nav.multi && !nav.atHome && directory.status==='offline'" id="accountBtn"  data-action="accounts">注册 / 登录</button>
      <button v-if="nav.atHome" class="noticeBell" data-action="notice" aria-label="通知" aria-haspopup="dialog"
        :title="unreadCount ? '个人通知 · ' + unreadCount + ' 条未读' : '通知'">
        <svg aria-hidden="true"><use href="#bell" /></svg>
        <b v-if="unreadCount" aria-live="polite">{{ unreadCount > 99 ? '99+' : unreadCount }}</b>
      </button>
      <button data-action="sound" aria-label="音效">
        <svg><use href="#sound" /></svg>
      </button>
      <button data-action="full" aria-label="全屏">
        <svg><use href="#full" /></svg>
      </button>
      <button data-action="help" aria-label="帮助" title="帮助"><svg><use href="#help" /></svg></button>
      <button data-action="settings" aria-label="设置" title="设置">⚙</button>
    </div>
  </header>
  <section ref="entry" class="entry" :hidden="nav.step === 'ready'">
    <Horizon />
    <Wardrobe />
    <div class="modeMenu" :class="{ browsing: nav.step === 'servers' || nav.step === 'manual' }">
      <h1 v-if="nav.atHome"><span>超能力</span><span>大作战</span></h1>
      <div class="queueTypes" v-if="nav.atHome" role="group" aria-label="游戏类型">
        <button id="competitive" data-action="competitive" :aria-pressed="nav.tab === 'competitive'" @click="nav.select('competitive')">竞技</button>
        <button id="casual" data-action="casual" :aria-pressed="nav.tab === 'casual'" @click="nav.select('casual')">休闲</button>
        <button data-action="single" :aria-pressed="nav.tab === 'single'" @click="nav.select('single')">练习</button>
        <button data-action="multi" :aria-pressed="nav.tab === 'multi'" @click="nav.select('multi')">服务器房间</button>
      </div>
      <strong v-if="nav.step === 'modes'">创建房间</strong>
      <RoomBrowser v-if="nav.step === 'servers' || nav.step === 'manual'" />
      <div v-else ref="formats" id="formats" role="group" :aria-label="nav.otherModesOpen ? '其他模式' : '对战模式'">
        <button v-if="nav.otherModesOpen" id="backFormats" @click="nav.back()">
          <svg><use href="#arrow" /></svg>
          <span class="formatName">其他模式<small>返回全部模式</small></span>
        </button>
        <template v-for="(id, i) in choices" :key="id">
          <button v-if="id === 'otherModes'" id="otherModes" @click="nav.otherModesOpen = true">
            <i>0{{ i + 1 }}</i>
            <span class="formatName">其他模式<small>{{ secondary.map(mode => menuModes[mode]).join(' · ') }}</small></span>
            <svg><use href="#arrow" /></svg>
          </button>
          <button v-else :data-format="id"
            :class="{ seeking: matching && activity.get(id)?.waiting }"
            :title="matching ? queueHint(activity.get(id)) : undefined"
            @click="choose(id)">
            <i>0{{ i + 1 }}</i>
            <span class="formatName">{{ id==='gift' && phase(Date.now()) ? '礼物争夺战' : menuModes[id] }}
              <small>{{ hints[id] }}</small>
            </span>
            <span v-if="matching && directory.online" class="matchCount">
              <span v-if="activity.get(id)?.waiting" class="seekingCount">等人 <b>{{ activity.get(id)?.waiting }}</b></span>
              <span v-if="activity.get(id)?.playing" class="playingCount">在玩 <b>{{ activity.get(id)?.playing }}</b></span>
              <span v-if="!activity.has(id)" class="idleCount">暂无玩家</span>
            </span>
            <svg><use href="#arrow" /></svg>
          </button>
        </template>
      </div>
    </div>
    <footer class="entryLinks" :hidden="!nav.atHome">
      <button id="dailySign">每日签到</button><button id="rewardInbox">奖励箱</button>
      <button class="festLink" data-action="festival" aria-haspopup="dialog"><b>✦ 商店</b><small id="festTime">双旦限定</small></button>
      <button data-action="tutorialPracticeStart">新手教程</button>
      <a class="statusLink" :href="statusPage" target="_blank" rel="noopener noreferrer">服务状态 ↗</a>
    </footer>
  </section>
  <section class="poster" :hidden="nav.step !== 'ready'">
    <section id="pickSkin"></section>
    <h1><span>超能力</span><span>大作战</span></h1>
    <div id="identity">
      <span id="profileIndex"></span>
      <div id="callSign"></div>
      <div id="signature"></div>
    </div>
    <button id="detail" data-action="moves" aria-live="polite" aria-haspopup="dialog">
      <span class="summaryHeading"><span id="skillType"></span><span>角色图鉴 ↗</span></span>
      <span id="selectedStats"></span>
      <span class="skills"></span>
    </button>
    <div class="mode">
      <svg><use href="#swords" /></svg><span id="modeName">{{ modeTitle(prefs.mode, prefs.size) }}</span
      ><b></b><svg><use href="#people" /></svg
      ><span id="modePeople"
        >{{ nav.multi ? '共 ' + capacity(prefs) + ' 席' : '1 玩家 + ' + (capacity(prefs) - 1) + ' AI' }}</span
      >
    </div>
  </section>
  <section class="setup" :hidden="nav.step !== 'ready'">
    <h2>
      <span id="pickTitle">选择出战角色</span><button id="changePage" hidden></button>
    </h2>
    <div id="powers"></div>

    <div class="rules">
      <span v-if="prefs.mode==='gift'">4v4 · 5 分钟 · 不计排位</span>
      <span v-else-if="prefs.mode === 'solo' || prefs.mode === 'duel'" id="soloSize">
        {{ prefs.mode === 'duel' ? '1v1 · 一局定胜负' : '8 人' }}
      </span>
      <RuleSlider
        v-else-if="prefs.mode === 'spy'"
        v-model="prefs.spy"
        label="卧底模式总人数"
        :options="totals"
      />
      <RuleSlider
        v-else-if="prefs.mode === 'freight'"
        v-model="prefs.firstSide"
        label="单机或建房阵营"
        title="单机或建房时选择阵营，匹配自动分配"
        :options="sides"
      />
      <RuleSlider v-else v-model="prefs.team" label="每队人数" :options="teams" />
      <a v-if="hosted && prefs.mode === 'city'" id="cityRules" href="./city-rules.html" target="_blank" rel="noopener">详细规则 ↗</a>
    </div>
    <div v-if="nav.multi && nav.intent==='quick' && directory.online && activity.get(prefs.mode)?.waiting"
      class="queueHint">{{ queueHint(activity.get(prefs.mode)) }}</div>
    <h2 class="small">
      {{ nav.multi && nav.intent === 'quick'
        ? (nav.casual ? 'AI 难度 · ' + LEVELS[quickLevel].name : prefs.mode === 'duel' ? '单挑 · 仅限真人' : '同段优先 · AI 补位')
        : 'AI 难度' }}
      <button id="mapPick" data-action="maps" :disabled="prefs.mode === 'city'"
        :title="prefs.mode === 'city' ? '固定地图' : '选择地图'">随机地图</button>
      <button :disabled="nav.multi && !directory.online" id="presence" data-action="presence" title="本服在线人数设置">在线人数</button>
    </h2>
    <div id="levels" :hidden="nav.multi && nav.intent === 'quick'"></div>
    <div v-if="nav.multi && nav.intent==='host'" class="hostPolicy" role="group" aria-label="房间类型">
      <button v-for="(name,id) in policies" :key="id" :data-policy="id"
        :disabled="id !== 'direct' && !directory.online" :aria-pressed="nav.hosting===id"
        @click="nav.hosting=id">{{name}}</button>
    </div>
    <template v-if="nav.multi && prefs.mode !== 'spy' && directory.online">
      <label v-if="nav.intent==='quick' && nav.casual" class="autoRoute">
        <input type="checkbox" v-model="nav.rtcOptIn"> 允许创建/加入 RTC 直连房间
      </label>
      <label v-if="nav.intent==='host' && nav.hosting!=='direct'" class="autoRoute">
        <input id="assistHost" type="checkbox" v-model="nav.assisted"> 使用服务器辅助 RTC 直连
      </label>
    </template>
    <div class="launch">
      <button v-if="!nav.multi" data-action="start" class="primary">
        开始对战 <svg><use href="#arrow" /></svg>
      </button>
      <button v-else-if="nav.intent === 'quick'" data-action="quick" class="primary" :disabled="!directory.online">{{!directory.online ? directory.label : prefs.mode==='gift'?'钟城匹配 · 不计排位':nav.casual ? '休闲匹配' : '竞技匹配'}}</button>
      <button v-else-if="nav.hosting==='direct'" data-action="prepareDirect" class="primary">创建私密直连房间</button>
      <button v-else data-action="create" class="primary" :disabled="!directory.online">创建{{policies[nav.hosting]}}</button>
    </div>
  </section>
  <button id="returnGame" data-action="returnGame" hidden>返回房间</button>
</template>

<style scoped>
.rules:has(#cityRules) { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:8px; }
.rules:has(#cityRules) .ruleSlider { width:100%; }
#cityRules { padding:9px 2px; color:#9deaff; font-size:14px; font-weight:700; text-underline-offset:4px; }
#mapPick:disabled { cursor:default; opacity:1; }
</style>
