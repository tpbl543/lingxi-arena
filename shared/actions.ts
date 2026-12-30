import { equipment } from './tactics.ts';
import type { Mode } from './protocol.ts';

// IDs are part of the replay format. Leave existing IDs in place when adding
// actions. The scope is a coarse admission check; the simulation still decides
// whether a cast, purchase or interaction actually succeeds.
type Scope = 'battle' | 'shop' | Mode;
type Action = { key: string; code: number; scope: Scope };
const byName = new Map<string, Action>();
const byCode: (Action | undefined)[] = [];

function register(first: number, scope: Scope, ...keys: string[]) {
  keys.forEach((key, index) => {
    const code = first + index;
    if (code >= 128 || byCode[code] || byName.has(key)) throw Error('Invalid action registration: ' + key);
    const action = { key, code, scope };
    byCode[code] = action;
    byName.set(key, action);
  });
}

register(0, 'battle', 'q', 'e', 'r', 't', ' ', 'g', '1', '2', '3');
register(9, 'shop', 'ready');
register(10, 'battle', 'storySupply');
register(11, 'spy', 'abstain', 'skipTalk');
register(13, 'spy', ...Array.from({ length: 10 }, (_, i) => 'vote' + i));
register(23, 'spy', ...Array.from({ length: 6 }, (_, i) => 'trick' + i));
const purchases = equipment.map((_, i) => 'buy' + i);
register(29, 'shop', ...purchases.slice(0, 22));
register(51, 'freight', 'deal1', 'deal2');
register(53, 'battle', 'strike');
register(54, 'shop', 'refund');
register(55, 'city', 'cityUse', 'cityOrder0', 'cityOrder1', 'cityOrder2', 'cityOrder3', 'cityOrder4', 'citySwitch');
register(62, 'dispatch', 'postUse', 'postFake');
register(90, 'dispatch', 'postPass', 'postRefuse');
// Keep the original 22 purchase codes. Reserve 64–127 for additional items.
register(64, 'shop', ...purchases.slice(22));

export const actionFor = (key: string): Readonly<Action> | undefined => byName.get(key);
export const actionKey = (code: number) => byCode[code]?.key;
export const actionCount = byName.size;
