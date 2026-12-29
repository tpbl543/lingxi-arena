<script setup lang="ts">
defineProps<{ coins: number; diamonds: number; fragments?: number; wallet?: boolean; either?: boolean }>();
</script>
<template>
  <span class="storeMoney">
    <span v-if="coins || wallet" title="金币" :aria-label="coins+' 金币'">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#f39923" stroke="#ffe09a" stroke-width="2"/><path fill="#fff0a2" d="m13 4-7 10h5l-1 6 8-11h-6z"/></svg>{{ coins }}
    </span>
    <template v-if="coins && diamonds && !wallet">{{ either ? '或' : '+' }}</template>
    <span v-if="diamonds || wallet" title="钻石" :aria-label="diamonds+' 钻石'">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#43bbff" d="M1 9 6 3h12l5 6-11 13Z"/><path fill="#9af3ff" d="m1 9 5-6h12l5 6zM7 9h10l-5 13z"/><path fill="white" d="m7 9 5-6 5 6Z"/></svg>{{ diamonds }}
    </span>
    <span v-if="wallet" title="灵犀碎片" :aria-label="fragments+' 灵犀碎片'">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#a485ff" d="M3 10 19 1l-5 14-10 6Zm16 4 4-2-2 8-6 3Z"/><path fill="#e2caff" d="M3 10 19 1 4 21Zm16 4 4-2-8 11Z"/></svg>{{ fragments }}
    </span>
  </span>
</template>
