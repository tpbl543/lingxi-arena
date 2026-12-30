<script setup lang="ts">
defineProps<{ coins?: number; diamonds?: number; fragments?: number; crystals?: number; wallet?: boolean; either?: boolean; gains?: { coins: number; diamonds: number } }>();
</script>
<template>
  <span class="storeMoney">
    <span v-if="coins || wallet" data-currency="coins" title="金币" :aria-label="(coins ?? '待同步')+' 金币'">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#f39923" stroke="#ffe09a" stroke-width="2"/><path fill="#fff0a2" d="m13 4-7 10h5l-1 6 8-11h-6z"/></svg>
      <small v-if="wallet">金币</small><span>{{ coins ?? '—' }}</span><em v-if="gains?.coins">+{{ gains.coins }}</em>
    </span>
    <template v-if="coins && diamonds && !wallet">{{ either ? '或' : '+' }}</template>
    <span v-if="diamonds || wallet" data-currency="diamonds" title="钻石" :aria-label="(diamonds ?? '待同步')+' 钻石'">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#43bbff" d="M1 9 6 3h12l5 6-11 13Z"/><path fill="#9af3ff" d="m1 9 5-6h12l5 6zM7 9h10l-5 13z"/><path fill="white" d="m7 9 5-6 5 6Z"/></svg>
      <small v-if="wallet">钻石</small><span>{{ diamonds ?? '—' }}</span><em v-if="gains?.diamonds">+{{ gains.diamonds }}</em>
    </span>
    <span v-if="fragments || wallet" data-currency="fragments" title="灵犀碎片" :aria-label="(fragments ?? '待同步')+' 灵犀碎片'">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#b58aff" d="M2 9 16 1l-4 13-9 7Zm13 6 8-3-2 8-8 3Z"/>
        <path fill="#eedaff" d="M2 9 16 1 3 21Zm13 6 8-3-10 11Z"/>
        <path fill="#9665f0" d="m19 3 4 5-7 3Z"/>
      </svg>
      <small v-if="wallet">灵犀碎片</small><span>{{ fragments ?? '—' }}</span>
    </span>
    <span v-if="crystals || wallet" data-currency="crystals" title="星雪结晶" :aria-label="(crystals ?? '待同步')+' 星雪结晶'">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <g fill="none" stroke="#76f5df" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path v-for="angle in [0,60,120,180,240,300]" :key="angle" :transform="'rotate('+angle+' 12 12)'" d="M12 1v11m-3-9 3 3 3-3"/>
        </g>
        <path fill="#eefffc" d="m12 6 2 4 4 2-4 2-2 4-2-4-4-2 4-2Z"/>
      </svg>
      <small v-if="wallet">星雪结晶</small><span>{{ crystals ?? '—' }}</span>
    </span>
  </span>
</template>
