# 迁城之战 2.0 离线试玩

分支 `preview/moving-city`。该入口独立运行，不替换线上推塔。使用 Node.js 22.18 及以上版本，在仓库根目录安装依赖后执行以下命令。

```sh
node --import tsx frontend/scripts/city.ts
node --import tsx --test shared/test/city.test.ts
node --import tsx frontend/test/city-preview.ts
```

直接用 Chrome 打开生成的 `frontend/dist/city.html`。模型、方向图和渲染线程都在单文件内。可用 `CITY_SCREENS=1` 运行浏览器测试，把截图写到系统临时目录。构建输出不入库。

入口在 `frontend/src/city`，画面在 `frontend/src/render/city`。双港地形、AI 绕行和固定步对局分别在 `shared/city/map.ts`、`route.ts`、`match.ts`。先选自由练习，按 F 搬塔，D 向右走，切换桥形。空格连射，击停敌塔后靠近长按 F 三秒夺塔。

## 交接清单

- 已实现双塔同时开局、三种桥形、双侧内港栈道、掩体、夺回与俘获、积分结算、3v3 和 5v5 单机 AI 及战术指令。
- 显示待对齐正式版的镜头、角色尺寸、地形材质、塔、名牌、血条、阵容条、计分与小地图。手动对照可打开现有单人推塔，截图比较同一窗口大小。
- 试玩使用固定原皮阵容及通用攻击、冲刺，没有接入完整角色技能、联机、账号和战绩。平衡参数待真人试玩。
- 正式接入时将迁城之战排在模式列表第一位。当前只交付分支，不合并 main，不发布双站。
