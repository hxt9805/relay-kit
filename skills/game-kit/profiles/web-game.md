### Web / Canvas / WebGL 游戏专属工程与双轨验收红线（Engine Profile: `web-game`）

1. **配置表数据驱动底线**：核心物理手感、帧判定、关卡波次、构筑词条与镜头阻尼参数一律外置至独立强类型配置模块（`src/data/*.ts` / `*.json`），严禁在渲染与状态机循环内散落魔法数字。
2. **高清 DPR / 像素锐度与音画管线**：显式处理 `devicePixelRatio`（像素风强制 `image-rendering: pixelated` 与 `ctx.imageSmoothingEnabled = false` / `NEAREST` 采样，严禁亚像素模糊抖动）；核心音效采用零头部留白（`< 15ms`）音频资源并走 WebAudio API 预解码池。
3. **双轨全绿门禁**：
   - **轨道 A（类型与逻辑回归）**：类型检查（`tsc --noEmit`）+ 确定性帧推进单元测试（Vitest/Node）达成 **0 失败、0 控制台运行时异常、0 资源 404**；
   - **轨道 B（真实浏览器 GPU 画布抓图）**：启动真实无头/有头 Chromium GPU 实例渲染至关键战斗帧，抓取 1080p 关键帧拼图至 `previs/sheets/*_verify_sheet.png` 并校验 `console.error == 0` 与非空像素断言，复检通过后交付浏览器实机试玩验收表。
