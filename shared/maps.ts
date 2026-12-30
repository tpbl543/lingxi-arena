import { worldSize } from './world.ts';
import * as sim from './simulation/math.ts';
import { bushes, cover, portOrigin, lanes as portLanes, face as portFace } from './city/map.ts';
export const viewWidth=1340,viewHeight=940;
import type { Mode } from './protocol.ts';
import type { Point, Entity } from './battle.ts';
// 同一套几何数据用于地图预览、碰撞、AI 路线和小地图。联机只需约定地图编号。
const arenaData = (() => {
  const WORLD = worldSize,
    HALF = WORLD / 2;
  const CENTER = { x: HALF, y: HALF };
  type Location = { name: string; detail: string; color: string; floor: string; gap: number; sites: [number, number][]; freightOnly?: boolean };
  const locations: Location[] = [
    {
      name: '迷宫市',
      detail: '交错街区 · 十字路口',
      color: '#a9beff',
      floor: '#282e4a',
      gap: 864,
      sites: [
        [2020, 740],
        [2020, 2284],
      ],
    },
    {
      name: '午夜幽灵船',
      detail: '甲板货舱 · 双侧长廊',
      color: '#4ee7e3',
      floor: '#113843',
      gap: 720,
      sites: [
        [2190, 920],
        [1820, 2150],
      ],
    },
    {
      name: '魔鬼城',
      detail: '沙棘车队 · 峡谷迂回',
      color: '#ffc480',
      floor: '#613e39',
      gap: 940,
      sites: [
        [1810, 630],
        [2230, 2394],
      ],
    },
    {
      name: '遗忘之墙',
      detail: '毒气禁区 · 突破关口',
      color: '#b3ee69',
      floor: '#222f33',
      gap: 790,
      sites: [
        [2150, 665],
        [2150, 2359],
      ],
    },
    {
      name: '彩虹游乐场',
      detail: '环形广场 · 放射小径',
      color: '#ff96dc',
      floor: '#382654',
      gap: 990,
      sites: [
        [1980, 860],
        [1980, 2164],
      ],
    },
    {
      name: '月鹿学园',
      detail: '钟楼庭院 · 交错长廊',
      color: '#84ceff',
      floor: '#1d385c',
      gap: 1020,
      sites: [
        [2150, 690],
        [1910, 2190],
      ],
    },
    {
      name: '血锈王座',
      detail: '秘银城门 · 内外双环',
      color: '#ff8f85',
      floor: '#472130',
      gap: 1140,
      sites: [
        [1960, 840],
        [2200, 2300],
      ],
    },
    {
      name: '春之国',
      detail: '荆棘迷径 · 森林伏击',
      color: '#9fe99c',
      floor: '#133d39',
      gap: 930,
      sites: [
        [2130, 910],
        [1850, 2390],
      ],
    },
    {
      name: '椎罗地宫',
      detail: '宫殿废墟 · 断墙密廊 · 林木侵入',
      color: '#a9d69a',
      floor: '#263b34',
      gap: 1050,
      freightOnly: true,
      sites: [
        [1050, 1050],
        [2400, 2400],
      ],
    },
    {name:'雪夜钟城',detail:'零点列车 · 冰封河道',color:'#92dcff',floor:'#1e3553',gap:740,sites:[]},
    {name:'潮汐双港',detail:'双塔攻防 · 变轨桥',color:'#89e4ff',floor:'#173649',gap:470,sites:[]},
    {name:'零点邮区',detail:'地上投递 · 地下穿行',color:'#ffda69',floor:'#31435b',gap:470,sites:[]},
  ];
  // 书中场景启发的支线，每场从两个中转站之一取件，送到另一站。
  const letters = [
    ['未寄出的信', '暴雨封住了街区，沿外巷把最后一封信交到下一站。'],
    ['海沟航图', '幽灵船即将离港，带着航图绕过封锁的货舱。'],
    ['石玫瑰', '沙尘截断车队，把石玫瑰送出峡谷。'],
    ['遗失的通行证', '隔离墙落下前，把通行证带出警戒区。'],
    ['最后一张门票', '灯光快熄灭了，去环道另一端兑现约定。'],
    ['午夜预言', '学园论坛提前预告了失踪案。穿过钟楼，递交下一页预言。'],
    ['秘银密令', '猎人封锁了内城，从侧门把密令送到王座另一边。'],
    ['号角皇冠', '荆棘正在合拢，沿林间暗径将王冠送还失落的国度。'],
    ['地宫密匣', '穿过环形祭廊与封闭密室，把地宫密匣送到另一端的接收站。'],
    ['零点列车','把礼物护送回己方车站。'],
    ['潮汐航线','越过变轨桥，把塔送入对岸部署圈。'],
    ['退件通知','穿过地下转运线，把真件送进敌方快递站。'],
  ];
  // 每张地图有一条原创小故事，三个任务分别对应侦察、战斗和终局行动。
  const chapters = [
    ['雨夜寻踪', '暴雨中找到仍亮着灯的联络站。', '冲破街巷封锁', '让最后一封信有机会送出。', '守住归途'],
    ['雾海回声', '确认幽灵船上的航图交接地点。', '夺回航道', '驱散阻断航线的敌人。', '黎明启航'],
    ['风沙密约', '找到车队留下的石玫瑰联络点。', '击退峡谷伏兵', '为失散车队打开通路。', '越过风沙'],
    ['墙外来信', '核实警戒区边缘的通行地点。', '打破隔离封锁', '掩护被困者撤离。', '重见天日'],
    ['灯火未熄', '寻找最后一张门票约定的会合处。', '夺回环道', '保护游乐场最后一盏灯。', '兑现约定'],
    ['钟楼谜影', '调查午夜预言指向的联络站。', '揭开失踪疑云', '冲破妨碍调查的阻力。', '预言的下一页'],
    ['秘银之誓', '寻找王座密令留下的交接站。', '突破内城防线', '压制拦截密令的敌人。', '王座的回响'],
    ['荆棘归途', '循着林间坐标寻找王冠归还点。', '开辟荆棘暗径', '驱散阻挡归途的敌人。', '春日加冕'],
    ['地宫密匣', '沿着断裂的石廊找到隐藏交接室。', '穿过九曲回廊', '绕开封锁与伏击，打通地宫捷径。', '密室签收'],
    ['雪夜钟城','抵达钟塔','零点列车','护送礼物','跨年烟火'],
    ['双港启航','护送蓝塔','海峡变轨','抢回己方塔','对岸部署'],
    ['零点邮区','核对门牌','穿过转运线','守住快递站','最后投递'],
  ];
  const arenas = locations.map((a, i) => ({
    ...a,
    chapter: chapters[i],
    parcel: letters[i][0],
    story: letters[i][1],
    sites: a.sites.map(([x, y]) => [x + 432, y + 432]),
  }));
  const spawns = [
    [0, 1404],
    [-1404, 1404],
    [-1404, 0],
    [-1404, -1404],
    [0, -1404],
    [1404, -1404],
    [1404, 0],
    [1404, 1404],
  ].map(([x, y]) => ({ x: HALF + x, y: HALF + y }));
  const laneY = (id: number, lane: number) => HALF + (lane - 1) * arenas[id].gap;
  const gate = 660;
  function layout(id: number, mode: Mode) {
    const blocks: (Point & {
        w: number;
        h: number;
        r?: number;
        hp: number;
        max: number;
        type: string;
        style: number;
        flash: number;
      })[] = [],
      supplies: (Point & { kind: string; r?: number })[] = [],
      brush: (Point & { r: number })[] = [],
      camps: Entity[] = [];
    const sites = arenas[id].sites.map(([x, y], i) => ({ x, y, label: 'AB'[i] }));
    const stations = [-1, 1].map((sign) => ({
      x: HALF + sign * ((id % 3) - 1) * 305,
      y: HALF + sign * (mode === 'tower' ? arenas[id].gap + 490 : 1180),
    }));
    const clear: (Point & { r?: number })[] = mode === 'solo' ? spawns : mode === 'bomb' ? sites : [];
    function put(x: number, y: number, w: number, h: number, type = 'building') {
      const gap = mode === 'bomb' ? 132 : 80;
      if (
        [...supplies, ...camps, ...brush].some(
          (p) => Math.abs(x - p.x) < w / 2 + (p.r || 24) && Math.abs(y - p.y) < h / 2 + (p.r || 24),
        )
      )
        return;
      if ([...clear, ...stations].some((p) => Math.abs(x - p.x) < w / 2 + gap && Math.abs(y - p.y) < h / 2 + gap))
        return;
      if (blocks.some((b) => Math.abs(x - b.x) < (w + b.w) / 2 + 4 && Math.abs(y - b.y) < (h + b.h) / 2 + 4))
        return;
      place(x, y, w, h, type);
    }
    function place(x: number, y: number, w: number, h: number, type: string) {
      const hp = type === 'barricade' ? 245 : type === 'box' ? 32 : type === 'car' ? 54 : 130;
      blocks.push({ x, y, w, h, type, hp, max: hp, style: blocks.length % 5, flash: 0 });
    }
    const box = (x: number, y: number) => put(x, y, 56, 56, 'box');
    function supply(x: number, y: number, kind: string) {
      if (!blocks.some((b) => Math.abs(x - b.x) < b.w / 2 + 24 && Math.abs(y - b.y) < b.h / 2 + 24))
        supplies.push({ x, y, kind });
    }
    if (mode === 'city') {
      // 固定双港地形已按桥口与通行宽度布置，不能用通用地图的随机留白规则删墙。
      const origin = portOrigin(WORLD);
      for (const p of cover) {
        const type = p.kind === 'crate' ? 'box' : p.kind === 'low' ? 'barricade' : 'building';
        place(origin.x + p.x, origin.y + p.y, p.w, p.h, type);
      }
      for (const side of [0,1]) for (const y of portLanes) {
        supply(portFace(side, 240), y + 145, 'hp');
        supply(portFace(side, 955), y + 96, 'energy');
      }
      for (const p of bushes) brush.push({ x: origin.x + p.x, y: origin.y + p.y, r: p.w / 2 });
      return { blocks, sites, supplies, brush, camps, stations };
    }
    if (mode==='gift') {
      for(const s of [-1,1])for(const t of [-1,1]) {
        put(HALF+s*264,HALF+t*210,138,72,'barricade');
        put(HALF+s*690,HALF+t*284,84,224);
        put(HALF+s*600,HALF+t*589,245,64,'barricade');
        box(HALF+s*478,HALF+t*165);
        supply(HALF+s*837,HALF+t*472,'hp');
        brush.push({x:HALF+s*258,y:HALF+t*507,r:95});
      }
      return {blocks,sites,supplies,brush,camps,stations};
    }
    if (mode === 'duel') {
      // 每个场景只使用中央擂台。半圈旋转后掩体位置一致，中央通道保持畅通。
      const [dx, dy, w, h] = [
        [150, 168, 66, 148], [174, 154, 194, 60], [126, 212, 106, 102], [204, 180, 56, 212],
        [102, 142, 118, 60], [164, 230, 228, 62], [222, 184, 92, 146], [142, 186, 74, 164],
      ][id];
      for (const side of [-1, 1]) {
        for (const sign of [-1, 1]) put(HALF + side * dx, HALF + sign * dy, w, h, 'barricade');
        if (id % 2) brush.push({ x: HALF, y: HALF + side * 365, r: 78 });
        else put(HALF, HALF + side * 365, 170, 52);
      }
      return { blocks, sites, supplies, brush, camps, stations };
    }
    if (mode === 'tower') {
      // 所有掩体都在分路之间，两边基地留出斜向汇入口。
      const patterns = [
        [
          [740, 0, 154, 208],
          [1110, -80, 210, 118],
        ],
        [
          [800, 65, 260, 108],
          [1220, -65, 260, 108],
        ],
        [
          [775, -100, 172, 148],
          [1010, 86, 145, 168],
          [1300, 0, 114, 122],
        ],
        [
          [780, 0, 108, 350],
          [1190, 0, 132, 294],
        ],
        [
          [800, 92, 150, 150],
          [1090, -125, 142, 146],
          [1330, 60, 104, 110],
        ],
        [
          [830, -56, 290, 84],
          [1030, 103, 82, 224],
          [1380, -74, 236, 82],
        ],
        [
          [810, 70, 124, 270],
          [1110, -134, 290, 108],
          [1340, 106, 95, 250],
        ],
        [
          [710, -74, 120, 211],
          [974, 65, 162, 145],
          [1224, -82, 186, 168],
          [1470, 104, 88, 88],
        ],
      ];
      for (const sign of [-1, 1]) {
        const y = HALF + (sign * arenas[id].gap) / 2;
        for (const [x, dy, w, h] of patterns[id]) {
          put(x, y + dy * sign, w, h);
          put(WORLD - x, y + dy * sign, w, h);
        }
        for (const x of [960, WORLD - 960]) box(x, y - 26 * sign);
        supply(HALF, y, 'hp');
      }
    } else if (mode === 'bomb') {
      const patterns = [
        [
          [670, 740, 144, 170],
          [1050, 390, 236, 144],
          [1240, 1020, 171, 260],
          [1650, 630, 122, 210],
        ],
        [
          [800, 440, 420, 130],
          [820, 1070, 350, 120],
          [1420, 730, 300, 110],
          [1450, 1200, 226, 124],
        ],
        [
          [620, 1080, 140, 212],
          [910, 670, 205, 196],
          [1200, 392, 168, 146],
          [1450, 950, 234, 195],
        ],
        [
          [750, 570, 120, 604],
          [750, 1260, 120, 310],
          [1500, 406, 156, 392],
          [1500, 1090, 156, 480],
        ],
        [
          [670, 1170, 172, 158],
          [970, 706, 202, 188],
          [1430, 502, 154, 164],
          [1450, 1040, 172, 180],
        ],
        [
          [776, 436, 302, 85],
          [780, 885, 302, 84],
          [1250, 678, 115, 424],
          [1532, 1050, 351, 88],
        ],
        [
          [655, 960, 112, 470],
          [1060, 551, 375, 146],
          [1310, 1140, 157, 322],
          [1650, 812, 140, 306],
        ],
        [
          [680, 540, 199, 150],
          [910, 927, 189, 126],
          [1260, 1100, 212, 120],
          [1460, 645, 142, 222],
        ],
      ];
      for (const [x, y, w, h] of patterns[id]) {
        put(x, y, w, h);
        put(x, WORLD - y, w, h);
      }
      for (const p of sites) {
        for (const dy of [-245, 245]) {
          put(p.x + 60, p.y + dy, 205, 120);
          box(p.x - 106, p.y + dy);
        }
        put(p.x + 338, p.y, 115, 180);
        supply(p.x - 540, p.y, 'energy');
      }
      // 双向侧巷、中央转点和防守方回防掩体，重型路障可以集中火力打通。
      for (const sign of [-1, 1]) {
        const y = HALF + sign * (480 + id * 42);
        put(435, y, 104, 295, 'barricade');
        put(1025, y + sign * 325, 115, 212);
        put(1660 + id * 34, HALF + sign * 295, 108, 194, 'barricade');
        put(2490, HALF + sign * 350, 360, 96);
        put(2620, HALF + sign * 880, 106, 340, 'barricade');
        put(1940, HALF + sign * 1250, 246, 96);
        put(1230 + id * 42, HALF + sign * 1300, 172, 84);
        put(806, HALF + sign * 338, 116, 58, 'car');
        box(2370, HALF + sign * 645);
      }
      put(1010 + id * 65, HALF, 155, 182);
      put(2180 - id * 42, HALF, 169, 146);
      supply(1650, HALF, 'hp');
    } else if (mode === 'freight') {
      if (id === 8) {
        // 椎罗地宫：宫殿废墟的北、南双运线，中央祭庭，四组错层殿室与断裂回廊。
        // 关键通道保留开口，墙体与可破坏门形成多条绕行、截货和撤退路线。
        const wall = (x: number, y: number, w: number, h: number, type = 'building') => put(x, y, w, h, type);
        // 外围断墙：不是封闭边界，保留四处侧门和两条运输入口。
        for (const x of [760, 1260, 2620, 3120]) {
          wall(x, 330, 310, 76);
          wall(x, 3558, 310, 76);
        }
        for (const y of [1160, 1944, 2728]) {
          wall(330, y, 76, 300);
          wall(3558, y, 76, 300);
        }
        // 北侧：倒塌的琉璃殿、祭器库与双层回廊。
        for (const [x, y, w, h] of [
          [820, 1020, 420, 92], [820, 1390, 92, 360], [1130, 1580, 390, 86],
          [1550, 1010, 88, 330], [1850, 1260, 380, 86], [2260, 980, 92, 340],
          [2580, 1440, 440, 86], [3090, 1080, 92, 360], [2900, 1660, 350, 86],
        ]) wall(x, y, w, h);
        // 南侧：旧档殿、断桥与被树根撕开的隐蔽货运廊。
        for (const [x, y, w, h] of [
          [820, 2800, 420, 92], [820, 2420, 92, 360], [1130, 2260, 390, 86],
          [1550, 2860, 88, 330], [1850, 2630, 380, 86], [2260, 2900, 92, 340],
          [2580, 2360, 440, 86], [3090, 2760, 92, 360], [2900, 2140, 350, 86],
        ]) wall(x, y, w, h);
        // 中央祭庭：四条支廊分别连接北殿、南殿、东侧黑市和西侧入口。
        wall(1120, 1944, 420, 92);
        wall(2760, 1944, 420, 92);
        wall(1944, 1110, 92, 390);
        wall(1944, 2780, 92, 390);
        // 内环断续墙与斜向隔间，模拟倒塌宫墙和错层殿门，制造多次转向但不形成死锁。
        for (const [x, y, w, h, t] of [
          [1430, 1710, 310, 72, 'barricade'], [1430, 2170, 310, 72, 'building'],
          [2450, 1710, 310, 72, 'building'], [2450, 2170, 310, 72, 'barricade'],
          [1710, 1430, 72, 310, 'building'], [2170, 1430, 72, 310, 'barricade'],
          [1710, 2450, 72, 310, 'barricade'], [2170, 2450, 72, 310, 'building'],
        ] as [number, number, number, number, string][]) wall(x, y, w, h, t);
        // 断墙隔间：短墙留出错位门洞，玩家可选择绕行或击破路障。
        for (const [x, y, w, h] of [
          [540, 1540, 250, 70], [1040, 1810, 70, 250], [1320, 1220, 220, 70],
          [1630, 880, 70, 230], [2320, 1190, 240, 70], [2750, 1280, 70, 250],
          [3300, 1540, 220, 70], [3320, 2320, 220, 70], [2760, 2600, 70, 240],
          [2300, 3000, 240, 70], [1600, 3000, 70, 230], [1080, 2600, 230, 70],
          [560, 2300, 70, 230], [1120, 2200, 240, 70], [2760, 1700, 230, 70],
        ]) wall(x, y, w, h, 'barricade');
        // 倒塌石柱、残存石像基座与补给箱分散在殿室，不堵主运线。
        for (const [x, y] of [
          [620, 920], [1020, 1210], [1330, 1480], [1600, 1150], [2320, 1510],
          [2780, 980], [3260, 1260], [620, 2750], [1030, 2480], [1340, 2820],
          [1630, 2640], [2310, 2800], [2780, 2450], [3260, 2700],
          [1460, 1944], [2420, 1944], [1944, 1510], [1944, 2380],
        ]) box(x, y);
        supply(1944, 1944, 'hp');
        supply(1480, 820, 'energy');
        supply(2400, 3060, 'energy');
      } else {
        // 其余八张地图的快递专属增筑：仓储区、短巷、交叉掩体与侧路。
        const shift = (id % 4) * 46;
        for (const sign of [-1, 1]) {
          const y = HALF + sign * 850;
          for (const x of [760, 1120, 1510, 2380, 2760, 3120]) {
            put(x, y + sign * shift, 190, 78, x % 2 ? 'building' : 'barricade');
            put(x + 140, y + sign * 250, 72, 190);
            box(x - 110, y + sign * 420);
          }
          put(HALF - 390, HALF + sign * 360, 76, 300, 'barricade');
          put(HALF + 390, HALF + sign * 360, 76, 300);
          put(HALF - 820, HALF + sign * 1260, 270, 76);
          put(HALF + 820, HALF + sign * 1260, 270, 76, 'barricade');
          supply(HALF + sign * 260, y, 'energy');
        }
        for (const [x, y] of [[980, 1944], [1420, 1720], [2460, 2180], [2900, 1944]]) box(x, y);
      }
    } else {
      if (id === 0) {
        for (let i = 0; i < 9; i++)
          for (let j = 0; j < 9; j++) {
            if (i === 4 && j === 4) continue;
            const x = i * 432 + 216,
              y = j * 432 + 216;
            if ((i + j) % 2) {
              put(x + 38, y + 54, 166, 96);
              box(x - 96, y - 58);
            } else {
              put(x - 53, y - 33, 146, 176);
              put(x + 85, y - 85, 58, 98, 'car');
              box(x + 84, y + 62);
            }
          }
      } else if (id >= 5) {
        for (let i = 0; i < 4; i++)
          for (const a of [-1, 1])
            for (const b of [-1, 1]) {
              const x = HALF + a * (355 + i * 380),
                y = HALF + b * (360 + i * 355);
              if (id === 5) {
                put(x, HALF + b * 550, 244, 86);
                put(HALF + a * 1050, y, 86, 230);
                put(x, HALF + b * 1310, 210, 118);
              } else if (id === 6) {
                const d = i < 2 ? 580 : 1280;
                put(HALF + a * d, HALF + b * (175 + i * 310), 92, 223);
                put(HALF + a * (170 + i * 310), HALF + b * d, 252, 110);
                put(x, y, 142, 168);
              } else {
                for (let j = 0; j < 4; j++)
                  put(x + a * 126 * (j % 2), HALF + b * (315 + j * 405 + i * 58), 110 + j * 25, 126);
              }
              box(x + a * 138, y - b * 128);
            }
      } else if (id === 4) {
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6;
          for (const r of [555, 950, 1310]) {
            const t = a + (r === 950 ? 0 : Math.PI / 12);
            put(HALF + r * sim.cos(t), HALF + r * sim.sin(t), 166, 166);
          }
          box(HALF + 740 * sim.cos(a), HALF + 740 * sim.sin(a));
        }
      } else {
        for (const side of [-1, 1])
          for (const sign of [-1, 1]) {
            const add = (x: number, y: number, w: number, h: number, type?: string) =>
              put(HALF + side * x, HALF + sign * y, w, h, type);
            for (let i = 0; i < 3; i++) {
              const d = 360 + i * 432;
              if (id === 1) {
                add(d, 320, 310, 132);
                add(d - 120, 820, 275, 155);
                add(d, 1220, 240, 100);
              } else if (id === 2) {
                add(d, d - 112, 164, 246);
                add(d - 188, d + 160, 168, 120);
                add(d, 1330 - i * 510, 110, 56, 'car');
              } else {
                add(390, d, 145, 302);
                add(970, d - 130, 118, 278);
                add(685, d + 75, 196, 104);
              }
              add(d + 64, 570, 56, 56, 'box');
            }
          }
      }
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4,
          t = a + Math.PI / 8;
        box(HALF + sim.cos(a) * 260, HALF + sim.sin(a) * 260);
        supply(HALF + sim.cos(t) * 655, HALF + sim.sin(t) * 655, i % 2 ? 'energy' : 'hp');
      }
      supply(HALF, HALF, 'hp');
    }
    // 优先在预定区域内找空地，避免营地、伏击点被掩体覆盖。
    const clearSpot = (x: number, y: number, r: number) => {
      for (const dx of [0, -80, 80, -160, 160, -230, 230])
        for (const dy of [0, 80, -80, 145, -145]) {
          const p = { x: x + dx, y: y + dy };
          if (p.x < 120 || p.y < 120 || p.x > WORLD - 120 || p.y > WORLD - 120) continue;
          if (blocks.some((b) => Math.abs(p.x - b.x) < b.w / 2 + r && Math.abs(p.y - b.y) < b.h / 2 + r)) continue;
          if (
            [...camps, ...brush, ...supplies, ...clear].some(
              (b) => sim.hypot(b.x - p.x, b.y - p.y) < r + (b.r || 55),
            )
          )
            continue;
          return p;
        }
    };
    const grove = (x: number, y: number) => {
      const p = clearSpot(x, y, 76);
      if (p) brush.push({ ...p, r: 92 });
    };
    for (const sign of [-1, 1]) {
      if (mode === 'tower') {
        const y = HALF + (sign * arenas[id].gap) / 2;
        for (const x of [HALF, 650, WORLD - 650]) {
          const p = clearSpot(x, y, 46);
          if (!p) continue;
          const buff = x === HALF ? (sign < 0 ? 'blue' : 'red') : null,
            max = buff ? 460 : 280;
          camps.push({
            ...p,
            r: 31,
            team: -1,
            neutral: true,
            buff,
            hp: max,
            max,
            mark: null,
            reload: 0,
            respawn: 0,
          });
        }
        for (const x of [1130, WORLD - 1130]) {
          put(x, y + sign * 179, 156, 66, 'barricade');
          grove(x, y - sign * 190);
        }
        grove(HALF, y + sign * 205);
      } else {
        for (const x of [610, 1360, 2280]) grove(x, HALF + sign * (mode === 'bomb' ? 405 : 630));
        for (const x of [920, 2080]) grove(x, HALF + sign * 1100);
      }
    }
    // 追加交错的短墙和可破坏入口。保留横向兵线、战术据点和出生口。
    const stagger = [0, 80, -50, 115, -90, 48, -120, 145, 65][id];
    for (const sign of [-1, 1]) {
      const flank = (x: number, d: number, w: number, h: number, type?: string) =>
        put(x, HALF + sign * d, w, h, type);
      if (mode === 'tower') {
        const gap = arenas[id].gap;
        for (const side of [-1, 1]) {
          const x = HALF + side * (490 + stagger);
          // 边路外侧新绕后小路，内侧丛林交叉口可破墙突入。
          flank(x, gap + 205, 218, 78, 'barricade');
          flank(x + side * 172, gap + 290, 86, 138);
          flank(HALF + side * 338, gap * 0.72, 68, 105, 'barricade');
          flank(HALF + side * 240, gap * 0.25, 172, 65);
          flank(HALF + side * 915, gap * 0.34, 104, 62, 'box');
          grove(HALF + side * 225, HALF + sign * (gap + 130));
          grove(HALF + side * 710, HALF + sign * gap * 0.68);
        }
        flank(HALF, gap + 330, 264, 72);
        supply(HALF, HALF + sign * (gap + 170), 'energy');
      } else if (mode === 'bomb') {
        // 中门两侧交替开口，外圈的掩体让绕后队员可以分段推进。
        flank(552, 195, 202, 68);
        flank(720, 88, 72, 145, 'barricade');
        flank(1410 + stagger, 222, 158, 72, 'barricade');
        flank(1845, 142, 100, 105, 'car');
        flank(2190, 255, 140, 58);
        flank(487, 1190, 240, 86);
        flank(650, 1110, 72, 208, 'barricade');
        flank(940 + stagger, 1335, 148, 72, 'car');
        flank(1690 + stagger, 1120, 85, 246);
        flank(2500, 1260, 245, 76);
        flank(2770, 475, 108, 214, 'barricade');
        flank(2850, 1110, 116, 74);
        grove(1550 + stagger, HALF + sign * 815);
        grove(2640, HALF + sign * 1170);
        grove(935, HALF + sign * 240);
        supply(740, HALF + sign * 1360, 'energy');
      } else {
        // 风暴收紧时仍可在中心环和外环之间交替转移。
        for (const side of [-1, 1]) {
          const x = HALF + side * (550 + stagger);
          flank(x, 175, 175, 64, 'barricade');
          flank(x + side * 120, 288, 62, 134);
          flank(HALF + side * 1360, 520 + stagger, 82, 205, 'barricade');
          flank(HALF + side * 710, 1330 + stagger, 182, 68);
          flank(HALF + side * 260, 900, 82, 170, 'barricade');
          grove(x, HALF + sign * 820);
        }
      }
    }
    // 双层外环。横墙隔断直射，短墙可破开，夹层留伏击位和撤退通道。
    for (const side of [-1, 1])
      for (const sign of [-1, 1]) {
        const depth = mode === 'tower' ? arenas[id].gap + 345 : 1350;
        for (let j = 0; j < 4; j++) {
          const x = HALF + side * (380 + j * 390 + stagger * (j % 2));
          const y = HALF + sign * (depth + ((j + id) % 2) * 195);
          put(x, y, 214, 68, j % 2 ? 'barricade' : 'building');
          put(x + side * 134, y - sign * 96, 65, 142);
          if (j % 2 === 0 || id === 7) grove(x, y + sign * 125);
        }
        if (mode === 'tower') {
          const gap = arenas[id].gap;
          for (const d of [0.29, 0.68]) {
            put(HALF + side * 630, HALF + sign * gap * d, 164, 75, 'barricade');
            grove(HALF + side * 496, HALF + sign * gap * d);
          }
        } else {
          for (let j = 0; j < 4; j++) {
            const x = HALF + side * (1300 + ((j + id) % 2) * 287);
            const y = HALF + sign * (260 + j * 292);
            put(x, y, j % 2 ? 225 : 86, j % 2 ? 74 : 184, j === 2 ? 'barricade' : 'building');
            grove(x - side * 150, y + sign * 121);
          }
        }
      }
    return { blocks, sites, supplies, brush, camps, stations };
  }
  return { WORLD, HALF, CENTER, arenas, spawns, laneY, gate, layout };
})();
export const { WORLD, HALF, CENTER, arenas, spawns, laneY, gate, layout } = arenaData;

export function supportsMap(mode: Mode, id: number) {
  if (mode === 'dispatch' || id === 11) return mode === 'dispatch' && id === 11;
  if (mode === 'city' || id === 10) return mode === 'city' && id === 10;
  if (mode==='gift' || id===9) return mode==='gift' && id===9;
  return Number.isInteger(id) && !!arenas[id] && (mode === 'freight' || !arenas[id].freightOnly);
}

export const duel = {
  radius: 620,
  delay: 15,
  shrink: 60,
  spawns: [-1, 1].map(side => ({ x: HALF + side * 300, y: HALF })),
};
