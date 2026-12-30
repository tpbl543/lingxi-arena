<script setup lang="ts">
import Wardrobe from "./Wardrobe.vue";
import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue';
import { unreadCount, personalUnread } from './notifications';
import { matchActivity, queueHint } from './match-activity';
import { signedIn, tasksPending, roleRewards } from './loadout';
import RoomBrowser from './RoomBrowser.vue';
import { statusPage } from './config';
import { directory } from './directory';
import { undercover } from '../../shared/undercover';
import { factions } from '../../shared/freight';
import Horizon from './Horizon.vue';
import RuleChoices from './RuleChoices.vue';
import './entry.css';
import './roster.css';
import { LEVELS } from '../../shared/powers';
import { capacity, quickLevel } from '../../shared/protocol';
import ModeSelect from './ModeSelect.vue';
import { navigation as nav, preferences as prefs, modeTitle } from './lobby';
const postal = import.meta.env.MODE === 'dispatch';
const matching = computed(() => nav.multi && nav.atHome);
const rooms = computed(() => nav.step === 'servers' || nav.step === 'manual');
const previous = computed(() => nav.step === 'ready' ? '重选模式' :
  nav.step === 'modes' || nav.step === 'manual' ? '服务器房间' :
  '主页面');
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
</script>
<template>
  <div id="art" :hidden="nav.step !== 'ready'"><div id="splash"></div></div>
  <header class="entryBar" :class="{ frontBar: nav.atHome, guestBar: nav.atHome && !signedIn }">
    <div v-if="nav.atHome" class="brand">
      <svg><use href="#mark" /></svg>灵犀宇宙
    </div>
    <button v-else-if="postal" class="previous" data-action="help"><svg><use href="#help" /></svg>试玩说明</button>
    <button v-else class="previous" data-action="previous" @click="nav.back()">
      <svg><use href="#arrow" /></svg>{{ previous }}
    </button>
    <button :hidden="!nav.atHome" id="presence" data-action="presence" title="在线状态设置">在线人数</button>
    <div class="entryTools" :hidden="!nav.atHome && nav.step !== 'ready'">
      <Teleport defer to="#frontProfile" :disabled="!nav.atHome || !signedIn">
        <button :disabled="nav.multi && !nav.atHome && directory.status==='offline'" id="accountBtn" data-action="accounts">注册 / 登录</button>
      </Teleport>
      <button data-action="sound" aria-label="音效">
        <svg><use href="#sound" /></svg><span v-if="nav.atHome">音效</span>
      </button>
      <button data-action="full" aria-label="全屏">
        <svg><use href="#full" /></svg><span v-if="nav.atHome">全屏</span>
      </button>
      <template v-if="nav.atHome">
        <button data-action="suggestions" aria-label="建议反馈" aria-haspopup="dialog">
          <svg><use href="#message" /></svg><span>建议</span>
        </button>
        <button data-action="changelog" aria-label="更新日志" aria-haspopup="dialog">
          <svg><use href="#release" /></svg><span>更新日志</span>
        </button>
      </template>
      <template v-else>
        <button data-action="help" aria-label="帮助" title="帮助"><svg><use href="#help" /></svg></button>
        <button data-action="settings" aria-label="设置" title="设置"><svg><use href="#entryGear" /></svg></button>
      </template>
      <div id="guestTools" :hidden="!nav.atHome || signedIn"></div>
    </div>
  </header>
  <section ref="entry" class="entry" :class="{ landing: nav.atHome, browsing: rooms }" :hidden="nav.step === 'ready'">
    <Horizon />
    <Wardrobe />
    <RoomBrowser v-if="rooms" />
    <ModeSelect v-else-if="nav.step !== 'ready'" />
    <footer class="frontDock" :class="{ guestDock: !signedIn }" :hidden="!nav.atHome">
      <div id="frontProfile" :hidden="!signedIn"></div>
      <button v-if="!signedIn" data-action="localHistory" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24"><path d="M4 4v5h5M4 9a9 9 0 1 1-.3 5M12 7v5l3 2"/></svg>本机战绩
      </button>
      <Teleport to="#guestTools" :disabled="signedIn">
        <button class="noticeBell" data-action="notice" aria-label="通知" aria-haspopup="dialog">
          <svg><use href="#bell" /></svg><span>通知</span>
          <b v-if="unreadCount" :data-personal="personalUnread" aria-live="polite">{{ unreadCount > 99 ? '99+' : unreadCount }}</b>
        </button>
      </Teleport>
      <button v-if="signedIn" data-action="festivalTasks" aria-haspopup="dialog" :class="{ pending: tasksPending }">
        <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7.5 3v4m9-4v4M3 10h18m-12 5 2 2 4-4"/></svg>活动与任务
      </button>
      <button v-if="signedIn" id="openLooks" :class="{ pending: roleRewards.size > 0 }" data-action="roleGrowth" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24"><circle cx="10" cy="7" r="4"/><path d="M3 21v-2a7 7 0 0 1 11-5M19 21v-9m-3 3 3-3 3 3"/></svg>角色成长
      </button>
      <Teleport to="#guestTools" :disabled="signedIn">
        <button data-action="tutorialPracticeStart" aria-label="新手教程" title="新手教程">
          <svg viewBox="0 0 24 24"><path d="M1 9 12 4 23 9 12 14ZM5 11v6q7 5 14 0v-6M22 10v6"/></svg><span>新手教程</span>
        </button>
        <button data-action="help" aria-label="帮助" title="帮助"><svg><use href="#help" /></svg><span>帮助</span></button>
        <button data-action="settings" aria-label="设置" title="设置"><svg><use href="#entryGear" /></svg><span>设置</span></button>
      </Teleport>
    </footer>
    <a v-if="nav.atHome" class="frontStatus" :href="statusPage" target="_blank" rel="noopener noreferrer" aria-label="查看服务状态">
      <svg viewBox="0 0 24 24"><path d="M2 13h5l3-9 4 16 3-9 2 2h3"/></svg>服务状态
    </a>
  </section>
  <section class="poster" :hidden="nav.step !== 'ready'">
    <section id="pickSkin"></section>
    <h1 v-if="postal"><span>死亡</span><span>退件</span></h1>
    <h1 v-else><span>超能力</span><span>大作战</span></h1>
    <div id="identity">
      <span id="profileIndex"></span>
      <div id="callSign"></div>
      <div id="signature"></div>
    </div>
    <button id="detail" data-action="moves" aria-live="polite" aria-haspopup="dialog">
      <span class="summaryHeading"><span id="skillType"></span><span>角色成长 ↗</span></span>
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
      <RuleChoices
        v-else-if="prefs.mode === 'spy'"
        v-model="prefs.spy"
        label="卧底模式总人数"
        :options="totals"
      />
      <span v-else-if="prefs.mode === 'freight' && nav.multi && nav.intent === 'quick'">匹配后自动分配阵营</span>
      <RuleChoices
        v-else-if="prefs.mode === 'freight'"
        v-model="prefs.firstSide"
        label="单机或建房阵营"
        :options="sides"
      />
      <RuleChoices v-else v-model="prefs.team" label="每队人数" :options="teams" />
      <small v-if="prefs.mode === 'spy'" class="spyTargets" aria-live="polite">
        真件 {{ undercover.rooms[prefs.spy].real }} 分胜 · 假件 {{ undercover.rooms[prefs.spy].fake }} 分胜
      </small>
      <a v-if="hosted && prefs.mode === 'city'" id="cityRules" href="./city-rules.html" target="_blank" rel="noopener">详细规则 ↗</a>
    </div>
    <div v-if="nav.multi && nav.intent==='quick' && directory.online && activity.get(prefs.mode)?.waiting"
      class="queueHint">{{ queueHint(activity.get(prefs.mode)) }}</div>
    <h2 class="small">
      {{ nav.multi && nav.intent === 'quick'
        ? (nav.casual ? 'AI 难度 · ' + LEVELS[quickLevel].name : prefs.mode === 'duel' ? '单挑 · 仅限真人' : '同段优先 · AI 补位')
        : 'AI 难度' }}
      <small id="tacticsNote" aria-live="polite" :hidden="nav.multi && nav.intent==='quick'"></small>
      <button id="mapPick" data-action="maps" :disabled="prefs.mode === 'city'"
        :title="prefs.mode === 'city' ? '固定地图' : '选择地图'">随机地图</button>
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
      <button v-else-if="nav.intent === 'quick'" data-action="quick" class="primary" :disabled="!directory.online">{{!directory.online ? directory.label : nav.casual ? '休闲匹配' : '竞技匹配'}}</button>
      <button v-else-if="nav.hosting==='direct'" data-action="prepareDirect" class="primary">创建私密直连房间</button>
      <button v-else data-action="create" class="primary" :disabled="!directory.online">创建{{policies[nav.hosting]}}</button>
    </div>
  </section>
  <button id="returnGame" data-action="returnGame" hidden>返回房间</button>
</template>

<style scoped>
#tacticsNote {font-size:.72em;font-weight:600;color:#c6daff;white-space:nowrap}
#tacticsNote:empty {display:none}
@media(max-width:720px){#tacticsNote{font-size:10px;white-space:normal}}
.setup h2::before {display:none}
.rules {position:relative}
.rules:has(#cityRules) .ruleChoices {padding-inline:min(22%,6.5em)}
.spyTargets {display:block;margin-top:.35em;font-size:clamp(11px,1.05vw,17px);color:#dbe3ff;font-weight:700}
#cityRules {
  position:absolute;right:0;top:50%;transform:translateY(-50%);padding:8px 0;
  color:#9deaff;font-size:min(1em,15px);font-weight:700;text-underline-offset:4px;
}
#mapPick:disabled { cursor:default; opacity:1; }
</style>
