import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpuPercent, cpuTimes, memoryInfo, resourceMonitor } from '../src/game/resources';
import { validResources, memoryPercent } from '../../shared/monitor';

test('CPU 按整机时间增量计算，缺少基准或计数重置不报零', () => {
  const times = { user: 20, sys: 8, idle: 70, nice: 1, irq: 1 };
  const prev = cpuTimes([{ times }, { times }]);
  assert.deepEqual(prev, { cores: 2, total: 200, idle: 140 });
  const next = { ...prev, total: 400, idle: 190 };
  assert.equal(cpuPercent(prev, next), 75);
  assert.equal(cpuPercent(prev, prev), null);
  assert.equal(cpuPercent(next, prev), null);
  assert.equal(cpuPercent(prev, { ...next, cores: 1 }), null);
  assert.equal(cpuPercent(prev, { ...prev, total: 300, idle: 240 }), 0);
});

test('Linux 内存优先计入可回收缓存，缺失时使用空闲内存', () => {
  assert.deepEqual(memoryInfo(8192, 100, 'MemFree: 0 kB\nMemAvailable:    4 kB\n'), {
    total: 8192,
    available: 4096,
    estimated: true,
  });
  for (const input of ['', 'MemAvailable: 9000 kB', 'MemAvailable: -1 kB'])
    assert.deepEqual(memoryInfo(8192, 100, input), { total: 8192, available: 100, estimated: false });
});

test('游戏进程采样首轮无伪造负载，按周期重置卡顿峰值', async () => {
  const m = resourceMonitor();
  const first = await m.sample();
  assert(first && validResources(first));
  assert.equal(first.cpu, null);
  assert.equal(first.processCpu, null);
  assert.equal(first.loop, null);
  assert(first.rss > 0 && first.heap > 0 && first.heapLimit > 0);
  assert(memoryPercent(first) >= 0 && memoryPercent(first) <= 100);
  m.tick(10, 10);
  m.tick(22, 10);
  m.tick(70, 10);
  const next = await m.sample();
  assert(next && validResources(next));
  assert.equal(next.stall, 38);
  assert.notEqual(next.loop, null);
  assert.notEqual(next.processCpu, null);
  m.tick(80, 10);
  assert.equal((await m.sample())?.stall, 0);
  assert(!validResources({ ...next, available: next.total + 1 }));
  assert(!validResources({ ...next, loop: 101 }));
});
