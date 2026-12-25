# M.U.G.E.N 角色包导入指南（真实轴心 + 60fps 帧数据 + 攻击/受击框）

本项目已内置 **纯 Node.js 零依赖 M.U.G.E.N 转换器**，可将经典的 M.U.G.E.N 角色包直接转为 `tmnt-pro` 的**精确帧数据角色**！

## 它解决什么问题？
相比从静态拼图硬切，M.U.G.E.N 导入会 1:1 保留：
- **每帧精确轴心点（Pivot `axisX` / `axisY`）**：出拳、踢腿、升龙、后仰脚底重心完全稳固不打滑；
- **精确 60fps 帧时长（Ticks）**：前摇 / 判定 / 收招三段节奏完全还原原版打击感；
- **真实攻击框（`Clsn1`）与受击框（`Clsn2`）**：精确矩形碰撞判定，告别盲猜距离；
- **调试查看判定框**：战斗中按键盘 **`H`** 键，可随时开启/关闭 **绿色受击框 + 红色攻击框** 调试视图！

## 使用步骤
1. 把解压后的 M.U.G.E.N 角色文件夹（内含 `.def`、`.sff`、`.air`）放到：
   ```text
   D:\Projects\tmnt-pro\mugen_input\<角色key>\
   ```
   例如：`mugen_input/mugen_ryu/`
2. 在 `D:\Projects\tmnt-pro` 目录运行：
   ```bash
   npm run import:mugen
   ```
   （或单独导入某个目录：`node tools/mugen-import.mjs mugen_input/mugen_ryu`）
3. 转换器会自动产出：
   - `public/assets/game_sprites/<key>.png`（紧凑透明 PNG 图集）
   - `public/assets/game_sprites/<key>.json`（含 `meta.pivots` 精确轴心）
   - `public/assets/game_sprites/<key>.framedata.json`（含 `ticks / dx / dy / clsn1 / clsn2`）
   - 自动更新 `public/assets/game_sprites/manifest.json`（标记 `"hasFrameData": true`）
4. （可选）如果要定制角色中文名或必杀技名称，在 `src/data/RosterData.ts` 的 `FIGHTER_PRESETS` 里加一条即可；不加也会自动显示！

## 关于 SFF v2
当前转换器原生支持 **SFF v1**（绝大多数街霸、激龟、拳皇复古包都是 v1）。如果遇到 SFF v2 角色包，用免费工具 **Fighter Factory** 打开另存为 **SFF v1** 即可一键导入。
