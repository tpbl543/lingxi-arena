import { cancelKey, clickToCast, pointMovement } from './key-settings';
import { touchDevice } from './control-profile';
import { duel } from '../../shared/maps';
import { skillTargetRange } from '../../shared/powers';
import { allModes, modeNames } from '../../shared/modes';
import { bombRules as bomb, coreGuard, minionRules, towerPack } from '../../shared/battle';
import { cityRules } from '../../shared/city/objectives';
import { awards } from '../../shared/city/rules';
import { rules as dispatch } from '../../shared/dispatch/map';
import { rules as freight } from '../../shared/freight';
import { giftDuration } from '../../shared/gifts';
import { undercover } from '../../shared/undercover';
import { accountXP } from '../../shared/career';
import { fillAfterMs, rangeStepMs } from '../../shared/matchmaking';
import { outlines } from './render/icons';
import type { Mode } from '../../shared/protocol';

function basics(keyLabel: (key: string) => string, keyGroup: (keys: string) => string) {
  return (
    '<header><h3>基础操作</h3><button class="guideHeroes" data-action="handbook">角色成长与技能 ↗</button></header>' +
    '<div class="help-grid">' +
    [
      pointMovement() ? [keyLabel('move'), '点地或按住转向'] : [keyGroup('wasd'), '方向移动'],
      [keyLabel('j'), '持续普攻'],
      [keyLabel('c'), '按住查看普攻范围'],
      [keyGroup('qer'), clickToCast() ? '选择技能' : '松开施放'],
      [cancelKey(), '取消技能预览'],
      [keyLabel('f'), '互动 / 安放 / 拆除'],
      [keyLabel('g'), '交接 / 丢包'],
      [keyLabel('b'), '装备商店'],
      [keyGroup('123'), '烟 / 闪 / 火'],
      [keyLabel('shift'), '冲刺'],
      [keyLabel(' '), '闪避'],
      [keyLabel('t'), '蓄满后觉醒'],
      ['Tab', '按住查看本局战绩'],
      ['Esc', '取消 / 菜单'],
    ]
      .map(([a, b]) => '<span><kbd>' + a + '</kbd>' + b + '</span>')
      .join('') +
    '</div>' +
    `<h3>选择玩法</h3><p>竞技有死亡退件、迁城之战、亡命快递、推塔、爆破、单挑，优先匹配当前玩法的同段位玩家，每 ${rangeStepMs / 1000} 秒往上、往下各扩一档。<strong>单挑只匹配真人</strong>，其他竞技模式等候 ${fillAfterMs / 1000} 秒仍缺人时可由 AI 补位。满员或可补位时，全员锁定后倒计时 5 秒。「休闲」开放死亡退件和单挑以外的七种玩法，锁定后倒计时 5 秒，不计排位。官方休闲对局可获得少量账号经验。</p><p><strong>AI 难度</strong>按房内真人在该玩法的段位中位数调整，开战后固定。死亡退件、迁城之战和推塔最高为极限，爆破和亡命快递最高为困难。个人乱斗、金币争夺战和卧底固定为新手。「练习」可离线对战 AI，建房和好友直连在「服务器房间」。</p>
<p><strong>与 AI 集火</strong>　在死亡退件、迁城之战、亡命快递、推塔、爆破和金币争夺战中，普通及以上难度的 AI 队友更倾向于跟打你刚命中的敌人。尽量让队友也能看见目标，避开墙壁遮挡。</p>
<h3>瞄准与释放</h3><p>${pointMovement() ? `用 <kbd>${keyLabel('move')}</kbd> 单击定点，按住跟随指针转向，长按后松开停步。` : `用 <kbd>${keyGroup('wasd')}</kbd> 移动。普攻时沿射击方向前进保持原速，横移保留 60% 移速，后退保留 20%。松开普攻恢复原速。`}移动时仍可用鼠标独立瞄准，按住 <kbd>${keyLabel('j')}</kbd> 连射。普攻穿过光标继续飞行，沿射程线判断墙壁与射程。</p>
<p><strong>技能</strong>　${clickToCast() ? `按一下技能键预览，瞄准后按 <kbd>${keyLabel('j')}</kbd> 确认。再按同一技能键取消，按其他技能键切换。` : '按住技能键预览，移动鼠标瞄准，松开施放。'}施放前按 <kbd>${cancelKey()}</kbd> 取消预览，不消耗体力和冷却。在「键位设置」切换释放方式。</p>
<p><strong>骆泽 · 镜花水月</strong>　瞄准 ${skillTargetRange} 范围内的可见队友或敌人，借用最靠近准星的角色的对应技能。左上角会显示复制对象，预览时显示借到的招式。锁敌招式仍需要可见敌人，无法攻击队友。大招开始蓄力后不会换招。</p>
<p><strong>手机</strong>　轻点地面移动，拖动左摇杆随时接管，向外推到底冲刺。右手点按普攻自动选敌，长按连射，拖动指定方向。技能拖动瞄准，滑到取消区放弃。</p>
<p><strong>对局画面</strong>　在「设置 → 对局画面」选择固定俯视、2D 原版或黑白线稿。2D 原版显示圆形头像和朝向箭头。固定俯视下，电脑按住${keyLabel('pan')}拖动，手机在战场空白处滑动，松开后镜头回到角色。瞄准对方脚下的圆环，头发、武器和衣摆不计入命中范围。</p>
<h3>装备商店</h3><p>死亡退件、爆破、推塔和亡命快递开战后仍可按 <kbd>${keyLabel('b')}</kbd> 或点余额购买。买错时，电脑点装备右上角的「撤回」，手机点购买按钮旁的「撤回上次」。<strong>每件装备从购买成功起计时，满 1 秒就不能撤回。</strong>实战中打开商店不会暂停比赛。</p>
<h3>体力与视野</h3><p>体力耗尽仍强行施法会过载。留一点体力给闪避。草丛能隐藏行踪，近身或开火会暴露。小地图上能看到队友发现的敌人，乱斗和卧底用个人视野。</p>
<h3>觉醒</h3><p>所有角色都能觉醒。存活时自动蓄能，打伤对手或自己受伤都能加快蓄能。达到 100% 后按 <kbd>${keyLabel('t')}</kbd>，手机点「觉醒」。眩晕或大招读条时无法发动。</p>
<p><strong>立即回满体力、解除过载</strong>，重置 ${keyGroup('qer')} 三个技能的冷却，闪避冷却不变。等大招出手后再觉醒，就能再放一次大招。</p>
<p><strong>接下来 8 秒</strong>，移速提高 18%，自己对敌方角色的伤害提高 26%，普攻间隔缩短 26%。三个技能的体力消耗减少 35%，冷却缩短 35%（部分防御和恢复技能有冷却下限）。</p>
<p>自己觉醒时，屏幕边缘出现光圈，镜头略微拉远。侦测和命中范围不变。</p>
<h3>个人战绩与熟练度</h3><p>游客点主页面底栏的「本机战绩」，可查看练习和好友直连记录。游客出战只使用原皮。</p>
<p>登录后点主页面的昵称查看账号等级和升级所需经验。在「赛季战绩」左侧切换模式，选择「单挑」可查看宿敌、发起挑战。角色资料、技能演示和熟练度奖励在主页面的「角色成长」里。</p>
<p>计入战绩的服务器对局能积累角色熟练度，达到奖励条件还能获得金币。竞技匹配中，开局补 AI 不影响真人计分。中途接管 AI 或掉线后被 AI 接手的玩家本局不计分，重连也一样。每种竞技玩法单独计分。结算点「再来一局」会重新匹配同一玩法，下一局照常计分。</p>
<h3>账号成长</h3><p>从开局参加官方竞技，每局 +${accountXP.competitive} 经验，官方休闲 +${accountXP.casual}。每累计 ${accountXP.step} 经验升一级，跨赛季保留。练习、自建房和玩家主持的直连不加经验。</p>
<h3>界面与设定</h3><p>选角或接管 AI 前，右键或长按角色查看图鉴。按住 Tab 查看战况，右键选手可查图鉴或屏蔽对方本局发言。Enter 打开聊天。Esc 进入暂停菜单，<u>联机仍在继续</u>。</p>
<h3>观战与快进</h3><p>阵亡后看蓝色标框和下方姓名，点击画面可切换存活队友。乱斗会打到最后一人。</p>
<p>按住 <strong>${keyLabel('arrowright')}</strong>，手机长按「快进」。按得越久越快，松开撤回自己的加速。练习局可自由快进。联机仅在乱斗、爆破和卧底的所有真人正式出局后开放。倒地待救、可复活的对局和仅旁观的访客都不能加速。</p>
<p>每位参战真人贡献相同份额。两人对局中，一人按住先到 1.5 倍，两人同时按住先到 2 倍，最高 5 倍。</p>
<p>电脑默认用键盘移动。在「设置 → 操作」里切换键盘或指针方案，两套键位分开保存。指针方案不使用 WASD 移动。恢复默认只重置当前方案。线稿模式按住 <kbd>${keyLabel('lens')}</kbd> 查看局部原画，启用持续观察后再按一次收起。所有画面都可按 <kbd>${keyLabel('blackout')}</kbd> 黑屏静音，再按恢复。隐身会隐藏在线状态。</p>
<p><em>第一次玩？</em> 从主页面进入「新手教程」，跟着提示练习各赛制。</p>`
  );
}

type Guide = [format: string, goal: string, ...steps: [string, string][]];

function spyRules() {
  const rows = undercover.sizes.map(n => {
    const { spies, real, fake, swap } = undercover.rooms[n];
    return `<tr><td>${n} 人</td><td>${spies} 人</td><td>${real} 分</td><td>${fake} 件</td><td>${swap} 秒</td></tr>`;
  });
  return `<table aria-label="卧底人数和目标"><thead><tr><th>开局</th><th>卧底</th><th>真件</th><th>假件</th><th>调包冷却</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function dispatchGuide(key: (k: string) => string, group: (keys: string) => string): Guide {
  const action = (id: string, name: string) => touchDevice ? `「${name}」` : `<kbd>${key(id)}</kbd> ${name}`;
  const controls = touchDevice
    ? '左摇杆移动，推到底冲刺。右手点按普攻，拖动瞄准。拖动技能后松手施放。'
    : `${pointMovement() ? action('move', '点地移动，按住转向') : '<kbd>' + group('wasd') + '</kbd> 移动'}，${action('j', '普攻')}，按住 ${action('pan', '拖动视野')}。<kbd>${group('qer')}</kbd> 放技能，${action('shift', '冲刺')}，${action(' ', '闪避')}。`;
  return [
    '3v3 / 5v5 · 零点邮区',
    `${bomb.wins * 2 - 1} 局抢 ${bomb.wins}，每局换边。把真件送进敌站，守住 ${dispatch.fuse} 秒让它引爆，本回合就赢。`,
    ['先看路线', `准备阶段有 10 秒。${touchDevice ? '点「双层地图」' : '按 <kbd>' + key('m') + '</kbd>'} 查看路线。快递站都在地上，地下可以绕后。同号门相通，每回合重排。走入门内按 ${action('f', '穿门')}，出门后有 ${dispatch.protection} 秒保护，攻击会解除保护。等 ${dispatch.cooldown} 秒可再次穿门。`],
    ['取件与交接', `每局只有一份真件，随机出现在进攻方的一座快递站。双方都能靠近拾取。靠近空手队友后按 ${action('x', '传件')}。自己空手时，同一按钮可向附近的 AI 要件。按 ${action('g', '丢件')} 后，对手也能捡走。`],
    ['假件与掩护', `空手按 ${action('v', '假件')} 可制造一份假件，<strong>每人整场仅一次</strong>。假件也能转手和模拟投递。敌方在两层地图上只看到重叠的黄色问号，缴获后才能辨别真假。拿到真件时，AI 队友会护送你。困难及以上有多余人手时，还会派人到敌站接应。`],
    ['投递、拒收与拆除', `在敌站站定，长按 ${action('f', '投递')} ${dispatch.post} 秒。收件方可长按 ${action('h', '拒收')} ${dispatch.refuse} 秒让快递退回，或长按 ${action('f', '拆除')} ${dispatch.defuse} 秒（有拆弹工具只要 2 秒）。移动或被打断会重置进度。<strong>拆除后接手真件，回合继续</strong>，剩余时间不变。`],
    ['退件与截获', `拒收会暂停引爆。快递以基础移速的 75% 原路返回，护送方可按 ${action('f', '接管')}，另一方靠近即可截获。退回站内会重新倒数 ${dispatch.fuse} 秒，退回野外缴获点则落地。`],
    ['超时与全灭', `${bomb.round} 秒内未投递，初始防守方获胜。超时后只完成正在进行的退件或引爆，不能再拒收。投递前一方全灭，另一方胜。投递后收件方全灭，寄件方胜。寄件方全灭，倒计时仍会继续。`],
    ['操作与装备', `${controls}打开 ${action('b', '商店')} 购买装备。换边后保留等级与装备。`],
  ];
}

function guides(key: (k: string) => string, group: (keys: string) => string): Record<Mode, Guide> {
  const f = '<kbd>' + key('f') + '</kbd>';
  const g = '<kbd>' + key('g') + '</kbd>';
  return {
    dispatch: dispatchGuide(key, group),
    city: [
      '3v3 / 5v5 · 潮汐双港',
      `先得 ${cityRules.goal} 分获胜。满 ${cityRules.duration / 60} 分钟时分高者胜，同分平局。`,
      [`送塔得 ${awards.deployments} 分`, `蓝队向右，红队向左。靠近己方塔按 ${f} 或点「搬塔」，再按一次放下。送到对岸任一部署圈。让塔在圈内停留 <strong>8 秒</strong>，塔离圈、停机或被重新拿起都会重置计时。`],
      [`夺塔得 ${awards.captures} 分`, `把敌塔打到停机，防夺保护立即解除。趁这 10 秒空手靠近，长按 ${f} 或「夺塔」3 秒。将塔带回<strong>己方岸边的金色俘获圈</strong>，守满 5 秒。`],
      ['守塔与反抢', `己方塔被夺后，空手靠近，长按 ${f} 或「抢回」1.5 秒。抢回后有 ${cityRules.protection} 秒防夺保护。把完好的己方塔放在得分圈外，它会自动攻击附近敌人。击败对手不加分，阵亡后塔留在原地，${cityRules.respawn} 秒后复活。`],
      ['看桥口，选出口', `搬塔时会减速，无法冲刺或闪避。对准桥口向对岸走，转弯会自动跟随。每隔 25 至 35 秒变轨，提前 <strong>${cityRules.warning} 秒</strong>在桥面和小地图上标出新路线。人和塔会随桥移动。`],
      ['三种桥怎么走', '<strong>平行桥</strong>同路进出，<strong>交叉桥</strong>上下路互换。<strong>汇聚桥</strong>在中段合流，向上或向下移动选出口。内港步行栈道只让空手角色通过，适合绕后拦截。'],
      ['指挥 AI 队友', '用「双路分推」分散敌人，或「集中上路」「集中下路」合力突破。想稳住后方就选「留塔防守」，敌方空虚时可改用「绕后夺塔」。单人练习还能手动换桥。'],
    ],
    freight: [
      '10 人 · 三方对抗',
      `快递员先送达 ${freight.goal} 件、盗贼先销赃 ${freight.goal} 件，或灰色超市成功撤离，任一方先完成目标就获胜。`,
      ['双线抢件', `北线和南线各有一件货。靠近目标按住 ${f} 或互动键，读条完成再松开。阵亡掉件，${freight.revive} 秒后复活。`],
      ['快递员 · 4 人', `从金色取件点取货，送到同一路线的蓝色签收站。按 ${g} 传给附近空手队友，交接后有 ${freight.protect} 秒防偷保护。失窃的包裹掉到地上后可以追回。`],
      ['盗贼 · 4 人', `贴近持件人，<strong>停火</strong>并按住 ${f} 偷盗，从背后下手更快。抢到后去红色黑市销赃。盗贼攻击不能击杀玩家，只能捡起已经失窃的掉件。`],
      ['灰色超市 · 2 人', `与持件人交易，或对掉件连续采样 ${freight.scan} 秒获取货样，每件限取一次。攒够 ${freight.samples} 份，守住紫色撤离点的运输车 ${freight.escape} 秒。车被毁会损失 1 份。`],
      ['超时与加赛', `常规时间 ${freight.seconds / 60} 分钟。比较送达数 ÷ ${freight.goal}、销赃数 ÷ ${freight.goal} 和货样数 ÷ ${freight.samples + 1}。快递员或盗贼单独领先即获胜，否则加时 60 秒，先送达、销赃或撤离者胜。守车进行中会等撤离结果。加时仍未决胜，快递员和盗贼依次比较得分、目标贡献，再平则抽签。`],
    ],
    tower: [
      '3v3 / 5v5 · 三路推进',
      '打穿任一路的外塔、内塔，再摧毁敌方水晶获胜。',
      ['和小兵一起进攻', `蓝队向右，红队向左。开战 ${minionRules.first} 秒后三路出兵，之后每 ${minionRules.interval} 秒一波。防御塔优先攻击小兵，等己方小兵进入射程，再上前拆塔。`],
      ['发育与补给', `清兵、打野、击败英雄和拆塔都能获得金币与经验。按 <kbd>${key('b')}</kbd> 或点余额购买装备。塔后血包能恢复 ${Math.round(towerPack.fraction * 100)}% 最大生命，靠近己方水晶也能回血。阵亡 6 秒后在基地复活。`],
      ['胜负看水晶', `任一路的两座塔都被拆掉后，敌方水晶就能受到伤害。水晶有 ${coreGuard.base}% 基础减伤，短时间内集火的英雄越多，减伤越高，最多 ${coreGuard.max}%。留意小地图，别让对手从另一路先攻破自家水晶。`],
    ],
    bomb: [
      '3v3 / 5v5 · 回合攻防',
      `先赢 ${bomb.wins} 回合且领先 2 局获胜。${bomb.wins - 1} 比 ${bomb.wins - 1} 后继续加赛，直到一方净胜 2 局。`,
      ['每局换边', '首局随机决定攻守，每回合结束后双方交换。每人每局只有一条命。准备期可买装备，换边后保留装备和未用的投掷物。'],
      ['进攻方', `黄色菱形标记炸药包。持包人要在 ${bomb.round} 秒内到 A 或 B 点，站定按住 ${f} 或「安放」${bomb.plant} 秒。按 ${g} 可丢包，队友走近即可接手。守方全灭或装置爆炸，攻方赢下本局。`],
      ['防守方', `安放前全歼攻方，或拖到时间结束即可获胜。<strong>安放后必须拆除</strong>，即使攻方全部阵亡也一样。装置在 ${bomb.fuse} 秒后引爆，靠近站定按住 ${f} 或「拆除」${bomb.defuse} 秒，有拆弹工具时只需 2 秒。移动或松手会清空进度。`],
      ['配合 AI', '普通及以上难度，安放后进攻方 AI 会分开守包。防守方 AI 会安排一人拆除，其他人掩护。你先开始拆除时，队友会帮你守住周围。'],
    ],
    duel: [
      '1v1 · 一局定胜负',
      '双方各一条命，击败对手或让对手先被风暴淘汰。双方同时出局算平局。',
      ['进场', '竞技匹配需要两名真人锁定角色，练习可挑战 AI。本模式没有补给、商店、进化或送件任务，保留技能、闪避和觉醒。'],
      ['缩圈', `开战 ${duel.delay} 秒后安全区开始收缩，${duel.shrink} 秒内缩至中心。圈外每秒失去 11 点生命，完全闭合后全场每秒失去 38 点。利用掩体走向中心，留体力闪避。`],
      ['连续对决', '竞技选「再来一局」会重新匹配。再次遇到同一对手时，大比分接着算，换角色也保留。自己的胜场在左，平局单列。换对手或退出后清零。'],
    ],
    solo: [
      '8 人 · 各自为战',
      '每人只有一条命，最后存活的玩家获胜。名次按出局顺序决定。',
      ['争夺补给', '击破木箱，靠近绿色十字恢复生命、蓝色闪电恢复体力和觉醒能量。留意汽车，摧毁后会起火。'],
      ['自动进化', '存活、造成伤害和完成任务都能推动进化。第一阶段「强攻」强化伤害，第二阶段「生存」提高生命上限并回血。进化自动生效，觉醒需要手动发动。'],
      ['跟随安全区', '开战 20 秒后开始缩圈，圈外持续扣血。跟随绿色箭头进圈，先找掩体再交火。阵亡后可以继续观战，直到决出最后一人。'],
    ],
    gift: [
      '4v4 · 雪夜钟城',
      `${giftDuration / 60} 分钟内比拼送达分，时间到时高分队获胜。同分就加时，直到一队领先。`,
      ['拾取与送达', '靠近金币自动拾取，普通金币 1 分、金色金币 5 分。节日期间金币换成礼物。<strong>带回己方圆形车站</strong>才给队伍加分。'],
      ['钟城活动', '活动期间可通过「休闲 → 礼物争夺战」参加。选服务器匹配，从开局打到结束，造成伤害或送回礼物。金色礼物和双倍得分都按每件 1 份计。练习、好友直连和 AI 代打不计进度。'],
      ['保护携带者', '阵亡会掉落身上所有金币，5 秒后复活。队友可以接力，对手也能抢走。冰面上移动更快，携带高分金币时尽早回站。'],
      ['最后 30 秒', '进入双倍得分阶段，送达时分值翻倍，加时仍然有效。结算时看「送达分」，拾取枚数包含掉落后重新捡起的金币，击败对手不直接得分。'],
    ],
    spy: [
      '5–10 人 · 隐藏身份',
      '快递员要在 12 分钟内送够真件分数，或淘汰全部卧底。卧底送够假件、人数追平快递员，或拖到超时即可获胜。',
      ['快递员 · 验货再交付', `在金色信封处按住 ${f} 或互动键取件，先去紫色中央站验货，将假件换回真件并封签，再到青色签收站交付。<strong>每次读条后先松手</strong>。紧急快递的真件值 2 分。`],
      ['卧底 · 调包与干扰', '靠近未验货的快递，使用「偷梁换柱」调包，也可断电或干扰信号。多名卧底共用调包冷却。签收时按包裹真假给对应阵营计分。'],
      ['救援与投票', '倒地后有 15 秒救援时间，靠近按住互动键 2 秒可救起。可以报告遗体，或在中央站发起每人一次的紧急会议。讨论后投票驱逐，也可弃票。最高票相同则无人出局。'],
      ['目标随开局人数固定', '即使有人中途出局，真件和假件的获胜目标也不会改变。'],
    ],
  };
}

function cityMap() {
  return `<figure class="cityMap">
        <svg viewBox="0 0 640 188" role="img" aria-label="蓝塔向右送至右岸上路或下路部署圈。红塔向左带回左岸中间的金色俘获圈。">
          <rect x="10" y="10" width="162" height="168" rx="10" fill="#163959"/>
          <rect x="468" y="10" width="162" height="168" rx="10" fill="#482a43"/>
          <path d="M172 60H468M172 144H468" stroke="#334968" stroke-width="42"/>
          <g stroke-width="4" fill="none">
            <circle cx="58" cy="105" r="19" stroke="#ffdb83"/>
            <g stroke="#9eeaff">
              <circle cx="580" cy="60" r="17"/><circle cx="580" cy="144" r="17"/>
              <path d="M144 60H551m-14-10 14 10-14 10"/>
            </g>
            <path d="M494 144H134L85 109m3 16-3-16 16-2" stroke="#ff99ae" stroke-linejoin="round"/>
          </g>
          <defs><path id="guideTower" d="M-17 -16h9v8h5v-8h6v8h5v-8h9v15l-5 5 3 14h-30l3-14-5-5Z"/></defs>
          <use href="#guideTower" x="117" y="59" fill="#80deff"/>
          <use href="#guideTower" x="522" y="143" fill="#ff99ae"/>
          <g fill="#eef5ff" font-size="21" font-weight="bold" text-anchor="middle">
            <text x="90" y="35">左岸 · 我方</text><text x="550" y="35">右岸 · 敌方</text>
            <text x="320" y="33" fill="#97e7ff">送蓝塔　+${awards.deployments}</text>
            <text x="320" y="114" fill="#ffadbc">夺红塔　+${awards.captures}</text>
            <text x="58" y="160" fill="#ffdb83">俘获</text><text x="580" y="110">部署</text>
          </g>
        </svg>
        <figcaption>以蓝方走平行桥为例。上路演示送塔，下路演示夺塔，两条路都能走。红方左右相反。</figcaption>
      </figure>`;
}

export function helpView(keyLabel: (key: string) => string, keyGroup: (keys: string) => string) {
  const modes = guides(keyLabel, keyGroup);
  const chapters = ['help', ...allModes, 'faq'] as const;
  const labels = { ...modeNames, help: '基础', faq: 'FAQ' };
  const sections = allModes.map(mode => {
    const [format, goal, ...steps] = modes[mode];
    return `<article id="guide-${mode}" hidden>
      <header><h3>${labels[mode]}</h3><em>${format}</em></header>
      <p class="guideGoal">${goal}</p>
      ${mode === 'city' ? cityMap() : ''}
      ${steps.map(([heading, body]) => `<h4>${heading}</h4><p>${body}</p>`).join('')}
      ${mode === 'spy' ? spyRules() : ''}
    </article>`;
  });
  return `<nav aria-label="帮助目录">${chapters.map(id => `
    <button data-guide="${id}" aria-pressed="${id === 'help'}" aria-controls="guide-${id}">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="${outlines[id] ?? 'M6 8a6 6 0 1 1 9 5q-3 1-3 4M12 21v-.2'}"/></svg>
      ${labels[id]}</button>`).join('')}
    </nav>
    <section tabindex="0" aria-label="基础">
      <div id="guide-help">${basics(keyLabel, keyGroup)}</div>
      <div class="modeBook">${sections.join('')}</div>
      <div id="guide-faq" hidden><h3>常见问题</h3>${faq}</div>
    </section>`;
}

export function bindHelp(chapter?: Mode) {
  const root = document.querySelector<HTMLElement>('#settingsPanel.playerHelp')!;
  const body = root.querySelector('section')!;
  const buttons = root.querySelectorAll<HTMLButtonElement>('[data-guide]');
  for (const button of buttons) {
    button.onclick = () => {
      for (const item of buttons) {
        const selected = item === button;
        item.setAttribute('aria-pressed', String(selected));
        document.getElementById(item.getAttribute('aria-controls')!)!.hidden = !selected;
      }
      body.setAttribute('aria-label', button.textContent!.trim());
      body.scrollTop = 0;
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
  }
  if (chapter) root.querySelector<HTMLButtonElement>(`[data-guide="${chapter}"]`)?.click();
}

const faq = [
  [
    '怎样记录战斗白屏、卡顿或掉线？',
    '在「设置 → 高级设置」打开 Debug 模式，遇到问题后回到这里点「导出 Debug 日志」。请在刷新或关闭页面前导出。日志只记录本页的运行情况，不会截图或自动上传。',
  ],
  [
    '默认服务器加载不出来怎么办？',
    '先检查网络，电脑按 <kbd>Ctrl + F5</kbd> 完整刷新，手机重新载入网页。打开「设置 → 高级设置」重新检测。如改过地址，可恢复默认服务器。服务仍不可用时可先玩单人或手动直连。',
  ],
  [
    '断网或换设备后，怎样回到原来的对局？',
    '短暂断网会自动重连。换设备登录同一账号，点「重新加入」可接管原席位，旧页面会断开。选「稍后处理」可从主页面返回。<strong>确认永久断开后无法恢复原席位。</strong> 由好友浏览器主持的直连对局不支持跨设备接管。',
  ],
  [
    '怎样调整按键和摇杆？',
    '打开设置，电脑在「操作」中点按键进行替换，点 + 添加，点 × 移除。手机在「摇杆设置」中拖动按钮，点选后用滑条调整大小。保存后生效，舍弃会撤销本次修改。保存位置见设置页提示，电脑和手机分开保存。',
  ],
  [
    '直连游戏服会影响竞技战绩吗？',
    '不会。游戏服仍负责对局和结算。默认优先尝试 WebRTC，连接失败、过慢或不稳定时自动走原线路。你和游戏服可能看到彼此的网络地址。可在开局前到「设置 → 高级设置」关闭「优先直连游戏服」，不影响好友直连和服务器辅助直连。',
  ],
  [
    'WebRTC 好友直连怎么开？',
    '创建私密直连房间后，给每位好友单独发邀请。好友打开链接后把回执私发给你，粘贴回执即可确认。对局在你的浏览器中运行，游戏后端离线也能玩。<u>请保持页面打开</u>，只和信任的人直连，双方可能看到网络地址。',
  ],
  [
    '服务器辅助直连有什么不同？',
    '在休闲匹配或建房时主动允许 RTC。游戏服务器负责找房和交换连接信息，省去手动收发邀请。连通后由一名玩家的浏览器运行对局，该玩家退出会结束对局。建立连接失败时可回到服务器对战。竞技匹配走常驻服。',
  ],
  [
    '收到邀请却连不上？',
    '确认双方页面已更新，重新生成邀请，一份邀请只给一位好友。检测 STUN 节点，换网络重试。受限网络可以配置可信的 TURN 中继，无法连通时改用普通服务器房间。',
  ],
  [
    '为什么还没开战？',
    '每位真人都需要点锁定，头像上会出现勾。全员锁定后等 5 秒开战。入房 60 秒未锁定会被移出。',
  ],
  [
    '为什么记录里有对局，胜率却没变？',
    '正式统计只计算服务器结算的竞技匹配和自建房。卧底、休闲、单挑平局和玩家主持的直连房间不计入。单人和好友直连可在本机战绩中查看。',
  ],
  [
    '问题还是没有解决？',
    '记录发生时间、设备、浏览器、模式和出错前的步骤，通过建议反馈提交。截图请遮住账号凭据、找回码和直连邀请。',
  ],
]
  .map(([q, a]) => '<details><summary>' + q + '</summary><p>' + a + '</p></details>')
  .join('');
