<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue';
import { feats, levelOf, milestones, thresholds, titleOf } from '../../shared/career';
import { localHero, trim, previewStars } from './render/mastery';
import { marks } from './render/honors';
import { players } from './portraits';
import { owns } from './loadout';

const props = defineProps<{ power: number; star: boolean }>();
const hero = computed(() => players.find(c => c.p === props.power)!);
const row = computed(() => localHero(props.power));
const xp = computed(() => row.value?.xp ?? 0);
const level = computed(() => levelOf(xp.value));
const next = computed(() => thresholds[level.value]);
const preview = ref<number | undefined>(props.star ? thresholds.length : undefined);
const reward = computed(() => milestones.find(([n]) => n === preview.value));
const art = ref<HTMLElement>(), stars = ref<HTMLCanvasElement>(), track = ref<HTMLElement>();
const cardLevel = computed(() => preview.value ?? level.value);
const pct = computed(() => {
  const floor = thresholds[level.value - 1];
  return next.value ? (xp.value - floor) * 100 / (next.value - floor) : 100;
});
watch([art, cardLevel], ([box, n]) => {
  if (box) trim(box, n, props.power, hero.value.color, n >= 90 ? 4 : 0);
}, { flush:'post' });
watch(stars, (canvas, _, cleanup) => {
  if (canvas) {
    const cancel = previewStars(canvas, props.power, hero.value.color);
    if (cancel) cleanup(cancel);
  }
}, { flush:'post' });
onMounted(() => {
  const road = track.value!;
  const target = road.querySelector('[aria-pressed=true]') ?? road.querySelector('button:not(.lit)') ?? road.lastElementChild;
  target?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
});
function slide(dir: number) {
  track.value?.scrollBy({ left: dir * track.value.clientWidth * .78, behavior:'smooth' });
}
</script>

<template>
  <section class="growthStage masteryArt">
    <div class="passArt" ref="art" :key="cardLevel">
      <canvas width="560" height="560" :aria-label="hero.alias + '角色名片'"></canvas>
      <canvas v-if="preview===5" ref="stars" class="stars" width="240" height="240"></canvas>
    </div>
    <div class="masteryCaption">
      <b>{{ reward ? '预览 · ' + reward[2] : hero.alias + ' · ' + titleOf(level) }}</b>
      <button v-if="reward" @click="preview=undefined">返回当前等级</button>
    </div>
  </section>
  <article class="growthNotes">
    <div class="growthEyebrow">{{ hero.alias }}　/　角色熟练度</div>
    <h2>Lv.{{ level }}　{{ titleOf(level) }}</h2>
    <div class="growthGauge" role="progressbar" aria-label="角色熟练度" :aria-valuenow="Math.round(pct)"
      :aria-valuetext="xp+' 熟练度 · Lv.'+level"><i :style="{width:pct+'%'}"></i></div>
    <div class="masteryNumbers"><b>{{ xp }} 熟练度</b><span>{{ next ? '距下一级还差 '+ (next-xp) : '已满级' }}</span></div>
    <div class="masteryTotals">
      <span>参战<b>{{ row?.games ?? 0 }}</b></span>
      <span>胜场<b>{{ row?.wins ?? 0 }}</b></span>
      <span>胜率<b>{{ row?.games ? Math.round(row.wins / row.games * 100) + '%' : '—' }}</b></span>
    </div>
    <div v-if="reward" class="awardNote" aria-live="polite">
      <h3>Lv.{{ reward[0] }}　{{ reward[1] }} · {{ reward[2] }}</h3>
      <p>{{ level >= reward[0] ? '已解锁' : '还需 '+(thresholds[reward[0]-1]-xp).toLocaleString('en-US')+' 熟练度' }}</p>
      <p v-if="reward[0]===90">此等级可预览登场，100 级获得永久星辉。</p>
      <p v-if="reward[0]===100 && level<100 && owns(power,4)">此角色的星辉皮肤已拥有。</p>
    </div>
    <div class="personalFeat">
      <h3><svg viewBox="0 0 24 24"><path :d="marks[power]"/></svg>{{ feats[power][0] }}
        <small>{{ row?.feat ? '已达成' : '待达成' }}</small></h3>
      <p>{{ feats[power][1] }}</p>
    </div>
    <p>计入战绩的对局每场 +10，获胜 +4，MVP 再 +2。</p>
  </article>
  <div class="growthFoot masteryRoad">
    <button aria-label="前一组奖励" @click="slide(-1)">‹</button>
    <nav ref="track" aria-label="熟练度奖励">
      <button v-for="[n,title,label] in milestones" :key="n" :data-preview="n" :class="{lit: level >= n}"
        :aria-label="'Lv.'+n+' '+title+' · '+label" :aria-pressed="preview===n" @click="preview=n">
        <b>Lv.{{ n }}</b><span>{{ title }}</span>
      </button>
    </nav>
    <button aria-label="后一组奖励" @click="slide(1)">›</button>
  </div>
</template>
