<script setup lang="ts">
import { ref, computed } from 'vue';
import { capacity } from '../../shared/protocol';
import { arenas } from '../../shared/maps';
import { LEVELS } from '../../shared/powers';
import { directory, checkServer } from './directory';
import { navigation as nav, modeTitle } from './lobby';
import './room-browser.css';
const kinds = { competitive: '竞技匹配', casual: '休闲匹配', custom: '自定义房' };
const kind = ref('');
const route = ref('');
const filtered = computed(() => directory.rooms.filter(r =>
  (!kind.value || r.kind === kind.value) && (!route.value || r.rtc === (route.value === 'rtc'))));
</script>
<template>
  <section class="roomBrowser">
    <div class="roomsHeading">
      <h2>{{ nav.step === 'manual' ? '加入房间' : '公开房间' }}</h2>
      <button class="roomStatus" :class="{ available: directory.online }" @click="checkServer" title="重新检测">
        {{ directory.label }} <span aria-hidden="true">↻</span>
      </button>
    </div>
    <template v-if="nav.step === 'manual'">
      <div class="manualRoutes">
        <button data-action="online" :disabled="!directory.online">
          邀请码<small>输入 8 位房间码或粘贴链接</small>
        </button>
        <button data-action="direct">WebRTC 好友直连<small>粘贴好友邀请，生成回执</small></button>
      </div>
    </template>
    <template v-else>
      <div class="roomFilters" v-if="directory.online">
        <select v-model="kind" aria-label="房间来源">
          <option value="">全部房间</option>
          <option v-for="(label,id) in kinds" :key="id" :value="id">{{label}}</option>
        </select>
        <select v-model="route" aria-label="连接方式">
          <option value="">全部连接方式</option><option value="rtc">允许 WebRTC</option><option value="server">仅服务器</option>
        </select>
        <label v-if="filtered.some(r=>r.rtc)" class="autoRoute">
          <input type="checkbox" id="assistJoin" v-model="nav.joinRTC"> 使用服务器辅助 RTC 直连
        </label>
      </div>
      <div class="publicCards" v-if="directory.online && filtered.length">
        <button
          v-for="r in filtered"
          :disabled="r.kind === 'casual' && r.rtc && !nav.joinRTC"
          :data-kind="r.kind" :data-rtc="r.rtc"
          :key="r.code"
          :data-code="r.code"
          :data-mode="r.mode"
          :data-players="r.players"
          :data-capacity="capacity(r)"
          :data-playing="r.playing"
          data-action="publicJoin"
        >
          <span>{{ kinds[r.kind] }} · {{ r.rtc ? '允许 WebRTC' : '服务器' }} · {{ r.code }}</span>
          <strong>{{ modeTitle(r.mode, r.size) }}</strong>
          <span>{{ arenas[r.map].name }} · {{ r.kind === 'competitive' && r.mode === 'duel' ? '仅限真人' : 'AI ' + LEVELS[r.level].name }}</span>
          <footer>
            <b>{{ r.players }} / {{ capacity(r) }} 人</b
            >{{ r.playing ? '对战中' : '等待开战' }} <i>{{ r.playing ? '接管 / 旁观' : '加入' }} ↗</i>
          </footer>
        </button>
      </div>
      <div v-else class="emptyRooms" aria-live="polite">
        <svg><use href="#people" /></svg>
        <strong>{{
          directory.online
            ? kind || route ? '没有符合筛选条件的房间' : '暂无可加入的公开房间'
            : directory.status === 'checking'
              ? '正在查找房间…'
              : '好友直连可用'
        }}</strong>
        <span>{{
          directory.online
            ? '创建自定义房间时，可自选模式和 AI 难度。'
            : '通过 WebRTC 创建私密房间，或在「加入房间」中接受邀请。'
        }}</span>
      </div>
      <div class="roomActions">
        <button class="secondary" data-action="manual" @click="nav.step = 'manual'">加入房间</button>
        <button class="primary" data-action="host" @click="nav.host()">创建房间</button>
      </div>
    </template>
  </section>
</template>
