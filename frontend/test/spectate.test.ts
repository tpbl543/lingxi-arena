import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../../shared/battle';
import {CAST} from '../../shared/powers';
import {spectatorFocus} from '../src/render/spectate';

test('阵亡跟随最近队友，保持或点击切换，全灭不看敌方，复活回本人', () => {
  const game = new Battle(0,1,undefined,CAST,{mode:'gift',size:4,map:9,seed:2027});
  const [me,a,b,c] = game.fighters.filter(f => f.team === game.me.team);
  me.dead = true;
  b.x = me.x;
  b.y = me.y;
  assert.equal(spectatorFocus(game), b);
  b.x += 800;
  assert.equal(spectatorFocus(game,b), b);
  assert.equal(spectatorFocus(game,b,true), c);
  assert.equal(spectatorFocus(game,c,true), a);
  c.dead = true;
  assert.equal(spectatorFocus(game,c), a);
  a.dead = b.dead = true;
  assert.equal(spectatorFocus(game,a), me);
  game.revive(me);
  assert.equal(spectatorFocus(game,b), me);
});

test('乱斗仅在真人全员淘汰后跟随存活 AI，视野被过滤或出现真人时退回本人', () => {
  const game = new Battle(0, 1, undefined, CAST, {
    mode: 'solo', online: true, seed: 2027, seats: [{ p: 0 }, { p: 1 }],
  });
  const [me, other, first, next] = game.fighters;
  me.dead = true;
  assert.equal(spectatorFocus(game), me);
  other.dead = true;
  assert.equal(spectatorFocus(game), first);
  game.screened = true;
  game.speedPlayers = 2;
  first.hidden = true;
  assert.equal(spectatorFocus(game), me);
  first.dead = true;
  assert.equal(spectatorFocus(game), next);
  game.speedPlayers = 0;
  assert.equal(spectatorFocus(game, next), me);
});
