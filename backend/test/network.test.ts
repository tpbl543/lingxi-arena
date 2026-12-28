import { stop, inputTimeoutMs } from '../../shared/input.ts';
import {Receiver} from '../../shared/lockstep/receiver.ts';
import {startID} from '../../shared/lockstep/batch.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BattleRoom as Room } from '../src/rooms/host';
import {
  packInput, numberedInput, readInput,
  unpackInput,
  chatText,
  type Frame,
  type Input,
  type Mode,
} from '../../shared/protocol.ts';
import { visibleFrame } from '../../shared/visibility';
const options = { mode: 'solo' as const, size: 3, level: 1, map: 0 };
const input: Input = {
  mx: 1,
  my: 0,
  attack: false,
  sprint: true,
  interact: false,
  aim: { x: 100, y: -20.25 },
  keys: [],
  casts: {},
};

test('键盘移动带瞄准占 5 字节，动作去重，单独携带瞄准点', () => {
  const bytes = packInput(input);
  assert.equal(bytes.length, 5);
  assert.deepEqual(unpackInput(bytes), input);
  const msg = unpackInput(packInput({ ...input, keys: ['q', 'q', 'buy999', 'trick5'], casts: { q: input.aim } }));
  assert.deepEqual(msg.keys, ['q', 'trick5']);
  assert.deepEqual(msg.casts.q, input.aim);
});
test('九种键盘方向和触屏摇杆按需携带坐标与动作', () => {
  for (const mx of [-1, 0, 1]) for (const my of [-1, 0, 1]) {
    const value = { ...input, mx, my, aim: null, attack: true, interact: true };
    const bytes = packInput(value);
    assert.equal(bytes.length, 1);
    assert.deepEqual(unpackInput(bytes), value);
  }
  const stick = { ...input, mx: -45/127, my: 31/127 };
  assert.equal(packInput(stick).length, 7);
  assert.equal(packInput({ ...stick, aim:null }).length, 3);
  const mixed = { ...stick, keys: [' ', 'e', 'ready'], casts: { ' ': null, e: { x: -4400, y: 0 }, ready: null } };
  const data = packInput(mixed);
  assert.equal(data.length, 14);
  assert.deepEqual(unpackInput(Buffer.concat([Buffer.of(0), data]).subarray(1)), mixed);
});
test('拒绝残缺输入、未定义操作码与超长消息', () => {
  for (const packet of [[], [0xf0], [0x90, 128, 1], [0x90, 1], [8, 0, 0], [0, 128, 1], [0, 127], [0, 0, 0], [8, 127, 255, 0, 0]]) {
    assert.throws(() => unpackInput(Uint8Array.from(packet)));
  }
  assert.throws(() => unpackInput(Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0)));
  assert.equal(chatText('x'.repeat(81)), '');
  assert.equal(chatText(' 一\n二 '), '一 二');
});
function fake() {
  const sent: (Uint8Array | string)[] = [];
  const socket = { readyState: 1, bufferedAmount: 0, close() {}, terminate() {}, send: (v: Uint8Array | string) => sent.push(v) };
  return { sent, socket, ws: socket };
}
function game(mode: Mode) {
  const r = new Room('ABCDEFGH', { ...options, mode, map:mode==='gift'?9:0, size: mode === 'duel' ? 2 : mode === 'gift' ? 4 : 5 }, false);
  const a = fake(),
    b = fake();
  const first = r.join(a.ws),
    second = r.join(b.ws);
  r.command(first, { type: 'pick', p: 0 }, 0);
  r.command(second, { type: 'pick', p: 1 }, 0);
  r.launch();
  return { r, a, b, first, second };
}
test('常驻服快进随输入过期、断线和新玩家接管立即重新计算', () => {
  const { r, first, second } = game('solo');
  const battle = r.game!;
  r.clock = 0;
  for (const seat of [first, second]) battle.hit(battle.fighters[seat.slot], null, 10000);
  const base = r.next;
  r.acceptInput(first, { ...stop, fast: true }, base);
  while (r.next < base + 300) r.advance(r.next);
  assert.equal(battle.speedRate, 1.5);
  r.advance(base + inputTimeoutMs + 1);
  assert.equal(battle.speedRate, 1);
  r.acceptInput(second, { ...stop, fast: true }, r.next);
  for (let step = 0; step < 15; step++) r.advance(r.next);
  assert.equal(battle.speedRate, 1.5);
  r.drop(second, false);
  r.advance(r.next);
  assert.equal(battle.speedRate, 1);
  r.acceptInput(first, { ...stop, fast: true }, r.next);
  for (let step = 0; step < 15; step++) r.advance(r.next);
  assert.equal(battle.speedRate, 2);
  const ai = battle.fighters.find(f => !f.dead && !f.human)!;
  r.takeSlot(fake().ws, 88, ai.id, '新队员');
  r.advance(r.next);
  assert.equal(battle.speedRate, 1);
  assert.equal(battle.speedVotes, 0);
});
test('常驻服按动作注册表区分购物、模式专属和普通操作',()=>{
  const {r,first}=game('tower');
  const send=()=>r.acceptInput(first,{...input,keys:['ready','buy1','refund','deal1','q','vote0','trick2']},performance.now());
  r.clock=10;
  send();
  assert.deepEqual(first.input?.keys,['ready','buy1','refund']);
  r.clock=0;
  first.stamp=-Infinity;
  send();
  assert.deepEqual(first.input?.keys,['buy1','refund','q']);
});
for (const mode of ['tower', 'bomb', 'solo', 'spy', 'freight', 'duel','gift'] as const) {
  test(mode + ' 双连接独立基准，拥塞后按序恢复并逐批对照服务端', () => {
    const { r, a, b } = game(mode);
    const clients = [a, b].map(({ sent }, slot) => {
      const dec = new Receiver();
      assert.deepEqual(dec.decode(sent.at(-1) as Uint8Array), visibleFrame(r.game!, r.clock, slot));
      return dec;
    });
    for (let i = 1; i <= 60; i++) {
      a.sent.length = b.sent.length = 0;
      b.socket.bufferedAmount = i % 4 ? 0 : 20000;
      r.advance(r.next + 51);
      for (const [slot, c] of [a, b].entries()) {
        if (c.socket.bufferedAmount) {
          assert.equal(c.sent.length, 0);
          continue;
        }
        let frame: Frame|undefined;
        for(const packet of c.sent) frame=clients[slot].decode(packet as Uint8Array);
        assert.deepEqual(frame, visibleFrame(r.game!, r.clock, slot));
      }
    }
  });
}
test('锁定后不能换角，加入打断倒计时，超时者移除后重新计时', () => {
  const r = new Room('ABCDEFGH', options, false);
  const a = r.join(fake().ws, 1);
  const now = performance.now();
  r.command(a, {type:'lock'},now);
  assert.equal(r.deadline,now+5000);
  r.command(a,{type:'pick',p:2},now+1);
  assert.equal(r.config.seats[0]?.p,1);
  const b = r.join(fake().ws,1);
  assert.equal(r.deadline,0);
  r.command(b,{type:'lock'},now+2);
  assert.equal(r.deadline,0);
  r.advance(b.lockUntil-1);
  assert.equal(r.members.size,2);
  r.advance(b.lockUntil);
  assert.equal(r.members.size,1);
  assert.ok(!r.started);
  r.advance(r.deadline);
  assert.ok(r.started);
});

for (const mode of ['solo', 'duel', 'bomb', 'tower', 'spy', 'freight', 'gift'] as const) {
  test(mode + ' 锁定后开战，手动接管 AI，保留进度并按本人视野返房', () => {
    const r = new Room('ABCDEFGH', { ...options, mode, map:mode==='gift'?9:0, size: mode === 'duel' ? 2 : mode === 'gift' ? 4 : 5 }, false);
    const opening = fake();
    const host = r.join(opening.ws, 0);
    host.playerId = 1;
    r.command(host,{type:"lock"},performance.now());
    r.advance(r.deadline - 1);
    assert.equal(!!r.game, false);
    r.advance(r.deadline);
    const battle = r.game!;
    assert.equal(r.config.level, 1);
    assert.equal(battle.fighters.filter(f => f.human).length, 1);
    const ai = battle.fighters[1];
    const hp = ai.hp;
    assert.equal(r.choices()[0], null);
    assert.equal(r.choices()[ai.id], ai.p);
    ai.dead = true;
    assert.equal(r.choices()[ai.id], null);
    ai.dead = false;
    const client = fake();
    const newcomer = r.takeSlot(client.ws, 2, ai.id, '新队员');
    assert.deepEqual(JSON.parse(String(opening.sent.at(-1))), { type: 'substitute', slot: ai.id, name: '新队员' });
    assert.equal(newcomer.slot, ai.id);
    assert.equal(ai.hp, hp);
    assert.equal(ai.human, true);
    assert.equal(r.players.get(ai.id), 2);
    const begin = JSON.parse(String(client.sent[0]));
    assert.equal(begin.type, 'begin');
    assert.equal(begin.ticket, newcomer.ticket);
    assert.equal(begin.config.seats[1].takeover, true);
    assert.equal(begin.config.seats[1].p, ai.p);
    const decoder = new Receiver();
    r.advance(r.next+(3-r.tick%4)*1000/60+0.01);
    let view:Frame|undefined;
    for(const packet of client.sent.slice(1)) view=decoder.decode(packet as Uint8Array);
    assert.deepEqual(view,visibleFrame(battle,r.clock,ai.id));
    r.drop(newcomer, false);
    assert.equal(r.choices()[ai.id], null);
    const back = fake();
    r.resume(back.ws, newcomer.ticket, 2);
    assert.equal(JSON.parse(String(back.sent[0])).config.seats[ai.id].takeover, true);
    assert.equal((back.sent[1] as Uint8Array)[0], startID);
    r.drop(host, true);
    assert.equal(r.choices()[0], null);
    r.finished = 1;
    assert.equal(r.choices()[ai.id], null);
  });
}

test('选人冲突、非房主开战、交换阵营和房主转移', () => {
  const r = new Room('ABCDEFGH', { ...options, mode: 'tower' }, false);
  const a = r.join(fake().ws),
    b = r.join(fake().ws);
  r.command(a, { type: 'pick', p: 1 }, 0);
  r.command(b, { type: 'pick', p: 1 }, 0);
  assert.equal(r.config.seats[1]?.p, null);
  r.command(b, { type: 'pick', p: 2 }, 0);
  r.command(b, { type: 'swap' }, 0);
  assert.equal(b.slot, 2);
  r.command(b, { type: 'lock' }, 0);
  assert.ok(!r.game);
  r.drop(a, true);
  assert.equal(b.slot, 0);
  assert.equal(r.config.seats[0]?.p, 2);
});
test('卧底密聊仅发送给存活卧底，按连接限频', () => {
  const { r, a, b, first, second } = game('spy');
  r.game!.secret!.spies = [0];
  a.sent.length = b.sent.length = 0;
  const m = { type: 'chat' as const, text: '仅卧底', secret: true };
  r.command(first, m, 0);
  r.command(first, m, 1);
  r.command(second, m, 900);
  r.game!.fighters[0].dead = true;
  r.command(first, { ...m, secret: false }, 1200);
  assert.equal(a.sent.length, 1);
  assert.equal(b.sent.length, 0);
});
test('亡命快递房主可选超市，客人换阵营保留选择，开局后阵营固定', () => {
  const r = new Room('ABCDEFGH', { ...options, mode: 'freight', size: 5, firstSide: 2 }, false);
  const host = r.join(fake().ws), guest = r.join(fake().ws);
  r.command(host, {type:'pick', p:0}, 0);
  r.command(guest, {type:'pick', p:1}, 0);
  r.command(guest, {type:'swap'}, 0);
  assert.equal(guest.slot, 5);
  assert.equal(r.config.seats[5]?.p, 1);
  r.launch();
  assert.equal(r.game!.fighters[0].team, 2);
  assert.equal(r.game!.fighters[guest.slot].team, 2);
  r.command(guest, {type:'swap'}, 0);
  assert.equal(guest.slot, 5);
});

test('输入序号跨越变长边界且不能重复消费',()=>{
  for(const n of [1,127,128,16384,1000000]){
    const bytes=numberedInput(packInput(input),n);
    assert.deepEqual(readInput(bytes,n),unpackInput(packInput(input)));
    assert.equal(readInput(bytes,n+1),null);
  }
});

test('单挑满员需锁定，拒绝第三人，返房后能按两席结算', () => {
  const r = new Room('ABCDEFGH', { ...options, mode: 'duel', size: 2 }, true);
  const a = fake(), b = fake();
  const first = r.join(a.ws, 0);
  assert.equal(!!r.game, false);
  const s = r.join(b.ws, 0);
  assert.equal(r.deadline,0);
  r.command(first,{type:'lock'},performance.now());
  r.command(s,{type:'pick',p:1},performance.now());
  r.command(s,{type:'lock'},performance.now());
  assert.throws(() => r.join(fake().ws), /已满/);
  r.advance(r.deadline + 1);
  const game = r.game!;
  assert.deepEqual(game.fighters.map(f => f.human), [true, true]);
  assert.notEqual(game.me.p, game.fighters[1].p);
  r.drop(s, false);
  assert.equal(game.fighters[1].human, false);
  const back = fake();
  r.resume(back.ws, s.ticket);
  const decoder = new Receiver();
  r.advance(r.next+(3-r.tick%4)*1000/60+0.01);
  let restored:Frame|undefined;
  for(const packet of back.sent.slice(1))restored=decoder.decode(packet as Uint8Array);
  assert.deepEqual(restored, visibleFrame(game, r.clock, 1));
  let result:Frame['result']=null;
  for(let i=0;i<2400&&!game.rank;i++){
    back.sent.length=0;
    r.advance(r.next+51);
    for(const packet of back.sent) result=decoder.decode(packet as Uint8Array)?.result??null;
  }
  assert.ok(game.rank);
  assert.deepEqual(result,game.fighters.map(f=>f.rank));
});

for (const mode of ['solo', 'duel', 'bomb', 'tower', 'freight', 'gift'] as const) {
  test(mode + ' 竞技仅单挑要求真人满员，其他模式支持 AI 开局', () => {
    const r = new Room('ABCDEFGH', { ...options, mode, level:3, map:mode==='gift'?9:0,
      size: mode === 'duel' ? 2 : mode === 'gift' ? 4 : 5 }, true);
    const now = performance.now();
    const count = r.config.seats.length;
    assert.equal(r.config.level, 1);
    for (let i=0;i<count;i++) {
      const seat = r.join(fake().ws, i);
      assert.equal(r.deadline, 0);
      r.command(seat, {type:'lock'}, now);
      assert.equal(r.deadline, mode === 'duel' && i < count - 1 ? 0 : now + 5000);
    }
    assert.equal(r.deadline, now + 5000);
    r.drop(r.members.get(count - 1)!,true);
    r.advance(r.deadline || now + 5001);
    assert.equal(r.started, mode !== 'duel');
    assert(!r.rated);
    if (mode === 'duel') assert.equal(r.deadline, 0);
  });
}
