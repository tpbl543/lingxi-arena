<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { POWERS, skillNotes } from '../../shared/powers';
import { keyLabel } from './key-settings';
import { schoolHint } from './handbook';
import { previewSpell } from './render/skill-preview';
import { players } from './portraits';

const props = defineProps<{ power: number; skin: number; initial: number }>();
const hero = computed(() => players.find(c => c.p === props.power)!);
const kit = computed(() => POWERS[props.power]);
const slot = ref(props.initial);
const move = computed(() => kit.value.skills[slot.value]);
const stage = ref<HTMLCanvasElement>();
const buttons = ref<HTMLElement>();
watch([stage, buttons, slot, () => props.power, () => props.skin], ([canvas, nav, i, p, tier], _, cleanup) => {
  if (!canvas || !nav) return;
  const stop = previewSpell(canvas, nav.querySelectorAll('canvas'), p, i, tier);
  if (stop) cleanup(stop);
}, { flush: 'post' });
</script>

<template>
  <section class="growthStage spellStage">
    <canvas ref="stage" class="portraitArt" role="img" :aria-label="hero.alias + ' · ' + move[0] + '技能演示'"></canvas>
  </section>
  <article class="growthNotes" :key="power + '-' + slot">
    <div class="growthEyebrow">{{ hero.alias }}　/　{{ hero.ability }}</div>
    <h2>{{ move[0] }}</h2>
    <div class="moveCosts"><b>{{ move[2] }} 体力</b><b>冷却 {{ move[3] }} 秒</b></div>
    <p>{{ move[1] }}</p>
    <h3>招式详解</h3>
    <p>{{ skillNotes[power][slot] }}</p>
    <h3>实战技巧</h3>
    <p>{{ kit.playstyle }}</p>
    <p>{{ schoolHint(power) }}</p>
  </article>
  <nav ref="buttons" class="growthFoot spellButtons" aria-label="选择招式">
    <button v-for="([name], i) in kit.skills" :key="i" :data-skill="i" :aria-pressed="slot===i"
      @click="slot=i">
      <canvas width="160" height="160" aria-hidden="true"></canvas>
      <span><kbd>{{ keyLabel('qer'[i]) }}</kbd>{{ name }}</span>
    </button>
  </nav>
</template>
