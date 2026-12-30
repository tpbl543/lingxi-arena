<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch, type ObjectDirective } from 'vue';
import { emptyStats, plain, titles, type FestivalPage } from '../../shared/festival';
import { grades, traitText } from '../../shared/skins';
import { fragmentTrial } from '../../shared/collection';
import { book, confirmFragmentTrial, errorNotice, pending, refreshCollection, revision,
  serverTime, tasksPending, useTrialExpiry } from './loadout';
import { artUrl, fillCanvas, players } from './portraits';
import { portraitRing } from './render/regalia';
import { celebration, type LoadFestival } from './festival';
import { availability, catalog, prices, sections, type Section, type Product } from './store-catalog';
import StoreMoney from './StoreMoney.vue';
import StoreActivities from './StoreActivities.vue';
import './storefront.css';

const props = defineProps<{ power: number; name: string; load: LoadFestival | null; tasks: boolean; celebrate: boolean; initialSkin?: number }>();
const section = ref<Section>(props.initialSkin != null ? 'skin' : props.tasks ? 'tasks' : 'featured');
const grade = ref(0);
const products = computed(() => catalog(section.value, grade.value));
const selected = shallowRef<Product>();
const grid = ref<HTMLElement>(), stage = ref<HTMLElement>();
const page = shallowRef<FestivalPage>({
  now: Date.now(), points: 0, stats: emptyStats(), look: plain(), coins: 0, diamonds: 0, owned: [],
  year: { games: 0, kills: 0, mvp: 0, wins: 0, losses: 0, peak: 0 },
});
const loaded = ref(false), syncing = ref(false), failed = ref(false), notice = ref('');
const busy = computed(() => syncing.value || pending.value);
useTrialExpiry(() => section.value !== 'tasks');
const offers = computed(() => {
  void revision.value;
  const now = serverTime();
  return products.value.map(item => ({ item, status: availability(item, page.value, book.value, now) }));
});
const current = computed(() => offers.value.find(offer => offer.item === selected.value)?.status);
const wearingTrial = computed(() => selected.value?.kind === 'skin' &&
  book.value?.loadouts[selected.value.power]?.skin === selected.value.id);
const preview = computed(() => {
  const item = selected.value, look = page.value.look;
  return item && item.kind !== 'skin' ? { ...look, [item.kind]: item.id } : look;
});
const hero = players.find(card => card.p === props.power) ?? players[0];
const aliases = new Map(players.map(card => [card.p, card.alias]));
const icons: Record<Section, string> = {
  featured: 'm12 2 3 6.6 7 1-5 5 1.2 7-6.2-3.5-6.2 3.5 1.2-7-5-5 7-1Z',
  skin: 'm8 3-6 3 2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0Z',
  frame: 'M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6M9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0M7 17q5-6 10 0',
  ink: 'M4 5V3h16v2M12 3v18m-4 0h8M3 10h3m-3 4h3m12-4h3m-3 4h3',
  title: 'm2 6 5 4 5-7 5 7 5-4-3 11H5Zm4 15h12',
  tasks: 'M8 5H4v16h16V5h-4M8 3h8v4H8zM8 14l3 3 5-6',
};
const vFrame: ObjectDirective<HTMLElement, number> = {
  mounted(el, { value }) { paintFrame(el, value); },
  updated(el, { value, oldValue }) { if (value !== oldValue) paintFrame(el, value); },
};
function paintFrame(el: HTMLElement, id: number) {
  el.innerHTML = portraitRing(id);
  fillCanvas(el.querySelector('canvas')!, hero, true);
}
function select(product: Product) {
  notice.value = '';
  selected.value = product;
}
watch(products, items => {
  grid.value?.scrollTo(0, 0);
  notice.value = '';
  selected.value = items[0];
}, { immediate: true });
watch(book, data => {
  if (!data || (loaded.value && data.now < page.value.now)) return;
  if (data.crystals !== page.value.points) loaded.value = false;
  page.value = { ...page.value, coins: data.coins, diamonds: data.diamonds, points:data.crystals,
    milestones: data.milestones, now: data.now };
}, { immediate: true });
async function sync(action: 'festival' | 'buy' | 'equip', item?: Product) {
  if (!props.load || syncing.value || item?.kind === 'skin') return;
  syncing.value = true;
  notice.value = '';
  try {
    const args = !item ? {} : action === 'buy' ? { id: item.index } : { look: preview.value };
    page.value = await props.load(action, args);
    loaded.value = true;
    failed.value = false;
    if (item && item === selected.value) notice.value = action === 'buy' ? '购买成功' : '装扮已保存';
  } catch (e) {
    failed.value = action === 'festival';
    notice.value = e instanceof Error ? e.message : '同步失败，请重试';
  } finally {
    syncing.value = false;
  }
}
async function buyOrWear(item: Product, method?: 'coins' | 'diamonds') {
  if (!props.load || busy.value || failed.value || item !== selected.value) return;
  if (item.kind !== 'skin') return sync(method ? 'buy' : 'equip', item);
  const { power, id: skin } = item;
  notice.value = '';
  const ok = await refreshCollection(method ? { op: 'buy', power, skin, currency: method }
    : { op: 'equip', power, skin, trait: skin - 1 });
  if (selected.value === item) notice.value = ok ? (method ? '购买成功' : '已穿戴') : errorNotice.value;
}
async function trySkin(item: Product) {
  if (busy.value || !props.load || item !== selected.value || item.kind !== 'skin' || item.id !== fragmentTrial.skin) return;
  const command = confirmFragmentTrial(item.power);
  if (!command) return;
  notice.value = '';
  const ok = await refreshCollection(command);
  if (selected.value === item) notice.value = ok ? '已开始体验' : errorNotice.value;
}
function affordable(price: { coins: number; diamonds: number }) {
  return page.value.coins >= price.coins && page.value.diamonds >= price.diamonds;
}
function loadCatalog() {
  if (!loaded.value && !failed.value) void sync('festival');
}
watch(section, tab => {
  if (tab !== 'tasks') loadCatalog();
});
function retry() {
  if (failed.value) void sync('festival');
  if (!book.value) void refreshCollection();
}
onMounted(async () => {
  if (props.initialSkin != null) {
    const target = products.value.find(item => item.kind === 'skin' && item.power === props.power && item.id === props.initialSkin);
    if (target) {
      select(target);
      await nextTick();
      grid.value?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' });
    }
  }
  if (props.load) {
    void refreshCollection();
    if (!props.tasks || props.celebrate) await sync('festival');
  }
  if (props.celebrate && stage.value) celebration(stage.value, props.name, props.power, page.value, () => {});
});
</script>

<template>
  <div ref="stage" class="storefront">
    <header class="storeBar">
      <h2><svg viewBox="0 0 24 24"><path :d="section === 'tasks' ? icons.tasks : 'M4 8h16l1.5 13h-19zM8 10V7a4 4 0 0 1 8 0v3'"/></svg>{{ section === 'tasks' ? '活动与任务' : '商店' }}</h2>
      <StoreMoney v-if="load && book" class="purse" wallet :coins="page.coins" :diamonds="page.diamonds"
        :fragments="book.fragments" :crystals="page.points" />
      <span v-else-if="load && busy">正在同步…</span>
      <button v-else-if="load" @click="retry">余额同步失败 · 重试</button>
      <button v-else class="storeLogin" data-action="accounts">注册 / 登录</button>
    </header>
    <nav aria-label="商品分类">
      <button v-for="(label, key) in sections" :key="key" :data-tab="key" :aria-pressed="section === key"
        :class="{pending: key === 'tasks' && tasksPending}" @click="section = key">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons[key]"/></svg>{{ label }}
      </button>
    </nav>
    <StoreActivities v-if="section === 'tasks'" :name="name" :power="power" :page="page" :logged-in="!!load"
      :failed="failed" :busy="busy" @retry="retry" @catalog="loadCatalog" />
    <template v-else-if="selected && current">
      <section class="catalog">
        <div class="catalogHeading">
          <h3>{{ sections[section] }}</h3><span>{{ products.length }} 件</span>
          <div v-if="section === 'skin'" class="skinGrades" role="group" aria-label="筛选品质">
            <button v-for="(label,i) in ['全部',...grades.slice(1,4)]" :key="i" :aria-pressed="grade === i" @click="grade = i">{{ label }}</button>
          </div>
        </div>
        <div ref="grid" class="productGrid">
          <button v-for="{item,status} in offers" :key="item.key" class="productTile" :data-inspect="item.kind === 'skin' ? item.power : undefined" :data-slot="item.kind" :data-item="item.id"
            :data-index="item.kind === 'skin' ? undefined : item.index" :aria-pressed="selected.key === item.key" @click="select(item)">
            <img v-if="item.kind === 'skin'" loading="lazy" class="portraitArt" :src="artUrl(item.power, item.id)" :alt="aliases.get(item.power)" />
            <span v-else-if="item.kind === 'frame'" v-frame="item.id" class="frameSwatch" aria-hidden="true"></span>
            <span v-else-if="item.kind === 'ink'" class="ename inkSwatch" :data-ink="item.id" aria-hidden="true">灵犀</span>
            <svg v-else class="titleSwatch" viewBox="0 0 112 70" aria-hidden="true">
              <path fill="#f7c678" d="M5 32 35 38 49 56 19 50l9-4Zm102 0-30 6-14 18 30-6-9-4Z"/>
              <path fill="#946139" stroke="#ffe49c" stroke-width="3" d="m56 4 22 16-5 26-17 15-17-15-5-26Z"/>
              <path fill="#ffe7a7" d="m56 12 6 13 12 4-12 5-6 15-6-15-12-5 12-4Z"/>
            </svg>
            <span class="productCaption">
              <b>{{ item.name }}</b>
              <small v-if="status.label">{{ status.label }}</small>
              <StoreMoney v-else :coins="item.coins" :diamonds="item.diamonds" :either="item.kind === 'skin'" />
            </span>
          </button>
        </div>
      </section>
      <aside class="productPreview" :data-slot-preview="selected.kind" :aria-label="selected.name + '预览'">
        <div class="productStage" :key="selected.key">
          <img v-if="selected.kind === 'skin'" :data-inspect="selected.power" :src="artUrl(selected.power, selected.id)" class="portraitArt" :alt="selected.name"/>
          <template v-else>
            <div v-frame="preview.frame" class="previewFrame" aria-hidden="true"></div>
            <b class="ename" :data-ink="preview.ink">{{ name }}</b>
            <span v-if="preview.title" class="gilt">{{ titles[preview.title] }}</span>
          </template>
        </div>
        <div class="productInfo">
          <small>{{ selected.kind === 'skin' ? aliases.get(selected.power) + ' · ' + grades[selected.id] : sections[selected.kind] }}</small>
          <h3>{{ selected.name }}</h3>
          <p v-if="selected.kind === 'skin'">{{ traitText[selected.trait] }} · 对局金币 +{{ selected.bonus }}%</p>
          <p v-else-if="current.detail">{{ current.detail }}</p>
          <p v-else>{{ selected.kind === 'frame' ? '所有出战角色共用' : selected.kind === 'ink' ? '改变昵称的显示样式' : '展示在玩家昵称下方' }}</p>
          <p v-if="current.expires" class="trialUntil">体验至 {{ new Date(current.expires).toLocaleString() }}</p>
        </div>
        <div class="storeActions">
          <output role="status">{{ notice }}</output>
          <button v-if="failed || (load && !book && !busy)" @click="retry">重新同步</button>
          <button v-else-if="current.state === 'owned'" data-equip :disabled="busy" @click="buyOrWear(selected)">立即穿戴</button>
          <button v-else-if="current.state !== 'sale'" disabled>{{ current.label }}</button>
          <button v-else-if="!load" data-action="accounts">
            登录购买 <StoreMoney :coins="selected.coins" :diamonds="selected.diamonds" :either="selected.kind === 'skin'" />
          </button>
          <template v-else>
            <button v-if="current.expires" data-equip :disabled="busy || wearingTrial" @click="buyOrWear(selected)">
              {{ wearingTrial ? '体验中 · 已穿戴' : '穿戴体验皮肤' }}
            </button>
            <button v-else-if="selected.kind === 'skin' && selected.id === fragmentTrial.skin && book"
              data-fragment-trial :disabled="busy || book.fragments < fragmentTrial.cost" @click="trySkin(selected)">
              {{ book.fragments < fragmentTrial.cost ? '还差 ' + (fragmentTrial.cost - book.fragments) + ' 片' : '兑换体验' }} · {{ fragmentTrial.days }} 天
              <StoreMoney :fragments="fragmentTrial.cost" />
            </button>
            <button v-for="cost in prices(selected)" :key="cost.coins" data-confirm :disabled="busy || !affordable(cost)"
              @click="buyOrWear(selected, cost.coins ? 'coins' : 'diamonds')">
              {{ busy ? '同步中…' : !affordable(cost) ? '余额不足' : current.expires ? '永久购买' : '确认购买' }}
              <StoreMoney :coins="cost.coins" :diamonds="cost.diamonds" />
            </button>
          </template>
        </div>
      </aside>
    </template>
  </div>
</template>
