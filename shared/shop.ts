import type { Battle, Fighter } from './battle.ts';
import { equipment } from './tactics.ts';

type Receipt = { item: number; price: number; hp: number; at?: number; count?: number };
export type Receipts = Record<number, Receipt[]>;

// Both phases advance towards increasing time. The countdown ends at zero and
// its receipts are cleared before the first combat input. Round off tick noise.
function fresh(receipt: Receipt, now: number) {
  if (receipt.at == null) return false;
  const age = now - receipt.at;
  return age >= 0 && age < 1 - 1e-9;
}

export function refundable(b: Battle, f: Fighter, clock: number) {
  const last = b.refunds?.[f.id]?.at(-1);
  if (!last || !f.human || f.dead || b.rank || b.pauseRound || !fresh(last, clock ? -clock : b.time)) return;
  if (f.gear[last.item] !== last.count || f.hp <= last.hp) return;
  return last;
}

export function shopOrder(b: Battle, f: Fighter, key: string, clock = 0) {
  const receipts = b.refunds;
  const now = clock ? -clock : b.time;
  if (key === 'refund') {
    if (!receipts) return;
    // Older hosts replay countdown receipts with pre-purchase HP. Keep their
    // exact state for digest checks, without offering a timed action in the UI.
    const last = b.timedRefund ? refundable(b, f, clock) : clock && receipts[f.id]?.at(-1);
    if (!last) return;
    receipts[f.id].pop();
    f.gear[last.item]--;
    f.gold += last.price;
    b.resetLoadout(f);
    // Never roll combat damage or healing back to a previous health snapshot.
    f.hp = Math.min(f.max, b.timedRefund ? f.hp - last.hp : last.hp);
    b.text(f, '撤回 ' + equipment[last.item].name, '#ffdc77');
    return;
  }
  if (!/^buy\d{1,2}$/.test(key)) return;
  const item = Number(key.slice(3));
  const { gold, hp } = f;
  if (!b.purchase(f, item) || !receipts) return;
  const price = gold - f.gold;
  if (b.timedRefund) {
    const list = receipts[f.id] ??= [];
    while (list.length && !fresh(list[0], now)) list.shift();
    list.push({ item, price, hp: f.hp - hp, at: now, count: f.gear[item] });
  } else if (clock) {
    (receipts[f.id] ??= []).push({ item, price, hp });
  }
}
