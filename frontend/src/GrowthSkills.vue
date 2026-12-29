<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { POWERS, skillNotes } from '../../shared/powers';
import { keyLabel } from './key-settings';
import { schoolHint } from './handbook';
import { previewSpell } from './render/skill-preview';
import { skinCard, players } from './portraits';

const props = defineProps<{ power: number; skin: number; initial: number }>();
const hero = computed(() => players.find(c => c.p === props.power)!);
const kit = computed(() => POWERS[props.power]);
const slot = ref(props.initial);
const move = computed(() => kit.value.skills[slot.value]);
const stage = ref<HTMLCanvasElement>();
const replay = ref(0);
watch([stage, slot, () => props.power, replay], ([canvas, i, p], _, cleanup) => {
  if (canvas) cleanup(previewSpell(canvas, p, i));
}, { flush: 'post' });
</script>

<template>
  <section class="growthStage spellStage">
    <canvas ref="stage" width="720" height="720" :aria-label="move[0] + '技能演示'"></canvas>
    <img class="portraitArt" :src="skinCard(hero,skin).image.src" :alt="hero.alias" draggable="false">
    <button class="playAgain" @click="replay++">↻ 重播</button>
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
  <nav class="growthFoot spellButtons" aria-label="选择招式">
    <button v-for="([name], i) in kit.skills" :key="i" :data-skill="i" :aria-pressed="slot===i"
      @click="slot===i ? replay++ : slot=i">
      <kbd>{{ keyLabel('qer'[i]) }}</kbd>{{ name }}
    </button>
  </nav>
</template>
