import { challenges, collection, pass, phase, shop, signAwards, unlocked,
  type FestivalPage, type Slot } from '../../shared/festival';
import type { CollectionPage } from '../../shared/collection';
import { CAST } from '../../shared/powers';
import { skinFor, type Trait } from '../../shared/skins';

export const sections = {
  featured: '推荐', skin: '角色皮肤', frame: '头像框', ink: '昵称样式', title: '称号', tasks: '活动与任务',
};
export type Section = keyof typeof sections;
type Price = { coins: number; diamonds: number };
export type Product = Price & { name: string; key: string } & (
  | { kind: Slot; id: number; index: number }
  | { kind: 'skin'; power: number; id: number; trait: Trait; bonus: number }
);

function cosmetic(kind: Slot, id: number): Product & {kind: Slot} {
  const index = shop.findIndex(([slot, item]) => slot === kind && item === id);
  return {
    key: kind + id, kind, id, name: collection[kind][id], index,
    coins: shop[index]?.[2] ?? 0, diamonds: shop[index]?.[3] ?? 0,
  };
}
const skins = CAST.flatMap(({ p }) => [1, 2, 3].map(id => ({
  kind: 'skin' as const, key: 'skin-' + p + '-' + id, power: p, id, ...skinFor(p, id)!,
})));
const paid = shop.map(([slot, id]) => cosmetic(slot, id));
// Display order is independent of the server's purchase IDs.
const featuredSkins = new Map([[0, 1], [6, 2], [18, 3], [22, 2]]);
const featured = [
  ...[...paid].sort((a, b) => Number(b.kind === 'frame') - Number(a.kind === 'frame')),
  ...skins.filter(item => featuredSkins.get(item.power) === item.id),
];

export function catalog(tab: Section, grade = 0): Product[] {
  if (tab === 'tasks') return [];
  if (tab === 'featured') return featured;
  if (tab === 'skin') return grade ? skins.filter(item => item.id === grade) : skins;
  return [...paid.filter(item => item.kind === tab),
    ...collection[tab].map((_, id) => cosmetic(tab, id)).filter(item => item.index < 0)];
}

// A skin accepts either currency. An account cosmetic charges both amounts together.
export function prices(item: Product): Price[] {
  if (!item.coins && !item.diamonds) return [];
  if (item.kind !== 'skin') return [{ coins: item.coins, diamonds: item.diamonds }];
  return [{ coins: item.coins, diamonds: 0 }, { coins: 0, diamonds: item.diamonds }]
    .filter(price => price.coins || price.diamonds);
}
export type Availability = {
  state: 'wearing' | 'owned' | 'sale' | 'locked';
  label: string;
  detail?: string;
  expires?: number;
};
const wearing: Availability = { state: 'wearing', label: '已穿戴' };
const owned: Availability = { state: 'owned', label: '已拥有' };
const sale: Availability = { state: 'sale', label: '' };

export function availability(item: Product, page: FestivalPage, book?: CollectionPage, now = book?.now ?? page.now): Availability {
  if (item.kind === 'skin') {
    if (book?.owned.some(row => row.power === item.power && row.skin === item.id))
      return book.loadouts[item.power]?.skin === item.id ? wearing : owned;
    const trial = book?.trials.find(row => row.power === item.power && row.skin === item.id && row.expires > now);
    return trial ? { state:'sale', label:'体验中', expires:trial.expires } : sale;
  }
  if (page.look[item.kind] === item.id) return wearing;
  if (unlocked(page, item.kind, item.id)) return owned;
  if (item.index >= 0) return sale;
  const award = signAwards.find(([, key, id]) => key === item.kind && id === item.id);
  if (award) return { state: 'locked', label: '连续签到 ' + award[0] + ' 天', detail: '签到达标后永久解锁' };
  if (!phase(page.now)) return { state: 'locked', label: '双旦限定', detail: '双旦庆典期间解锁' };
  const step = pass.find(([, key, id]) => key === item.kind && id === item.id);
  if (step) return { state: 'locked', label: step[0] + ' 结晶', detail: '已获得 ' + page.points + ' 星雪结晶' };
  const goal = challenges(page.stats)[item.id - 1];
  return { state: 'locked', label: '活动挑战',
    detail: goal ? goal[0] + ' · ' + Math.min(goal[1], goal[2]) + ' / ' + goal[2] : '活动期间解锁' };
}
