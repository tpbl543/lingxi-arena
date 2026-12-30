import { CENTER, distance, bombRules, type Battle, type Point } from '../../shared/battle';
import { job, rules, threatened } from '../../shared/freight';

type Goal = { title: string; task: string; point?: Point };
const horizontal = { x: 1, y: 0 };
const at = (p: Point, dx: number, axis = horizontal): Point => ({ x: p.x + dx * axis.x, y: p.y + dx * axis.y });
function place(unit: Point, p: Point) {
  unit.x = p.x;
  unit.y = p.y;
}
// Shorten the route without removing cover outside the practice lane.
function lane(b: Battle, from: Point, to: Point) {
  const top = Math.min(from.y, to.y) - 80, bottom = Math.max(from.y, to.y) + 80;
  b.blocks = b.blocks.filter(
    (o) => o.x + o.w / 2 < from.x - 75 || o.x - o.w / 2 > to.x + 75 || o.y + o.h / 2 < top || o.y - o.h / 2 > bottom,
  );
  b.grid = null;
}

// Only local, scripted matches enter this class. The regular trial keeps the original rules and AI.
export class Scenario {
  private supply?: Point;
  private defending = false;
  private outer?: Battle['towers'][number];
  private inner?: Battle['towers'][number];
  private guardReleased = false;
  constructor(
    readonly b: Battle,
    public stage: number,
    private readonly right: Point = horizontal,
  ) {
    const f = b.me;
    b.storyEnabled = false;
    b.delivery.done = true;
    f.ghost = 0;
    f.charge = 100;
    f.dmg *= 1.6;
    if (!b.teamGame) f.max = f.hp = 300;
    // Hold spectators at their starting positions until their encounter begins.
    for (const other of b.fighters.slice(1)) {
      other.human = true;
      other.cd.fill(60);
      other.charge = 0;
    }
    switch (b.mode) {
      case 'solo': {
        b.time = 160;
        f.level = 2;
        f.charge = 25;
        f.energy = 45;
        place(f, at(CENTER, [-565, -385, -155][stage]));
        lane(b, f, at(CENTER, 320));
        for (const other of b.fighters.slice(2)) other.dead = true;
        const enemy = b.fighters[1];
        place(enemy, at(CENTER, 245));
        enemy.hp = enemy.max = 80;
        enemy.level = 2;
        if (stage < 2) {
          b.drop(at(CENTER, -170), 'energy');
          this.supply = b.items.at(-1);
        } else enemy.human = false;
        break;
      }
      case 'duel': {
        const enemy = b.fighters[1];
        place(f, at(CENTER, -200));
        place(enemy, at(CENTER, 200));
        lane(b, f, enemy);
        enemy.hp = enemy.max = stage === 2 ? 65 : 120;
        enemy.human = stage === 0;
        enemy.stun = stage === 2 ? 0 : 1;
        break;
      }
      case 'tower': {
        const targets = b.towers.filter((t) => t.team !== f.team && t.lane === 1);
        const [outer, inner] = targets.sort((a, z) => a.x - z.x);
        this.outer = outer;
        this.inner = inner;
        const core = b.core(1);
        for (const enemy of b.fighters.filter((v) => v.team !== f.team)) {
          enemy.y += 650;
          b.free(enemy);
        }
        lane(b, at(outer, -650), core);
        outer.hp = stage === 2 ? 0 : 55;
        inner.hp = 58;
        core.hp = 32;
        place(f, stage === 2 ? at(inner, -390) : at(outer, stage === 0 ? -525 : -310));
        // Use real equipment so level-ups and purchases preserve the training loadout.
        f.level = 30;
        f.gear[10] = 5;
        f.gear[8] = 3;
        f.gear[1] = 3;
        b.resetLoadout(f);
        f.hp = f.max;
        b.wave = 3600;
        this.escort();
        break;
      }
      case 'bomb': {
        b.attacking = f.team;
        b.score[f.team] = bombRules.wins - 2;
        const site = b.sites[0];
        // Keep pickup, planting and defusing on the same on-screen line.
        lane(b, at(site, -430, right), site);
        place(f, at(site, stage === 0 ? -375 : -180, right));
        Object.assign(b.bomb, at(site, -210, right), { owner: stage === 1 ? f.id : null, site: -1 });
        if (stage === 2) {
          b.score[f.team]++;
          b.initTeams();
          this.defend();
        }
        break;
      }
      case 'spy': {
        const c = b.caseFile!,
          s = b.secret!;
        s.spies = [b.fighters.length - 1];
        s.fake = stage !== 2;
        c.next = Infinity;
        c.lock = Infinity;
        b.score[0] = 4;
        b.score[1] = 1;
        c.pack = { ...at(CENTER, -465), owner: stage ? f.id : null, checked: stage === 2 };
        c.to = at(CENTER, 480);
        place(f, at(CENTER, [-625, -450, 0][stage]));
        lane(b, at(CENTER, -680), c.to);
        break;
      }
      case 'freight': {
        const q = b.freight!.parcels[0];
        b.score[0] = rules.goal - 1;
        place(f, stage === 2 ? at(q.to, -670) : at(q.from, stage === 1 ? 0 : -200));
        lane(b, at(q.from, -220), q.to);
        if (stage) {
          q.owner = f.id;
          place(q, f);
        }
        if (stage === 2) this.chase();
        break;
      }
    }
  }
  private escort(point: Point = at(this.b.me, 90)) {
    const b = this.b;
    for (const spread of [-28, 28])
      b.minions.push({
        ...point,
        y: point.y + spread,
        lane: 1,
        spread,
        team: 0,
        minion: true,
        r: 15,
        hp: 600,
        max: 600,
        dmg: 0,
        reload: 3600,
      });
  }
  private defend() {
    const b = this.b,
      site = b.sites[0];
    this.defending = true;
    lane(b, at(site, -330, this.right), site);
    place(b.me, at(site, -270, this.right));
    b.me.ghost = 0;
    Object.assign(b.bomb, site, { site: 0, owner: null });
    b.timer = bombRules.fuse;
  }
  private chase() {
    const b = this.b,
      thief = b.fighters[1];
    place(thief, at(b.me, -330));
    thief.human = false;
    thief.slow = 22;
    b.freight!.parcels[0].lock = b.time + rules.protect;
  }
  // Called after each simulation step, including the step that sets rank.
  update(): 'advance' | 'retry' | 'won' | undefined {
    const b = this.b,
      f = b.me,
      i = this.stage;
    if (b.rank || f.dead) {
      if (
        b.rank === 1 &&
        i === 2 &&
        (b.mode !== 'tower' || f.siegeDamage > 0) &&
        ((b.mode !== 'duel' && b.mode !== 'solo') || f.total > 0) &&
        (b.mode !== 'bomb' || b.reason === '拆除成功')
      )
        return 'won';
      return 'retry';
    }
    let passed = false;
    switch (b.mode) {
      case 'solo':
        if (i < 2) {
          b.time = 160;
          f.hp = f.max;
          passed =
            i === 0 ? distance(f, CENTER) < b.radius - 30 : !b.items.some((item) => item === this.supply);
          if (i === 1 && passed) b.fighters[1].human = false;
        }
        break;
      case 'duel':
        if (i === 0) {
          f.hp = f.max;
          passed = f.dash > 0;
          if (passed) b.fighters[1].human = false;
        }
        if (i === 1) passed = f.total > 0;
        break;
      case 'tower': {
        const target = this.outer!.hp ? this.outer! : this.inner!.hp ? this.inner! : b.core(1);
        if (!b.minions.some((m) => m.hp && m.team === f.team)) this.escort();
        if (i === 0)
          passed = distance(f, this.outer!) < 365 && b.minions.some((m) => distance(m, this.outer!) < 380);
        if (i === 1 && !this.outer!.hp && f.siegeDamage > 0) {
          this.escort(at(this.inner!, -280));
          passed = true;
        }
        if (i === 2 && !this.inner!.hp && !this.guardReleased) {
          this.guardReleased = true;
          const guard = b.fighters[1];
          place(guard, at(target, -200));
          guard.hp = guard.max = 35;
          guard.dmg = 0.25;
          guard.gold = 0;
          guard.human = false;
        }
        break;
      }
      case 'bomb':
        if (i < 2) {
          b.timer = bombRules.round;
          passed = i === 0 ? b.bomb.owner === f.id : b.bomb.site >= 0;
          if (i === 1 && passed) b.timer = 1.5;
        } else if (!this.defending && b.attacking !== f.team) this.defend();
        else if (this.defending && b.pauseRound) return 'retry';
        break;
      case 'spy':
        passed = i === 0 ? b.caseFile!.pack.owner === f.id : i === 1 && b.caseFile!.pack.checked;
        break;
      case 'freight': {
        const q = b.freight!.parcels[0];
        if (i && q.owner !== f.id) return 'retry';
        if (!i && q.owner === f.id) {
          b.freight!.people[f.id].burst = 0;
          b.freight!.people[f.id].rush = 0;
        }
        passed = i === 0 ? q.owner === f.id : i === 1 && b.freight!.people[f.id].rush > b.time;
        if (i === 1 && passed) this.chase();
        break;
      }
    }
    if (passed) {
      this.stage++;
      return 'advance';
    }
  }
  goal(key: (k: string) => string, touch: boolean): Goal {
    const b = this.b,
      i = this.stage,
      f = b.me;
    const use = touch ? '长按互动' : '长按 ' + key('f');
    const shoot = touch ? '拖动普攻瞄准' : '鼠标瞄准，按住左键或 ' + key('j');
    switch (b.mode) {
      case 'dispatch': return {title:'零点邮区',task:'带件进入敌站，站定投递',point:CENTER};
      case 'city': return {title:'潮汐双港',task:'搬塔过桥，守住部署圈',point:CENTER};
      case 'gift': return {title:'雪夜钟城',task:'拾取后返回己方基地',point:CENTER};
      case 'solo':
        if (!i)
          return {
            title: '冲出风暴',
            task: '决赛圈只剩两人。跟着标记移动，进入安全区。',
            point: at(CENTER, -400),
          };
        if (i === 1)
          return {
            title: '寻找补给',
            task: '靠近蓝色闪电，补充体力和觉醒能量。拾取后对手就会进攻。',
            point: this.supply,
          };
        return {
          title: '决赛圈',
          task: shoot + '，配合技能击败最后一人。别让缩圈把你逼进风暴。',
          point: b.fighters[1],
        };
      case 'duel':
        if (!i)
          return {
            title: '闪避交锋',
            task: touch
              ? '移动时点闪避，躲开对手的第一轮进攻。'
              : '移动时按 ' + key(' ') + ' 闪避。单挑没有复活，别硬吃伤害。',
          };
        return {
          title: i === 1 ? '找准反击时机' : '一局定胜负',
          task: i === 1 ? shoot + '，命中对手一次。' : '趁对手技能冷却，普攻接技能完成击败。保留体力闪避。',
          point: b.fighters[1],
        };
      case 'tower': {
        const t = this.outer!.hp ? this.outer! : this.inner!.hp ? this.inner! : b.core(1);
        if (!i)
          return {
            title: '护送兵线',
            task: '跟着蓝色小兵到达标记处，让小兵先进入敌方中路外塔的射程。',
            point: at(this.outer!, -300),
          };
        return {
          title: i === 1 ? '打开通路' : t.core ? '摧毁核心' : '突破内塔',
          task: t.core
            ? '核心已解锁！击退守卫，跟着兵线摧毁核心。'
            : shoot + '，在小兵掩护下拆掉标记的残血塔。射程较短时跟着小兵靠近。',
          point: t,
        };
      }
      case 'bomb':
        if (!i)
          return {
            title: '接手炸药包',
            task:
              '你是攻方。靠近地上的炸药包自动拾取，携带时可用' + (touch ? '丢包键' : key('g')) + '交给队友。',
            point: b.bomb,
          };
        if (i === 1)
          return b.bomb.owner === f.id
            ? {
                title: '安放装置',
                task: b.bombAction(f)
                  ? '已到达，站定后' + use + '完成安放。'
                  : '进入 A 点，停止移动，' + use + ' 3 秒。演练会加快引爆并换边。',
                point: b.sites[0],
              }
            : { title: '重新拾取', task: '靠近丢下的炸药包，再带它去 A 点。', point: b.bomb };
        return this.defending
          ? {
              title: '换边拆除',
              task: b.bombAction(f)
                ? '已到达，站定后' + use + '完成拆除。'
                : '现在你是守方。赶到 A 点装置旁站定，' + use + ' 3 秒，在引爆前拆除。',
              point: b.bomb,
            }
          : { title: '守住装置', task: '安放成功。等待换边，接下来你要在防守方完成拆除。' };
      case 'spy': {
        const c = b.caseFile!;
        if (!i)
          return {
            title: '最后一件快递',
            task: '你是快递员。场上有卧底，先到金色信封旁' + use + '取件。',
            point: c.pack,
          };
        return i === 1
          ? {
              title: '识破调包',
              task: '松开互动键。去紫色中央站，' + use + '验货，把假件换回真件。',
              point: c.meeting,
            }
          : {
              title: '交付真件',
              task: '已验货封签。松开互动键，到青色签收站' + use + '，送达第 5 件真件。',
              point: c.to,
            };
      }
      case 'freight': {
        const q = b.freight!.parcels[0];
        if (!i)
          return {
            title: '北线取货',
            task:
              job(b, f)?.kind === '取件'
                ? '已到取件点，' + use + '拿起北线货物。'
                : '你是快递员，还差一件获胜。到北线金色取件点' + use + '取件。',
            point: q.from,
          };
        return i === 1
          ? {
              title: '甩开追兵',
              task:
                '盗贼会从背后偷货。' +
                (touch ? '点击阵营第一技能' : '按 ' + key('1')) +
                '加速，沿北线向右运输。',
              point: q.to,
            }
          : {
              title: '护送到站',
              task:
                job(b, f)?.kind === '送达'
                  ? '已到签收站，停止移动，' + use + '送达最后一件货。'
                  : f.x > q.to.x
                    ? '跑过签收站了！跟着标记向左折返，靠近后' + use + '送达。'
                    : threatened(b, f)
                      ? '盗贼正在偷货！马上冲刺拉开距离。'
                      : '沿北线向右，拉开与盗贼的距离。靠近蓝色签收站' + use + '送达。',
              point: q.to,
            };
      }
    }
  }
}
