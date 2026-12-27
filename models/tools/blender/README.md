# Blender 编辑与导出

制作源是 [characters](../../characters/) 每个角色目录中的五个独立 `.blend`。每套已有相机、灯光、内嵌贴图、UV 和七个可编辑的动作。Blender 5.0.1 逐份保存后重新打开，逐段切换动作并检查了起点、四分之一处和中点的姿势。默认播放待机，第 0 至 47 帧，24 帧每秒。

| 动作 | 工程内名称 | 首帧至循环接缝帧 |
| --- | --- | --- |
| 待机 | idle | 0–48 |
| 移动 | run | 0–16 |
| 普攻 | attack | 0–18 |
| 技能一、二、三 | skill1、skill2、skill3 | 0–18 |
| 闪避 | evade | 0–12 |

夏萝可的七个动作按对象分槽控制部件。查看某个动作时，下面的命令可以把涉及的部件一并切换并调整播放范围，在独立目录输出一份预览副本。使用尚未写入对应文件的目录。修改副本不会改变原工程。

```sh
node --import tsx models/tools/blender/bridge.ts edit models models/dist/skill-preview skill1 a5-4
```

## 日常精修

1. 编辑并保存角色目录中的原工程，保留对应角色、档位、动作名和贴图。遮挡处和单网格的侧面需要从多个角度确认。用 `npm run models:check -- a5-4` 检查单套。
2. 运行 `npm run models:export -- a5-4`。脚本在临时目录从该工程导出 GLB，并在检查动作、贴图与源文件校验值后更新该套 GLB 及 [manifest.json](../../manifest.json)。不传编号则自动查找已修改工程。不会将 GLB 回写到 Blender。
3. 运行 `npm run models:preview`，打开本机页面。切换造型或刷新可重读模型。运行 `npm run build -w frontend` 更新本地游戏发布页。普通游戏构建使用已经导出的 GLB，无需安装 Blender。

转换和重开检查需要本机安装 blender-cli 技能、Python、Blender 与 Blender 所用 Python 版本匹配的 NumPy。默认技能目录是 `~/.codex/skills/blender-cli`，可用 `BLENDER_CLI_SKILL` 指定。可用 `NUMPY_LIB` 指定包含 numpy 包的目录。本机的兼容模块存于用户缓存的 `lingxi-arena/blender-python`。若需指定宿主 Python，请设置 `PYTHON`。

## 初版建模和动作归档

[初版建模源](../../sculpt/README.md)和各角色的 `motions.ts` 用于复现首次迁移。日常迭代以 Blender 工程内的实际编辑为准。需要重建底稿时，在仓库根目录使用独立输出目录，按顺序执行以下命令。导出器对夏萝可使用初版工程的分件名，请勿用重建流程覆盖手工精修。

```sh
node --import tsx models/tools/blender/bridge.ts export 静态工程目录 静态GLB目录 a0-0 a5-4
node --import tsx models/tools/animate.ts 静态GLB目录 动作GLB目录 a0-0 a5-4
node --import tsx models/tools/blender/bridge.ts import 动作GLB目录 新工程目录 a0-0 a5-4
```

首条命令的静态工程目录含原有的 `characters/` 结构。动作生成使用 Chrome，支持 `CHROME_PATH`。新工程的静态贴图不会自动继承旧预览工程中按视角变化的着色和程序眨眼。

## 转换依据

[导入与重开计划](import.json)与[导出计划](export.json)对应同目录的 Blender 脚本。离线 API 文档版本为 5.2，本机实际运行版本为 5.0.1。计划记录 gltf-file-exchange、blend-file-open-save、external-assets-paths-pack、actions-nla-composition、bone-pose-control 等操作及依据，包括 `bpy.ops.import_scene.html#bpy.ops.import_scene.gltf`、`bpy.ops.export_scene.html#bpy.ops.export_scene.gltf` 和 `bpy.ops.wm.html#bpy.ops.wm.open_mainfile`。改动 Blender 适配脚本后须重新核对并绑定对应计划。
