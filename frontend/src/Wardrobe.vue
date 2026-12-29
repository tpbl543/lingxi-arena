<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch, watchEffect, type ObjectDirective } from 'vue';
import { levelOf, starXp, titleOf, thresholds } from '../../shared/career';
import { POWERS } from '../../shared/powers';
import { modeNames } from '../../shared/modes';
import { skinIndex, skinFor, grades, traitText } from '../../shared/skins';
import type { CollectionCommand } from '../../shared/collection';
import { book, selectedPower, revision, equipped, refreshCollection, openLook, owns, pending, errorNotice,
  selectFreeTrait, serverTime, storeContext, roleRewards, type GrowthOrigin } from './loadout';
import { artUrl, players, printPortrait } from './portraits';
import { keyLabel } from './key-settings';
import { heroPicker } from './hero-picker';
import { rosterStats, health } from './handbook';
import { preferences } from './lobby';
import { pref, save } from './preferences';
import { stories } from './skin-stories';
import { localHero } from './render/mastery';
import { skillIcon } from './render/skill-preview';
import { marks } from './render/honors';
import ChallengeList from './ChallengeList.vue';
import GrowthMastery from './GrowthMastery.vue';
import GrowthSkills from './GrowthSkills.vue';
import Storefront from './Storefront.vue';
import './wardrobe.css';

const tabs = { profile: '角色资料', skills: '技能', mastery: '成长' };
const closet = ref<HTMLDialogElement>(), list = ref<HTMLElement>();
const active = ref(false), origin = ref<GrowthOrigin>('home'), tab = ref<keyof typeof tabs>('profile');
const power = ref(0), skin = ref(0), slot = ref(0), move = ref(0);
const notice = ref(''), star = ref(false), allHealth = ref(false);
const store = shallowRef<ReturnType<typeof storeContext>>();
const inRoom = computed(() => origin.value === 'draft');
const readOnly = computed(() => origin.value === 'paused');
const selected = computed(() => { void revision.value; return equipped(selectedPower.value); });
const hero = computed(() => players.find(c => c.p === power.value)!);
const kit = computed(() => POWERS[power.value]);
const story = computed(() => stories[skinIndex(power.value)]);
const item = computed(() => skinFor(power.value, skin.value)!);
const symbols = {灵能:0, 坚韧:5, 迅捷:4, 守护:10, 强攻:1, 专注:11, 狂战:2, 复苏:12, 猎手:13, 驭兽:24};
const traits = computed(() => [1,2,3].map(i => skinFor(power.value,i)!.trait));
const free = computed(() => skin.value === 0 || skin.value === 4);
const trial = computed(() => {
  void revision.value;
  return book.value?.trials.find(t => t.power === power.value && t.skin === skin.value && t.expires > serverTime());
});
const ticket = computed(() => book.value?.tickets.find(t => t.skin === skin.value && (t.power === null || t.power === power.value)));
const unlocked = computed(() => {
  void revision.value;
  return grades.map((_, i) => owns(power.value,i));
});
const usable = computed(() => unlocked.value[skin.value]);
const outfit = computed(() => { void revision.value; return equipped(power.value); });
const wearing = computed(() => outfit.value.skin === skin.value && (!free.value || outfit.value.trait === slot.value));
const complete = computed(() => [1,2,3].every(t => book.value?.owned.some(r => r.power === power.value && r.skin === t)));
const xp = computed(() => localHero(power.value)?.xp ?? 0);
const level = computed(() => levelOf(xp.value));
const progress = computed(() => {
  const n = level.value, floor = thresholds[n-1], next = thresholds[n];
  return next ? (xp.value-floor)/(next-floor)*100 : 100;
});
const vSkill: ObjectDirective<HTMLCanvasElement, number> = {
  mounted(canvas, {value}) { skillIcon(canvas, power.value, value); },
};

// Expiration only needs one wake-up, even if the player leaves the page open.
watchEffect(cleanup => {
  if (!active.value || !book.value?.trials.length) return;
  void revision.value;
  const now = serverTime();
  const next = Math.min(...book.value.trials.map(t => t.expires).filter(end => end > now));
  if (!Number.isFinite(next)) return;
  const timer = window.setTimeout(() => revision.value++, Math.min(next - now + 1, 2147483647));
  cleanup(() => window.clearTimeout(timer));
});

watch(list, (node, _, cleanup) => {
  if (!node) return;
  const picker = heroPicker(node, power.value, p => {
    choose(p);
    star.value = false;
    if (origin.value === 'home') save('growthHero', p);
  });
  picker.reveal();
  cleanup(watchEffect(() => {
    picker.levels(p => levelOf(localHero(p)?.xp ?? 0), roleRewards.value);
  }));
}, { flush: 'post' });

function choose(p: number, tier = equipped(p).skin) {
  power.value = p;
  skin.value = tier;
  slot.value = tier >= 1 && tier <= 3 ? tier - 1 : equipped(p).trait ?? 0;
  notice.value = '';
}
function previewSkin(tier: number) {
  choose(power.value, tier);
  revealSkin();
}
function revealSkin() {
  nextTick(() => closet.value?.querySelector('.growthSkin')?.scrollIntoView({block:'nearest'}));
}
function view(key: keyof typeof tabs, index = 0, unlock = false) {
  move.value = index;
  star.value = unlock;
  tab.value = key;
}
openLook.value = (p, tier, from = 'home') => {
  const last = Number(pref('growthHero', selectedPower.value));
  const pendingRole = from === 'home' ? roleRewards.value.keys().next().value : undefined;
  const target = p ?? pendingRole ?? (players.some(c => c.p === last) ? last : selectedPower.value);
  if (!skinFor(target, tier ?? 0)) return;
  origin.value = from;
  store.value = undefined;
  allHealth.value = false;
  choose(target, tier);
  view(from === 'mastery' ? 'mastery' : 'profile');
  active.value = true;
  closet.value!.showModal();
  if (tier !== undefined) revealSkin();
  if (!readOnly.value) void refreshCollection();
};
function close() {
  if (closet.value?.open) return;
  active.value = false;
  store.value = undefined;
}
function returnToHero() {
  store.value = undefined;
  revealSkin();
  nextTick(() => closet.value?.querySelector<HTMLButtonElement>('.growthClose')?.focus({ preventScroll:true }));
}
function cancel(event: Event) {
  if (store.value) { event.preventDefault(); returnToHero(); }
}
function fallback(event: Event, tier: number) {
  const image = event.target as HTMLImageElement;
  if (!image.src.startsWith('data:')) image.src = printPortrait(hero.value.index, hero.value.color, tier === 4);
}

async function send(cmd: Extract<CollectionCommand, { op: 'equip' | 'trial' | 'fragments' }>) {
  const tier = skin.value, source = origin.value;
  if (pending.value || readOnly.value) return;
  notice.value = '';
  if (cmd.op === 'equip' && !book.value) {
    if (cmd.skin !== 0 || storeContext().load) return;
    selectFreeTrait(cmd.power,cmd.trait);
    revision.value++;
    window.dispatchEvent(new Event('loadout-change'));
  } else if (!await refreshCollection(cmd)) return;
  if (!active.value || source !== origin.value || cmd.power !== power.value || tier !== skin.value) return;
  if (cmd.op === 'equip') {
    if (cmd.trait !== slot.value) return;
    if (origin.value === 'pick') window.dispatchEvent(new CustomEvent('wear-power',{ detail: cmd.power }));
    if (inRoom.value || origin.value === 'pick') closet.value?.close();
    else notice.value = '穿戴成功';
  } else if (cmd.op === 'trial' || cmd.op === 'fragments') {
    notice.value = '已开始体验，可以穿戴了';
  }
}
function startTrial() {
  const card = ticket.value;
  if (!card || !confirm('使用体验卡后立即开始计时，持续 '+card.days+' 天。确认使用？')) return;
  void send({op:'trial', power:power.value, skin:skin.value, ticket:card.ticket});
}
function spend() {
  if (confirm('使用 5 个灵犀碎片立即开始 3 天体验？'))
    void send({request:crypto.randomUUID(), op:'fragments', power:power.value});
}
watch(book, (page, old) => { if (!page && old) closet.value?.close(); });
</script>

<template>
  <Teleport defer to="#pickSkin">
    <div class="pickLabel">出战皮肤　·　{{ skinFor(selectedPower,selected.skin)?.name }}
      <small>{{ selected.trait!=null ? traitText[skinFor(selectedPower,selected.trait+1)!.trait] : '点击选择属性' }}</small>
    </div>
    <div class="skinChoices">
      <button v-for="(label,i) in grades" :key="i" :aria-pressed="selected.skin===i" @click="openLook?.(selectedPower,i,'pick')">
        <img :src="artUrl(selectedPower,i)" alt=""><span>{{ label }}</span>
      </button>
    </div>
  </Teleport>
  <Teleport to="body">
    <dialog ref="closet" class="costumeDialog" id="closet" :class="{growthView:!store}"
      :aria-label="store ? '商店' : inRoom ? '角色衣橱' : '角色成长'" @close="close" @cancel="cancel">
      <template v-if="store">
        <button class="close" aria-label="返回角色成长" @click="returnToHero">×</button>
        <div class="growthShop" @click="($event.target as Element).closest('[data-action=accounts]') && closet?.close()">
          <Storefront v-bind="store" :power="power" :initial-skin="skin" :tasks="false" :celebrate="false"/>
        </div>
      </template>
      <div v-else-if="active" class="growthPage" :class="{compactCloset:inRoom}" :style="{'--hero':hero.color}">
        <header class="growthBar">
          <h1><svg viewBox="0 0 24 24"><path :d="marks[power]"/></svg>{{ inRoom ? '角色衣橱' : '角色成长' }}</h1>
          <nav v-if="!inRoom" aria-label="角色栏目">
            <button v-for="(label,key) in tabs" :key="key" :data-section="key" :class="{hasReward:key==='profile' && !readOnly && roleRewards.has(power)}" :aria-pressed="tab===key" @click="view(key)">{{ label }}</button>
          </nav>
          <button class="growthClose" aria-label="返回" @click="closet?.close()">×</button>
        </header>
        <aside v-if="!inRoom" ref="list" class="heroPicker growthList"></aside>
        <GrowthSkills v-if="tab==='skills'" :key="'skill'+power" :power="power" :skin="skin" :initial="move"/>
        <GrowthMastery v-else-if="tab==='mastery'" :key="'level'+power" :power="power" :star="star"/>
        <template v-else>
          <section class="growthStage portraitStage">
            <img :key="power*5+skin" class="wardPrint" :src="artUrl(power,skin)" :alt="hero.alias+' · '+item.name"
              draggable="false" @error="fallback($event,skin)">
            <div class="growthName">
              <span>NO. {{ String(hero.index+1).padStart(2,'0') }}　/　{{ grades[skin] }}</span>
              <h2>{{ hero.alias }}</h2>
              <b>{{ hero.ability }}</b>
            </div>
            <button v-if="!inRoom" class="growthLevel" @click="view('mastery')">
              <b>Lv.{{ level }}　{{ titleOf(level) }}</b><span>{{ xp }} 熟练度</span>
              <span class="growthGauge"><i :style="{width:progress+'%'}"></i></span>
            </button>
          </section>
          <article :key="power" class="growthNotes">
            <template v-if="!inRoom">
              <ChallengeList v-if="!readOnly && roleRewards.has(power)" :events="roleRewards.get(power)!" compact/>
              <div class="growthEyebrow">{{ kit.type }}　/　{{ kit.role }}</div>
              <p class="bio">{{ story[0] }}</p>
              <div class="profileHeader">
                <h3>基础属性</h3>
                <button :aria-expanded="allHealth" @click="allHealth=!allHealth">{{ modeNames[preferences.mode] }} · 各模式生命 {{ allHealth?'▴':'▾' }}</button>
              </div>
              <div class="growthStats" v-html="rosterStats(power,preferences.mode)"></div>
              <div v-if="allHealth" class="modeHealth">
                <span v-for="[name,get] in health" :key="name">{{ name }} <b>{{ get(power) }}</b></span>
              </div>
              <div class="moveLinks">
                <button v-for="([name],i) in kit.skills" :key="i" :data-move="i" @click="view('skills',i)">
                  <canvas width="96" height="96" v-skill="i" aria-hidden="true"></canvas>
                  <span><kbd>{{ keyLabel('qer'[i]) }}</kbd>{{ name }}</span>
                </button>
              </div>
            </template>
            <h2 v-else>{{ hero.alias }}</h2>
            <div class="growthSkin">
              <h3>{{ item.name }} <small v-if="skin || complete">{{ skin ? grades[skin] : hero.alias }}{{ complete?' · 签名卡':'' }}</small></h3>
              <p v-if="!inRoom">{{ story[1][skin] }} {{ story[2][skin] }}{{ skin===4 ? ' · '+story[3] : '' }}</p>
              <p v-if="skin===4 && !usable" class="highlight">Lv.100 · {{ starXp.toLocaleString('en-US') }} 熟练度解锁</p>
              <p v-if="trial">体验至 {{ new Date(trial.expires).toLocaleString() }}</p>
              <div v-if="free" class="traitChoices" role="group" aria-label="选择出战属性">
                <button v-for="(trait,i) in traits" :key="i" :aria-pressed="slot===i" @click="slot=i">
                  <svg viewBox="0 0 24 24"><path :d="marks[symbols[trait]]"/></svg>{{ trait }}
                </button>
              </div>
              <div class="traitBonus"><b>{{ traits[slot] }} · {{ traitText[traits[slot]] }}</b><span v-if="item.bonus">对局金币 +{{ item.bonus }}%</span></div>
              <div v-if="!usable && !readOnly && !inRoom" class="trialButtons">
                <button v-if="ticket" :disabled="pending" @click="startTrial">使用 {{ ticket.days }} 天体验卡</button>
                <button v-if="skin===2 && book" :disabled="pending || book.fragments<5" @click="spend">5 碎片体验 3 天</button>
              </div>
            </div>
          </article>
          <div class="growthFoot growthLoadout">
            <nav class="skinChoices" id="tierSelect" aria-label="角色皮肤">
              <button v-for="(label,i) in grades" :key="power*5+i" :aria-pressed="i===skin"
                @click="previewSkin(i)">
                <img :src="artUrl(power,i)" @error="fallback($event,i)" alt="" draggable="false">
                <span>{{ label }}<em v-if="i"> · {{ skinFor(power,i)?.name }}</em></span>
                <b v-if="unlocked[i] && outfit.skin===i" class="wornMark" aria-label="当前穿戴">✓</b>
                <svg v-else-if="!unlocked[i]" class="tierLock" viewBox="0 0 24 24" aria-label="未解锁">
                  <path d="M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>
                </svg>
              </button>
            </nav>
            <div class="growthAction">
              <span v-if="errorNotice || notice" role="status">{{ errorNotice || notice }}</span>
              <button v-if="readOnly" @click="closet?.close()">返回帮助</button>
              <button v-else-if="errorNotice && !book" @click="refreshCollection()">重新同步</button>
              <button v-else-if="usable" class="wearNow" :disabled="pending || wearing" @click="send({op:'equip',power,skin,trait:slot})">
                {{ wearing ? '已穿戴' : outfit.skin === skin ? '保存属性' : '穿戴' }}
              </button>
              <button v-else-if="inRoom" disabled>尚未解锁</button>
              <button v-else-if="skin===4" @click="view('mastery',0,true)">查看成长条件</button>
              <button v-else class="visitShop" @click="store=storeContext()">前往商店 ↗</button>
            </div>
          </div>
        </template>
      </div>
    </dialog>
  </Teleport>
</template>
