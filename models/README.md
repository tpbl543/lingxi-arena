# 灵犀宇宙 · Blender 角色工程

[按图选模型](index.html) · [夏萝可星辉「寄给枝枝」](characters/05-夏萝可/4-星辉-寄给枝枝.blend) · [夏一跳原皮](characters/00-夏一跳/0-原皮.blend) · [动作预览说明](viewer/README.md)

25 个角色每人 5 套，共 125 份独立 Blender 工程。每套包含内嵌贴图、相机、灯光和 7 段动作，可在 Blender 中直接打开并播放待机。其余动作是移动、普攻、三个技能和闪避。工程已用 Blender 5.0.1 逐份重开检查。

移动动作按每套造型的鞋底位置校正落脚点。夏萝可沿用独立分件关节，夏娃保留轮椅坐姿。对局会按实际速度混合移动动作与左右脚的支撑姿势，慢走时缩短步幅，冲刺时加快步频。移动中普攻、蓄力和施放技能仍可交替迈步。Blender 中的 `run` 和本地预览的「移动」展示完整步幅。

## 预览和制作

在仓库根目录运行 `npm run models:preview`，打开[夏萝可星辉预览](http://127.0.0.1:5182/?model=a5-4)。可换角色和皮肤，暂停后拖动时间轴，转到背面或放大面部，再点「对照立绘」检查同一套原画。游戏内选角和换装显示立绘，3D 只用于对局。

每个 [角色目录](characters/) 中，带中文名的 `.blend` 是制作源，`a角色编号-档位.glb` 是预览与对局共用的模型。对应的 JPG 是立绘，WebP 是原版动作与方向图集。跨角色共用的星辉图集在 [shared](shared/) 中。`motions.ts` 保留初始动作参数，手工修改请在 Blender 里进行。

例如调整夏萝可星辉后，保存原工程，执行 `npm run models:export -- a5-4`，再运行 `npm run build -w frontend` 更新游戏。省略编号会检查所有工程并只导出有变化的造型。切换多部件动作、复查源文件和导出步骤见[建模与导出说明](tools/blender/README.md)。

## 模型细节

- 夏萝可 5 套为分件模型，默认使用左右下颌加宽后的轮廓。选中「脸部 · 下颌加宽」，将「上版下颌」形态键从 0 调到 1 可回看旧版。[立绘与正面](previews/夏萝可-五套立绘与正面.png)和[星辉脸型对照](previews/夏萝可-加宽对照.png)使用原工程的画面。
- 夏萝可用对象动画控制头发、服饰和其他部件。其余 120 套从现有三视图重建单体网格，每套绑定 15 根骨骼。遮挡细节沿用初版推算，侧身和关节弯曲时局部贴图可能拉伸。初版网页的程序眨眼和随角度变化的着色未烘焙进工程。
- [文件清单与校验值](manifest.json) · [初版静态工程来源](source/README.md) · [初版夏萝可动态对照](previews/夏萝可-动态对照.html)

## 夏萝可 · Blender 静帧

[原皮](previews/a5-0.png) · [勇者](previews/a5-1.png) · [史诗](previews/a5-2.png) · [传说](previews/a5-3.png) · [星辉](previews/a5-4.png)

## 按角色打开

| 角色 | 原皮 | 勇者 | 史诗 | 传说 | 星辉 |
| --- | --- | --- | --- | --- | --- |
| 夏一跳 | [原皮](characters/00-夏一跳/0-原皮.blend) | [签收之前](characters/00-夏一跳/1-勇者-签收之前.blend) | [夜班第一单](characters/00-夏一跳/2-史诗-夜班第一单.blend) | [迟到的第七封信](characters/00-夏一跳/3-传说-迟到的第七封信.blend) | [此件退回](characters/00-夏一跳/4-星辉-此件退回.blend) |
| 唐不甩 | [原皮](characters/01-唐不甩/0-原皮.blend) | [最后一片](characters/01-唐不甩/1-勇者-最后一片.blend) | [崖边预告函](characters/01-唐不甩/2-史诗-崖边预告函.blend) | [来者不拒](characters/01-唐不甩/3-传说-来者不拒.blend) | [坠落前一秒](characters/01-唐不甩/4-星辉-坠落前一秒.blend) |
| 骆泽 | [原皮](characters/02-骆泽/0-原皮.blend) | [迟到生](characters/02-骆泽/1-勇者-迟到生.blend) | [第一次生火](characters/02-骆泽/2-史诗-第一次生火.blend) | [镜中谢幕](characters/02-骆泽/3-传说-镜中谢幕.blend) | [镜里一簇火](characters/02-骆泽/4-星辉-镜里一簇火.blend) |
| 夏娃 | [原皮](characters/03-夏娃/0-原皮.blend) | [窗边来信](characters/03-夏娃/1-勇者-窗边来信.blend) | [水潭边的指令](characters/03-夏娃/2-史诗-水潭边的指令.blend) | [静止指令](characters/03-夏娃/3-传说-静止指令.blend) | [银鱼导航](characters/03-夏娃/4-星辉-银鱼导航.blend) |
| 夏天 | [原皮](characters/04-夏天/0-原皮.blend) | [晨跑归来](characters/04-夏天/1-勇者-晨跑归来.blend) | [林间试射](characters/04-夏天/2-史诗-林间试射.blend) | [护送至天亮](characters/04-夏天/3-传说-护送至天亮.blend) | [昼行护送](characters/04-夏天/4-星辉-昼行护送.blend) |
| 夏萝可 | [原皮](characters/05-夏萝可/0-原皮.blend) | [小猫密约](characters/05-夏萝可/1-勇者-小猫密约.blend) | [伞下巡游](characters/05-夏萝可/2-史诗-伞下巡游.blend) | [给枝枝的书签](characters/05-夏萝可/3-传说-给枝枝的书签.blend) | [寄给枝枝](characters/05-夏萝可/4-星辉-寄给枝枝.blend) |
| 马赫 | [原皮](characters/06-马赫/0-原皮.blend) | [屋顶晨练](characters/06-马赫/1-勇者-屋顶晨练.blend) | [双重追缉](characters/06-马赫/2-史诗-双重追缉.blend) | [无人追上](characters/06-马赫/3-传说-无人追上.blend) | [追光盲区](characters/06-马赫/4-星辉-追光盲区.blend) |
| 柯格勃 | [原皮](characters/07-柯格勃/0-原皮.blend) | [搬运班](characters/07-柯格勃/1-勇者-搬运班.blend) | [五星外勤](characters/07-柯格勃/2-史诗-五星外勤.blend) | [整墙出手](characters/07-柯格勃/3-传说-整墙出手.blend) | [百米之上](characters/07-柯格勃/4-星辉-百米之上.blend) |
| 梅丽莎 | [原皮](characters/08-梅丽莎/0-原皮.blend) | [量体裁衣](characters/08-梅丽莎/1-勇者-量体裁衣.blend) | [诱饵与暗线](characters/08-梅丽莎/2-史诗-诱饵与暗线.blend) | [一线之间](characters/08-梅丽莎/3-传说-一线之间.blend) | [丝端的筹码](characters/08-梅丽莎/4-星辉-丝端的筹码.blend) |
| 麦蛇伦 | [原皮](characters/09-麦蛇伦/0-原皮.blend) | [赴宴](characters/09-麦蛇伦/1-勇者-赴宴.blend) | [长桌沉梦](characters/09-麦蛇伦/2-史诗-长桌沉梦.blend) | [最后通牒](characters/09-麦蛇伦/3-传说-最后通牒.blend) | [长夜未醒](characters/09-麦蛇伦/4-星辉-长夜未醒.blend) |
| 柳生变 | [原皮](characters/10-柳生变/0-原皮.blend) | [缠手](characters/10-柳生变/1-勇者-缠手.blend) | [神佑岛旧交](characters/10-柳生变/2-史诗-神佑岛旧交.blend) | [一寸山河](characters/10-柳生变/3-传说-一寸山河.blend) | [岛上余晖](characters/10-柳生变/4-星辉-岛上余晖.blend) |
| 乌冬 | [原皮](characters/11-乌冬/0-原皮.blend) | [师兄喝茶](characters/11-乌冬/1-勇者-师兄喝茶.blend) | [归队那天](characters/11-乌冬/2-史诗-归队那天.blend) | [三人一心](characters/11-乌冬/3-传说-三人一心.blend) | [留一杯给老师](characters/11-乌冬/4-星辉-留一杯给老师.blend) |
| 卓热 | [原皮](characters/12-卓热/0-原皮.blend) | [没说出口的谢谢](characters/12-卓热/1-勇者-没说出口的谢谢.blend) | [穿火而过](characters/12-卓热/2-史诗-穿火而过.blend) | [壁画燃起时](characters/12-卓热/3-传说-壁画燃起时.blend) | [一饭之约](characters/12-卓热/4-星辉-一饭之约.blend) |
| 辛烈 | [原皮](characters/13-辛烈/0-原皮.blend) | [再等五分钟](characters/13-辛烈/1-勇者-再等五分钟.blend) | [请看证件](characters/13-辛烈/2-史诗-请看证件.blend) | [醒雷](characters/13-辛烈/3-传说-醒雷.blend) | [临场接管](characters/13-辛烈/4-星辉-临场接管.blend) |
| 花枝 | [原皮](characters/14-花枝/0-原皮.blend) | [今天我浇水](characters/14-花枝/1-勇者-今天我浇水.blend) | [不许靠近](characters/14-花枝/2-史诗-不许靠近.blend) | [书签又开花](characters/14-花枝/3-传说-书签又开花.blend) | [枝枝收到了](characters/14-花枝/4-星辉-枝枝收到了.blend) |
| 青空羽鹤 | [原皮](characters/15-青空羽鹤/0-原皮.blend) | [晨课折扇](characters/15-青空羽鹤/1-勇者-晨课折扇.blend) | [豪士城来客](characters/15-青空羽鹤/2-史诗-豪士城来客.blend) | [千鹤回风](characters/15-青空羽鹤/3-传说-千鹤回风.blend) | [折扇问镖](characters/15-青空羽鹤/4-星辉-折扇问镖.blend) |
| 寒鸦 | [原皮](characters/16-寒鸦/0-原皮.blend) | [末班车](characters/16-寒鸦/1-勇者-末班车.blend) | [封雪候车室](characters/16-寒鸦/2-史诗-封雪候车室.blend) | [冰翼无声](characters/16-寒鸦/3-传说-冰翼无声.blend) | [雪藏的羽毛](characters/16-寒鸦/4-星辉-雪藏的羽毛.blend) |
| 铁块 | [原皮](characters/17-铁块/0-原皮.blend) | [短休](characters/17-铁块/1-勇者-短休.blend) | [贴身护卫](characters/17-铁块/2-史诗-贴身护卫.blend) | [越狱前夜](characters/17-铁块/3-传说-越狱前夜.blend) | [破锁之躯](characters/17-铁块/4-星辉-破锁之躯.blend) |
| 能咪 | [原皮](characters/18-能咪/0-原皮.blend) | [叶背脚印](characters/18-能咪/1-勇者-叶背脚印.blend) | [一滴露水的线索](characters/18-能咪/2-史诗-一滴露水的线索.blend) | [露珠里的世界](characters/18-能咪/3-传说-露珠里的世界.blend) | [露中星河](characters/18-能咪/4-星辉-露中星河.blend) |
| 游侠 | [原皮](characters/19-游侠/0-原皮.blend) | [放学路口](characters/19-游侠/1-勇者-放学路口.blend) | [雨中一步](characters/19-游侠/2-史诗-雨中一步.blend) | [追捕线的另一边](characters/19-游侠/3-传说-追捕线的另一边.blend) | [猎人的盲点](characters/19-游侠/4-星辉-猎人的盲点.blend) |
| 白尼 | [原皮](characters/20-白尼/0-原皮.blend) | [收据留底](characters/20-白尼/1-勇者-收据留底.blend) | [盒中的火](characters/20-白尼/2-史诗-盒中的火.blend) | [生命的价码](characters/20-白尼/3-传说-生命的价码.blend) | [火种标价人](characters/20-白尼/4-星辉-火种标价人.blend) |
| 灵响 | [原皮](characters/21-灵响/0-原皮.blend) | [前台小把戏](characters/21-灵响/1-勇者-前台小把戏.blend) | [客满请换房](characters/21-灵响/2-史诗-客满请换房.blend) | [万门同钥](characters/21-灵响/3-传说-万门同钥.blend) | [钥匙落在哪](characters/21-灵响/4-星辉-钥匙落在哪.blend) |
| 夜雾重 | [原皮](characters/22-夜雾重/0-原皮.blend) | [静茶](characters/22-夜雾重/1-勇者-静茶.blend) | [家纹之下](characters/22-夜雾重/2-史诗-家纹之下.blend) | [天从阁迎客](characters/22-夜雾重/3-传说-天从阁迎客.blend) | [门后还有一人](characters/22-夜雾重/4-星辉-门后还有一人.blend) |
| 薄荷 | [原皮](characters/23-薄荷/0-原皮.blend) | [放学对表](characters/23-薄荷/1-勇者-放学对表.blend) | [修表铺学徒](characters/23-薄荷/2-史诗-修表铺学徒.blend) | [先走的秒针](characters/23-薄荷/3-传说-先走的秒针.blend) | [快过这一秒](characters/23-薄荷/4-星辉-快过这一秒.blend) |
| 零 | [原皮](characters/24-零/0-原皮.blend) | [单程票](characters/24-零/1-勇者-单程票.blend) | [人潮彼端](characters/24-零/2-史诗-人潮彼端.blend) | [有人记得的黄昏](characters/24-零/3-传说-有人记得的黄昏.blend) | [记住我的名字](characters/24-零/4-星辉-记住我的名字.blend) |
