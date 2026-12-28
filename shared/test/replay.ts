// Offline only. Record a scripted room and inspect confirmed frames without
// accounts, chat, tickets, or browser rendering.
import { readFileSync, writeFileSync } from 'node:fs';
import { setup, sample, modes } from './scenario.ts';
import { Timeline, digest, initialClock } from '../lockstep/timeline.ts';
import { Receiver } from '../lockstep/receiver.ts';
import { createGame, stepGame, type Inputs } from '../simulation/kernel.ts';
import { batchID, startID } from '../lockstep/batch.ts';
import { isMode } from '../modes.ts';

const [action, file, arg] = process.argv.slice(2);
if (!file) throw Error('record FILE MODE | play FILE [TICK]');
if (action === 'record') {
  if (!isMode(arg) || !modes.includes(arg)) throw Error('Unsupported mode');
  const config = setup(arg, false);
  const game = createGame(config, 2527);
  const timeline = new Timeline(config, 2527);
  const records = timeline.recover(0);
  let clock = initialClock(game);
  for (let i = 0; i < 3600 && !game.rank; i++) {
    const inputs: Inputs = {};
    for (const f of game.fighters) if (f.human) inputs[f.id] = sample('fire', i, f.id);
    clock = stepGame(game, clock, timeline.take(inputs, timeline.initial));
    if (timeline.tick % 4 === 0 || game.rank) records.push(timeline.flush(game, clock)!);
  }
  writeFileSync(file, records.map((x) => Buffer.from(x).toString('base64')).join('\n'), {
    flag: 'wx',
    mode: 0o600,
  });
} else if (action === 'play') {
  const target = Number(arg ?? Infinity);
  const receiver = new Receiver(false);
  const packets = readFileSync(file, 'utf8').trim().split('\n');
  if (packets.length > 54001) throw Error('Too many packets');
  for (const [i, line] of packets.entries()) {
    if (line.length > 14000) throw Error('Invalid length');
    const data = Buffer.from(line, 'base64');
    if (data[0] !== (i ? batchID : startID)) throw Error('Invalid record');
    receiver.decode(data);
    const { game, tick, clock, commands } = receiver.replica;
    if (game && (tick >= target || i === packets.length - 1)) {
      console.log({
        mode: game.mode,
        tick,
        digest: digest(game, clock, tick, commands),
        winner: game.winner,
      });
      break;
    }
  }
} else throw Error('Unknown action');
