# 开发与打包

> 本地服务需要配置两份独立的密钥文件。参阅[Wrangler、D1、DO 与家庭游戏服联调说明](cloud-local.md)。

在仓库根目录使用 Node.js 22.18+ 和 npm。首次拉取或锁文件变化后运行 `npm ci`。常规命令在 Windows 和 Linux 下使用相同的 npm 入口。

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 并行启动本地 Worker、游戏服和 Vite，访问 http://localhost:5173 |
| `npm run dev -w frontend` | 只启动前端，开发代理默认转到 127.0.0.1:8787 |
| `npm run dev -w backend` | 监听后端变更，重启时清空运行中的房间 |
| `npm run check` | 用 vue-tsc 严格检查前后端、Vue、共享模块、脚本和测试，不生成文件 |
| `npm run build` | 类型检查并构建 `backend/dist/game.mjs`、`worker/dist/panel.txt` 和 `frontend/dist/site/` |
| `npm run build -w frontend` | 仅重新构建前端 |
| `npm run models:preview` | 在本机查看各角色的模型和动作，可逐帧对照皮肤立绘，见[预览说明](../models/viewer/README.md) |
| `npm run models:check -- a5-4` | 用 Blender 重开并检查夏萝可星辉工程，省略编号检查全部 |
| `npm run models:export -- a5-4` | 将保存后的工程导出为 GLB，省略编号更新所有有变化的工程。随后再构建前端，见[编辑与导出](../models/tools/blender/README.md) |
| `npm run models:test` | 在已构建的发布页测试选角、模型加载、渲染恢复、三种画面切换、鼠标和触屏拖动镜头 |
| `npm start` | 只启动已构建的家庭游戏服 |
| `npm run cloud` | 应用本地 D1 迁移并启动 Wrangler |
| `npm run test:cloud` | 隔离的 Wrangler、游戏服与浏览器回归，含迁移演练 |
| `npm run budget` | 测量本地 D1 读写和 workerd 进程开销，见[额度样本](measurements/cloud.md) |
| `npm test` | 测试战斗、账号、真实 WebSocket 连接和协议。首次运行且缺少页面时，发布包测试会构建静态站。已有构建时会在内存中重新构建并核对文件 |
| `npm run smoke` | 用本机 Chrome 和 Playwright 测试发布版。临时启动静态站和两个独立的测试后端，验证黑白线稿、观察圆边界、线稿键位改绑、黑屏恢复、键鼠同时移动与攻击、触控点地与拖动区分、教程分支解锁、跳章续学、清空本地缓存后的账号进度恢复、六种体验赛、公开房间加入、断线切换直连与恢复、手机双指移动与普攻、取消施法、触控中断、全屏降级、管理台、自定义地址、恢复默认服务器、账号隔离、延迟入场、注册和会话恢复、八种模式开局、刷新返房和建房者离开后的战局推进 |
| `npx tsx frontend/test/auto-rtc.ts` | 用两个独立浏览器上下文验证休闲 RTC 自动建房和匹配、AI 补位，以及竞技单挑双真人规则。可加 `--assisted` 单测辅助直连，或用 `--quick` 单测竞技单挑等待满员、离开重置倒计时与结算后重新匹配 |
| `node --import tsx worker/test/ranked.ts` | 本地 Wrangler 和家庭服实测相邻段位 2 秒合房、两真人单挑、单人 3v3 等待 12 秒后补 AI 和开局难度。依赖真实计时，单独运行。期间不要同时构建 Worker 或启动会重新生成管理台的浏览器测试，Wrangler 热重载会断开本地对局连接 |
| `node --import tsx frontend/test/game-rtc.ts` | 真实 Chrome、Wrangler 和本地 Node 家庭服。关闭公共 STUN，验证一人直连、一人 WS 同局、断路切回及刷新恢复。加 `--outage` 模拟连接仍在、上行静默丢失。加 `--managed` 经过单端口管理进程并核对版本路由，需要先构建家庭服。 |
| `npm run smoke:rtc` | 直接打开发布版 HTML，关闭公共 STUN，检查没有 HTTP 或 WebSocket 请求，覆盖八种玩法、错误回执、房主黑屏时的聊天转发、三人房间与掉线返房 |
| `npm run bench` | 九种赛制指令批次对照及 72 组上下行流量和包率检查 |
| `npm run balance -- solo 240 1` | 固定种子模拟 240 局普通难度乱斗，模式还可选 free、tower、bomb |
| `npm run balance -- duel 1 1` | 单挑实战每轮遍历 25 种能力的 600 个有序配对，双方交换出生位时使用相同地图和种子，每秒 60 步，单列超时和平局 |
| `npm run balance -- spy 160 1 6 1000` | 普通难度 6 人房，从第 1000 局起模拟 160 局。省略人数和起始局号时，分别测试 5–10 人房，每组从第 0 局起跑 |
| `node --import tsx shared/test/freight-balance.ts 512 3000 1` | 普通难度从第 3000 局起模拟 512 局亡命快递。胜场依次是快递员、盗贼、灰色超市，另计尝试偷盗、成功偷盗、交易、采样、发车、超时和总时长 |

家庭服升级测试用 `npm run test:unit -- manager`。Git 快进拉取、构建摘要校验、旧局重连与故障接管使用临时仓库和进程。网页更新提示在 `npm run smoke -- ending`，跨版本票据与管理指令在 `npm run test:cloud`。

多实例调度回归包含在 `npm run test:cloud` 中。仅测试多服时，先运行 `npm run build -w worker`，再执行 `node --import tsx --input-type=module -e "import { testFleet } from './worker/test/fleet.ts'; await testFleet()"`。使用本机两个 Node 游戏服实例、独立的 Wrangler 和临时数据库。

## 测试分组

改动玩法或界面时，先用 `npm run build -w frontend` 更新浏览器实际读取的发布页。改测试本身可复用上次构建。以下命令可以单独运行，适合开发时快速验证。

| 修改范围 | 运行命令 |
| --- | --- |
| 人机验证 | `npm run smoke -- turnstile` 在浏览器模拟验证组件，覆盖内嵌组件、切换动作、旧账号、取消及重试。`npm run test:cloud` 在本地 Wrangler 测权限、开关和登录凭证，在 workerd 构造实际 Siteverify 请求，返回值用隔离样本验证 |
| 金币统计、观战逻辑 | `npm run test:unit -- gift spectate` |
| 家庭服开局集合和重连 | `npm run test:unit -- game-server recovery` |
| 某一层全部单测 | `npm run test:unit -- frontend`、`backend` 或 `shared` |
| 练习快进后终局慢镜头、跳过与重新开局 | `npm run smoke -- ending` |
| 双人竞技独立重排、连续单挑比分与两局入账 | `node --import tsx frontend/test/career.ts` |
| 地图底图丢失、暂停时主画布切换与恢复 | `npm run smoke -- terrain` |
| 手机摇杆、人数和阵营点选 | `npm run smoke -- touch slider` |
| 手机横屏和全屏引导、跳过与兼容处理 | `npm run smoke -- orientation` |
| 建议提交、后台多次回复、个人通知与已读同步 | `npm run smoke -- admin` |
| 签到、限时挑战、角色奖励红点和到账通知 | `npm run test:unit -- task-indicators`，再用 `node --import tsx frontend/test/festival.ts` 联调本地 Wrangler 与发布页 |
| 历史发放迁移与重复领取保护 | `npm run test:cloud` 含 0036 升级演练，另可用 `node --import tsx worker/test/collection.ts` 检查签到和收藏 |
| 单选投票、二次确认和已读提醒 | `npm run smoke -- polls` |
| 分级通知、隐身接收、定时插播与阅读确认 | `npm run smoke -- alerts` |
| 房间断线、恢复和金币对战 | `npm run smoke -- rooms gift` |
| 匹配和服务器辅助直连的选角、席位标记与取消倒计时 | `node --import tsx frontend/test/auto-rtc.ts --drafts`，跳过整局单挑和再战 |
| 直连单挑开战，跳过打到结算再来一局 | `npm run smoke:rtc -- duel --no-rematch` |
| 验证直连再来一局 | `npm run smoke:rtc -- duel` |

单测按文件名前缀匹配，可用 `frontend/gift` 限定模块。多个参数取并集并去重。`npm run test:unit -- --list`、`npm run smoke -- --list`、`npm run smoke:rtc -- --list` 列出可选项。未知组会直接报错。运行 `npm test` 可覆盖全部单测。

- **离线页面**可选 `default`、`training`、`slider`、`orientation`、`touch`、`terrain`、`ending`、`city-lobby`、`offline`。只选这些组时跳过 Worker 构建、Wrangler、数据库初始化和游戏服启动。
- **联调页面**可选 `startup`、`activity`、`theme`、`links`、`rooms`、`account`、`polls`、`alerts`、`admin`、`turnstile`。单跑后台会自动准备普通账号和玩家建议。组合运行 `account` 和 `admin` 时复用玩家和建议，在两组之间清空本地临时库的限流计数，避免结果受分钟边界影响。
- **常驻服和好友直连**都能按 `solo bomb tower spy freight duel gift dispatch city` 选玩法。常驻服用 `npm run smoke -- gift`，好友直连用 `npm run smoke:rtc -- gift`。每组输出耗时，服务启动时间另计。
- `npm run smoke -- --ui` 跑全部页面，`npm run smoke -- --games` 跑全部常驻服模式。无参数的两个 smoke 命令保留完整覆盖。只跑指定组时在交付说明中标明范围。

用 `node --import tsx shared/test/udon-balance.ts duel 240 6000 1` 复测乌冬。参数依次为模式、轮数、起始局号、难度。单挑每轮打遍其他 24 种能力，按每秒 60 步模拟，双方交替出生在左右两侧，初距轮换 130、290、450。移除地形、草丛与初始补给，使用原乱斗结算，最多运行 210 秒。超时单列。输出按对手分组，胜率按总胜场除以总场数计算。模式改成 `solo`、`bomb`、`tower`、`spy` 或 `freight` 时第二个参数表示实战局数，恢复地图和全员 AI。多人结果按乌冬所在阵营统计，不能直接套用单挑目标。

卧底与亡命快递模拟使用联机规则、每秒 60 步、全 AI 和轮换地图。用相同人数、难度和局号对比修改前后，每局只给获胜阵营记一次。模拟结果不能代替真人对局统计。

`frontend/index.html` 是开发入口。Vite 将脚本、样式、字体和字体许可嵌入 `frontend/dist/site/index.html`。构建时从 `frontend/public/config.json` 读取默认 Worker 地址和账号迁移来源，一起写入 HTML。Pages 刷新时不再单独请求配置。Vite 每次构建会清空站点目录。只提交源文件，生成的游戏 HTML 和资源副本由 Git 忽略。

修改协议时同步更新客户端和服务端。为新增动作补充输入编码测试，为新增字段验证开局、指令批次、检查点和重连后的结果，卧底还需要对照不同席位。

## 夏萝可平衡复测

在乌冬的测试命令末尾追加 `charlotte` 可改测夏萝可。以下均为普通难度 AI 对局，不能代表真人胜率。

| 命令 | 结果 |
| --- | --- |
| `node --import tsx shared/test/udon-balance.ts duel 60 2000 1 charlotte` | 对 24 种能力各打 60 局，1,440 局中 745 胜、1 局未决，胜率 51.7% |
| `npm run balance -- solo 240 1` | 混合选人 240 局中出场 161 次，胜率 11.8% |
| `node --import tsx shared/test/udon-balance.ts solo 180 3000 1 charlotte` | 固定首席 180 局，15 胜，胜率 8.3% |

两组乱斗的席位、种子与步长不同。单挑中对百步穿杨取得 59 胜，对神行鬼步和千丝万缕分别为 8 胜和 9 胜，真人复测优先关注这些对局。

## 检查绘图变化

`frontend/test/brush.test.ts` 检查画布策略隔离与图元简化。`frontend/test/theme.ts` 由 `npm run smoke` 调用，读取 Chrome 合成后的截图，检查菜单、战场、观察窗口和黑屏。截图像素检查只在测试中运行。常驻服用例还验证黑屏时仍能收到快照。

手动复核时，在同一局内依次切换普通、黑白线稿、按住观察键和松开观察键。检查镜头、指向、技能预览、队友共享视野、分身与模式目标是否一致。测试弹窗滚动、窗口失焦和缩放后观察圆的位置。比较性能时固定分辨率和场景，避开首次地面缓存构建，分别记录常规帧与观察帧。浏览器主线程提交绘制命令的时间不能代表 GPU 耗时。

### 好友直连节点验证

`npm run smoke:rtc` 默认不使用外部节点。若同时提供 `TEST_TURN_URL`、`TEST_TURN_USER` 和 `TEST_TURN_PASSWORD` 环境变量，测试双方会仅用中继，覆盖八种模式，并检查邀请和回执中的候选类型及凭据隔离。使用临时测试凭据，避免写入仓库或命令历史。分别用服务商支持的 UDP、TCP、TLS 地址运行。公网 STUN 连通性在目标网络用「检测节点」手动验证。

## 网络诊断

普通对局默认隐藏技术诊断。排查联机问题时在游戏网址中加入 `?debug=1`，例如 `http://localhost:5173/?debug=1`。开始常驻服对战后点 Debug 查看抖动、最近 30 次探测的超时数和战斗收发量。3 秒未返回算一次超时，超时比例不等于丢包率。去掉参数重新加载即可关闭诊断。

## 源码与测试

全仓使用 TypeScript 严格模式和 ESM，统一由根目录的 `tsconfig.json` 检查。构建脚本见 `backend/scripts/build.ts` 和 `frontend/vite.config.ts`。前端测试位于 `frontend/test/`，在线服务测试位于 `worker/test/` 和 `backend/test/`，战斗回归和平衡模拟位于 `shared/test/`。具体目录、依赖边界和界面文案规范见 [AGENTS.md](../AGENTS.md)。

[架构与协议](architecture.md) · [部署与数据](deployment.md) · [返回文档库](README.md)

[乌冬的单挑与五模式模拟记录](udon.md)

## 开场、道具与战绩

`node --import tsx frontend/test/lineup.ts` 验证八种模式和不同屏幕尺寸下的开场、头像与比分对应关系。装备图标映射由 `frontend/test/equipment.test.ts` 检查。完整冒烟测试覆盖线稿登录、战绩总览、设置账号与购买交互。运行时间受限时，可依次执行 `npm run smoke -- --ui` 和 `npm run smoke -- --games`，分别覆盖页面流程与七种在线对战。

## 生涯与再战回归

构建后运行 `node --import tsx frontend/test/career.ts`。使用本地浏览器时可设置 `CHROME_PATH`。两个独立浏览器会话连接隔离的本地 Worker 与游戏服，检查所有角色皮肤预览、关注、真人单挑、双向累计比分、再战、重新选角、榜单和宿敌应战。可选的 `CAREER_PREVIEW` 指定测试截图的 PNG 路径。

## 指令同步回归

- [联机模块职责](architecture.md#联机模块职责)按修改目标列出入口。优先复用已有操作，避免同时维护多套字段和位掩码。
- `npm test` 中的 `shared/test/batch.test.ts` 包含固定的规则 4 字节样本。它能发现编码器和解码器同时改错、单纯往返测试却仍通过的情况。
- `npm run bench` 额外运行 `backend/test/traffic-bench.ts --check`。按模式、真人数和负载对照 [72 组基线](measurements/after.csv) 的上下行 Kbps 和包率，场景缺失或速率增加会报错。直接运行 `node --import tsx backend/test/traffic-bench.ts` 查看完整 CSV。帧耗时受机器状态影响，检查点大小受玩法状态影响，分别查看，未作为固定阈值。
- 如果修改影响结束时间或玩法状态，先比较相同步数的输入和广播，再核对结算及恢复差异。需要更新基线时随变更记录原因和前后数据。纯架构整理时可在修改前后分别录制相同模式的脚本录像，用 `cmp` 检查两个文件是否逐字节一致。

- `node --import tsx frontend/test/determinism.ts 100000` 使用 Playwright 的 Chromium、Firefox、WebKit 对照 Node。单挑和推塔各累计 10 万步，每 180 步采样一次，结算或每 2400 步重开并轮换首选角色。其余玩法各 3600 步。分歧时重跑至首个异常采样，逐步定位字段。需预装对应浏览器和系统运行库。
- `node --import tsx shared/test/replay.ts record /tmp/arena-demo.log tower` 录制固定输入。文件必须尚不存在。以 `node --import tsx shared/test/replay.ts play /tmp/arena-demo.log 720` 回放至指定步所在批次末，省略步号播放至结束。仅供当前版本脚本调试，不采集线上玩家操作。
- `node --import tsx backend/test/command-bench.ts` 对照 [旧版样本与测量说明](measurements/README.md)。`shared/test/link.test.ts` 模拟可靠有序通道的延迟、拥塞与重传等待，不能替代公网与触控真机测试。

## 客户端 Debug 日志

在「设置 → 高级设置」启用 Debug，或临时用 `?debug=1` 打开页面。开关保存在本机，日志只在当前页面的内存中，关闭开关后仍可导出。刷新前点「导出 Debug 日志」下载 JSON。日志最多保存 1200 条，满后分批删除最早的记录。时间戳是 Unix 毫秒。

- 每秒汇总实际绘制的主画布帧数、宽高、画面模式、绘制耗时均值和峰值、最大间隔、最近的延迟。绘制耗时是浏览器提交主画布命令的用时，不代表显卡完成时间。长帧间隔、切后台、上下文丢失与恢复另记事件。
- `traffic` 按在线状态、目录、战斗与大厅 WebSocket、家庭服 RTC、玩家 RTC 分开计数。收发数为消息数，字节只统计应用消息体，文本按 UTF-8 计算。双链路实际重发的两份消息分别计数。本地模拟、HTTP、TLS、隧道和底层重传不计。日志不含消息正文、服务器 URL、账号、凭据、玩家身份或截图，不自动上传。
- 启用后，每 200 ms 最多抽样一次主战场或恢复画布，缩小至 20 × 12，仅在超过 98% 的点接近全白或全黑时标记 `blankWhite` 或 `blankBlack`。同一次异常只写一条，恢复时记录持续时间。读取失败会退避。跳过后台和主动黑屏。系统桌面、浏览器合成层、DOM 遮挡及两个样本之间的短闪可能无法检测，需结合长帧、画布恢复和设备信息判断。
- `npm run smoke -- terrain` 覆盖开关、白屏注入、恢复、导出和隐私检查。联机、直连与角色赛季流程分别用 `npm run smoke`、`npm run smoke:rtc` 和 `node --import tsx frontend/test/career.ts` 验证。

## 死亡退件独立试玩

在仓库根目录运行 `npm run dispatch -w frontend` 生成 `frontend/dist/dispatch.html`。该入口为本地 3v3 或 5v5 练习，与正式站点分开存放。构建时按正式角色清单嵌入原皮 GLB、立绘和动作图集。首次可见时，主线程向正式渲染 Worker 发送压缩模型的 Blob，避免文件页面的跨来源读取限制。建议使用支持 WebGL 2、OffscreenCanvas 和 DecompressionStream 的桌面 Chrome。

运行 `npm run test:unit -- dispatch ballistics bot-combat actors-stage projection depth brush`。生成单文件后，运行 `node --import tsx frontend/test/dispatch-preview.ts`，断网检查 3D 帧、准备地图、商店、假件、线稿、观察和黑屏恢复。

用 `npm run dispatch -w frontend -- --web` 生成 `frontend/dist/dispatch/death-return.html` 和独立的原皮资源目录。试玩页单独保存设置，不连接账号或联机服务。两站正式发布仅使用 `frontend/dist/site/`，不会带上试玩入口。
