import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle } from '../battle.ts';
import { undercover } from '../undercover.ts';
import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';

function fixture(level = 1) {
  const b = new Battle(0, level, undefined, null, { mode: 'spy', online: true, size: 8, seed: 437 });
  const c = b.caseFile!, s = b.secret!;
  b.blocks = [];
  b.items = [];
  b.brush = [];
  s.spies = [6, 7];
  c.meeting = { x: 900, y: 1600 };
  c.to = { x: 3100, y: 1600 };
  c.pack = { x: 2600, y: 1600, owner: null, checked: false };
  const [f, one, two] = b.fighters;
  for (const o of b.fighters)
    Object.assign(o, { x: 3500, y: 3300, human: true, p: 0, cd: [25, 25, 25] });
  Object.assign(f, { x: 1700, y: 1600, human: false });
  return { b, c, s, f, one, two };
}

test('他人持件坐标、身份和调查结果不影响相同视野下的快递员行动', () => {
  for (const level of [4, 0, 1, 2, 3]) {
    const trial = (owner: number) => {
      const { b, c, s, f, one, two } = fixture(level);
      Object.assign(one, { x: f.x - 230, y: f.y });
      Object.assign(two, { x: f.x + 195, y: f.y - 80 });
      c.pack.owner = owner;
      c.pack.x = b.fighters[owner].x;
      c.pack.y = b.fighters[owner].y;
      s.spies = [owner, 7];
      s.fake = owner === 2;
      s.investigated[5] = { [owner]: true };
      undercover.bot(b, f);
      return [f.mx, f.my, f.sprint, f.interact, f.aim, f.angle, b.shots.length];
    };
    assert.deepEqual(trial(1), trial(2));
  }
});

test('画外、停电和隐身的攻击者、倒地位置、遗体均不泄漏给 AI', () => {
  for (const condition of ['画外', '停电', '隐身']) {
    const trial = (sign: number) => {
      const { b, f, s, c, one, two } = fixture(3);
      const dy = condition === '画外' ? 510 : 240;
      if (condition === '停电') c.black = 5;
      Object.assign(f, { hp: f.max / 2, p: 22 });
      for (const o of [one, two]) Object.assign(o, { x: f.x, y: f.y + sign * dy, invis: condition === '隐身' ? 3 : 0 });
      if (condition !== '隐身') c.bodies.push({ id: 4, x: f.x, y: f.y + sign * dy });
      two.dead = true;
      c.down[2] = { until: 10, x: two.x, y: two.y };
      s.suspicion[1] = 4;
      undercover.hit(b, f, one);
      assert.equal(s.anger[0], undefined);
      undercover.bot(b, f);
      assert.equal(b.shots.length, 0);
      return [f.mx, f.my, f.aim, f.interact];
    };
    assert.deepEqual(trial(-1), trial(1));
  }
});

test('快递员优先相信本人的调查，避开射线中的无辜者再开火', () => {
  const { b, f, s, one, two } = fixture();
  Object.assign(one, { x: f.x + 110, y: f.y });
  Object.assign(two, { x: f.x + 210, y: f.y });
  s.suspicion[1] = 5;
  s.anger[0] = { id: 1, until: 3 };
  s.investigated[0] = { 1: false, 2: true };
  undercover.bot(b, f);
  assert.equal(b.shots.length, 0);
  assert.ok(Math.abs(f.my) > 0.3);
  one.y += 120;
  b.time = 0.3;
  undercover.bot(b, f);
  assert.equal(b.shots.length, 1);
  assert.deepEqual(f.aim, { x: two.x, y: two.y });
});

test('未封签先分守两站，验货后到签收站接应，普通以上先判断调查能否赶上', () => {
  for (const level of [1, 2, 3]) {
    const { b, f, c, two } = fixture(level);
    c.pack.owner = 4;
    Object.assign(two, { x: f.x, y: f.y, human: false });
    undercover.bot(b, f);
    undercover.bot(b, two);
    assert.ok(f.mx < 0 && two.mx > 0);
    c.pack.checked = true;
    b.time = 0.3;
    undercover.bot(b, f);
    assert.ok(f.mx > 0);
    Object.assign(c, { event: '身份调查', until: 15 });
    b.time = 0.6;
    undercover.bot(b, f);
    assert.ok(f.mx < 0);
    c.until = 2;
    b.time = 0.9;
    undercover.bot(b, f);
    assert.ok(f.mx > 0);
  }
});

test('救援优先保住已经开始的读条，另一人留在外侧接应，不读他人进度', () => {
  const { b, f, c, s, one, two } = fixture();
  Object.assign(one, { x: f.x + 35, y: f.y, dead: true, hp: 0 });
  c.down[1] = { x: one.x, y: one.y, until: 15 };
  Object.assign(two, { x: f.x + 110, y: f.y, human: false });
  undercover.bot(b, f);
  assert.equal(f.interact, true);
  for (const fraction of [0, 0.9]) {
    s.think[two.id] = 0;
    c.progress[0] = fraction;
    undercover.bot(b, two);
    assert.equal(two.interact, false);
    assert.ok(two.mx > 0);
  }
  c.progress[0] = 0;
  for (let i = 0; i < 90; i++) b.step(1 / 60);
  assert.ok(c.progress[0] > 0.7);
  c.down[1].until = b.time + 0.8;
  for (let i = 0; i < 42; i++) b.step(1 / 60);
  assert.equal(one.dead, false);
  assert.equal(f.assists, 1);
});

test('不会救起自己查明的卧底，卧底只救同伴', () => {
  for (const role of ['快递员', '卧底']) {
    const { b, f, c, s, one } = fixture();
    Object.assign(one, { x: f.x + 45, y: f.y, dead: true });
    c.down[1] = { x: one.x, y: one.y, until: 15 };
    if (role === '快递员') s.investigated[0] = { 1: true };
    else s.spies = [0, 7];
    undercover.bot(b, f);
    assert.equal(f.interact, false);
    b.time = 0.3;
    s.spies = [0, 1];
    undercover.bot(b, f);
    assert.equal(f.interact, true);
  }
});

test('卧底不追不可见的持件人，不向画面外的玩家伪造证据', () => {
  const { b, f, c, s, one, two } = fixture();
  b.time = 30;
  s.spies = [0, 7];
  Object.assign(one, { x: f.x + 120, y: f.y, invis: 5 });
  Object.assign(two, { x: f.x - 210, y: f.y + 40 });
  Object.assign(c.pack, { owner: 1, x: one.x, y: one.y });
  s.suspicion[1] = 6;
  undercover.bot(b, f);
  assert.equal(s.fake, false);
  assert.equal(s.suspicion[1], 6);
  assert.equal(s.suspicion[2], 0.8);
  assert.ok(f.mx < 0);
  one.invis = 0;
  b.time = 30.3;
  undercover.bot(b, f);
  assert.equal(s.fake, true);
});

test('卧底避开已封签的取件，持件时等即将转好的调包再送达', () => {
  const { b, f, c, s } = fixture();
  s.spies = [0, 7];
  Object.assign(c.pack, { x: f.x, y: f.y, checked: true });
  undercover.bot(b, f);
  assert.equal(f.interact, false);
  Object.assign(c.pack, { owner: 0, checked: false });
  Object.assign(f, c.to);
  s.cds[0][0] = 3;
  for (let i = 0; i < 130; i++) b.step(1 / 60);
  assert.deepEqual(b.score, [0, 0]);
  for (let i = 0; i < 140; i++) b.step(1 / 60);
  assert.deepEqual(b.score, [0, 1]);
});

test('持件绕墙投递，途中自检查点恢复与连续 60 Hz 推进一致', () => {
  const { b, f, c } = fixture();
  c.pack.owner = f.id;
  c.pack.checked = true;
  b.blocks = [{ x: 2410, y: f.y, w: 115, h: 630, hp: 400, flash: 0 }];
  for (let i = 0; i < 90; i++) b.step(1 / 60);
  const copy = restore(checkpoint(b));
  for (let i = 0; i < 660 && b.score[0] === 0; i++) {
    b.step(1 / 60);
    copy.step(1 / 60);
  }
  assert.deepEqual(b.score, [1, 0]);
  assert.equal(canonical(logicalState(b)), canonical(logicalState(copy)));
});

test('倒计时只够直送时不再折返验货，时间充裕仍优先封签', () => {
  for (const timer of [3, 90]) {
    const { b, c, f } = fixture(2);
    b.timer = timer;
    b.time = 720 - timer;
    const rules = undercover.rooms[b.size];
    b.score = [rules.real - 1, rules.fake - 1];
    c.next = 740;
    c.pack.owner = f.id;
    Object.assign(f, c.to);
    undercover.bot(b, f);
    if (timer === 3) {
      assert.equal(f.interact, true);
      for (let i = 0; i < 65; i++) b.step(1 / 60);
      assert.deepEqual(b.score, [rules.real, rules.fake - 1]);
      assert.equal(b.winner, 0);
    } else {
      assert.equal(f.interact, false);
      assert.ok(f.mx < 0);
    }
  }
});

test('救援被打断时还击，威胁消失后重新施救', () => {
  const { b, f, c, s, one, two } = fixture();
  Object.assign(one, { x: f.x + 35, y: f.y, dead: true, hp: 0 });
  c.down[1] = { x: one.x, y: one.y, until: 15 };
  undercover.bot(b, f);
  assert.equal(f.interact, true);
  b.time = 1;
  Object.assign(two, { x: f.x - 130, y: f.y });
  s.investigated[0] = { 2: true };
  b.hit(f, two, 10);
  undercover.bot(b, f);
  assert.equal(f.interact, false);
  assert.equal(b.shots.length, 1);
  two.x += 1600;
  b.time = 1.3;
  undercover.bot(b, f);
  assert.equal(f.interact, true);
});

test('有威胁时只锁定可见的同名分身，不能根据席位找到隐身本体', () => {
  const { b, f, one, s } = fixture(2);
  Object.assign(one, { x: f.x - 125, y: f.y, p: 23, cd: [0, 0, 0] });
  assert.ok(b.cast(one, 0, f));
  one.invis = 4;
  const image = b.doubles[0];
  Object.assign(image, { x: f.x + 145, y: f.y });
  s.investigated[0] = { 1: true };
  undercover.bot(b, f);
  assert.equal(b.shots.length, 1);
  assert.ok(b.shots[0].vx > 0);
  assert.deepEqual(f.aim, { x: image.x, y: image.y });
});
