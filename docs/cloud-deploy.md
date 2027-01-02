# 部署到 Cloudflare

适用于**新建空库**和**升级已部署的 D1**。使用一个 Worker 承载账号、管理台、匹配及辅助直连信令，绑定一个 D1 数据库和两个 SQLite Durable Object。战斗仍在家庭游戏服运行，GitHub Pages 只托管网页。完整数据流见[项目架构](architecture.md#在线服务分工)。

> 只想在本机验证时，做完第一步即可。第二步起会访问 Cloudflare 账号，创建数据库、执行远端迁移、发布 Worker 和切换 Pages 都是独立的上线操作。迁移旧一体服账号请先做[离线演练](cloud-local.md#数据迁移演练与切换条件)，演练不会把旧数据传到生产环境。

## 1. 本地验收

在仓库根目录使用 Bash、Node.js 22.18+、npm 和 Chrome。下文用仓库锁定的 Wrangler 4。首次部署建议用单独的发布工作区，避免把联调地址和密钥带到线上。

```sh
npm ci
npm run build
npm test
npm run test:cloud
npm run preview -w worker
```

构建会生成管理台脚本 `worker/dist/panel.txt`、游戏服和网页。最后一条仅打包检查。仓库的 [wrangler.jsonc](../worker/wrangler.jsonc) 中 `local-only` 是占位符，保留原文件供开发和测试使用。

## 2. 准备地址和 D1

| 使用位置 | 示例 | 填写要求 |
| --- | --- | --- |
| Worker 的 `FRONTEND_ORIGINS` | `https://tpbl543.github.io` | 填网页实际来源。去掉项目路径和末尾斜杠，多个来源用英文逗号分隔 |
| Worker 的 `GAME_URL` | `wss://13xd40rk12307.vicp.fun/rooms` | 换成当前花生壳公网域名，保留路径。浏览器开战时直接连接这里 |
| 家庭服的 `CONTROL_URL` 与 Pages 的 `backend` | `https://lingxi-control.example.workers.dev` | 两处都用发布后实际可访问的 Worker HTTPS 来源，不加路径 |

先在 Cloudflare 控制台确认账号及其 Workers 子域名。使用自己的域名时可按下一步配置。**从这里到第四步结束都在 `worker/` 下运行。**

```sh
cd worker
npx wrangler login
npx wrangler whoami
```

核对账号。如果有多个账号，先将 `CLOUDFLARE_ACCOUNT_ID` 环境变量设为目标账号 ID。首次部署执行一次以下命令，保存返回的数据库 UUID。已有 D1 时用 `npx wrangler d1 list` 核对并沿用原库。

```sh
npx wrangler d1 create lingxi-prod --no-update-config
```

## 3. 配置生产副本并迁移

在 `worker/` 中将 `wrangler.jsonc` 复制为 `wrangler.production.jsonc`。已有副本时保留部署信息，对照本次代码同步绑定和迁移。副本仅供发布机使用，可把 `/worker/wrangler.production.jsonc` 加入本地 `.git/info/exclude`。

在副本中将下列字段合入顶层，替换同名字段。把 `database_id` 换为上一步的 UUID。保留原文件的 `main`、`compatibility_date`、`rules`、`durable_objects`、`migrations` 等其余字段。

```json
{
  "name": "lingxi-control",
  "workers_dev": true,
  "preview_urls": false,
  "keep_vars": true,
  "d1_databases": [{
    "binding": "DB",
    "database_name": "lingxi-prod",
    "database_id": "填入实际数据库 UUID",
    "migrations_dir": "migrations"
  }],
  "vars": {
    "FRONTEND_ORIGINS": "https://tpbl543.github.io",
    "GAME_URL": "wss://13xd40rk12307.vicp.fun/rooms"
  }
}
```

- 使用 [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) 时，先从玩家常用网络测试能否访问。若改用 [Cloudflare 托管的自定义域名](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)，可将 `workers_dev` 设为 `false` 并加入 `"routes": [{"pattern": "control.example.com", "custom_domain": true}]`，换成自己区域中可用的主机名。
- `LOBBY → Lobby` 和 `AUTH → Auth` 由 Worker 部署时自动创建。保留 [SQLite 类迁移](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/) 的原始标签、顺序和 `new_sqlite_classes`。升级现有服务时保持 Worker 名称和类名不变。
- 游戏内管理员可在本人注册后核对账号编号与昵称，再往 `vars` 同时添加字符串 `ADMIN_ID` 和 `ADMIN_NAME`，重新部署。管理台登录使用下一步的独立密钥。

先确认打包输出中有 DB、LOBBY 和 AUTH，再查看远端待执行的 [D1 迁移](https://developers.cloudflare.com/d1/cli-commands/)。

```sh
cfg=wrangler.production.jsonc
npx wrangler deploy --config "$cfg" --dry-run
npx wrangler d1 migrations list DB --config "$cfg" --remote
```

**已有数据时先停写、备份并验证可恢复性。** 等现有对局结束、确认家庭服待交结算已清空，保留原有队列文件。将备份留在仓库外的受限目录。空库首次安装可跳过备份。

```sh
umask 077
mkdir -p "$HOME/lingxi-backups"
npx wrangler d1 export DB --config "$cfg" --remote --output "$HOME/lingxi-backups/lingxi-$(date +%Y%m%d-%H%M%S).sql"
```

核对目标库和待执行文件后再应用。按完整文件名登记，`0013` 和 `0016` 分别有两份脚本，均需保留。`0020_suggestions.sql` 保留已有建议，并允许管理员新增没有玩家编号的记录。

从 0020 升级时，依次应用 [0021 控制布局](../worker/migrations/0021_controls.sql)、[0022 凭据日志](../worker/migrations/0022_ip_audit.sql) 和 [0023 会话状态](../worker/migrations/0023_game_activity.sql)。前两项增加按需写入的表，最后一项给现有会话增加三个字段。无需重建账号，不回填历史 IP。核对备份权限和日志保留设置。暂停开新局，等旧局结束，再一起更新 Worker、游戏服和 Pages 前端，避免占用提示和接管协议版本不一致。

从 0023 升级时，先应用 [0024 公告与更新日志](../worker/migrations/0024_publications.sql)，再依次发布 Worker 和网页。此次内容管理不需要更新家庭游戏服。迁移会将原公告（含两次定时切换）及 7 期更新日志写入 D1，建立每篇的初始版本。不要重复导入。首次迁移完成后，打开管理台「内容管理」核对公告、更新日志和 V1，再在网页上检查公开内容。日后修改直接在管理台保存，无需重新构建网页。

从 0024 升级时，先应用 [0025 重要公告已读记录](../worker/migrations/0025_publication_reads.sql)。新增的 `publication_reads` 空表按账号和公告保存最新已读版本，原有公告、历史版本和账号无需回填。

0025 对应版本还调整了观战快进，联机规则升级到 **8**。等旧局结束后，在同一维护窗口更新 Worker、家庭游戏服和 Pages，提示仍使用旧版的玩家刷新页面。网页更新后再启用 T0 或 T1。新游戏服产生的网络记录可关联到具体对局，历史匿名计量数据无法补齐此关联。

从 0025 升级时，先应用 [0026 角色收藏](../worker/migrations/0026_collection.sql)、[0027 奖励发放流水](../worker/migrations/0027_reward_mail.sql) 和下述 0028。角色收藏启用第 **9** 版联机规则。按[联合升级步骤](deployment.md#从-0024-升级角色收藏)确认停局、备份和静态资源，在同一维护窗口更新 Worker、家庭游戏服和 Pages。

从 0027 升级时，先应用 [0028 私人通知与建议回复](../worker/migrations/0028_personal_notifications.sql)，再更新 Worker 和 Pages。新增的 `personal_notifications` 表按收件账号保存通知与已读状态。建议回复直接关联原建议，旧建议无需回填，管理台代录且无关联玩家的建议仍保留原状。此项更新无需调整家庭游戏服。数据库备份含私人消息，按账号数据保护。

从 0034 升级时，备份并验证 D1，在副本演练 [0035 管理台调整经验等级分](deployment.md#0035-管理台调整经验等级分)。先应用迁移，再发布 Worker，刷新管理台。

从 0035 升级时，按 [0036 奖励流水和个人通知](deployment.md#0036-奖励流水和个人通知) 先在备份副本核对余额、已读状态和一对一的通知关联，再安排数据库、Worker 与前端的联合切换。

从 0039 升级时，先备份 D1，在副本应用 [0040 通知排序和投票](../worker/migrations/0040_notice_polls.sql)，核对原通知、版本和已读记录不变，新表 `notice_positions` 与 `notice_votes` 均为空。生产迁移后发布 Worker 和双站。无需更新家庭服。旧通知未设置自动弹出时，按默认不弹出处理，T0 和 T1 保留分级提醒。

从 0038 升级时，先核对 [0039 钟城活动送达记录](deployment.md#0039-钟城活动送达记录)，部署后确认游戏服已更新。

从 0036 升级时，依次核对 [0037 死亡退件独立排位](deployment.md#0037-死亡退件独立排位) 和 [0038 建议状态更新时间](deployment.md#0038-建议状态更新时间)。备份并在本地副本演练后，按实际未应用的脚本升级。

从 0031 升级时，先备份并验证 D1，应用 [0032 玩家补充建议](../worker/migrations/0032_suggestion_followups.sql)，再发布 Worker 和 Pages。新表与索引不改动原建议及私人通知。回退应用时保留新表。

从 0030 升级时，先备份并验证 D1，应用 [0031 段位分调整](../worker/migrations/0031_rank_adjustments.sql)，再发布 Worker。只新增调整流水、索引和写入触发器，迁移本身不更改赛季积分或对局记录。无需更新家庭服或静态网页。回退 Worker 时保留已入账的调整和流水。

从 0029 升级时，在空闲维护窗口备份并校验 D1，应用 [0030 多服流量](../worker/migrations/0030_game_servers.sql) 后立即发布 Worker。迁移按服务器编号重建网络小时表和预算表，现有记录归入 1 号家庭服。核对迁移前后行数、收发量、收发包数和 1 号服预算。保留原来的 `GAME_SECRET`、`GAME_URL`、大厅 DO 与数据库绑定。主服无需改配置，其他实例见[添加游戏服务器](deployment.md#添加游戏服务器)。服务器登记和密钥摘要在 Lobby DO 中，D1 备份不包含该登记表。

从 0028 升级时，备份后先应用 [0029 金币争夺战明细](../worker/migrations/0029_gift_scores.sql)，再更新 Worker、家庭游戏服和 Pages。新 Worker 读取战绩时需要这次迁移新增的列。旧服的待交结算仍可入账，但缺少完整金币明细。用新服完成一场金币争夺战，在个人战绩和管理台历史对局核对拾取、送回、掉落、未送回与送达分。

```sh
npx wrangler d1 migrations apply DB --config "$cfg" --remote
npx wrangler d1 migrations list DB --config "$cfg" --remote
npx wrangler d1 execute DB --config "$cfg" --remote --command 'PRAGMA foreign_key_check'
```

确认无待执行迁移，外键检查无结果。仓库的 `npm run migrate -w worker` 只更新本地 D1。

## 4. 配置密钥并发布 Worker

首次部署在受信任的发布机生成两个独立的 32 字节随机值。以下命令在仓库外创建仅本人可读的 JSON，不在终端打印密钥，已有文件时会拒绝覆盖。用密码管理器妥善保管两项值。不要提交、截图或发到聊天中。

```sh
umask 077
mkdir -p "$HOME/.config/lingxi"
secrets="$HOME/.config/lingxi/worker.json"
node --input-type=module - "$secrets" <<'NODE'
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const key = () => randomBytes(32).toString('hex');
writeFileSync(process.argv[2], JSON.stringify({ ADMIN_TOKEN: key(), GAME_SECRET: key() }), {
  mode: 0o600, flag: 'wx'
});
NODE
```

`ADMIN_TOKEN` 只用于登录 Worker 管理台。`GAME_SECRET` 只在 Worker 与家庭服之间共享。二者相同会导致管理和内部接口拒绝请求。首次发布用 [Wrangler deploy](https://developers.cloudflare.com/workers/wrangler/commands/workers/) 一次上传代码与[密钥](https://developers.cloudflare.com/workers/configuration/secrets/)。

```sh
npx wrangler deploy --config "$cfg" --secrets-file "$secrets"
```

记录输出中的实际 HTTPS 来源和版本号。启用[家庭服自动更新](home-updates.md)后，日常升级使用 [Production Deploy](deployment.md#发布-pages-入口)。应急时在仓库根目录使用 `npm run deploy:control -w worker`，保留已有密钥和未在本机副本中列出的线上变量。换了终端需要先在 `worker/` 重新设置 `cfg=wrangler.production.jsonc`。

```sh
control=https://lingxi-control.example.workers.dev
curl -fsS "$control/healthz"
curl -i -X OPTIONS "$control/profile" -H 'Origin: https://tpbl543.github.io'
```

替换示例地址。预期首个请求返回 `{"ok":true}`，第二个返回 204 且 `Access-Control-Allow-Origin` 与网页来源一致。打开 `/admin/` 用 `ADMIN_TOKEN` 登录，验证可读取账号列表与建议。若曾在管理台保存 CORS 覆盖值，修改 `FRONTEND_ORIGINS` 后还需在管理台更新或重置。

### Turnstile 人机验证

1. 在 Cloudflare 建立 Managed 组件。将实际托管游戏页面的主机名加入 [Hostname Management](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/)，例如 `tpbl543.github.io` 和 `lingxi-arena.pages.dev`。自定义托管也需要加入并配置 Worker 的 CORS 来源。
2. 在生产配置的 `vars` 里增加 `TURNSTILE_SITE_KEY`。开发服省略该项时不加载验证。密钥放入部署机上仅本人可读的配置文件。将组件的 Secret Key 作为 `TURNSTILE_SECRET`，另用 `openssl rand -hex 32` 生成独立的 `TURNSTILE_TRUST_KEY`。使用上述 `--secrets-file` 随 Worker 版本注入，两项密钥均不得写入前端、日志或仓库。
3. 首次启用前先更新两个站点的页面，确认支持验证提示。站点键已设置而缺密钥时，受保护请求会拒绝服务。使用相同密钥进行常规升级，轮换信任密钥后玩家需要重新验证。
4. 在「访问设置」按需调整登录、注册、找回密码、提交建议。首次配置默认四项开启。验证服务异常时，管理员可以临时停用受影响的项目，恢复后再启用。管理台使用独立密钥，不依赖人机验证。登录页和建议表单使用 [Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)。验证失败保留用户输入，刷新页面前先保存草稿。上线后确认两个站点均能在表单内显示验证组件，检查完整的提交链路。验证服务响应 424 时，检查 Worker 请求参数和出站访问。当前兼容日期需使用 `redirect: "manual"` 并拒绝非 2xx 响应，禁止将密钥转发到重定向地址。

如果管理台显示「此服务器未配置 Turnstile」，先核对生产控制 Worker 的 `TURNSTILE_SITE_KEY`。即使两项私密密钥还在，缺少这个公开站点键也会让验证停用。将站点键补到生产副本的 `vars` 中。已有发布机和协作者的生产副本都应保留 [`keep_vars`](https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth) 或使用上面的升级命令，避免用不完整的配置覆盖线上变量。

升级后分别检查正式域名的来源。以下示例适用于启用了 Pages 同源代理的站点。接口返回启用的操作列表，至少有一项开启时还会返回公开站点键。列表为空时，在管理台区分「全部关闭」和「未配置」。

```sh
for origin in https://tpbl543.github.io https://lingxi-arena.pages.dev; do
  curl -fsS -H "Origin: $origin" 'https://lingxi-arena.pages.dev/profile?verification'
done
```

## 5. 启动家庭服与花生壳

在家庭服机器上使用同一提交和 Node.js 22.18+。若与发布机不同，在项目根目录执行 `npm ci` 和 `npm run build -w backend`。从 `worker/` 返回根目录可用 `cd ..`。

按 [backend/.env.example](../backend/.env.example) 创建权限为 600 的 `backend/.env`，使用实际地址与上一步的游戏密钥。检查系统服务环境是否仍设置了旧值。

```dotenv
HOST=127.0.0.1
PORT=8080
CONTROL_URL=https://lingxi-control.example.workers.dev
GAME_SECRET=填入与Worker一致的游戏密钥
GAME_OUTBOX=data/game-outbox.sqlite
```

托管实例按[首次安装](home-updates.md#服主首次安装)启动。手动实例在项目根目录执行 `npm start`。若已有同一实例的用户服务，执行 `systemctl --user restart lingxi-arena.service`，不要同时启动两份。花生壳客户端与游戏服同机时，把 HTTPS 映射指到 `http://127.0.0.1:8080`，保留路径、Origin 和 WebSocket Upgrade。

```sh
curl -i http://127.0.0.1:8080/healthz
curl -i https://13xd40rk12307.vicp.fun/healthz
```

家庭服启动后默认与玩家尝试 WebRTC，双方可能获知对方网络地址。上线前请核对[游戏服直连设置和验收](deployment.md#游戏服直连)。

首次成功心跳拿到非空来源后应返回 200。该检查无法验证 WebSocket 转发，也无法证明心跳一直正常。需要实际开一局确认。

## 6. 验收并切换 Pages

1. 先通过同版本测试页的「设置 → 高级设置」手动指定 Worker 来源，确保测试页来源已获允许。验证注册、重新登录、创建房间和加入。若导入了旧账号，验证旧密码必须用下述可信静态配置。
2. 在浏览器网络面板确认等待阶段连接 Worker 的 `/rooms`，常驻服开战后切到花生壳的 `/rooms`。验证重连、战斗、对局归档和正式战绩各写入一次。另试一局辅助直连，确认交换信令后由房主主持。
3. 确认可切换后，修改 [frontend/public/config.json](../frontend/public/config.json) 为 `{"backend":"https://lingxi-control.example.workers.dev"}`，换成真实来源。**仅导入旧账号时**增加 `credentialOrigin`，写原账号服务的 HTTPS 来源以保持原密码派生。切勿把密钥放入这个公开文件。构建时会把默认入口和账号迁移来源写入 HTML。仅更新线上 `config.json` 不会改变新版网页的默认值。
4. 在根目录执行 `npm run build`、`npm test`、`npm run smoke` 和 `npm run smoke:rtc`。核对 `frontend/dist/site/` 的入口、配置和角色资源。按[双站部署步骤](deployment.md#发布-pages-入口)配置凭据，将源码推送至 `main` 触发 [Production Deploy](../.github/workflows/pages.yml)，检查两站部署结果。上线后用新浏览器配置或恢复默认服务器复测，避免手动地址掩盖默认配置错误。

## 常见故障与回退

| 现象 | 优先检查 |
| --- | --- |
| Worker 健康检查通过，登录失败 | 确认 D1 迁移、Auth 绑定、实际网页 Origin 和浏览器保存的自定义服务器。健康检查只验证 Worker 入口 |
| 家庭服返回 503 或大厅报告游戏服离线 | 检查家庭服能否直连 Worker HTTPS、两端游戏密钥、管理台来源列表、三端代码版本。正常心跳约 30 秒一次，失联约 90 秒后停止新分配 |
| 能选人但无法开战 | 检查 GAME_URL 的 WSS 证书、路径、隧道转发和家庭服收到的 Origin。用玩家网络测试，不能只看本机 HTTP 状态 |

回退前停写、保留当前 D1 与待交结算，核对维护窗口内的新战绩及余额。回退 Worker 代码不会撤销数据库迁移。确认旧版本兼容当前 D1 与 Durable Object 后，再协调恢复 Worker、游戏服和网页。遇到不兼容时先在隔离环境验证恢复，避免丢失新增数据。日常权限、运维和用量见[部署与数据](deployment.md)和[免费额度测量](measurements/cloud.md)。
