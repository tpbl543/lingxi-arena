import { packInput, numberedInput, unpackInput, type Input } from '../../shared/protocol.ts';
import { modes, workloads, setup, sample } from '../../shared/test/scenario.ts';
import { createGame, stepGame } from '../../shared/simulation/kernel.ts';
import { Timeline } from '../../shared/lockstep/timeline.ts';
import { readFileSync } from 'node:fs';

const baseline = readFileSync(new URL('../../docs/measurements/snapshot.csv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .slice(1);
console.log(
  'mode,humans,load,steps,roomUp,roomDown,downKbpsEach,roomMBHour,meanBytes,p95Bytes,maxBytes,wsHeaders,rejoinOne,cpuMs,heapDelta,startOne,downReductionPercent',
);
for (const mode of modes)
  for (const full of [false, true])
    for (const load of workloads) {
      const config = setup(mode, full),
        n = config.seats.filter(Boolean).length;
      const heap = process.memoryUsage().heapUsed,
        start = process.cpuUsage();
      const game = createGame(config, 2527);
      const log = new Timeline(config, 2527, false);
      const startOne = log.recover(0)[0].length;
      const sizes: number[] = [];
      let up = 0,
        down = 0,
        headers = 0,
        steps = 0,
        clock = 0;
      for (let frame = 0; frame < 150 && !game.rank; frame++) {
        const inputs: Record<number, Input> = {};
        for (let i = 0; i < n; i++) {
          const body = packInput(sample(load, frame, i));
          up += numberedInput(body, frame + 1).length;
          headers += 6;
          inputs[i] = unpackInput(body);
        }
        for (let j = 0; j < 4 && !game.rank; j++) {
          clock = stepGame(game, clock, log.take(inputs, log.initial));
          for (const input of Object.values(inputs)) {
            input.keys = [];
            input.casts = {};
          }
          steps++;
        }
        const packet = log.flush(game, clock)!;
        for (let i = 0; i < n; i++) {
          const bytes = packet.length;
          sizes.push(bytes);
          headers += bytes < 126 ? 2 : 4;
          down += bytes;
        }
      }
      const cpu = process.cpuUsage(start),
        mem = process.memoryUsage().heapUsed - heap;
      sizes.sort((a, b) => a - b);
      const rejoin = log.recover(0).reduce((s,b)=>s+b.length,0);
      const prior = baseline.find((s) => s.startsWith([mode, n, load, ''].join(',')))?.split(',');
      // Gift, city and dispatch were added after the snapshot protocol was retired.
      if (!prior && mode !== 'gift' && mode !== 'city' && mode !== 'dispatch') throw Error('Missing snapshot baseline for ' + mode);
      const rate = (down * 0.48) / steps / n;
      console.log(
        [
          mode,
          n,
          load,
          steps,
          up,
          down,
          rate.toFixed(3),
          (((up + down) * 0.216) / steps).toFixed(3),
          (down / sizes.length).toFixed(1),
          sizes[Math.ceil(0.95 * sizes.length) - 1],
          sizes.at(-1),
          headers,
          rejoin,
          (cpu.user + cpu.system) / 1000,
          mem,
          startOne,
          prior ? (100 * (1 - rate / Number(prior[6]))).toFixed(1) : '',
        ].join(','),
      );
    }
