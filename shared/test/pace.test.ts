import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stop } from '../input';
import { packInput, unpackInput, numberedInput, readInput, isProbe } from '../protocol';
import { save, load } from '../lockstep/checkpoint';
import { Timeline, digest } from '../lockstep/timeline';
import { Receiver } from '../lockstep/receiver';
import { createGame, stepGame, type Inputs } from '../simulation/kernel';
import { eligiblePlayers, finalCamera } from '../simulation/pace';
import { visibleFrame } from '../visibility';
import { setup } from './scenario';

const fast = { ...stop, fast: true } as const;
const duelists = () => {
  const game = createGame(setup('solo', false), 43);
  for (const f of game.fighters.slice(0, 2)) game.hit(f, null, 10000);
  return game;
};

test('快进单字节独占，带序号时不与心跳冲突，拒绝拼接其他操作', () => {
  const data = packInput(fast);
  assert.equal(data.length, 1);
  const packet = numberedInput(data, 1);
  assert.equal(isProbe(packet), false);
  assert.deepEqual(readInput(packet, 1), fast);
  assert.throws(() => unpackInput(Uint8Array.of(...data, 0)));
});

test('真人分别按住贡献 1/N，允许错峰松手，掉线不保留贡献，AI 不计入', () => {
  const game = duelists();
  const hold = (count: number, input: Inputs) => {
    for (let i = 0; i < count; i++) stepGame(game, 0, input);
  };
  hold(13, { 0: fast, 2: fast });
  assert.equal(game.speedRate, 1);
  hold(14, { 0: fast, 1: fast });
  assert.equal(game.speedRate, 2);
  assert.equal(game.speedVotes, 2);
  const start = game.time;
  hold(12, { 0: fast });
  assert.equal(game.speedRate, 1.5);
  assert.ok(Math.abs(game.time - start - 18/60) < 1e-8);
  hold(100, { 0: fast, 1: fast });
  assert.equal(game.speedRate, 5);
  hold(1, { 1: fast });
  assert.equal(game.speedRate, 3);
  game.fighters[1].human = false;
  hold(1, { 1: fast });
  assert.equal(game.speedRate, 1);
  assert.equal(game.speedVotes, 0);
  assert.equal(game.holds, undefined);
});

test('联机复活制、倒地可救、真人仍存活及换边均不接受加速', () => {
  for (const mode of ['gift', 'city', 'tower', 'freight', 'solo', 'bomb', 'spy'] as const) {
    const b = createGame(setup(mode, false), 33);
    const [a, other] = b.fighters;
    a.dead = true;
    const data = { 0: fast, 1: fast };
    for (let i = 0; i < 20; i++) stepGame(b, 0, data);
    assert.equal(b.speedRate, 1);
    other.dead = true;
    if (b.caseFile) b.caseFile.down[1] = { x: 10, y: 10, until: 20 };
    if (b.caseFile || b.gifts || b.freight || mode === 'tower' || mode === 'city') {
      assert.equal(eligiblePlayers(b), 0);
      assert.equal(visibleFrame(b, 0, 0).state.speedPlayers, 0);
      assert.equal(finalCamera(b, 0), undefined);
      if (!b.caseFile) {
        for (let i = 0; i < 20; i++) stepGame(b, 0, data);
        assert.equal(b.speedRate, 1);
        continue;
      }
      delete b.caseFile.down[1];
    }
    assert.equal(eligiblePlayers(b), 2);
    for (let i = 0; i < 20; i++) stepGame(b, 0, data);
    assert.equal(b.speedRate, 2, mode);
    if (mode === 'bomb') {
      b.timer = .001;
      stepGame(b, 0, data);
      assert.ok(b.pauseRound > 0);
      assert.equal(b.speedRate, 1);
      assert.equal(b.holds, undefined);
    }
  }
});

test('乱斗无人存活前不借用其他选手的视野，残局只跟随一个 AI 的视野', () => {
  const game = duelists();
  const [,other,first,far] = game.fighters;
  other.dead = false;
  assert.equal(visibleFrame(game, 0, 0).people[first.id][0], null);
  other.dead = true;
  Object.assign(first, { x: 100, y: 100 });
  Object.assign(far, { x: 3100, y: 3100 });
  const view = visibleFrame(game, 0, 0);
  assert.equal(view.people[first.id][0], first.x);
  assert.equal(view.people[far.id][0], null);
  first.dead = true;
  assert.equal(finalCamera(game, 0), far);
});

test('多人快进的按住时间、分数余量和输入可从中途检查点恢复，回放一致', () => {
  const game = duelists();
  const history = new Timeline(setup('solo', false), 43);
  const client = new Receiver();
  for (let i = 0; i < 180; i++) {
    const inputs: Inputs = i < 140 ? { 0: fast } : {};
    if (i >= 52 && i < 160) inputs[1] = fast;
    stepGame(game, 0, history.take(inputs, history.initial));
    if ((i + 1) % 4) continue;
    const packet = history.flush(game, 0)!;
    if (i === 15) {
      const checkpoint = save(game, i + 1, 0, history.initial, history.commands.held);
      const state = load(checkpoint);
      assert.equal(state.game.holds?.remainder, 1);
      assert.equal(state.held[0].fast, true);
      client.decode(history.recover(1)[0]);
      client.decode(checkpoint);
    } else if (i > 15) client.decode(packet);
  }
  const copy = client.replica;
  assert.equal(digest(copy.game!, copy.clock, copy.tick, copy.commands), digest(game, 0, history.tick, history.commands));
  assert.equal(game.speedRate, 1);
});

test('拒绝带有越界快进余量的检查点', () => {
  const game = duelists();
  stepGame(game, 0, { 0: fast });
  game.holds!.remainder = 99999;
  assert.throws(() => load(save(game, 1, 0, 3, { 0: fast })));
});
