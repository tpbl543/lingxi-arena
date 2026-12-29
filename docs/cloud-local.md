# Cloudflare 控制服务 · 本地验证

仓库只提供本地 Wrangler 配置。DB 使用占位 ID，workers.dev 和预览地址关闭。本地命令不连接远端 D1，Vite 开发服务器使用同源代理。浏览器回归通过 HTTP 回环地址加载静态构建，只接受指向本地回环的测试配置。正式网页的默认 Worker 在构建时写入 HTML，直接打开本地文件仍离线运行。

## 一键回归

安装 Node.js 22.18+、Chrome 和工作区依赖。在仓库根目录运行。

```sh
npm ci
npm run build
npm run test:cloud
npm run preview -w worker
```

浏览器路径可以用 CHROME_PATH 指定。最后一条运行 Wrangler dry-run，只生成本地包。测试会建立隔离的临时目录、随机密钥和回环端口，不需要 Cloudflare 登录。依次验证以下行为。

- 从合成的旧 SQLite 备份向临时 D1 导入，核对行数与外键，包括大图片、对局归档及触发器。
- 启动 Wrangler 本地 Worker、D1 和 SQLite Durable Object。测试注册、短期会话、找回、战绩、外观、角色资料、教程、建议与权限。
- 家庭服未启动时，用 WebSocket 验证目录差量、匹配、断线恢复与辅助信令，再用两个 Chrome 页面关闭 STUN 后验证真实 DataChannel 和聊天。
- 验证管理权限、统计、封禁、钱包、经验与分模式调分、重复提交和结算。随后启动 Node 家庭游戏服，验证八种模式同时开局、收到战斗帧、中断归档。再用浏览器公开建房、加入、锁定、转场，验证票据一次性和刷新重连。

完整页面流程和手动直连分别通过 `npm run smoke` 和 `npm run smoke:rtc` 回归。网络预算仍由 `npm run bench` 检查。Wrangler 本地运行不能验证公网延迟、免费计划 CPU 限额、真实 NAT 穿透率或 D1 远端可用性。

## 手动联调

复制 [worker/.dev.vars.example](../worker/.dev.vars.example) 为 `worker/.dev.vars`。用 `node -p "require('node:crypto').randomBytes(32).toString('hex')"` 分别生成两次，填入不同的 ADMIN_TOKEN 和 GAME_SECRET。仅管理员持有前者，游戏进程只需后者。后台管理密钥与游戏内管理员身份独立。需要在游戏内编辑角色时，先创建账号，核对 ID 和昵称后再同时填写 ADMIN_ID 与 ADMIN_NAME。

复制 [backend/.env.example](../backend/.env.example) 为 `backend/.env`。GAME_SECRET 使用与 Worker 一致的游戏密钥。若 8080 已占用，在两个配置文件里同时调整游戏端口。不要让 GAME_OUTBOX 指向账号数据库。

```dotenv
CONTROL_URL=http://127.0.0.1:8787
GAME_SECRET=
GAME_OUTBOX=data/game-outbox.sqlite
HOST=127.0.0.1
PORT=8080
```

配置好后可直接运行 `npm run dev`，等待本机迁移完成和游戏服心跳成功。也可在构建后分三个终端启动。

| 命令 | 用途 |
|---|---|
| `npm run cloud` | 应用本机 D1 迁移，再启动 Wrangler。管理台在 http://127.0.0.1:8787/admin/ |
| `npm start` | 运行 backend/dist/game.mjs，只有 /rooms 和 /healthz。测试 RTC 可不启动 |
| `npm run dev -w frontend` | 让 Vite 的账号和房间代理指向 Wrangler。打开 http://127.0.0.1:5173 |

本地测试建议使用单独的浏览器配置，避免已有的高级设置覆盖本地代理。Worker 读取来源策略。游戏服首次成功心跳后才接受来源，后续更改在下一次心跳生效。管理台网络数据只统计家庭服游戏 WebSocket 的应用负载，按心跳上传，最近十秒是采样窗口，断网期间可能少计。不会统计 Worker、点对点流量及传输层或隧道开销。

## 数据迁移演练与切换条件

1. 先停写并做一致性备份，保留原件。只接受已登记 0000 至 0016 全部脚本的离线副本。两个 0016 按完整文件名独立应用。不要向演练命令传线上活动库。
2. 使用绝对路径运行 `npm run rehearse -w worker -- /absolute/path/arena-backup.sqlite`。脚本只读打开副本，检查迁移登记和外键，用 Wrangler 在临时目录创建本地 D1，导入业务表，核对表行数与外键后删除临时数据。会话、限流计数和临时重置码不会带过去。密码验证信息及长期找回码哈希需要随账号迁移，备份必须妥善保管。
3. 当前演练不会保留导入的 D1，也不会导出生产发布包。上线前仍需用实际脱敏副本评估大小、耗时、数据一致性和备份恢复。验证各模式结算、排位、钱包、登录 CPU 及玩家网络。正式切换必须停写、单次迁移、核对，再切换入口。不能让旧库和新库同时收取真实结算。切回前须核对新增数据及本机待交结算。
4. 未来切换时 Pages 配置的 backend 指向 Worker 的 HTTPS 来源，另设 credentialOrigin 为旧的账号来源（仅在导入旧账号时需要，例如 https://13xd40rk12307.vicp.fun）。该值仅参与密码派生，用户手动选用其他后端时不会沿用。换域后需要重新登录。游戏地址由 Worker 的 GAME_URL 给出，公网需 WSS 且路径为 /rooms。游戏进程主动访问 CONTROL_URL，禁止把密钥写到 Pages 或 URL。
5. 上线前另行设置真实 D1 绑定、生产域名、密钥及来源策略。新部署需要准备控制服务和游戏服，不能将旧的账号库用作结算队列。详见[部署与数据](deployment.md)和[免费额度测量](measurements/cloud.md)。
