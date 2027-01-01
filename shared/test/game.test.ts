import { Streams } from '../simulation/random.ts';
import { allowsQueue, modeNames, isMode } from '../modes.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arenas, layout, WORLD, HALF, spawns, laneY, supportsMap } from '../maps.ts';
import { Battle, baseHealth, distance } from '../battle.ts';
import { POWERS, LEVELS, CAST, basicDamage, basicRange, basicInterval, baseMoveSpeed } from '../powers.ts';
import { undercover } from '../undercover.ts';
import { equipment } from '../tactics.ts';
import { capacity, packInput, unpackInput, type Input } from '../protocol.ts';
import { encodeWorld, fighterFields } from '../snapshot.ts';
const standardMaps = arenas.map((_, i) => i).filter(i => supportsMap('solo', i));
function cleanInput(keys: string[]) {
  return unpackInput(
    packInput({ keys, casts: {}, mx: 0, my: 0, attack: false, sprint: false, interact: false, aim: null }),
  );
}
function duel(p = 0, other = 0) {
  // 在创建选手时确定对手，避免更换能力后保留随机角色的生命上限。
  const b = new Battle(p, 1, undefined, null, { seats: [null, { p: other }] });
  b.fighters.length = 2;
  b.blocks = [];
  b.items = [];
  const [me, target] = b.fighters;
  Object.assign(me, { x: 1000, y: 1000 });
  Object.assign(target, { x: 1130, y: 1000, human: false, think: 100 });
  b.drop({ x: 1080, y: 1100 }, 'hp');
  return { b, me, target };
}
function advance(b: Battle, n = 30, input?: Partial<Input>) {
  for (let i = 0; i < n; i++) b.step(1 / 60, input);
}
test('原地按住冲刺不消耗体力，移动冲刺每秒消耗 10 点且保留 42% 加速', () => {
  const { b, me } = duel();
  advance(b, 30, { sprint: true });
  assert.equal(me.energy, 100);
  advance(b, 1, { mx: -1 });
  const speed = me.vx;
  advance(b, 60, { mx: -1, sprint: true });
  assert.ok(Math.abs(me.energy - 90) < 1e-6);
  assert.ok(Math.abs(me.vx - speed * 1.42) < 1e-6);
});
test('25 种能力的 75 个技能均可释放，扣除体力并进入冷却', () => {
  assert.equal(POWERS.length, 25);
  for (const [i, p] of POWERS.entries()) {
    assert.equal(p.skills.length, 3);
    for (const [j, s] of p.skills.entries()) {
      const { b, me, target } = duel(i, 1);
      advance(b, 12);
      assert.ok(b.cast(me, j, target), s[0]);
      assert.equal(me.energy, 100 - s[2]);
      assert.equal(me.cd[j], s[3]);
      assert.ok(!b.cast(me, j, target));
      if (j === 2) {
        assert.ok(!b.fx.some(e => e.type === 'sigil' || e.type === 'spell'));
        advance(b, 34);
      }
      assert.ok(b.fx.some(e => e.type === 'spell' && e.msg === i * 3 + j), s[0]);
      assert.deepEqual(b.fx.filter(e => e.type === 'sigil' && e.subject === me.id).map(e => e.msg), [i * 3 + j], s[0]);
      advance(b, j === 2 ? 6 : 40);
      for (const f of b.fighters) assert.ok([f.x, f.y, f.hp, f.energy].every(Number.isFinite));
    }
  }
});
for (const awakened of [false, true]) {
  test(`灵响${awakened ? '觉醒后' : '普通状态下'}移形交换位置并减速 1 秒，不造成伤害或触发受击`, () => {
    const { b, me, target } = duel(14);
    if (awakened) {
      me.charge = 100;
      b.awaken(me);
      assert.ok(me.awake);
    }
    target.y += 50;
    const pos = [me.x, me.y], dest = [target.x, target.y];
    const { hp, lastHurt } = target;
    assert.ok(b.cast(me, 0, target));
    assert.deepEqual([me.x, me.y], dest);
    assert.deepEqual([target.x, target.y], pos);
    assert.equal(me.ghost, 0.33);
    assert.equal(target.slow, 1);
    assert.equal(target.hp, hp);
    assert.equal(target.lastHurt, lastHurt);
    assert.equal(target.flash, 0);
    assert.equal(me.total, 0);
    assert.equal(me.charge, 0);
    assert.equal(target.charge, 0);
  });
}
test('灵响大招错位仍会对目标造成伤害', () => {
  const { b, me, target } = duel(14);
  const hp = target.hp;
  assert.ok(b.cast(me, 2, target));
  advance(b, 35);
  assert.ok(target.hp < hp);
  assert.ok(me.total > 0);
});
test('镜花水月可以从各类对手借用三个技能', () => {
  for (let p = 0; p < POWERS.length; p++)
    for (let k = 0; k < 3; k++) {
      if (p === 7) continue;
      const { b, me, target } = duel(7, p);
      assert.ok(b.cast(me, k, target));
      advance(b);
      assert.equal(me.p, 7);
      assert.equal(me.energy <= 100, true);
    }
});
test('击碎补给箱、过载、觉醒、进化', () => {
  const b = new Battle(0, 2),
    me = b.me;
  const box = b.blocks.find((v) => v.type === 'box'),
    prev = b.items.length;
  assert.ok(box);
  b.smash(box, 200, me);
  assert.equal(box.hp, 0);
  assert.equal(b.items.length, prev + 1);
  me.energy = 0;
  b.cast(me, 0, box);
  assert.ok(me.over > 0);
  me.charge = 100;
  me.cd[2] = 9;
  b.awaken(me);
  assert.ok(me.awake);
  assert.equal(me.over, 0);
  assert.equal(me.cd[2], 0);
  me.total = 140;
  advance(b, 1);
  assert.equal(me.level, 1);
});
test('火焰引燃藤蔓并形成火龙卷，引力改变弹道', () => {
  const { b, me, target } = duel();
  const vine = b.zone(target, me, 160, 2, 'thorn', 2),
    wind = b.zone(me, me, 148, 2, 'wind', 4);
  b.zone(me, me, 105, 2, 'fire', 6);
  b.tickZones(0.15);
  assert.ok(wind.lit);
  assert.ok(!b.fields.includes(vine));
  b.zone(me, { x: 1000, y: 1060 }, 100, 2, 'gravity', 2);
  b.shoot(me, 0);
  b.moveShots(0.016);
  assert.ok(b.shots[0].vy > 0);
});
test('吞噬积累能量，再反击', () => {
  const { b, me, target } = duel(6);
  b.cast(me, 0, target);
  b.shoot(target, Math.PI);
  advance(b, 10);
  assert.equal(me.stock, 1);
  b.cast(me, 1, target);
  assert.equal(me.stock, 0);
  assert.equal(b.shots.length, 4);
});
test('隐身躲避锁定，感官洞察可反制', () => {
  const { b, me, target } = duel(11, 15);
  b.cast(target, 1, me);
  assert.equal(b.targets(me).length, 0);
  b.cast(me, 1, target);
  assert.equal(b.targets(me)[0], target);
});
test('回溯恢复位置和生命', () => {
  const { b, me, target } = duel(16);
  advance(b, 180, { mx: 1 });
  me.hp = 40;
  assert.ok(me.x > 1500);
  b.cast(me, 0, target);
  assert.ok(me.x < 1030);
  assert.equal(me.hp, 40 + me.max * 0.25);
});
test('五档难度各跑完一局，七名 AI 能移动且有唯一名次', () => {
  for (const l of LEVELS.keys()) {
    const b = new Battle(0, l);
    assert.equal(new Set(b.fighters.map((v) => v.p)).size, 8);
    const initial = b.fighters.slice(1).map((v) => ({ x: v.x, y: v.y }));
    advance(b, 130);
    assert.ok(initial.every((v, i) => distance(v, b.fighters[i + 1]) > 0));
    for (let i = 0; i < 6600 && !b.rank; i++) {
      b.step(1 / 30, { attack: true, keys: b.me.energy >= 22 && !b.me.cd[0] ? ['q'] : [] });
    }
    assert.ok(b.rank != null && b.rank > 0 && b.rank <= 8);
  }
});
test('玩家胜利和失败都会结算', () => {
  let { b, me, target } = duel();
  b.hit(target, me, 1000);
  advance(b, 1);
  assert.equal(b.rank, 1);
  ({ b, me, target } = duel());
  b.hit(me, target, 1000);
  advance(b, 1);
  assert.equal(b.rank, 2);
});
test('休闲保留七种模式，死亡退件加入竞技和练习', () => {
  const modes = Object.keys(modeNames).filter(isMode);
  assert.deepEqual(modes.filter(m => allowsQueue(m, true)), modes.filter(m => m !== 'duel' && m !== 'dispatch'));
  assert.deepEqual(modes.filter(m => allowsQueue(m, false)), ['bomb', 'tower', 'freight', 'duel', 'dispatch', 'city']);
});
test('统一选角覆盖二十五组搭配，五档难度各自覆盖八名选手', () => {
  assert.equal(CAST.length, 25);
  assert.equal(new Set(CAST.map(c => c.p)).size, 25);
  for (const { p } of CAST) {
    for (const level of LEVELS.keys()) {
      const match = new Battle(p, level, () => {}, CAST);
      assert.equal(match.me.p, p);
      assert.equal(new Set(match.fighters.map((f) => f.name)).size, 8);
      assert.ok(match.fighters.every((f) => f.p === f.profile.p && (f.profile.alias || f.profile.ability) === f.name));
      advance(match, 200, { attack: true });
      assert.ok(match.fighters.every((f) => Number.isFinite(f.x + f.y + f.hp)));
    }
  }
});
test('心灵引擎牵引补给、定住弹幕，千丝万缕拉人，魔高万丈强化攻防', () => {
  const mind = duel(18);
  mind.me.hp = 55;
  mind.b.cast(mind.me, 1, mind.target);
  advance(mind.b, 1);
  assert.equal(mind.me.hp, 91);
  mind.b.cast(mind.me, 2, mind.target);
  advance(mind.b, 35);
  mind.b.shoot(mind.target, Math.PI);
  const x = mind.b.shots[0].x;
  mind.b.moveShots(0.04);
  assert.equal(mind.b.shots[0].x, x);
  const web = duel(19);
  web.b.cast(web.me, 0, web.target);
  advance(web.b, 7);
  assert.ok(distance(web.me, web.target) < 115);
  const rage = duel(20);
  rage.b.cast(rage.me, 2, rage.target);
  advance(rage.b, 35);
  assert.ok(rage.me.fury > 0);
  rage.b.hit(rage.me, rage.target, 10);
  assert.ok(rage.me.hp > 175);
});
test('角色模式按人物名识别选手，自定名称不改变绑定的超能力', () => {
  const cards = CAST.map((entry) => ({ ...entry }));
  assert.deepEqual(cards.map(({ alias, ability }) => [alias, ability]), [
    ['夏一跳', '翻天覆地'], ['唐不甩', '吞噬天地'], ['骆泽', '镜花水月'],
    ['夏娃', '心灵引擎'], ['柯格勃', '暴力无双'], ['马赫', '神行鬼步'],
    ['梅丽莎', '千丝万缕'], ['麦蛇伦', '魔高万丈'], ['柳生变', '八极拳'],
    ['夏天', '百步穿杨'], ['乌冬', '分身'], ['夏萝可', '君临百兽'],
    ['卓热', '火焰召唤'], ['辛烈', '雷电召唤'], ['花枝', '植物召唤'],
    ['青空羽鹤', '风舞苍穹'], ['寒鸦', '千年极寒'], ['铁块', '钢铁之躯'],
    ['能咪', '显微之瞳'], ['白尼', '探囊取命'], ['游侠', '断罪之枪'],
    ['灵响', '物换星移'], ['零', '无人之境'], ['薄荷', '时迁'],
    ['夜雾重', '形影相调'],
  ]);
  assert.deepEqual(cards.map(card => card.p), [
    0, 6, 7, 18, 5, 4, 19, 20, 21, 22, 23, 24, 1, 2, 3, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17,
  ]);
  for (const { p, alias } of cards) assert.equal(new Battle(p, 1, () => {}, cards).me.name, alias);
  cards[0].alias = '自定名称';
  const custom = new Battle(0, 1, () => {}, cards);
  assert.equal(custom.me.name, '自定名称');
  assert.equal(custom.me.profile.ability, '翻天覆地');
  assert.ok(custom.enemies(custom.me).every((f) => f.name === (f.profile.alias || f.profile.ability)));
});

function teamBattle(mode: 'tower' | 'bomb', size = 3) {
  return new Battle(0, 1, () => {}, CAST, {
    mode,
    size,
    openingCarrier: 0,
    seats: Array.from({ length: 2 * size }, () => ({ p: 0 })),
  });
}
test('两种队战各支持 3v3、5v5，友军不受伤害且不挡子弹', () => {
  for (const mode of ['bomb', 'tower'] as const)
    for (const size of [3, 5]) {
      const b = teamBattle(mode, size);
      assert.equal(b.fighters.length, size * 2);
      assert.equal(b.enemies(b.me).length, size);
      assert.equal(b.hit(b.fighters[2], b.me, 100), false);
      const [f, e, mate] = b.fighters;
      Object.assign(f, { x: 860, y: 865 });
      Object.assign(mate, { x: 920, y: 865 });
      Object.assign(e, { x: 991, y: 865 });
      b.blocks = [];
      b.shoot(f, 0);
      for (let i = 0; i < 20; i++) b.moveShots(1 / 60);
      assert.ok(e.hp < e.max);
      assert.equal(mate.hp, mate.max);
      b.blast(f, mate, 128, 60, 60, f.color);
      assert.equal(mate.hp, mate.max);
    }
});
test('爆破能中断安放、拾取装置、拆除、换边及按胜场结算', () => {
  const b = teamBattle('bomb');
  const [a, d, p] = b.fighters;
  Object.assign(a, b.sites[0]);
  advance(b, 90, { interact: true });
  assert.ok(a.action > 1 && b.bomb.site === -1);
  advance(b, 1);
  assert.equal(a.action, 0);
  b.hit(a, d, 10000);
  advance(b, 1);
  assert.equal(b.bomb.owner, null);
  Object.assign(p, b.sites[0]);
  advance(b, 1);
  assert.equal(b.bomb.owner, p.id);
  for (let i = 0; i < 179; i++) b.step(1 / 60, {}, { 2: { interact: true } });
  assert.equal(b.bomb.site, -1);
  b.step(1 / 60, {}, { 2: { interact: true } });
  assert.equal(b.timer, 30);
  assert.equal(b.bomb.site, 0);
  assert.equal(b.rank, null);
  Object.assign(d, b.sites[0]);
  for (let i = 0; i < 185; i++) b.step(1 / 60, {}, { 1: { interact: true } });
  assert.deepEqual(b.score, [0, 1]);
  advance(b, 200);
  assert.equal(b.attacking, 1);
  const carrier = b.fighters[b.bomb.owner];
  assert.equal(carrier.team, 1);
  assert.ok(!b.me.dead);
  Object.assign(carrier, b.sites[1]);
  for (let i = 0; i < 180; i++) b.step(1 / 60, {}, { [carrier.id]: { interact: true } });
  for (const f of b.fighters.filter((f) => f.team === 1)) b.hit(f, b.me, 10000);
  advance(b, 1);
  assert.equal(b.rank, null);
  b.timer = 0.01;
  advance(b, 1);
  assert.deepEqual(b.score, [0, 2]);
  assert.equal(b.rank, null);
  assert.equal(b.reason, '引爆成功');
  for (let n = 3; n <= 8; n++) {
    advance(b, 200);
    assert.equal(b.round, n);
    b.endRound(1, '守方全灭');
    assert.equal(b.rank, n === 8 ? 2 : null);
  }
  assert.deepEqual(b.score, [0, 8]);
});
test('爆破超时守方得分，消灭守方攻方得分', () => {
  const b = teamBattle('bomb', 5);
  b.timer = 0.001;
  advance(b, 1);
  assert.equal(b.score[1], 1);
  advance(b, 200);
  for (const f of b.fighters.filter((f) => f.team === 0)) b.hit(f, b.fighters[1], 10000);
  advance(b, 2);
  assert.equal(b.winner, null);
  assert.deepEqual(b.score, [0, 2]);
  assert.equal(b.reason, '守方全灭');
});
test('每位角色都有独立定位，基础移速、普攻伤害、间隔及射程与配置一致', () => {
  assert.equal(new Set(CAST.map(c => c.role)).size, CAST.length);
  for (const { p, role } of CAST) {
    assert.equal(role, POWERS[p].role);
    assert.ok(POWERS[p].playstyle);
    const { b, me, target } = duel(p);
    assert.equal(b.walkSpeed(me), baseMoveSpeed(p));
    target.x = me.x + 80;
    b.fire(me, 0);
    assert.equal(me.attack, basicInterval(p));
    if (p !== 21) {
      assert.equal(b.shots[0].damage, basicDamage(p));
      assert.ok(Math.abs(b.shots[0].life * 570 - basicRange(p)) < 1e-6);
    } else assert.ok(target.hp < target.max);
  }
});

test('无兵线仍能拆塔，只有夏天与游侠能在防御塔和水晶反击范围外普攻命中', () => {
  for (const core of [false, true]) for (const { p, alias } of CAST) {
    const b = teamBattle('tower');
    const f = b.me;
    f.p = p;
    b.fighters = [f];
    b.blocks = [];
    b.camps = [];
    if (core) for (const t of b.towers) if (!t.core) t.hp = 0;
    const tower = b.front(1)!;
    assert.equal(tower.core, core);
    const shoot = (gap: number) => {
      Object.assign(f, { x: tower.x - gap, y: tower.y, attack: 0 });
      const before = tower.hp;
      b.fire(f, 0);
      for (let i = 0; i < 70; i++) b.moveShots(1 / 60);
      return tower.hp < before;
    };
    const shooter = alias === '夏天' || alias === '游侠';
    assert.equal(shoot(362), shooter, alias);
    b.tickTower(1 / 60);
    assert.equal(f.hp, f.max);
    if (shooter) assert.ok(shoot(basicRange(p)));
    assert.ok(shoot(100), alias);
    b.tickTower(1 / 60);
    assert.ok(f.hp < f.max);
  }
});

test('兵线交战、防御塔优先攻击小兵、英雄复活、逐塔解锁核心', () => {
  const b = teamBattle('tower', 5);
  const [outer, inner, core] = b.towers.filter((u) => u.team === 1 && (u.core || u.lane === 1));
  b.damageUnit(core, 100000, { team: 0, minion: true, x: 0, y: 0 });
  assert.equal(core.hp, core.max);
  b.wave = 1 / 60;
  advance(b, 2);
  assert.equal(b.minions.length, 12);
  const minion = b.minions.find((u) => u.team === 0 && u.lane === 1);
  assert.ok(minion);
  minion.x = outer.x - 110;
  b.me.x = outer.x - 110;
  b.tickTower(0.02);
  assert.ok(minion.hp < minion.max);
  assert.equal(b.me.hp, b.me.max);
  b.hit(b.me, b.fighters[1], 9999);
  advance(b, 1);
  assert.ok(b.me.dead && !b.rank);
  advance(b, 365);
  assert.ok(!b.me.dead && b.me.hp > 0);
  for (const u of [outer, inner, core]) {
    assert.equal(b.front(1), u);
    b.damageUnit(u, 10000, { team: 0, minion: true, x: 0, y: 0 });
  }
  assert.equal(b.rank, 1);
  assert.equal(b.reason, '摧毁核心');
});
test('松开技能使用当时的落点，移动鼠标不会改变已排队的释放位置', () => {
  const b = teamBattle('bomb');
  const f = b.me;
  const aim = { x: f.x + 800, y: f.y };
  b.step(1 / 60, { aim: { x: f.x, y: f.y + 100 }, keys: ['r'], casts: { r: aim } });
  assert.ok(f.windup);
  advance(b, 35, { aim: { x: f.x, y: f.y + 490 } });
  assert.equal(b.fields[0].x, f.x + 435);
  assert.equal(b.fields[0].y, f.y);
  assert.equal(b.fields[0].r, 186);
  assert.ok(f.cd[2] > 0);
});
test('联机乱斗首席阵亡后对局继续，客端可以获胜', () => {
  const b = new Battle(0, 1, () => {}, null, { mode: 'solo', online: true, seats: [{ p: 0 }, { p: 6 }] });
  const guest = b.fighters[1];
  b.hit(b.me, guest, 10000);
  b.step(0.02, {}, { 1: { mx: 1, keys: ['q'] } });
  assert.equal(b.rank, null);
  assert.ok(guest.cd[0] > 0);
  for (const f of b.fighters.slice(2)) b.hit(f, guest, 10000);
  advance(b, 1);
  assert.equal(b.winner, 1);
  assert.equal(b.rank, 8);
  assert.equal(guest.rank, 1);
});

test('AI 补位避开所有真人选项，5v5 十个席位均不重复', () => {
  for (const mode of ['bomb', 'tower', 'solo'] as const) {
    const seats = Array(mode === 'solo' ? 8 : 10).fill(null);
    seats[0] = { p: 0 };
    seats[seats.length - 1] = { p: 6 };
    const b = new Battle(0, 1, () => {}, CAST, { mode, size: 5, online: true, seats });
    assert.equal(b.fighters.at(-1)?.p, 6);
    assert.equal(b.fighters.filter((f) => f.human).length, 2);
    assert.equal(new Set(b.fighters.map((f) => f.p)).size, seats.length);
  }
});
test('乱斗真人出局后 AI 继续对战，按实际胜负结算，保留淘汰顺序', () => {
  const b = new Battle(6, 1, () => {}, CAST, { online: true, seed: 11, seats: [{ p: 6 }, { p: 19 }] });
  b.hit(b.me, null, 10000);
  b.step(1 / 60);
  b.hit(b.fighters[1], null, 10000);
  b.fighters[5].kills = 3;
  b.step(1 / 60);
  assert.equal(b.rank, null);
  assert.equal(b.time, 2 / 60);
  for (const f of b.fighters.slice(3)) b.hit(f, null, 10000);
  b.step(1 / 60);
  assert.equal(b.winner, 2);
  assert.equal(b.rank, 8);
  assert.equal(b.fighters[1].rank, 7);
  assert.deepEqual(b.fighters.map(f => f.rank).sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
});
test('单机乱斗阵亡后默认常速，存活时间停在阵亡时刻', () => {
  for (const fps of [30, 60, 120]) {
    const b = new Battle(0, 1);
    advance(b, 12);
    b.hit(b.me, null, 10000);
    const death = b.time;
    for (let i = 0; i < fps / 5; i++) b.step(1 / fps);
    assert.ok(!b.rank && b.me.rank === 8 && Math.abs(b.time - death - .2) < 1e-8);
    assert.equal(b.me.eliminatedAt, death);
  }
});
test('爆破真人出局后常速观战，保留引爆结果和换边', () => {
  const b = new Battle(4, 1, () => {}, CAST, { mode: 'bomb', size: 3, openingCarrier: 0 });
  Object.assign(b.bomb, b.sites[0], { site: 0, owner: null });
  b.timer = 1;
  for (const f of b.fighters.filter((f) => f.team === 0)) b.hit(f, null, 10000);
  b.shake = 6;
  b.step(1 / 60);
  assert.ok(b.timer > .98 && !b.pauseRound);
  advance(b, 60);
  assert.equal(b.shake, 0);
  assert.equal(b.reason, '引爆成功');
  assert.equal(b.round, 1);
  assert.ok(b.speedRate === 1 && b.pauseRound > 3);
  advance(b, 200);
  assert.equal(b.round, 2);
  assert.ok(b.speedRate === 1 && !b.me.dead);
});
test('推塔阵亡后保持常速，超时后防御塔和核心均不会自行掉血', () => {
  const b = new Battle(0, 1, () => {}, CAST, { mode: 'tower', size: 5 });
  b.hit(b.me, null, 10000);
  advance(b, 30);
  assert.ok(b.speedRate === 1 && Math.abs(b.me.respawn - 5.5) < 1e-6);
  advance(b, 331);
  assert.ok(!b.me.dead && b.speedRate === 1);
  const start = b.time;
  advance(b, 6);
  assert.ok(Math.abs(b.time - start - 0.1) < 1e-6);
  b.time = 370;
  const [outer, inner, core] = b.towers.filter((u) => u.team === 1 && (u.core || u.lane === 1));
  outer.hp = inner.hp = 0;
  core.hp = 1.1;
  const hp = b.towers.map((t) => t.hp);
  b.tickTower(0.1);
  assert.deepEqual(
    b.towers.map((t) => t.hp),
    hp,
  );
  assert.equal(b.winner, null);
});
test('吞噬储能已满不再回血，漩涡每次结算只回血一次', () => {
  const b = new Battle(6, 1);
  b.me.hp = 40;
  for (let i = 0; i < 14; i++) b.takeShot(b.me, { x: 0, y: 0 });
  assert.equal(b.me.stock, 6);
  assert.equal(b.me.hp, 58);
  for (const v of b.enemies(b.me)) Object.assign(v, { x: b.me.x + 10, y: b.me.y });
  b.cast(b.me, 2, b.me);
  b.tickCasting(b.me, 0.6);
  b.tickZones(0.11);
  assert.equal(b.me.hp, 60);
});
test('借力每次只吸回最近一份补给', () => {
  const { b, me } = duel(18);
  b.items = [
    { kind: 'hp', x: me.x + 170, y: me.y },
    { kind: 'hp', x: me.x + 100, y: me.y },
  ];
  me.hp = 50;
  b.cast(me, 1, me);
  b.step(1 / 60);
  assert.equal(me.hp, 86);
  assert.equal(b.items.length, 1);
  assert.equal(b.items[0].x, me.x + 170);
});
test('乱斗生命可独立平衡，卧底沿用单挑，快递沿用推塔', () => {
  assert.notEqual(baseHealth(0, 'solo'), baseHealth(0, 'duel'));
  for (const { p } of CAST) {
    assert.equal(baseHealth(p, 'spy'), baseHealth(p, 'duel'));
    assert.equal(baseHealth(p, 'freight'), baseHealth(p, 'tower'));
  }
});

test('基础生命按玩法设置，复活与换边后不变，真人与 AI 共用', () => {
  for (const mode of ['solo', 'bomb', 'tower'] as const) {
    for (const p of [4, 5, 20, 21]) {
      const b = new Battle(p, 1, () => {}, CAST, { mode });
      const roster = CAST.filter((card) => card.p === p || card.p === 0);
      const bot = new Battle(0, 1, () => {}, roster, { mode, size: 5 }).fighters[1];
      assert.equal(bot.p, p);
      assert.equal(bot.human, false);
      assert.equal(b.me.max, POWERS[p].health[mode]);
      assert.equal(bot.hp, b.me.max);
      if (mode === 'solo') continue;
      const max = b.me.max;
      b.hit(b.me, null, 9999);
      b.revive(b.me, mode === 'bomb');
      assert.equal(b.me.hp, max);
      assert.equal(b.me.max, max);
    }
  }
});
test('难度只调整 AI 对真人的伤害，真人互相攻击的伤害相同', () => {
  for (const level of LEVELS.keys()) {
    const b = new Battle(0, level, () => {}, CAST, { online: true, seats: [{ p: 0 }, { p: 4 }] });
    const [host, guest, bot] = b.fighters;
    b.hit(host, guest, 100);
    assert.equal(host.hp, host.max - 69);
    b.hit(host, bot, 100);
    assert.ok(Math.abs(host.hp - (host.max - 69 - 69 * LEVELS[level].damage)) < 1e-6);
  }
});

test('八张大图的出生点和目标无障碍，不同地图独立生成掩体和补给', () => {
  assert.ok(WORLD >= 3888 && arenas.length >= 8);
  for (const mode of ['solo', 'tower', 'bomb'] as const) {
    const shapes = new Set();
    for (const map of standardMaps) {
      const b = new Battle(0, 1, () => {}, CAST, { mode, map, size: 5 });
      const spec = layout(map, mode);
      assert.deepEqual(b.blocks, spec.blocks);
      assert.ok(b.items.length && b.items.length === spec.supplies.length);
      shapes.add(JSON.stringify(b.blocks));
      const points = [...b.fighters, ...b.items, ...(b.sites || []), ...(b.towers || [])];
      for (const p of points) {
        const gap = 'label' in p ? 108 : p.r || 17;
        assert.ok(
          !b.blocks.some((u) => Math.abs(p.x - u.x) < u.w / 2 + gap && Math.abs(p.y - u.y) < u.h / 2 + gap),
          mode + map,
        );
      }
      if (mode === 'solo') {
        assert.deepEqual(
          b.fighters.map(({ x, y }) => ({ x, y })),
          spawns,
        );
        assert.ok(spawns.every((p) => distance(p, { x: HALF, y: HALF }) < b.radius));
      }
    }
    assert.equal(shapes.size, standardMaps.length);
  }
});

test('3v3 和 5v5 首局任一席位都能持包，每回合换边并在新攻方重新抽取', (t) => {
  let roll = 0;
  t.mock.method(Streams.prototype, 'next', () => roll);
  for (const size of [3, 5]) {
    for (let id = 0; id < 2 * size; id++) {
      roll = (id + 0.5) / (2 * size);
      const b = new Battle(0, 1, () => {}, CAST, { mode: 'bomb', size });
      assert.equal(b.bomb.owner, id);
      assert.equal(b.attacking, id % 2);
      assert.equal(distance(b.bomb, b.fighters[id]), 0);
      for (const f of b.fighters) assert.equal(f.x < HALF, f.team === b.attacking);
      for (let i = 0; i < size; i++) {
        roll = (i + 0.5) / size;
        const previous = b.attacking;
        b.initTeams();
        assert.equal(b.attacking, 1 - previous);
        assert.equal(b.bomb.owner, i * 2 + b.attacking);
        assert.equal(distance(b.bomb, b.fighters[b.bomb.owner]), 0);
      }
    }
  }
});

test('爆破 8 比 6 正常结束，7 比 7 后每局换边，直到一方净胜两局', () => {
  const regular = teamBattle('bomb');
  regular.score = [7, 6];
  regular.endRound(0, '守住据点');
  assert.equal(regular.winner, 0);
  assert.equal(regular.overtime, false);
  const initial = layout(2, 'bomb');
  for (const first of [0, 1]) {
    const b = new Battle(0, 1, () => {}, CAST, { mode: 'bomb', map: 2, openingCarrier: first });
    for (let n = 1; n <= 18; n++) {
      assert.equal(b.round, n);
      assert.equal(b.attacking, (first + n - 1) % 2);
      assert.equal(b.timer, 85);
      assert.deepEqual(b.sites, initial.sites);
      assert.deepEqual(b.blocks, initial.blocks);
      b.blocks[0].hp = 0;
      b.timer = 0.001;
      b.step(1 / 60);
      assert.equal(b.overtime, n >= 14);
      assert.equal(b.winner, null);
      assert.equal(b.rank, null);
      b.step(3.3);
    }
    assert.deepEqual(b.score, [9, 9]);
    b.endRound(first, '引爆成功');
    assert.equal(b.winner, null);
    b.step(3.3);
    b.endRound(first, '拆除成功');
    assert.equal(b.score[first], 11);
    assert.equal(b.score[1 - first], 9);
    assert.equal(b.winner, first);
    assert.equal(b.rank, first + 1);
    advance(b, 250);
    assert.equal(b.round, 20);
  }
});

test('每图三路分别出兵和解锁，边路兵能沿弯道抵达敌方核心', () => {
  for (const map of standardMaps) {
    const b = new Battle(0, 1, () => {}, CAST, { mode: 'tower', map });
    assert.equal(b.towers.length, 14);
    assert.ok(b.locked(b.core(1)));
    for (const lane of [0, 1, 2]) {
      const u = b.front(1, lane);
      assert.ok(u);
      assert.equal(u.y, laneY(map, lane));
      assert.ok(!b.locked(u));
    }
    b.wave = 0.01;
    b.tickTower(0.01);
    for (const lane of [0, 1, 2])
      for (const team of [0, 1])
        assert.equal(b.minions.filter((m) => m.lane === lane && m.team === team).length, 2);
    for (let i = 0; i < 2; i++) b.damageUnit(b.front(1, 0)!, 10000, { team: 0, minion: true, x: 0, y: 0 });
    assert.ok(!b.locked(b.core(1)));
    assert.ok(!b.front(1, 1)!.core && !b.front(1, 2)!.core);
    b.minions = b.minions.filter((m) => m.lane === 0 && m.team === 0);
    b.wave = 150;
    b.fighters = [];
    b.core(1).reload = 150;
    for (let i = 0; i < 1350 && b.core(1).hp === b.core(1).max; i++) {
      b.tickTower(0.1);
      for (const m of b.minions)
        assert.ok(!b.blocks.some((u) => Math.abs(m.x - u.x) < u.w / 2 + 15 && Math.abs(m.y - u.y) < u.h / 2 + 15));
    }
    assert.ok(b.core(1).hp < b.core(1).max);
  }
});

test('最后一名真人在防守时阵亡，常速观战 AI 队友拆除', () => {
  for (const size of [3, 5]) {
    const b = new Battle(0, 3, () => {}, CAST, { mode: 'bomb', size, openingCarrier: 0 });
    b.initTeams();
    assert.notEqual(b.me.team, b.attacking);
    Object.assign(b.bomb, b.sites[0], { site: 0, owner: null });
    b.timer = 8;
    for (const f of b.fighters) if (f.team === b.attacking) b.hit(f, null, 10000);
    const teammate = b.fighters[2];
    Object.assign(teammate, b.sites[0]);
    b.hit(b.me, null, 10000);
    b.step(1 / 60);
    assert.ok(!b.pauseRound && !teammate.dead && teammate.action < .02);
    advance(b, 119);
    assert.ok(teammate.action > 1.8 && b.timer > 5.99);
    advance(b, 120);
    assert.equal(b.reason, '拆除成功');
    assert.deepEqual(b.score, [1, 0]);
  }
});

test('主动丢包后短暂禁止原持有者捡回，守方不能捡，攻方可按互动键接包', () => {
  const b = teamBattle('bomb');
  b.blocks = [];
  const [me, enemy, ally] = b.fighters;
  Object.assign(me, { x: 1100, y: 900 });
  Object.assign(enemy, { x: 1101, y: 900 });
  Object.assign(ally, { x: 1200, y: 900 });
  b.step(1 / 60, { keys: ['g'] });
  assert.equal(b.bomb.owner, null);
  assert.deepEqual([b.bomb.x, b.bomb.y], [me.x, me.y]);
  b.step(1 / 60, {}, { 2: { interact: true } });
  assert.equal(b.bomb.owner, 2);
  b.hit(ally, enemy, 9999);
  assert.equal(b.bomb.owner, null);
  assert.equal(b.bomb.x, ally.x);
  me.x = ally.x;
  b.tickBomb(1 / 60);
  assert.equal(b.bomb.owner, 0);
});

test('赏金商店按余额、玩法和库存校验，换边保留装备和经验', () => {
  const b = teamBattle('bomb'),
    m = b.me;
  assert.equal(m.gold, 850);
  assert.equal(b.purchase(m, 8), false);
  assert.equal(b.purchase(m, 0), true);
  assert.equal(b.purchase(m, 1), false);
  assert.equal(m.gold, 200);
  assert.ok(m.dmg > 1);
  b.hit(b.fighters[1], m, 9999);
  assert.equal(m.gold, 500);
  assert.equal(b.purchase(m, 4), true);
  assert.equal(b.purchase(m, 4), true);
  assert.equal(b.purchase(m, 4), false);
  b.endRound(0, '胜利');
  const xp = m.xp;
  assert.equal(b.purchase(m, 5), false);
  b.initTeams();
  assert.equal(m.level, 2);
  assert.equal(m.gold, 720);
  assert.equal(m.xp, xp);
  assert.equal(m.gear[4], 2);
  assert.equal(b.purchase(m, 0), false);
  assert.ok(m.dmg > 1.12);
});
test('团战等级从 1 升至 50 封顶，阵亡和复活不重置数值，乱斗保留独立进化', () => {
  for (const mode of ['bomb', 'tower'] as const) {
    const b = teamBattle(mode),
      f = b.me,
      max = f.max;
    assert.equal(f.level, 1);
    b.reward(f, 500, 99);
    assert.equal(f.level, 1);
    b.reward(f, 0, 1);
    assert.equal(f.level, 2);
    b.reward(f, 0, 9000);
    assert.equal(f.level, 50);
    assert.equal(f.max, max + 245);
    assert.equal(f.xp, 0);
    assert.ok(b.purchase(f, 3));
    b.hit(f, null, 10000);
    assert.ok(!b.purchase(f, 4));
    b.revive(f);
    assert.equal(f.level, 50);
    assert.equal(f.hp, max + 245);
    assert.equal(f.cooling, 0.86);
  }
  const { b, me } = duel();
  b.reward(me, 1000, 1000);
  assert.equal(me.level, 0);
  assert.equal(me.gold, 0);
  assert.ok(!b.purchase(me, 2));
});
test('投掷共用冷却，烟幕挡视野，闪光打断敌人，燃烧区域持续伤害', () => {
  const b = teamBattle('bomb'),
    [me, v, ally] = b.fighters;
  b.blocks = [];
  b.brush = [];
  Object.assign(me, { x: 1000, y: 900 });
  for (const f of [v, ally]) Object.assign(f, { x: 1410, y: 900 });
  for (const i of [4, 5, 6]) assert.ok(b.purchase(me, i));
  b.control(me, { keys: ['1', '2'], casts: { 1: { x: 1200, y: 900 }, 2: v } });
  assert.equal(b.grenades.length, 1);
  assert.equal(me.gear[5], 1);
  advance(b, 65);
  assert.equal(b.visible(v, me), false);
  assert.equal(b.visible(ally, me), true);
  b.tickGrenades(6);
  assert.equal(b.visible(v, me), true);
  assert.ok(b.throwItem(me, 5, v));
  b.tickGrenades(0.4);
  assert.ok(b.cast(v, 2, me));
  b.tickGrenades(0.3);
  assert.ok(!v.windup && v.blind && v.stun && v.interrupted);
  assert.equal(ally.blind, 0);
  advance(b, 65);
  assert.ok(b.throwItem(me, 6, v));
  advance(b, 50);
  const hp = v.hp;
  advance(b, 30);
  assert.ok(v.hp < hp && hp < v.max);
  assert.equal(ally.hp, ally.max);
});
test('技能前摇可被击退打断，打断保留消耗，已释放的弹道仍然命中', () => {
  const { b, me, target } = duel(0, 1);
  assert.ok(b.cast(me, 2, target));
  const energy = me.energy;
  advance(b, 10);
  assert.ok(me.windup);
  b.hit(me, target, 2, 240);
  assert.ok(!me.windup && me.interrupted && me.cd[2] > 0);
  assert.ok(me.energy <= energy);
  advance(b, 35);
  assert.equal(b.fields.length, 0);
  b.shoot(target, Math.atan2(me.y - target.y, me.x - target.x));
  const hp = me.hp;
  target.rapidAim = 1;
  b.stagger(target, 1);
  assert.equal(target.rapidAim, 0);
  assert.equal(b.shots.length, 1);
  advance(b, 27);
  assert.ok(me.hp < hp);
});
test('八张地图均有可破坏掩体、草丛和六处野怪，草丛能隐藏未开火的敌人', () => {
  for (const map of standardMaps) {
    const { camps, brush } = layout(map, 'tower');
    assert.equal(camps.length, 6);
    assert.equal(camps.filter((u) => u.buff).length, 2);
    assert.ok(brush.length >= 4);
    const b = new Battle(0, 3, () => {}, null, { map, mode: 'bomb' });
    assert.ok(b.blocks.some((o) => o.type === 'barricade'));
    const v = b.fighters[1],
      g = b.brush[0];
    v.x = g.x;
    v.y = g.y;
    assert.ok(!b.visible(v, b.me));
    v.attack = 0.1;
    assert.ok(b.visible(v, b.me));
    v.attack = 0;
    b.me.scan = 1;
    assert.ok(b.visible(v, b.me));
  }
});
test('野怪还击、掉落金币和经验，红蓝增益到期，营地按 120 / 180 秒刷新', () => {
  for (const buff of [null, 'red', 'blue']) {
    const b = teamBattle('tower'),
      m = b.me,
      u = b.camps.find((c) => c.buff === buff);
    assert.ok(u);
    Object.assign(m, { x: u.x + 40, y: u.y });
    assert.ok(!b.purchase(m, 4));
    b.damageUnit(u, 1, m);
    b.tickCamps(0.05);
    assert.ok(m.hp < m.max);
    b.damageUnit(u, 500, m);
    assert.equal(m.gold, 500 + (buff ? 220 : 145));
    assert.equal(m.xp, buff ? 85 : 55);
    if (buff) assert.equal(m[buff], 35);
    assert.equal(u.max, buff ? 460 : 280);
    b.tickCamps(buff ? 179 : 119);
    assert.equal(u.hp, 0);
    b.tickCamps(1);
    assert.equal(u.hp, u.max);
    if (buff) {
      m[buff] = 0.05;
      advance(b, 6);
      assert.equal(m[buff], 0);
    }
  }
});
test('高难度 AI 根据守点人数转点，优先锁定读条中的敌人', () => {
  const b = new Battle(0, 3, () => {}, null, { mode: 'bomb', openingCarrier: 0 });
  const [m, v, , other] = b.fighters;
  m.human = false;
  b.plan = { site: 0, style: 0, next: 0 };
  b.blocks = [];
  b.brush = [];
  const { x, y } = b.sites[0];
  Object.assign(m, { x: x - 320, y });
  Object.assign(v, { x: x - 100, y });
  Object.assign(other, { x, y, action: 1 });
  assert.equal(b.chooseFoe(m), other);
  assert.equal(b.bombGoal(m, v), b.sites[1]);
  assert.equal(b.plan.site, 1);
});
test('联机只接收合法且不重复的购买、丢包与投掷指令，快照包含商店和施法状态', () => {
  const keys = ['buy0', 'buy0', 'buy4', 'buy99', 'buy-1', 'g', '1', '2', '3', '4'];
  const input = cleanInput(keys);
  assert.deepEqual([...input.keys], ['buy0', 'buy4', 'g', '1', '2', '3']);
  const b = teamBattle('bomb');
  b.control(b.me, input);
  assert.ok(b.cast(b.me, 2, b.sites[0]));
  const frame = JSON.parse(encodeWorld(b, 0));
  assert.equal(frame.state.grenades.length, 1);
  assert.equal(frame.state.bomb.owner, null);
  assert.ok(frame.people[0].some((v: { left?: number }) => v?.left === 0.55));
  assert.ok(frame.people[0].some((v: unknown) => Array.isArray(v) && v.length === equipment.length && v[0] === 1));
});

test('购物只等真人，重复确认不叠加，双方买完即开，下一回合清空确认', () => {
  for (const mode of ['bomb', 'tower'] as const) {
    const b = new Battle(0, 2, () => {}, CAST, { mode, size: 5, online: true, seats: [{ p: 0 }, { p: 1 }] });
    const initialTimer = b.timer;
    const clock = b.shoppingStep(10, 1, { keys: ['buy2', 'ready', 'ready'] }, { 2: { keys: ['ready'] } });
    assert.equal(clock, 9);
    assert.deepEqual(b.shoppingStatus(), { ready: 1, total: 2, all: false });
    assert.equal(b.me.gear[2], 1);
    assert.equal(b.time, 0);
    assert.equal(b.timer, initialTimer);
    const controls = cleanInput(['buy2', 'ready', 'ready']);
    assert.equal(b.shoppingStep(clock, 0.1, {}, { 1: controls }), 0);
    assert.equal(b.fighters[1].gear[2], 1);
    assert.deepEqual(JSON.parse(encodeWorld(b, 0)).state.readySeats, [0, 1]);
    assert.ok(b.shoppingStatus().all);
    if (mode === 'bomb') {
      b.initTeams();
      assert.deepEqual(b.shoppingStatus(), { ready: 0, total: 2, all: false });
      assert.equal(b.me.gear[2], 1);
    }
  }
});
test('购买未满一秒按席位逆序撤回，跨越开战清空，实战仍可购买和退款', () => {
  for (const mode of ['bomb','tower','freight'] as const) {
    const game = new Battle(0, 1, undefined, CAST, { mode, size: 5, map: mode === 'freight' ? 8 : 0,
      seats: [{p:0},{p:1}] });
    const f = game.me, peer = game.fighters[1];
    peer.gold = 850;
    f.gold = 5000;
    f.hp -= 18;
    const {hp, max, gold} = f;
    game.shoppingStep(10, 1, {keys:['buy10']}, {1:{keys:['buy2']}});
    const first = { hp: f.hp, max: f.max, gold: f.gold };
    assert.ok(first.hp > hp && first.max > max);
    game.shoppingStep(9, 0.8, {keys:['buy10','buy99']});
    assert.ok(first.gold - f.gold > gold - first.gold);
    game.shoppingStep(8.2, 0, {keys:['refund']});
    assert.deepEqual({hp:f.hp, max:f.max, gold:f.gold}, first);
    assert.equal(peer.gear[2], 1);
    game.shoppingStep(7, 1, {keys:['refund','refund']});
    assert.deepEqual({hp:f.hp, max:f.max, gold:f.gold}, first);
    assert.equal(f.gear[10], 1);
    assert.equal(game.shoppingStep(6, 1, {keys:['buy1','ready']}, {1:{keys:['ready']}}), 0);
    assert.deepEqual(game.refunds, {});
    game.step(1/60, {keys:['refund']});
    assert.equal(f.gear[1], 1);
    const before = { hp: f.hp, max: f.max, gold: f.gold };
    game.step(1/60, {keys:['buy3']});
    assert.equal(f.gear[3], 1);
    game.step(1/60, {keys:['refund']});
    assert.deepEqual({hp:f.hp, max:f.max, gold:f.gold}, before);
    game.step(1/60, {keys:['buy3']});
    advance(game, 59);
    const locked = { hp: f.hp, max: f.max, gold: f.gold };
    game.step(1/60, {keys:['refund']});
    assert.deepEqual({hp:f.hp, max:f.max, gold:f.gold}, locked);
    assert.equal(f.gear[3], 1, '满 60 步不能退款');
    if (mode === 'bomb') {
      game.initTeams();
      game.shoppingStep(10, 1, {keys:['refund']});
      assert.equal(f.gear[1], 1);
      assert.equal(game.shoppingStep(9, 9, {keys:['buy4']}), 0);
      assert.deepEqual(game.refunds, {});
      game.shoppingStep(0, 1, {keys:['refund']});
      assert.equal(f.gear[4], 1);
    }
  }
});

test('每笔退款独立计时，满一秒被拒绝，新购买不会延长前一笔', () => {
  const game = teamBattle('bomb');
  const f = game.me;
  f.gold = 5000;
  game.shoppingStep(10, .5, {keys:['buy10']});
  game.shoppingStep(9.5, .5, {keys:['buy10','buy2']});
  game.shoppingStep(9, 0, {keys:['refund','refund','refund']});
  assert.deepEqual([f.gear[10],f.gear[2],f.gold], [1,0,4380]);
  game.shoppingStep(9, .1, {keys:['ready']});
  game.shoppingStep(8.9, .1, {keys:['refund']});
  assert.equal(f.gear[10], 1);
  game.initTeams();
  const gold = f.gold;
  game.step(1/60, {keys:['buy2']});
  advance(game,58);
  game.step(1/60, {keys:['refund']});
  assert.deepEqual([f.gold,f.gear[2]], [gold,0], '第 59 步仍可撤回');
});

test('实战退款保留期间的受伤和治疗，不能退已投掷的物品或靠撤回保命', () => {
  const game = teamBattle('bomb');
  const f = game.me;
  f.gold = 5000;
  const hp = f.hp;
  game.step(1/60, {keys:['buy10']});
  game.hit(f,null,45);
  game.heal(f,7);
  game.step(1/60, {keys:['refund']});
  assert.deepEqual([f.hp,f.max,f.gold], [hp-38,hp,5000]);
  game.step(1/60, {keys:['buy4','1','refund']});
  assert.deepEqual([f.gear[4],f.gold,game.grenades.length], [0,4870,1]);
  game.step(1/60, {keys:['buy10']});
  game.hit(f,null,f.hp-1);
  game.step(1/60, {keys:['refund']});
  assert.deepEqual([f.hp,f.gear[10],f.gold],[1,1,4250]);
});

test('无人确认则到时开战，离房玩家不再计数，人机局一个人确认即可', () => {
  const b = new Battle(0, 1, () => {}, CAST, { mode: 'bomb', seats: [{ p: 0 }, { p: 1 }] });
  assert.equal(b.shoppingStep(10, 9, {}), 1);
  assert.equal(b.shoppingStep(1, 1, {}), 0);
  b.initTeams();
  assert.equal(b.shoppingStep(10, 1, { keys: ['ready'] }), 9);
  b.fighters[1].human = false;
  assert.equal(b.shoppingStep(9, 0.05, {}), 0);
  b.initTeams();
  assert.equal(b.shoppingStep(10, 0.05, { keys: ['ready'] }), 0);
});
test('推塔按经验回血，击败奖励只发一次，满级仍可回血，阵亡不能靠奖励复活', () => {
  const b = teamBattle('tower');
  const [me, enemy] = b.fighters;
  me.hp = 60;
  b.reward(me, 0, 20);
  assert.equal(me.hp, 62);
  enemy.hp = 10;
  b.hit(enemy, me, 999);
  assert.equal(me.gold, 680);
  assert.ok(Math.abs(me.xp - (20 + 45 + 10 * 0.065)) < 1e-6);
  assert.ok(Math.abs(me.hp - (60 + 16 + me.xp * 0.1)) < 1e-6);
  const hp = me.hp;
  b.hit(enemy, me, 999);
  assert.equal(me.hp, hp);
  b.reward(me, 0, 5000);
  assert.equal(me.level, 50);
  me.hp = me.max - 3;
  b.reward(me, 0, 10);
  assert.equal(me.hp, me.max - 2);
  b.reward(me, 0, 90);
  assert.equal(me.hp, me.max);
  b.hit(me, null, 999);
  b.reward(me, 0, 100);
  assert.equal(me.hp, 0);
  const bomb = teamBattle('bomb');
  bomb.me.hp = 50;
  bomb.reward(bomb.me, 0, 45);
  assert.equal(bomb.me.hp, 50);
});

test('推塔普攻和技能按兵野实际伤害回血，溢出伤害、建筑和友军不计', () => {
  const b = teamBattle('tower');
  const f = b.me;
  b.blocks = [];
  Object.assign(f, { x: 1200, y: HALF, hp: 50 });
  const minion = { team: 1, minion: true, hp: 20, r: 15, x: 1280, y: HALF };
  b.minions = [minion];
  b.shoot(f, 0, 10);
  for (let i = 0; i < 12; i++) b.moveShots(1 / 60);
  assert.equal(minion.hp, 10);
  assert.equal(f.hp, 51);
  b.damageUnit(minion, 10000, f);
  assert.equal(f.hp, 53.5); // 10 点剩余生命 + 15 经验
  const camp = b.camps[0];
  b.blast(f, camp, 50, 20, 0, f.color);
  assert.equal(f.hp, 55.5);
  const tower = b.front(1);
  assert.ok(tower);
  f.x = tower.x - 150;
  b.damageUnit(tower, 20, f);
  b.damageUnit({ ...minion, hp: 20, team: f.team }, 20, f);
  assert.equal(f.hp, 55.5);
});

test('八张推塔图双方各六个塔后血包，均朝向己方且没有掩体遮挡', () => {
  for (const map of standardMaps) {
    const b = new Battle(0, 1, () => {}, CAST, { mode: 'tower', map });
    for (const team of [0, 1]) {
      const towers = b.towers.filter((u) => u.team === team && u.pack);
      assert.equal(towers.length, 6);
      assert.ok(!b.core(team).pack);
      for (const u of towers) {
        assert.ok(u.pack);
        assert.ok(team ? u.pack.x > u.x : u.pack.x < u.x);
        assert.ok(b.clearLine(u, u.pack, 42));
      }
    }
  }
});

test('塔后血包限己方受伤者拾取，消耗后 30 秒刷新，塔被摧毁后停用', () => {
  const b = teamBattle('tower', 5);
  const tower = b.front(0);
  const [me, enemy, ally] = b.fighters;
  assert.ok(tower?.pack);
  const { x, y } = tower.pack;
  Object.assign(me, { x, y });
  Object.assign(enemy, { x, y, hp: 10, ghost: 1 });
  b.tickTower(1 / 60);
  assert.equal(enemy.hp, 10);
  assert.equal(tower.pack.cooldown, 0);
  me.hp = 5;
  Object.assign(ally, { x: x + 12, y, hp: 5 });
  assert.equal(b.nearbyPack(me, 50), tower.pack);
  b.tickTower(1 / 60);
  assert.equal(me.hp, 5 + me.max / 4);
  assert.equal(ally.hp, 5);
  assert.equal(tower.pack.cooldown, 30);
  const frame = JSON.parse(encodeWorld(b, 0));
  assert.deepEqual(frame.towers[b.towers.indexOf(tower)].pack, { x, y, cooldown: 30 });
  b.tickPack(tower, 29);
  assert.equal(b.nearbyPack(me, 50), null);
  me.hp = me.max;
  b.tickPack(tower, 1);
  assert.equal(ally.hp, 5 + ally.max / 4);
  tower.hp = 0;
  tower.pack.cooldown = 0;
  me.hp = 10;
  b.tickTower(1 / 60);
  assert.equal(b.nearbyPack(me, 50), null);
  assert.equal(me.hp, 10);
});
test('野怪脱战六秒后每秒回复 1%，重新交战会重置等待时间', () => {
  const b = teamBattle('tower'),
    f = b.me;
  for (const u of b.camps) {
    Object.assign(f, { x: u.x + 450, y: u.y });
    b.damageUnit(u, 100, f);
    const hp = u.hp;
    b.tickCamps(6);
    assert.equal(u.hp, hp);
    b.tickCamps(1);
    assert.equal(u.hp, hp + u.max * 0.01);
    f.x = u.x + 40;
    b.damageUnit(u, 10, f);
    const after = u.hp;
    b.tickCamps(10);
    assert.equal(u.hp, after);
    f.x = u.x + 500;
    b.tickCamps(5);
    assert.equal(u.hp, after);
    b.tickCamps(180);
    assert.equal(u.hp, u.max);
  }
});
test('推塔拆塔奖全队共享，12 秒内参战者得额外奖励，兵线补刀不影响分配', () => {
  const b = teamBattle('tower', 5),
    lane = 1;
  const [hero, enemy, helper, , early, , other] = b.fighters;
  const tower = b.front(1, lane);
  assert.ok(tower);
  const attack = (f: typeof hero) => {
    Object.assign(f, { x: tower.x - 100, y: tower.y });
    b.damageUnit(tower, 20, f);
  };
  attack(early);
  b.time = 13;
  attack(hero);
  attack(helper);
  attack(hero);
  helper.dead = true;
  helper.hp = 0;
  b.damageUnit(tower, 10000, { team: 0, minion: true, x: 0, y: 0 });
  b.damageUnit(tower, 10000, hero);
  for (const f of [hero, helper]) assert.deepEqual([f.gold, f.level, f.xp, f.towerTakes], [950, 2, 50, 1]);
  assert.equal(helper.hp, 0);
  for (const f of [early, other]) assert.deepEqual([f.gold, f.level, f.xp, f.towerTakes], [800, 2, 0, 0]);
  assert.equal(enemy.gold, 500);
  assert.match(b.towerNotice(), /450金币/);
  const inner = b.front(1, lane);
  assert.ok(inner);
  hero.x = inner.x - 100;
  b.damageUnit(inner, 10000, hero);
  assert.deepEqual([hero.gold, hero.level, hero.xp, hero.towerTakes], [1550, 4, 50, 2]);
  assert.deepEqual([other.gold, other.level, other.xp], [1250, 3, 50]);
});
test('水晶减伤按近两秒实际攻击者去重，最多 55%，小兵不叠层', () => {
  const b = teamBattle('tower', 5),
    core = b.core(1);
  const wave = { team: 0, minion: true, x: 0, y: 0 };
  for (let i = 0; i < 2; i++) b.damageUnit(b.front(1)!, 10000, wave);
  b.damageUnit(core, 100, wave);
  assert.equal(core.hp, core.max - 75);
  for (const [n, f] of b.fighters.filter((v) => v.team === 0).entries()) {
    Object.assign(f, { x: core.x - 100, y: core.y });
    const hp = core.hp;
    b.damageUnit(core, 100, f);
    b.damageUnit(core, 100, f);
    assert.equal(core.guard, Math.min(25 + n * 10, 55));
    assert.ok(Math.abs(hp - core.hp - 176 * f.dmg * (1 - core.guard / 100)) < 1e-6);
  }
  b.time = 2.01;
  b.tickTower(0.01);
  assert.equal(core.guard, 25);
});
test('3v3 和 5v5 开战 30 秒出首波，后续固定 45 秒，中路小兵每秒移动 105 像素', () => {
  for (const size of [3, 5]) {
    const b = teamBattle('tower', size);
    assert.equal(b.wave, 30);
    const tick = () => {
      b.time += 1 / 60;
      b.tickTower(1 / 60);
    };
    for (const gap of [30, 45, 45, 45]) {
      for (let i = 0; i < gap * 60 - 1; i++) tick();
      assert.equal(b.minions.length, 0);
      tick();
      assert.equal(b.minions.length, 12);
      assert.ok(Math.abs(b.wave - 45) < 1e-8);
      b.minions = [];
    }
    b.wave = 0;
    tick();
    const unit = b.minions.find((u) => !u.team && u.lane === 1);
    assert.ok(unit);
    const x = unit.x;
    for (let i = 0; i < 60; i++) tick();
    assert.ok(Math.abs(unit.x - x - 105) < 1e-6);
  }
});
test('金银 MVP 分队评选，助攻与拆塔贡献可共同超过单纯击败', () => {
  const b = teamBattle('tower');
  const [killer, loser, pusher] = b.fighters;
  killer.kills = 3;
  loser.kills = 20;
  pusher.siegeDamage = 520;
  pusher.towerTakes = 1;
  assert.ok(b.performance(pusher) < b.performance(killer));
  pusher.assists = 2;
  b.endRound(0, '摧毁核心');
  assert.equal(b.bestPlayer(), pusher);
  assert.equal(b.bestPlayer(false, true), loser);
  const msg = JSON.parse(encodeWorld(b, 0));
  assert.deepEqual([msg.mvp, msg.silver, msg.towerTakes[2]], [2, 1, 1]);
  const solo = duel().b;
  solo.me.rank = 1;
  solo.fighters[1].rank = 2;
  solo.fighters[1].kills = 12;
  assert.equal(solo.bestPlayer(), solo.me);
  assert.equal(solo.bestPlayer(false, true), solo.fighters[1]);
});
test('爆破金银 MVP 每轮单算，整场按累计表现重新评选', () => {
  const b = teamBattle('bomb');
  b.fighters[0].kills = 8;
  b.fighters[1].kills = 7;
  b.endRound(0, '歼灭');
  assert.deepEqual([b.roundMvp, b.roundSilver], [0, 1]);
  b.step(3.3);
  b.fighters[2].kills = 1;
  b.fighters[3].objectives = 2;
  b.endRound(1, '拆除');
  assert.deepEqual([b.roundMvp, b.roundSilver], [3, 2]);
  b.winner = 1;
  assert.deepEqual([b.bestPlayer()?.id, b.bestPlayer(false, true)?.id], [1, 0]);
});

test('八极拳近身攻击、闯步无无敌、扫腿打背后、贴山靠收割', () => {
  const { b, me, target } = duel(21, 1);
  const full = target.hp;
  b.fire(me, 0);
  assert.equal(b.shots.length, 0);
  assert.equal(target.hp, full);
  assert.ok(b.cast(me, 0, target));
  assert.ok(!me.ghost && target.hp < full);
  me.attack = 0;
  const before = target.hp;
  b.fire(me, 0);
  assert.ok(target.hp < before);
  target.x = me.x - 86;
  const last = target.hp;
  b.cast(me, 1, { x: me.x + 120, y: me.y });
  assert.ok(target.hp < last);
  target.hp = 60;
  b.cast(me, 2, { x: me.x + 120, y: me.y }, 21);
  assert.equal(target.hp, 60);
  b.cast(me, 2, target, 21);
  assert.ok(target.dead);
});

test('入门档不改变旧难度编号，三种模式都使用基础战术和更低的输出', () => {
  assert.deepEqual(
    LEVELS.map((l) => l.name),
    ['新手', '普通', '困难', '极限', '入门'],
  );
  for (const mode of ['solo', 'bomb', 'tower'] as const) {
    const b = new Battle(0, 4, () => {}, CAST, { mode, size: 5 });
    assert.equal(b.level, 4);
    assert.equal(b.strategy, 0);
    assert.ok(b.ai.think > LEVELS[0].think && b.ai.rate < LEVELS[0].rate);
    assert.equal(b.ai.damage, 0.45);
    assert.equal(b.ai.lead, 0);
  }
});

test('八张地图三种玩法均提供三项剧情任务，奖励即时且每人每局只发一次', () => {
  for (const mode of ['solo', 'bomb', 'tower'] as const)
    for (const map of standardMaps) {
      const b = new Battle(0, 1, () => {}, null, { mode, map });
      const f = b.me,
        other = b.fighters[1];
      const q = b.storyMissions();
      assert.equal(q.length, 3);
      assert.equal(q[0].title, arenas[map].chapter[0]);
      const startGold = f.gold,
        otherGold = other.gold;
      Object.assign(f, b.stations[0]);
      f.hp = 20;
      b.tickStory(f, 0);
      assert.equal(f.story.done, 1);
      assert.equal(f.gold, startGold + q[0].gold);
      assert.ok(f.hp >= 20 + q[0].hp);
      for (let i = 0; i < 10; i++) b.tickStory(f, 0);
      assert.equal(f.gold, startGold + q[0].gold);
      f.total = 160;
      if (mode === 'solo') {
        Object.assign(f, { x: HALF, y: HALF });
        b.tickStory(f, 35);
      } else if (mode === 'bomb') {
        f.kills = 1;
        f.assists = 1;
      } else f.siegeDamage = 180;
      b.tickStory(f, 0);
      assert.equal(f.story.done, 7);
      assert.equal(f.gold, startGold + 300);
      assert.equal(other.gold, otherGold);
      assert.equal(other.story.done, 0);
      if (mode === 'solo') {
        assert.equal(f.xp, 120);
        f.hp = 10;
        f.energy = 10;
        assert.ok(b.buyStorySupply(f));
        assert.equal(f.gold, 200);
        assert.equal(f.hp, 45);
        assert.equal(f.energy, 35);
        f.dead = true;
        assert.equal(b.buyStorySupply(f), false);
      } else {
        assert.equal(f.level, 2);
        assert.equal(f.xp, 20);
        b.revive(f, true);
        b.tickStory(f, 0);
        assert.equal(f.story.done, 7);
        assert.equal(f.gold, startGold + 300);
        if (mode === 'bomb') {
          b.initTeams();
          b.tickStory(f, 0);
          assert.equal(f.story.done, 7);
          assert.equal(f.gold, startGold + 300);
        }
      }
    }
});
test('剧情任务由真实装置操作推进，且联机帧保留结算状态', () => {
  const b = new Battle(0, 1, () => {}, null, { mode: 'bomb', online: true, openingCarrier: 0 });
  const f = b.me;
  Object.assign(f, b.sites[0], { interact: true, action: 99, mx: 0, my: 0 });
  b.tickBomb(1 / 60);
  assert.equal(f.story.actions, 1);
  assert.ok(f.story.done & 4);
  const frame = JSON.parse(encodeWorld(b, 0));
  assert.deepEqual(frame.stories[0], f.story);

  assert.deepEqual([...cleanInput(['storySupply', 'storySupply']).keys], ['storySupply']);
});

function spyGame(size = 5, map = 0) {
  const b = new Battle(0, 1, () => {}, CAST, { mode: 'spy', size, map, online: true });
  for (const f of b.fighters) f.human = true;
  assert.ok(b.caseFile && b.secret);
  return b as Battle & Required<Pick<Battle, 'caseFile' | 'secret'>>;
}
test('卧底模式八张地图和六种人数，站点、地图中心和出生点均可进入', () => {
  for (const map of standardMaps)
    for (const n of undercover.sizes) {
      const b = spyGame(n, map),
        c = b.caseFile;
      assert.equal(b.fighters.length, n);
      assert.equal(new Set(b.secret.spies).size, n === 10 ? 3 : n >= 7 ? 2 : 1);
      assert.equal(c.nodes.length, 6);
      for (const p of [...b.fighters, ...c.nodes, c.meeting])
        assert.ok(!b.blocks.some((o) => Math.abs(p.x - o.x) < o.w / 2 + 18 && Math.abs(p.y - o.y) < o.h / 2 + 18));
      assert.ok(distance(c.pack, c.to) > 1650);
      assert.equal(capacity(b), n);
    }
});
test('卧底取件、调包、验货、投递与假件获胜，普通玩家不能破坏', () => {
  const b = spyGame(),
    c = b.caseFile;
  b.secret.spies = [1];
  const [f, s] = b.fighters;
  const hold = (frames: number) => advance(b, frames, { interact: true });
  Object.assign(f, { x: c.pack.x, y: c.pack.y });
  Object.assign(s, { x: f.x + 12, y: f.y });
  hold(38);
  assert.equal(c.pack.owner, 0);
  assert.doesNotMatch(c.feed[0], /P[0-9]/);
  const masked = JSON.parse(encodeWorld(b, 0, 1)).caseFile.pack;
  assert.equal(masked.owner, -1);
  assert.deepEqual([masked.x, masked.y], [c.to.x, c.to.y]);
  const own = JSON.parse(encodeWorld(b, 0, 0)).caseFile.pack;
  assert.equal(own.owner, 0);
  assert.deepEqual([own.x, own.y], [c.pack.x, c.pack.y]);
  undercover.sabotage(b, f, 0, s);
  assert.equal(b.secret.fake, false);
  undercover.sabotage(b, s, 0, f);
  assert.equal(b.secret.fake, true);
  Object.assign(f, c.meeting);
  advance(b, 1);
  hold(80);
  assert.ok(c.pack.checked && !b.secret.fake && !c.poll);
  Object.assign(f, c.to);
  advance(b, 1);
  hold(63);
  assert.deepEqual(b.score, [1, 0]);
  assert.equal(c.feed[0], '真件已送达 +1');
  b.score[1] = 1;
  c.pack.owner = 0;
  b.secret.fake = true;
  Object.assign(f, c.to);
  advance(b, 1);
  hold(63);
  assert.equal(b.winner, 1);
  assert.equal(c.feed[0], '假件已送达 +1');
  assert.ok(b.secret.log.some((msg: string) => msg.endsWith('假件已送达 +1') && !/P[0-9]/.test(msg)));
  assert.equal(b.secret.suspicion[0], 0);
  assert.equal(f.objectives, 0);
  assert.equal(f.rank, 2);
});
test('真件、双倍真件与假件对所有席位匿名，结算也不记录送件人', () => {
  for (const [fake, urgent, message] of [
    [false, false, '真件已送达 +1'],
    [false, true, '真件已送达 +2'],
    [true, false, '假件已送达 +1'],
  ] as const) {
    const b = spyGame(8), c = b.caseFile;
    const carrier = b.fighters[3];
    c.pack.owner = carrier.id;
    b.secret.fake = fake;
    if (urgent) c.urgent = c.serial;
    Object.assign(carrier, c.to);
    b.score[+fake] = fake ? 2 : urgent ? 3 : 4;
    for (let i = 0; i < 65 && !b.rank; i++) b.step(1 / 60, {}, { 3: { interact: true } });
    assert.equal(b.winner, +fake);
    for (const f of b.fighters) {
      const view = JSON.parse(encodeWorld(b, 0, f.id));
      assert.equal(view.caseFile.feed[0], message);
      assert.deepEqual(view.personal.log.filter((s: string) => s.includes('已送达')), ['1秒　' + message]);
      assert.doesNotMatch(JSON.stringify([view.caseFile.feed, view.personal.log]), /P4/);
      assert.equal(view.people[3][fighterFields.indexOf('objectives')], 0);
    }
  }
});
test('单人卧底只在与快递员交手时有加成，不改变血量、野怪伤害和多人房伤害', () => {
  for (const size of undercover.sizes) {
    const b = spyGame(size);
    const spy = b.fighters[b.secret.spies[0]];
    const [a, v] = b.fighters.filter((f) => !b.secret.spies.includes(f.id));
    const hit = (target: typeof a, attacker: typeof a | null, damage: number) => {
      const before = target.hp;
      b.hit(target, attacker, 20);
      assert.ok(Math.abs(before - target.hp - damage) < 1e-6);
    };
    assert.equal(spy.max, baseHealth(spy.p, 'duel'));
    hit(v, spy, 13.8 * (size <= 6 ? 1.15 : 1));
    hit(spy, a, 13.8 * (size <= 6 ? 0.9 : 1));
    hit(v, a, 13.8);
    hit(spy, null, 20);
  }
});
test('各房型的目标、调包共享冷却及独立破坏冷却', () => {
  for (const [size, real, fake, swap] of [
    [5, 5, 2, 37], [6, 5, 2, 30], [7, 5, 3, 48], [8, 5, 3, 43], [9, 5, 3, 43], [10, 4, 3, 44],
  ]) {
    const b = spyGame(size), s = b.secret, q = b.caseFile.pack;
    const [first, second = first] = s.spies.map((id) => b.fighters[id]);
    for (const f of [first, second]) Object.assign(f, { x: q.x, y: q.y });
    undercover.sabotage(b, first, 0, q);
    assert.ok(s.fake);
    s.fake = false;
    b.time = swap - 0.1;
    undercover.sabotage(b, second, 0, q);
    assert.equal(s.fake, false);
    undercover.sabotage(b, first, 2, q);
    if (first !== second) assert.equal(s.cds[second.id][2], 0);
    b.time = swap;
    undercover.sabotage(b, second, 0, q);
    assert.ok(s.fake);
    for (const side of [0, 1]) {
      const round = spyGame(size);
      round.score = [real - 1, fake - 1];
      undercover.check(round);
      assert.equal(round.winner, null);
      round.score[side]++;
      undercover.check(round);
      assert.equal(round.winner, side);
    }
  }
});
test('倒地可救援，15 秒未获救后可报告，平票不驱逐，投出最后卧底获胜', () => {
  const b = spyGame(),
    c = b.caseFile;
  b.secret.spies = [4];
  const [f, v] = b.fighters;
  Object.assign(v, { x: f.x + 15, y: f.y });
  b.hit(v, f, 999);
  assert.ok(c.down[1]);
  advance(b, 145, { interact: true });
  assert.equal(v.dead, false);
  assert.equal(v.hp, v.max / 2);
  advance(b, 130);
  b.hit(v, f, 999);
  advance(b, 905);
  assert.ok(v.dead && !c.down[1] && c.bodies.length === 1);
  advance(b, 48, { interact: true });
  assert.equal(c.poll.report, 1);
  const time = b.time;
  c.poll.left = 0;
  b.step(0.02);
  b.step(0.02, { keys: ['vote4'] }, { 2: { keys: ['vote0'] }, 3: { keys: ['vote4'] }, 4: { keys: ['vote0'] } });
  assert.equal(b.time, time);
  assert.equal(c.poll, null);
  assert.equal(b.rank, null);
  c.lock = 0;
  Object.assign(f, c.meeting);
  advance(b, 1);
  advance(b, 64, { interact: true });
  assert.ok(b.caseFile.poll);
  b.caseFile.poll.left = 0;
  b.step(0.02);
  b.step(0.02, { keys: ['vote4'] }, { 2: { keys: ['vote4'] }, 3: { keys: ['vote4'] }, 4: { keys: ['vote0'] } });
  assert.equal(b.winner, 0);
});
test('个人快照隔离身份、伪造记录和投票，结算才公开', () => {
  const b = spyGame(8);
  b.secret.spies = [0, 2];
  b.secret.votes = { 0: 1, 1: 3 };
  b.secret.fake = true;
  b.secret.log.push('秘密记录');
  const one = JSON.parse(encodeWorld(b, 0, 1));
  assert.deepEqual(one.personal.partners, []);
  assert.equal(one.personal.vote, 3);
  assert.ok(!one.personal.altered && !JSON.stringify(one).includes('秘密记录'));
  assert.deepEqual(JSON.parse(encodeWorld(b, 0, 2)).personal.partners, [0, 2]);
  const next = b;
  assert.deepEqual([...next.secret.spies], [0, 2]);
  next.timer = 0;
  undercover.check(next);
  assert.equal(next.winner, 1);
  assert.ok(JSON.parse(encodeWorld(next, 0, 1)).personal.log.includes('秘密记录'));
});

test('卧底模式 AI 投票优先用自己查到的身份，不能读取别人的调查结果', () => {
  const b = spyGame(6), c = b.caseFile, s = b.secret;
  s.spies = [5];
  b.fighters[1].human = b.fighters[2].human = false;
  s.suspicion[3] = 0.8;
  s.investigated[1] = { 5: true, 3: false };
  c.poll = { by: 0, report: null, left: 10, phase: 'vote', ready: [], count: 0 };
  undercover.meetingStep(b, 1 / 60, {}, {});
  assert.equal(s.votes[1], 5);
  assert.equal(s.votes[2], -1);
  assert.doesNotMatch(encodeWorld(b, 0, 2), /investigated/);
});

test('监控区内卧底 AI 先断电再调包，快递员 AI 在假件临界时验货', () => {
  const b = spyGame(), c = b.caseFile, s = b.secret;
  b.blocks = [];
  s.spies = [1];
  const [courier, agent] = b.fighters;
  Object.assign(courier, c.meeting);
  Object.assign(agent, c.meeting);
  Object.assign(c.pack, c.meeting, { owner: 0 });
  b.score[1] = undercover.rooms[b.size].fake - 1;
  undercover.bot(b, agent);
  assert.ok(c.black > b.time);
  assert.equal(s.fake, true);
  assert.equal(s.suspicion[1], 0);
  undercover.bot(b, courier);
  assert.equal(courier.interact, true);
  assert.equal(undercover.task(b, courier)?.[0], '验货');
});
