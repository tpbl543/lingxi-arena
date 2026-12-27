# 初版静态模型源工程存档

下文记录初次生成静态网格的过程。现在的制作源位于[角色目录](../characters/)，包含动作和贴图。日常编辑请按[Blender 编辑与导出](../tools/blender/README.md)操作。下文中的目录和静态模型说明仅针对存档。

[源工程压缩包](arena-fixed-3d.zip)保存了预览工作树的源码和原素材，包括尚未提交的夏萝可模型与本轮下颌调整。基准是 `origin/codex/arena-fixed-3d` 的 `aa637215260286870f3801d54285d69edadc0a11`。压缩包排除了 Git 元数据、依赖、本机设置、运行数据和生成的发布页。原工作树保留在原处。

## 直接编辑

打开 [角色目录](../characters/) 内对应的工程即可。每个文件都包含网格、UV、内嵌贴图、灯光和正交相机。原始立绘和三视图在压缩包的 `frontend/public/looks/` 内。角色代码在 `frontend/src/render/actors/`，皮肤名与档位在 `shared/skins.ts`。

- 夏萝可取自各自的 `a5-0.jpg` 至 `a5-4.jpg` 与已有分件造型。默认下颌两侧加宽，保留下巴尖端。在「脸部 · 下颌加宽」上将「上版下颌」设为 1 可对比先前宽度。发后、脑后和服装遮挡区沿用了预览工程推定的形状。
- 其他 24 位沿用 `views.ts`、`mesh.ts` 的立体网格。形体截面由该套的正面轮廓和侧面宽度估算，使用原工程的正、背、侧素材。单网格侧转时脸部或四肢可能拉伸，遮挡细节没有独立建模。
- 游戏的动作、眨眼、描边与随角度变化的着色仍在源代码中。Blender 工程使用静态姿势和材质，未绑定骨骼，灯光与游戏画面会有差异。预览网页中的三角度图由中间模型渲染。单独标注 Blender 的 PNG 从保存后的工程渲染。

## 重新生成

使用新目录解压。以下步骤面向本地制作环境，直接打开已有模型无需安装 Node 依赖。在解压出的工程根目录下使用 Node.js 22.18 或以上版本，设置 CHROME_PATH 为本地 Chromium 可执行文件路径。

```sh
npm ci
node_modules/.bin/tsc -p tools/model-export/tsconfig.json
node --import tsx tools/model-export/export.mts
```

导出器生成 `tools/model-export/list.json` 和 `glb/`。只生成星辉夏萝可时，给上面的导出命令追加参数 `'^a5-4$'`，并把下方的筛选值改为 `'a5-4'`。请使用独立的空输出目录，转换程序会跳过已有文件并核对上次的统计信息。

```sh
export SOURCE="$PWD/tools/model-export"
export OUTPUT="$PWD/blender-output"
mkdir -p "$OUTPUT/previews"
cd "$HOME/.codex/skills/blender-cli"
python3 scripts/run_blender.py --plan "$SOURCE/plan.json" --timeout 1200 \
  --script "$SOURCE/convert.py" -- "$SOURCE" "$OUTPUT" 'a[0-9]+-[0-4]' create
```

渲染单张时，在转换成功后把命令末尾的筛选值与 create 改为 `'a5-4' render 50`。本次实际使用 Blender 5.0.1，导入所需的 NumPy 在本地通过 NUMPY_LIB 指向兼容的模块目录。转换脚本和证据计划配套使用，变更后需重新核对与绑定。

## 核对依据

`tools/model-export/plan.json` 保留了 blender-cli 选用的 gltf-file-exchange、blend-file-open-save、external-assets-paths-pack、render-still-or-animation、transparent-world-background 等条目和具体引用。所用离线文档为 5.2，运行时版本与探测信息记录在 probe.json 和 extra.json。

| 操作 | 文档定位 |
| --- | --- |
| 清空导入场景与导入模型 | `bpy.ops.wm.html#bpy.ops.wm.read_factory_settings`、`bpy.ops.import_scene.html#bpy.ops.import_scene.gltf` |
| 打包并核对贴图 | `bpy.ops.file.html#bpy.ops.file.pack_all`、`bpy.types.Image.html#bpy.types.Image.packed_file` |
| 保存与重开 | `bpy.ops.wm.html#bpy.ops.wm.save_as_mainfile`、`bpy.ops.wm.html#bpy.ops.wm.open_mainfile` |
| 几何与 UV | `bpy.types.Mesh.html#bpy.types.Mesh.vertices`、`bpy.types.Mesh.html#bpy.types.Mesh.polygons`、`bpy.types.Mesh.html#bpy.types.Mesh.uv_layers` |
| 透明背景与静帧 | `bpy.types.RenderSettings.html#bpy.types.RenderSettings.film_transparent`、`bpy.ops.render.html#bpy.ops.render.render` |

[逐套记录](../manifest.json)列出了保存后重开核对的几何、材质、形态键和贴图数量，以及文件校验值。重开检查覆盖 125 份，Blender 静帧抽查覆盖夏萝可五套与夏一跳原皮。
