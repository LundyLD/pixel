# 像素关卡工坊

一个零依赖的本地像素关卡生产工具。支持图片导入、固定色板量化、网格编辑、自动修整、颜色统计，以及 JSON/PNG 导出。

## 启动

```bash
npm start
```

浏览器打开 <http://localhost:4173>。

也可以直接双击 `index.html` 使用离线版本。

## 使用流程

1. 选择一张或多张 PNG、JPG、WebP 图片。
2. 调整网格尺寸、主体缩放和透明阈值。
3. 点击“重新生成”得到关卡矩阵。
4. 使用画笔、橡皮、填充和吸色工具修整。
5. 填写稳定 ID、关卡顺序和难度，完成 Cocos 接入检查。
6. 导出当前关卡 JSON、PNG，或导出全部 Cocos V2 数据。

## 数据约定

- `0` 表示空白格。
- `1...N` 对应 `palette` 中的颜色。
- `board.cells` 为行优先的一维颜色编号数组，索引为 `y * columns + x`。
- 坐标原点固定为左上角。
- `gameplay.targetCounts` 为各颜色所需格子数量。

## Cocos Creator 3.x

1. 将导出的 `pixel-levels.cocos.json` 放入：
   `assets/resources/pixel-levels/pixel-levels.cocos.json`
2. 将 [`cocos/PixelLevelTypes.ts`](./cocos/PixelLevelTypes.ts) 和
   [`cocos/PixelLevelLoader.ts`](./cocos/PixelLevelLoader.ts)、
   [`cocos/PixelCellPool.ts`](./cocos/PixelCellPool.ts)、
   [`cocos/PixelBoardRenderer.ts`](./cocos/PixelBoardRenderer.ts)、
   [`cocos/PixelLevelRuntime.ts`](./cocos/PixelLevelRuntime.ts)、
   [`cocos/PixelProgressStore.ts`](./cocos/PixelProgressStore.ts)、
   [`cocos/PixelGameController.ts`](./cocos/PixelGameController.ts)、
   [`cocos/PixelTrayController.ts`](./cocos/PixelTrayController.ts)、
   [`cocos/PixelBoardInput.ts`](./cocos/PixelBoardInput.ts)、
   [`cocos/PixelCarrierSpawner.ts`](./cocos/PixelCarrierSpawner.ts)
   复制到 Cocos 项目脚本目录。
3. 调用 `loadPixelLevelPackage()` 加载关卡包。
4. 在画布节点挂载 `PixelBoardRenderer`，指定一张白色方块 `SpriteFrame`。
5. 挂载 `PixelGameController` 并关联 `PixelBoardRenderer`，组件会自动加载第一关。
6. 玩家放置方块时调用 `placeColorAt(cellIndex, colorIndex)`。

运行时会发送以下节点事件：

- `pixel-level-ready`
- `pixel-cell-filled`
- `pixel-fill-rejected`
- `pixel-level-complete`

`PixelLevelRuntime` 负责颜色判定、剩余数量、生成队列和完成状态；
`PixelProgressStore` 使用 `sys.localStorage` 保存关卡进度，并通过内容哈希自动拒绝过期存档。

交互组件连接顺序：

1. `PixelTrayController.gameController` 指向游戏控制器。
2. `PixelBoardInput` 关联游戏控制器、画板渲染器和暂存槽。
3. `PixelCarrierSpawner` 关联游戏控制器和暂存槽，并配置起点、终点与白色搬运单位图片。
4. 搬运单位抵达后自动进入暂存槽；点击槽位选色，再点击画板格子完成放置。

工具完全在浏览器本地处理图片，不会上传素材。

## 项目备份与回导

- “导入 JSON”支持单关 Cocos V2 JSON 和完整 `pixel-levels.cocos.json`。
- “保存项目文件”会保存全部关卡、色板、参数；当前会话仍保留原图时，也会一并写入项目文件。
- “打开项目”支持 `.pixproject.json`，用于换电脑或清理浏览器缓存后继续编辑。

## 协议冒烟检查

```bash
npm test
node scripts/validate-cocos-export.mjs /path/to/pixel-levels.cocos.json
```

检查内容包括关卡编号、网格长度、色板引用、颜色统计、玩法参数和 Manifest 对应关系。
