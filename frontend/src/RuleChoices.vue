<script setup lang="ts">
const props = defineProps<{
  label: string;
  options: { value: number; text: string }[];
}>();
const selected = defineModel<number>({ required: true });

function select(event: KeyboardEvent, index: number) {
  const length = props.options.length;
  const next = (index + length) % length;
  selected.value = props.options[next].value;
  (event.currentTarget as HTMLElement).parentElement?.querySelectorAll('button')[next]?.focus();
}
</script>

<template>
  <div class="ruleChoices" role="radiogroup" :aria-label="label">
    <button
      v-for="(item, i) in options"
      :key="item.value"
      type="button"
      role="radio"
      :data-rule="item.value"
      :aria-checked="selected === item.value"
      :tabindex="selected === item.value ? 0 : -1"
      @click="selected = item.value"
      @keydown.left.up.prevent="select($event, i - 1)"
      @keydown.right.down.prevent="select($event, i + 1)"
      @keydown.home.prevent="select($event, 0)"
      @keydown.end.prevent="select($event, options.length - 1)"
    >{{ item.text }}</button>
  </div>
</template>

<style scoped>
.ruleChoices {
  display:flex;
  justify-content:center;
  gap:clamp(2px,.35vw,8px);
  width:100%;
}
button {
  flex:0 1 7.75em;
  position:relative;
  isolation:isolate;
  min-width:0;
  height:clamp(38px,2.8em,56px);
  font-weight:900;
  font-size:1.08em;
  white-space:nowrap;
  color:#cdd5eb;
}
button::before {
  content:'';
  position:absolute;
  inset:0;
  z-index:-1;
  clip-path:polygon(8% 0,100% 0,92% 100%,0 100%);
  background:#292e48;
}
button[aria-checked=true] {color:var(--ink)}
button[aria-checked=true]::before {background:var(--accent)}
button[aria-checked=false]:is(:hover,:focus-visible)::before {background:#43496b}
@media (max-height:550px) and (orientation:landscape) {
  button {height:32px}
}
</style>
