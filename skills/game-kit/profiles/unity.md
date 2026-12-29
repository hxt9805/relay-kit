### Unity 引擎专属工程与双轨验收红线（Engine Profile: `unity`）

1. **ScriptableObject 数据驱动底线**：核心移动手感、战斗帧数据、技能/词条数值、AI 行为参数与 Cinemachine/镜头配置一律外置至 `ScriptableObject`（`.asset`）或强类型配置表，严禁在 `MonoBehaviour` 中硬编码魔法数字，确保避免 `.unity` / `.prefab` 巨型 YAML 合并冲突。
2. **画风清晰度与音画管线**：像素风项目强制纹理 `Filter Mode = Point (no filter)`、`Compression = None` 并统一 `Pixels Per Unit (PPU)`；`previs/` 预演目录置于 `Assets/` 之外防打入构建包；核心音效优先 48kHz 零延迟精剪 `.wav`（起音留白 `< 15ms`）。
3. **Unity 色彩/输入守则与双轨全绿门禁**：
   - **色彩与 E2E 输入守则**：仅做自定义 HDR `RenderTexture` + `ReadPixels` 存图时核验 Linear→sRGB 一致性（兼容 `ScreenCapture` 与 URP/HDRP Tonemap）；`com.unity.inputsystem` 项目经 `InputTestFixture` / `InputSystem.QueueStateEvent` 驱动 E2E，Legacy `UnityEngine.Input` 项目经输入抽象层注入（不强迫重写输入系统）；
   - **轨道 A（逻辑与编译校验）**：Unity BatchMode Test Runner（EditMode / PlayMode）或 Unity MCP 校验 **0 C# Error、0 Shader Compile Error、0 Missing Prefab/Script 警告、全测通过**；
   - **轨道 B（GameView 实机抓图 · 对齐 Tier 1/2）**：真实渲染管线（URP/HDRP/Built-in）下取证（Tier 1 局部微调做轻量单帧/前后对比；Tier 2 抓 1080p 关键帧或多帧序列至 `previs/sheets/*_verify_sheet.png` 并过定量断言与复检），无 GPU 环境按 L4 降级标注。
