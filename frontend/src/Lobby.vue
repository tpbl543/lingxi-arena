<script setup lang="ts">
import { factions } from '../../shared/freight';
import { formats, preferences as prefs, modeTitle } from './lobby';
</script>
<template>
  <div id="art"><div id="splash"></div></div>
  <header>
    <div class="brand">
      <svg><use href="#mark" /></svg>灵犀宇宙
    </div>
    <nav>
      <button data-action="mode" id="modeBtn">自由模式</button
      ><button data-action="bindings" title="自定义键位" aria-label="自定义键位">键位</button>
      <button data-action="monochrome" aria-pressed="false">黑白模式</button>
      <button data-action="notice" title="内测公告" aria-label="内测公告">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h5l12-5v16L8 15H3zM8 15l2 6H6l-2-6M8 9v6" /></svg>
      </button>
      <button data-action="tutorial0" aria-label="新手教程">新手教程</button>
      <button data-action="help" aria-label="操作说明">
        <svg><use href="#help" /></svg>操作说明
      </button>
      <button data-action="sound" aria-label="音效">
        <svg><use href="#sound" /></svg>
      </button>
      <button data-action="full" aria-label="全屏">
        <svg><use href="#full" /></svg>
      </button>
    </nav>
  </header>
  <section class="poster">
    <h1><span>超能力</span><span>大作战</span></h1>
    <div id="identity">
      <span id="profileIndex"></span>
      <div id="callSign"></div>
      <div id="signature"></div>
    </div>
    <div class="mode">
      <svg><use href="#swords" /></svg><span id="modeName">{{ modeTitle(prefs.mode, prefs.size) }}</span
      ><b></b><svg><use href="#people" /></svg
      ><span id="modePeople"
        >1 玩家 +
        {{ prefs.mode === 'solo' ? 7 : prefs.mode === 'spy' ? prefs.size - 1 : prefs.size * 2 - 1 }} AI</span
      >
    </div>
  </section>
  <section class="setup">
    <h2><span id="pickTitle">选择出战角色</span><button id="changePage" data-action="roster" hidden></button></h2>
    <div id="powers"></div>
    <div id="detail" aria-live="polite"></div>
    <div class="rules">
      <div id="formats" role="group" aria-label="对战模式">
        <button
          v-for="(label, id) in formats"
          :key="id"
          :data-format="id"
          :aria-pressed="prefs.mode === id"
          @click="prefs.mode = id"
        >
          {{ label }}
        </button>
      </div>
      <div id="sizes" role="group" aria-label="每队人数" :hidden="['solo', 'spy', 'freight'].includes(prefs.mode)">
        <button
          v-for="n in [3, 5]"
          :key="n"
          :data-size="n"
          :aria-pressed="n === prefs.team"
          @click="prefs.team = n"
        >
          {{ n }}v{{ n }}
        </button>
      </div>
      <select v-if="prefs.mode === 'freight'" id="freightTeam" v-model.number="prefs.firstSide" aria-label="单机或建房阵营" title="单机或建房时选择阵营，匹配自动分配">
        <option v-for="(name,id) in factions" :key="id" :value="id">{{ name }}</option>
      </select>
      <select id="spySize" v-model.number="prefs.spy" aria-label="卧底模式总人数" :hidden="prefs.mode !== 'spy'">
        <option v-for="n in [5, 6, 7, 8, 9, 10]" :key="n" :value="n">{{ n }} 人</option>
      </select>
      <span id="soloSize" :hidden="prefs.mode !== 'solo'">8 人</span>
    </div>
    <h2 class="small">
      对战难度
      <button id="accountBtn" data-action="accounts">注册 / 登录</button>
      <button id="mapPick" data-action="maps" title="选择地图">随机地图</button>
      <button id="presence" data-action="presence" title="全站在线人数设置">在线人数</button>
    </h2>
    <div id="levels"></div>
    <div class="launch">
      <button data-action="start" class="primary">
        开始对战 <svg><use href="#arrow" /></svg>
      </button>
      <button data-action="quick" class="secondary">
        <svg><use href="#people" /></svg>快速匹配
      </button>
      <button data-action="online" class="secondary">联机房间</button>
    </div>
  </section>
  <button id="returnGame" data-action="returnGame" hidden>返回房间</button>
</template>
