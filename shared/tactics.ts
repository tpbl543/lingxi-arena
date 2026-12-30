import { extraHealth } from './traits.ts';
import * as sim from './simulation/math.ts';
import type { Mode } from './protocol.ts';
import { roundMode, hasShop } from './modes.ts';
import type { Battle, Point, Entity, Fighter, Tower } from './battle.ts';
('use strict');
// 装备序号也是联机购买指令的编号。费用、库存和效果仅在模拟端结算。
const levelCap = 50;
const equipment = [
  { name: '强攻', price: 650, desc: '输出伤害 +12%' },
  { name: '护甲', price: 550, desc: '受到伤害 −14%' },
  { name: '轻靴', price: 420, desc: '移动速度 +10%' },
  { name: '聚能', price: 600, desc: '技能冷却 −14%' },
  { name: '烟雾弹', price: 130, desc: '遮挡视线 6 秒', r: 164, mode: 'bomb' },
  { name: '闪光弹', price: 160, desc: '致盲、打断施法', r: 188, mode: 'bomb' },
  { name: '燃烧弹', price: 220, desc: '持续灼烧 5 秒', r: 138, mode: 'bomb' },
  { name: '汲取', price: 850, desc: '对英雄伤害吸血 10%', mode: 'tower' },
  { name: '破城', price: 720, desc: '对兵、塔和野怪 +25%', mode: 'tower' },
  { name: '速射', price: 760, desc: '普攻速度 +20%' },
  { name: '强健', price: 620, desc: '生命上限 +35' },
  { name: '回能', price: 480, desc: '自然回能 +25%' },
  { name: '韧性', price: 560, desc: '眩晕与致盲缩短 25%' },
  { name: '拆弹工具', price: 400, desc: '拆除仅需 2 秒', mode: 'bomb' },
  { name: '防火服', price: 440, desc: '火区伤害 −40%', mode: 'bomb' },
  { name: '猎手', price: 500, desc: '对野怪 +35% · 额外 25 金', mode: 'tower' },
  { name: '攻城盾', price: 730, desc: '承受塔伤 −25%', mode: 'tower' },
  { name: '暮刃', price: 820, desc: '对生命低于 35% 的英雄增伤 15%' },
  { name: '守望铠', price: 780, desc: '自身生命低于 35% 时减伤 15%' },
  { name: '追风弓', price: 700, desc: '普攻弹速 +20%，不增加射程' },
  { name: '泉心', price: 680, desc: '每秒回复 2 点血，受伤后暂停 4 秒' },
  { name: '星火', price: 750, desc: '普攻追加 3 点基础伤害' },
];
// 进阶只增加初始效果的一部分，避免高阶减伤、冷却叠到 100%。
const gearLimit = (i: number) => (equipment[i].r ? 2 : [13, 14, 15, 16].includes(i) ? 1 : 5);
const gearPrice = (f: Fighter, i: number) =>
  Math.ceil(equipment[i].price * (1 + (equipment[i].r ? 0 : f.gear[i] * 0.4)));
const gearPower = (f: Fighter, i: number) => (f.gear?.[i] ? 1 + (f.gear[i] - 1) * 0.35 : 0);
const utilityKeys = ['1', '2', '3'];
const utilityIndex = (k: string) => utilityKeys.indexOf(k) + 4;
const canBuy = (mode: Mode, f: Fighter, i: number) => {
  const item = equipment[i];
  return (
    Number.isInteger(i) &&
    !!item &&
    mode !== 'solo' && mode !== 'duel' && mode !== 'gift' && mode !== 'city' &&
    (!item.mode || mode === item.mode || (mode === 'dispatch' && item.mode === 'bomb')) &&
    !f.dead &&
    f.gold >= gearPrice(f, i) &&
    f.gear[i] < gearLimit(i)
  );
};
const windupSeconds = 0.55;
function tacticalRules({
  distance,
  angle,
  offset,
  clamp,
  touchRect,
  WORLD,
  baseHealth,
}: Pick<typeof import('./battle.ts'), 'distance' | 'angle' | 'offset' | 'clamp' | 'touchRect' | 'baseHealth'> & {
  WORLD: number;
}) {
  // 对线段按两轴裁剪。用于绕路、视线和闪光遮挡。
  function crosses(a: Point, b: Point, box: Entity, pad: number) {
    let near = 0,
      far = 1;
    for (const axis of ['x', 'y'] as const) {
      const d = b[axis] - a[axis],
        v = box[axis] - a[axis],
        r = (axis === 'x' ? box.w : box.h) / 2 + pad;
      if (!d) {
        if (Math.abs(v) > r) return false;
        continue;
      }
      const lo = (v - r) / d,
        hi = (v + r) / d;
      near = Math.max(near, Math.min(lo, hi));
      far = Math.min(far, Math.max(lo, hi));
      if (near > far) return false;
    }
    return true;
  }
  const cell = 54,
    side = WORLD / cell;
  const index = (p: Point) => Math.floor(p.y / cell) * side + Math.floor(p.x / cell);
  const point = (i: number) => ({ x: ((i % side) + 0.5) * cell, y: (Math.floor(i / side) + 0.5) * cell });
  function insideRay(a: Point, b: Point, p: Entity) {
    const x = b.x - a.x,
      y = b.y - a.y;
    const t = clamp(((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1), 0, 1);
    return sim.hypot(a.x + t * x - p.x, a.y + t * y - p.y) < p.r;
  }
  return class Tactics {
    clearLine(this: Battle, a: Point, b: Point, pad = 0) {
      return !this.blocks.some((o) => o.hp && crosses(a, b, o, pad));
    }
    // 直路不通才在通行网格上寻路。掩体被击毁或冰墙出现时重建。
    waypoint(this: Battle, f: Fighter, goal: Point) {
      if (!goal || this.clearLine(f, goal, 16)) return goal;
      if (
        f.route &&
        this.time < f.route.until &&
        distance(f, f.route) > 25 &&
        distance(f.route.goal, goal) < 230 &&
        this.clearLine(f, f.route, 16)
      )
        return f.route;
      if (!this.grid || this.topology !== this.blocks.length) {
        this.topology = this.blocks.length;
        this.grid = new Uint8Array(side * side);
        for (const b of this.blocks)
          if (b.hp) {
            for (
              let y = Math.max(0, Math.floor((b.y - b.h / 2 - 20) / cell));
              y < side && y * cell < b.y + b.h / 2 + 20;
              y++
            )
              for (
                let x = Math.max(0, Math.floor((b.x - b.w / 2 - 20) / cell));
                x < side && x * cell < b.x + b.w / 2 + 20;
                x++
              )
                if (touchRect(point(y * side + x), b, 20)) this.grid[y * side + x] = 1;
          }
      }
      const start = index(f),
        target = index(goal);
      const parent = new Int16Array(side * side).fill(-1),
        open = new Uint16Array(side * side);
      open[0] = start;
      parent[start] = start;
      let best = start,
        min = Infinity;
      for (let n = 0, end = 1; n < end; n++) {
        const i = open[n],
          dx = ((i % side) + 0.5) * cell - goal.x,
          dy = (Math.floor(i / side) + 0.5) * cell - goal.y,
          d = dx * dx + dy * dy;
        if (d < min) {
          min = d;
          best = i;
        }
        if (i === target) break;
        for (const j of [i + 1, i - 1, i + side, i - side]) {
          if (
            j < 0 ||
            j >= parent.length ||
            parent[j] !== -1 ||
            this.grid[j] ||
            Math.abs((i % side) - (j % side)) > 1
          )
            continue;
          parent[j] = i;
          open[end++] = j;
        }
      }
      while (best !== start && !this.clearLine(f, point(best), 16)) best = parent[best];
      f.route = { ...point(best), goal: { x: goal.x, y: goal.y }, until: this.time + 0.48 };
      return f.route;
    }
    concealed(this: Battle, v: Entity, f: Fighter, revealed = !!f.scan) {
      if (distance(v, f) < 90) return false;
      if (f.blind > 0 || this.clouds.some((z) => insideRay(f, v, z))) return true;
      return (
        !revealed &&
        !v.attack &&
        !v.windup &&
        !v.action &&
        this.brush.some((g) => distance(v, g) < g.r && distance(f, g) > g.r)
      );
    }
    resetLoadout(this: Battle, f: Fighter) {
      f.max = baseHealth(f.p, this.mode) + extraHealth(f) + 5 * (f.level - 1) + Math.round(35 * gearPower(f, 10));
      f.regen = 1 + 0.25 * gearPower(f, 11);
      f.dmg = (1 + 0.021 * (f.level - 1)) * (1 + 0.12 * gearPower(f, 0));
      f.cooling = 1 - 0.14 * gearPower(f, 3);
    }
    reward(this: Battle, f: Fighter, gold: number, xp = 0) {
      if (!hasShop(this.mode) || !f || f.id == null) return;
      f.gold += gold;
      // 推塔的经验奖励在满级后依旧可以回血，阵亡期间只发金币和经验。
      if (this.mode === 'tower' && xp > 0) this.heal(f, xp * 0.1);
      if (f.level >= levelCap) return;
      f.xp += xp;
      const was = f.level;
      while (f.xp >= 100 && f.level < levelCap) {
        f.xp -= 100;
        f.level++;
      }
      if (f.level === levelCap) f.xp = 0;
      if (f.level !== was) {
        this.resetLoadout(f);
        if (!f.dead) {
          this.heal(f, 5 * (f.level - was));
          this.text(f, 'Lv.' + f.level, '#d7ff68');
        }
      }
    }
    purchase(this: Battle, f: Fighter, i: number) {
      if (!canBuy(this.mode, f, i) || this.pauseRound || this.rank) return false;
      f.gold -= gearPrice(f, i);
      const max = f.max;
      f.gear[i]++;
      this.resetLoadout(f);
      if (f.max > max) this.heal(f, f.max - max);
      this.text(f, '+' + equipment[i].name, '#ffdc77');
      return true;
    }
    throwItem(this: Battle, f: Fighter, i: number, aim: Point) {
      if (!roundMode(this.mode) || ![4, 5, 6].includes(i) || f.dead || f.stun || f.windup || f.toss || !f.gear[i])
        return false;
      const target = offset(f, angle(f, aim), Math.min(520, distance(f, aim)));
      this.free(target);
      f.gear[i]--;
      f.toss = 1;
      this.grenades.push({ ...target, ox: f.x, oy: f.y, owner: f.id, i, life: 0.66 });
      return true;
    }
    tickGrenades(this: Battle, dt: number) {
      for (const z of this.clouds) z.life -= dt;
      this.clouds = this.clouds.filter((z) => z.life > 0);
      for (const g of this.grenades) {
        if ((g.life -= dt) > 0) continue;
        const f = this.fighters[g.owner],
          r = equipment[g.i].r!;
        if (g.i === 4) this.clouds.push({ x: g.x, y: g.y, r, life: 6 });
        if (g.i === 5) {
          this.ring(g, '#fff5b7', r);
          for (const v of this.enemies(f))
            if (!v.ghost && distance(g, v) <= r && this.clearLine(g, v)) {
              v.blind = 2.1 * (1 - 0.25 * gearPower(v, 12));
              this.stagger(v, 0.38);
            }
        }
        if (g.i === 6) this.zone(f, g, r, 5, 'fire', 8);
      }
      this.grenades = this.grenades.filter((g) => g.life > 0);
    }
    dropBomb(this: Battle, f: Fighter) {
      if (!roundMode(this.mode) || this.bomb.owner !== f.id) return false;
      Object.assign(this.bomb, { owner: null, x: f.x, y: f.y, from: f.id, unlock: this.time + 1.4 });
      this.free(this.bomb);
      f.action = 0;
      this.text(f, '炸药包掉落', '#ffda74');
      return true;
    }
    interrupt(this: Battle, f: Fighter) {
      const ultimate = !!(f.windup || f.combo || f.rapidAim);
      const casting = f.windup || f.combo || f.rapidAim || f.action;
      f.windup = null;
      f.combo = f.rapidAim = f.action = 0;
      if (casting && !f.dead) {
        if (ultimate) this.effect('interrupt', f, '#ffac67', 44, 0.72, { subject: f.id, msg: '打断！' });
        else this.text(f, '打断！', '#ffba65');
        f.interrupted = 0.55;
      }
    }
    stagger(this: Battle, f: Fighter, duration: number) {
      if (f.dead || f.ghost) return;
      f.stun = Math.max(f.stun, duration * (1 - 0.25 * gearPower(f, 12)));
      this.interrupt(f);
    }
    tickCasting(this: Battle, f: Fighter, dt: number) {
      if (f.stun) {
        this.interrupt(f);
        return;
      }
      if (f.windup && (f.windup.left -= dt) <= 0) {
        const pending = f.windup;
        f.windup = null;
        this.cast(f, 2, pending.heading == null ? pending.aim : offset(f, pending.heading, 100), pending.power);
      }
    }
    tickEconomy(this: Battle, dt: number) {
      if (roundMode(this.mode)) this.tickGrenades(dt);
      else if (this.mode === 'tower') this.tickCamps(dt);
      if (this.time < this.nextIncome) return;
      this.nextIncome = this.time + 1;
      for (const f of this.fighters) {
        if (this.mode === 'tower' || this.freight) this.reward(f, 7, 4);
        if (!f.dead && f.gear[20] && this.time - (f.lastHurt ?? -10) >= 4) this.heal(f, 2 * gearPower(f, 20));
        if (f.human || f.dead) continue;
        const priorities =
          roundMode(this.mode)
            ? [4 + (f.id % 3), ...(f.id % 3 === 1 ? [1, 10, 0] : [0, 9, 1]), 2, 3, 13, 12, 11, 14, 10, 9, 4, 5, 6]
            : this.freight ? [2, 1, 10, 3, 11, 9, 0, 12]
            : f.id % 3 === 0
              ? [15, 2, 8, 9, 0, 1, 7, 3, 10, 16, 11, 12]
              : [0, 1, 10, 7, 2, 9, 8, 3, 16, 12, 11, 15];
        const build = f.hp < f.max * 0.45 ? [1, 10, 18, 20] : f.p === 4 || f.p === 20 ? [17, 18, 0] : [21, 19, 9];
        if (roundMode(this.mode) && f.team !== this.attacking) build.unshift(13);
        const options = [...new Set([...priorities.slice(0, 3), ...build, ...priorities])];
        options.sort((a, b) => f.gear[a] - f.gear[b]);
        for (const i of options) {
          if (f.gear[i] >= gearLimit(i)) continue;
          if (equipment[i].r && f.boughtRound === this.round) continue;
          if (this.purchase(f, i) && equipment[i].r) f.boughtRound = this.round;
          break;
        }
      }
    }
    tickCamps(this: Battle, dt: number) {
      for (const u of this.camps) {
        if (!u.hp) {
          if ((u.respawn -= dt) <= 0) Object.assign(u, { hp: u.max, respawn: 0, reload: 0, rest: 0 });
          continue;
        }
        u.reload -= dt;
        const v = u.mark == null ? null : this.fighters[u.mark];
        if (!v || v.dead || distance(u, v) > 430) {
          u.mark = null;
          if (u.hp < u.max) {
            const wait = Math.min(u.rest || 0, dt);
            u.rest = (u.rest || 0) - wait;
            u.hp = Math.min(u.max, u.hp + u.max * 0.01 * (dt - wait));
          }
          continue;
        }
        if (u.reload <= 0) {
          u.reload = 1.25;
          this.turretHit(v, u, u.buff ? 15 : 10);
        }
      }
    }
    rewardUnit(this: Battle, u: Entity, f: Fighter) {
      if (u.neutral) {
        u.mark = null;
        u.respawn = u.buff ? 180 : 120;
        if (f.id == null) return;
        const bounty = (u.buff ? 220 : 145) + (f.gear?.[15] ? 25 : 0);
        this.reward(f, bounty, u.buff ? 85 : 55);
        if (u.buff && !f.dead) f[u.buff] = 35;
        this.text(
          f,
          u.buff === 'red' ? '赤焰 · 35s' : u.buff === 'blue' ? '蓝泉 · 35s' : '+' + bounty + ' 金币',
          '#ffe288',
        );
      } else if (u.minion) {
        if (f.id != null) this.reward(f, 36, 15);
        for (const a of this.fighters)
          if (a !== f && !a.dead && a.team === f.team && distance(a, u) < 460) this.reward(a, 12, 8);
      } else if (!u.core) {
        this.rewardTower(u as Tower);
      }
    }
  };
}
export {
  levelCap,
  tacticalRules,
  equipment,
  gearLimit,
  gearPrice,
  gearPower,
  canBuy,
  utilityKeys,
  utilityIndex,
  windupSeconds,
};
