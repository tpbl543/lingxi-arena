import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../battle';
import { visibleFrame } from '../visibility';
import { checkpoint, restore } from '../simulation/state';

function setup() {
  const b = new Battle(1, 1, undefined, null, { seed: 123 });
  b.blocks = [];
  b.brush = [];
  b.items = [];
  b.fighters.forEach((f, i) => Object.assign(f, { x: 1000 + 98 * i, y: 1000, think: 100 }));
  return b;
}
const step = 1 / 60;

test('施法时自动进化不打断前摇，技能只释放一次', () => {
  const b = setup(), f = b.me;
  f.xp = 140;
  b.step(step, { keys: ['r'], casts: { r: { x: 1098, y: 1000 } } });
  assert.ok(f.windup && f.level === 1);
  for (let n = 0; n < 34; n++) b.step(step);
  assert.ok(!f.windup && f.ultTime && f.cd[2] > 0);
  assert.equal(b.fx.filter(e => e.type === 'sigil' && e.msg === 5).length, 1);
  for (let n = 0; n < 40; n++) b.step(step);
  assert.equal(f.level, 1);
  assert.ok(f.cd[2] > 0);
});
test('引爆、拆除、终局均立刻停震，新回合购买期不继承余震', () => {
  for (const reason of ['引爆成功', '拆除成功', '攻方全灭']) {
    const b = new Battle(0, 1, undefined, null, { mode: 'bomb', seed: 2 });
    b.tremor(b.me, 6);
    assert.equal(b.shake, 6);
    b.endRound(0, reason);
    assert.equal(b.shake, 0);
    b.shake = 4;
    b.initTeams();
    b.shoppingStep(10, step, {});
    assert.equal(b.shake, 0);
    b.score[0] = 7;
    b.tremor(b.me, 4);
    b.endRound(0, reason);
    assert.ok(b.rank && !b.shake);
  }
});
test('普通命中显示伤害，强击退只打断一次，免疫和空放没有重击反馈', () => {
  const b = setup(), v = b.fighters[1];
  b.fire(b.me, 0);
  for (let n = 0; n < 12; n++) b.moveShots(step);
  assert.ok(b.fx.some(e => e.type === 'impact'));
  assert.equal(b.fx.find(e => e.type === 'text')?.msg, Math.round(v.max - v.hp));
  assert.ok(!b.fx.some(e => e.type === 'heavy'));
  assert.ok(b.cast(v, 2, b.me));
  b.hit(v, b.me, 42, 320);
  b.stagger(v, 1);
  v.ghost = 1;
  assert.ok(!b.hit(v, b.me, 42, 320));
  assert.equal(b.fx.filter(e => e.type === 'interrupt' && e.msg === '打断！').length, 1);
  assert.ok(!b.fx.some(e => e.type === 'spell'));
  assert.equal(b.fx.filter(e => e.type === 'heavy').length, 1);
  for (const id of [0,1,2]) {
    const hit = visibleFrame(b, 0, id).fx.find(e => e.type === 'heavy');
    assert.ok(hit && !('attacker' in hit) && !('subject' in hit));
    assert.equal(hit.personal, id !== 2);
  }
  assert.ok(!v.windup);
});
test('完美闪避只奖励实际穿越起点的一枚敌弹，支持中途恢复', () => {
  for (const kind of ['enemy', 'friendly', 'blocked', 'late', 'empty']) {
    const b = setup(), v = b.fighters[1];
    if (kind === 'friendly') v.team = b.me.team;
    if (kind === 'blocked') b.blocks.push({ x: 1042, y: 1000, w: 12, h: 28, hp: 500, flash: 0 });
    if (kind === 'late') v.x += 120;
    if (kind !== 'empty') for (let i = 0; i < 2; i++) b.shoot(v, Math.PI, 10, 570);
    b.dodge(b.me, Math.PI / 2);
    for (const battle of [b, restore(checkpoint(b))]) {
      for (let n = 0; n < 20; n++) battle.step(step);
      const perfect = battle.fx.filter(e => e.type === 'perfect' && e.msg === '完美闪避');
      assert.equal(perfect.length, kind === 'enemy' ? 1 : 0, kind);
      if (perfect.length) assert.ok(perfect[0].to.y > perfect[0].y + 100);
    }
  }
});
test('双杀到五杀、击败回血前的绝境逆转和全场终结可以叠加，不公开坐标', () => {
  const b = setup(), f = b.me;
  const result = [];
  for (let i = 1; i <= 5; i++) {
    b.time++;
    b.hit(b.fighters[i], f, 1000);
    result.push(b.news[0].title);
  }
  assert.deepEqual(result, [undefined, '双杀', '三杀', '四杀', '五杀']);
  const avenger = b.fighters[6], spectator = b.fighters[7];
  spectator.x = 3200;
  avenger.hp = avenger.max / 5;
  b.hit(f, avenger, 1000);
  assert.ok(avenger.hp > avenger.max / 5 && b.news[0].reversal);
  assert.equal(f.streak, 0);
  assert.ok(b.fx.some(e => e.type === 'reversal'));
  const frame = visibleFrame(b, 0, spectator.id);
  assert.ok(frame.news[0].shutdown?.includes('5 连杀'));
  assert.ok(!frame.fx.some(e => e.type === 'reversal'));
  assert.ok(!('x' in frame.news[0]) && !('y' in frame.news[0]));
});
test('非连续击败、普通血量和卧底倒地不误报', () => {
  const b = setup();
  b.hit(b.fighters[1], b.me, 1000);
  b.time += 6.1;
  b.hit(b.fighters[2], b.me, 1000);
  assert.ok(!b.news[0].title && !b.news[0].reversal);
  const spy = new Battle(0, 1, undefined, null, { mode: 'spy', seed: 3 });
  spy.me.hp = 1;
  spy.hit(spy.fighters[1], spy.me, 1e5);
  assert.ok(spy.fighters[1].dead && !spy.news.length);
  assert.ok(!spy.fx.some(e => e.type === 'reversal'));
});
test('隐身施法特效不出现在对方视野或快照主体标识中', () => {
  const b = setup(), v = b.fighters[1];
  assert.ok(b.cast(v, 1, v));
  v.invis = 2;
  assert.ok(!b.visible(v, b.me));
  assert.ok(!visibleFrame(b, 0, 0).fx.some(e => e.type === 'sigil'));
  const event = visibleFrame(b, 0, v.id).fx.find(e => e.type === 'sigil');
  assert.ok(event && !('subject' in event));
});
test('分身大招为三个身影提供相同纹样，不暴露真身', () => {
  const b = new Battle(23, 1, undefined, null, { seed: 95 });
  assert.ok(b.cast(b.me, 2, b.fighters[1]));
  b.tickCasting(b.me, 0.6);
  const icons = b.fx.filter(e => e.type === 'sigil');
  assert.equal(icons.length, 3);
  for (const actor of [b.me, ...b.doubles])
    assert.ok(icons.some(e => e.msg === 71 && e.x === actor.x && e.y === actor.y));
});
test('极限闪避复用拳击扇面与爆炸范围，空挥和友方范围技能不触发', () => {
  for (const mode of ['miss', 'ally', 'punch', 'blast']) {
    const b = setup(), f = b.fighters[1];
    const origin = { x: b.me.x, y: b.me.y };
    b.dodge(b.me, Math.PI / 2);
    if (mode === 'ally') f.team = b.me.team;
    if (mode === 'blast' || mode === 'ally') b.blast(f, origin, 48, 30, 0, f.color);
    else b.martialStrike(f, mode === 'miss' ? 0 : Math.PI, 105, 30, 'punch');
    assert.equal(b.fx.some(e => e.type === 'perfect'), mode === 'blast' || mode === 'punch');
  }
});
test('零号位已由 AI 接管时，最后一位真人出局仍常速观战', () => {
  const b = new Battle(0, 1, undefined, null, { mode: 'bomb', seed: 7, online: true, openingCarrier: 0 });
  b.me.human = false;
  b.fighters[1].human = true;
  Object.assign(b.bomb, b.sites[0], { site: 0, owner: null });
  b.timer = 1;
  b.hit(b.fighters[1], null, 1e5);
  b.step(step);
  assert.ok(!b.pauseRound && b.timer > .98);
  for (let i = 0; i < 60; i++) b.step(step);
  assert.equal(b.reason, '引爆成功');
  assert.ok(b.pauseRound && b.speedRate === 1 && !b.me.dead);
});
test('连续回血合并为单个数字，升级与觉醒各触发一次上升光效', () => {
  const b = setup();
  b.me.hp = 5;
  b.heal(b.me, 16);
  b.heal(b.me, 16);
  assert.deepEqual(b.fx.filter(e => e.type === 'text').map(e => e.msg), ['+32']);
  b.me.xp = 140;
  b.step(step);
  b.me.charge = 100;
  b.awaken(b.me);
  b.awaken(b.me);
  assert.equal(b.fx.filter(e => e.type === 'rise').length, 2);
});

test('乱斗单机、联机和 AI 均按强攻、生存顺序自动进化，满级不重复', () => {
  for (const online of [false,true]) {
    const b = new Battle(0, 1, undefined, null, {mode:'solo', online, seed:42});
    const fighters = [b.me, b.fighters[1]];
    const base = fighters.map(f => ({ dmg:f.dmg, max:f.max }));
    for (const f of fighters) Object.assign(f,{xp:130,think:100,hp:f.max-80});
    b.step(step);
    fighters.forEach((f,i) => {
      assert.equal(f.level,1);
      assert.equal(f.dmg,base[i].dmg*1.16);
      assert.equal(f.max,base[i].max);
      f.xp=370;
    });
    b.step(step);
    b.step(step);
    fighters.forEach((f,i) => {
      assert.equal(f.level,2);
      assert.equal(f.max,base[i].max+35);
      assert.equal(f.hp,base[i].max-20);
    });
  }
});

test('大招终结只随本人可见的击败特效出现，持续伤害也按致命一击判断', () => {
  const b = setup(), f = b.me, victim = b.fighters[1];
  victim.hp = 1;
  b.step(step, { keys: ['r'], casts: { r: { x: victim.x, y: victim.y } } });
  for (let n = 0; n < 90 && !victim.dead; n++) b.step(step);
  assert.ok(victim.dead && f.casting == null);
  const finish = (id: number) => visibleFrame(b, 0, id).fx.find(e => e.type === 'elimination');
  const mine = finish(f.id);
  assert.ok(mine?.personal && mine.msg === 5);
  assert.ok(!('attacker' in mine) && !('subject' in mine));
  assert.equal(finish(2)?.msg, undefined);
  assert.equal(finish(victim.id)?.msg, undefined);
  f.x = 3200;
  assert.equal(finish(f.id), undefined);
  assert.equal(restore(checkpoint(b)).fx.length, 0);
});

test('普通攻击和小技能不会借用刚释放的大招，复制大招保留实际技能编号', () => {
  for (const skill of [undefined, 3, 4, 68]) {
    const b = setup();
    b.me.ultTime = b.time;
    if (skill === 68) b.me.p = 7;
    b.hit(b.fighters[1], b.me, 1000, 0, b.me, false, skill);
    const event = b.fx.find(e => e.type === 'elimination');
    assert.ok(event);
    assert.equal(event.msg, skill === 68 ? 68 : undefined);
  }
});
