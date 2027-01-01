import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle.ts';
import { cityUse, disableCity, dropCity } from '../../shared/city/objectives.ts';
import { Dispatch } from '../../shared/dispatch/match.ts';
import { offices, pos } from '../../shared/dispatch/map.ts';
import { configure, standard, wire } from '../src/render/brush.ts';
import { combatState, playerStatus, wireHeader, wirePadText } from '../src/render/wire-status.ts';

function capture(b: Battle, guest = false, touch = false) {
  const labels: string[] = [];
  const c = { fillRect() {}, strokeRect() {}, fillText(s: string) { labels.push(s); } } as unknown as CanvasRenderingContext2D;
  configure(c, standard);
  const key = (action: string) => action === 'h' ? 'L' : 'K';
  wireHeader(c, b, guest, key, touch);
  assert.deepEqual(labels, []);
  configure(c, wire);
  wireHeader(c, b, guest, key, touch);
  return labels;
}

test('线稿按自己的席位显示带包、掉落、安放和拆除，不把旁观视角当自己', () => {
  const b = new Battle(0, 1, undefined, null, { mode:'bomb', seed:5, openingCarrier:0 });
  assert.deepEqual(capture(b), ['已带包', '进攻 A / B']);
  assert.deepEqual(capture(b, true), ['观战', '仅旁观']);
  Object.assign(b.me, pos(b.sites[0]));
  assert.deepEqual(capture(b), ['已带包', '按住 K 安放']);
  b.me.action = .2;
  assert.match(capture(b)[1], /安放中/);
  b.me.action = 0;
  b.bomb.owner = null;
  assert.deepEqual(capture(b), ['未带包', '炸药包掉落']);
  b.bomb.owner = 2;
  assert.deepEqual(capture(b), ['未带包', '掩护队友']);
  b.attacking = 1 - b.me.team;
  const defending = capture(b);
  b.bomb.owner = -1;
  assert.deepEqual(capture(b), defending);
  Object.assign(b.bomb, b.sites[0], {site:0, owner:null});
  assert.deepEqual(capture(b), ['A 点已安放', '按住 K 拆除']);
  b.me.dead = true;
  assert.equal(capture(b)[0], '已阵亡');
  b.pauseRound = 1;
  assert.equal(capture(b)[0], '回合结束');
});

test('线稿双层地图仅为自己标出真件和假件', () => {
  const b = new Dispatch(0, 1, undefined, null, {mode:'dispatch', seed:38, size:3, openingCarrier:0});
  const parcel = b.post.parcels[0];
  parcel.owner = b.me.id;
  assert.equal(capture(b)[0], '携带真件');
  parcel.real = false;
  assert.equal(capture(b)[0], '携带假件');
  parcel.owner = 1;
  assert.equal(capture(b)[0], '未带件');
  const unknown = capture(b);
  parcel.real = true;
  assert.deepEqual(capture(b), unknown);
  const site = offices.findIndex(o => o.team === b.me.team);
  Object.assign(b.bomb, pos(offices[site]), {site, owner:null});
  Object.assign(b.me, pos(b.bomb));
  assert.equal(capture(b)[1], 'K 拆除 / L 拒收');
  assert.equal(capture(b, false, true)[1], '长按拆除或拒收');
  b.post.players[b.me.id].refuse = true;
  b.me.action = .1;
  assert.match(capture(b)[1], /^拒收中/);
  b.me.action = b.post.seconds = 0;
  assert.equal(capture(b)[1], '按住 K 拆除');
});

test('线稿按塔的原始阵营显示颜色，夺塔后保留回程提示和自己的储弹数', () => {
  for (const rotation of [0, 1]) {
    const b = new Battle(6, 1, undefined, null, {mode:'city', seed:43, rotation});
    const m = b.me;
    m.stock = 2;
    for (const t of b.city!.towers) {
      const side = t.team;
      Object.assign(m, pos(t), {ghost:0});
      if (side !== m.team) disableCity(b, t);
      cityUse(b, m, true, 3);
      assert.equal(t.team, m.team);
      const labels = [side ? '携带红塔' : '携带蓝塔', side === m.team ? '运往对岸' : '运回本岸', '储弹 ×2'];
      assert.deepEqual(capture(b), labels);
      assert.deepEqual(capture(b, false, true), labels);
      assert.deepEqual(capture(b, true), ['观战', '仅旁观']);
      dropCity(b, m);
      assert.equal(capture(b)[0], '未搬塔');
    }
  }
});

test('线稿显示吸收的实际储弹数，返还后清零，复制技能也能显示', () => {
  const b = new Battle(6, 1, undefined, null, {mode:'duel', seed:43});
  const m = b.me;
  assert.equal(capture(b)[2], '储弹 ×0');
  for (let i = 0; i < 7; i++) b.takeShot(m, pos(m));
  assert.equal(capture(b)[2], '储弹 ×6');
  assert.ok(b.cast(m, 1, b.fighters[1]));
  assert.equal(capture(b)[2], '储弹 ×0');
  m.p = 7;
  assert.equal(capture(b).length, 2);
  b.takeShot(m, pos(m));
  assert.equal(capture(b)[2], '储弹 ×1');
  m.dead = true;
  assert.equal(capture(b).length, 2);
});

test('线稿触屏按键保留大招、蓄力、冷却和觉醒进度', () => {
  assert.equal(wirePadText(2, '虚空漩涡', '', false), '大招\n虚空\n漩涡');
  assert.equal(wirePadText(2, '虚空漩涡', '15.8', true), '大招\n蓄力中');
  assert.equal(wirePadText(2, '虚空漩涡', '10.4', false), '大招\n10.4');
  assert.equal(wirePadText(1, '返还', '3.2', false), '返还\n3.2');
  assert.equal(wirePadText(4, '觉醒', '80%', false), '觉醒\n80%');
});

test('线稿区分金币枚数和包裹，不披露卧底包裹内容', () => {
  const battle = (mode: 'gift'|'spy'|'freight') => new Battle(0, 1, undefined, null, {mode, seed:43});
  const gift = battle('gift');
  gift.gifts!.bags[0] = 5;
  gift.gifts!.counts[0] = 1;
  assert.equal(capture(gift)[0], '携带 1 枚');
  const freight = battle('freight');
  freight.freight!.parcels[0].owner = freight.me.id;
  assert.equal(capture(freight)[0], '已带件');
  const spy = battle('spy');
  Object.assign(spy.caseFile!.pack, {owner:spy.me.id, altered:true});
  const held = playerStatus(spy, false);
  spy.caseFile!.pack.altered = false;
  assert.equal(held.title,'已带件');
  assert.deepEqual(playerStatus(spy, false), held);
  spy.me.root = 2;
  assert.equal(combatState(spy.me), '禁锢');
});
