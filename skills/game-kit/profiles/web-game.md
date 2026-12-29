### Web / Canvas / WebGL 游戏专属工程与双轨验收红线（Engine Profile: `web-game`）

1. **配置表数据驱动底线**：核心物理手感、帧判定、关卡波次、构筑词条与镜头阻尼参数一律外置至独立强类型配置模块（`src/data/*.ts` / `*.json`），严禁在渲染与状态机循环内散落魔法数字。
2. **高清 DPR / 像素锐度与音画管线**：显式处理 `devicePixelRatio`（像素风强制 `image-rendering: pixelated` 与 `ctx.imageSmoothingEnabled = false` / `NEAREST` 采样，严禁亚像素模糊抖动）；核心音效采用零头部留白（`< 15ms`）音频资源并走 WebAudio API 预解码池。
3. **Web 色彩/输入守则与双轨全绿门禁**：
   - **色彩与 E2E 输入守则**：仅做 WebGL/WebGPU 浮点 FBO 或自定义后处理时核验 `outputColorSpace` 与 Linear→sRGB 一致性；真实 E2E 手势（含受 `isTrusted` 门控的 WebAudio/Pointer Lock）经浏览器自动化（如 Playwright）触发，纯逻辑单测经输入抽象层注入；
   - **轨道 A（类型与逻辑回归）**：类型检查（`tsc --noEmit`）+ 确定性帧推进单测（Vitest/Node）达成 **0 失败、0 运行时异常、0 资源 404**；
   - **轨道 B（真实浏览器 GPU 画布抓图 · 对齐 Tier 1/2）**：真浏览器 GPU 实例取证（Tier 1 轻量对比；Tier 2 抓 1080p 关键帧或多帧序列至 `previs/sheets/*_verify_sheet.png` 并校验 `console.error == 0` 与像素断言），无 GPU 环境按 L4 降级标注。
