# 用《超能力大作战》学 GitHub

本项目开发必须使用 Git，按阶段提交，验证后推送到原仓库。具体要求见 [开发规范](../AGENTS.md)。你将学会保存源码、查看修改记录、发布试玩链接，以及在改坏游戏时回到之前的版本。

- **Git** 在本地记录文件的变化。
- **GitHub** 让你把项目保存在网上。一个项目通常放在一个仓库（Repository）里。
- **提交（Commit）** 相当于给一组修改存档，并写一句说明。
- **分支（Branch）** 让你单独试验改动。一般把稳定版本放在主分支 `main`。
- **GitHub Pages** 可以把仓库里的 HTML、CSS 和 JavaScript 发布成可访问的网页。

## 本项目的发布目录

前端源码在 `frontend/`，共享规则在 `shared/`，控制服务在 `worker/`，游戏服在 `backend/`。GitHub Pages 只发布构建生成的 `frontend/dist/site/`。这个目录由 Git 忽略，游戏素材由构建流程从 `models/` 按清单复制。后端运行和跨域配置见[部署说明](deployment.md)。

## 一、在本机保存修改

在仓库根目录执行以下命令，确认当前分支和修改范围。

```sh
git status
git log --oneline -5
npm ci
```

例如修改 `shared/powers.ts` 中某个技能的说明后，重新构建并测试，只暂存修改过的源码。

```sh
npm run build
npm test
git diff --stat
git add shared/powers.ts
git diff --cached --stat
git diff --cached --check
git commit -m "更新技能说明"
```

检查提交内容，确认没有 `.env`、数据库文件或个人访问凭据。在本项目的 `main` 分支上执行以下命令，推送后核对两次输出的提交哈希相同。

```sh
git push origin main
git rev-parse HEAD
git ls-remote origin refs/heads/main
git status -sb
```

## 二、发布静态前端

首次配置时在仓库 Settings → Pages 中将 Source 设为 GitHub Actions。每次推送到 `main` 都会触发 [Production Deploy](../.github/workflows/pages.yml)。在 Actions 中核对提交号和部署结果，必要时可选 `main` 手动运行。只有主仓库 main 可发布，按变更范围自动部署 Worker 和双站。

工作流发布目录里的全部文件，站点地址保持不变。自行托管时请完整复制 `frontend/dist/site/` 的内容，保留 `looks/`、`models/` 和规则页。主仓库还会用同一份构建发布 Cloudflare Pages，凭据与补发步骤见[双站部署](deployment.md#发布-pages-入口)。

上线前用两个独立浏览器窗口验证创建房间、加入、开战和刷新返房。若只能离线练习，先检查后端是否在运行，浏览器实际加载的配置是否正确，再检查后端允许的来源及 WebSocket 反代。

[返回文档库](README.md)
