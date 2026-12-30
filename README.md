# 灵犀宇宙 · 超能力大作战

> [Cloudflare Pages](https://lingxi-arena.pages.dev/) 和 [GitHub Pages](https://tpbl543.github.io/lingxi-arena/) 共用同一个账号和大厅服务。网页通过 [Pages 服务绑定](docs/deployment.md#发布-pages-入口)访问 Cloudflare Worker，开战后连接家庭游戏服。[本地联调](docs/cloud-local.md)使用独立的 Wrangler 环境。

支持个人乱斗、爆破、推塔、卧底、亡命快递、单挑与金币争夺战。游客可离线练习或手动直连。账号、公开房间、辅助直连和快速匹配由 Worker 提供。

游戏后端不可用时，仍可单机练习或通过「服务器房间 → 创建房间 → 选择玩法 → WebRTC 直连」和朋友开房。房主逐一发送邀请，好友返回回执。详见[好友直连](docs/play.md#好友直连)。

通过「设置 → 高级设置」测试或切换 Worker 地址。账号和正式战绩按服务隔离。单机和直连不计正式成绩。联机开战后浏览器持一次性票据连接家庭游戏服。

主页面提供[新手教程](docs/play.md#新手教程与设置)、竞技、休闲、练习和服务器房间。联调时可到[本地管理台](http://127.0.0.1:8787/admin/)查看对局、管理账号和调整 CORS，见[管理台说明](docs/deployment.md#服务器管理台)。

## 本地开发

安装 Node.js 22.18 或更高版本。按[手动联调](docs/cloud-local.md#手动联调)配置 Worker 和游戏服的本地密钥，在仓库根目录运行以下命令。

```sh
npm ci
npm run dev
```

打开 <http://localhost:5173>。开发代理将账号请求和大厅连接转发至 8787。Wrangler 启动前自动应用本地 D1 迁移。游戏服在 8080 监听战斗连接。

## 构建与运行

```sh
npm run build
npm test
npm start
```

`npm start` 只启动家庭游戏服。构建后双击 `frontend/dist/site/index.html` 可离线练习或使用直连邀请文本。推送到 `main` 时，[Pages Deploy](.github/workflows/pages.yml) 自动构建静态站，无需提交构建产物。双站发布与凭据配置见[部署说明](docs/deployment.md#发布-pages-入口)。

| 目录 | 职责 |
| --- | --- |
| [frontend/](frontend/) | Vue 3 主页面、Canvas 渲染、浏览器输入、网络客户端 |
| [worker/](worker/) | 账号、管理台、D1 数据、匹配、选角和辅助信令 |
| [backend/](backend/) | 对局验票、战斗同步、反作弊和结算重试 |
| [shared/](shared/) | TypeScript 战斗引擎、地图、能力、数据包编解码 |
| [models/](models/README.md) | 按角色整理的 Blender 工程、动作、皮肤立绘、游戏用 GLB 和本机预览工具 |

[开发规范](AGENTS.md) · [玩法指南](docs/play.md) · [架构与同步协议](docs/architecture.md) · [开发与测试](docs/development.md) · [部署与数据](docs/deployment.md) · [文档库](docs/README.md)
