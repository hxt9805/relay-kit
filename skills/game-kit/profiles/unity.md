### Unity 引擎专属工程与双轨验收红线（Engine Profile: `unity`）

1. **ScriptableObject 数据驱动底线**：核心移动手感、战斗帧数据、技能/词条数值、AI 行为参数与 Cinemachine/镜头配置一律外置至 `ScriptableObject`（`.asset`）或强类型配置表，严禁在 `MonoBehaviour` 中硬编码魔法数字，确保避免 `.unity` / `.prefab` 巨型 YAML 合并冲突。
2. **画风清晰度与音画管线**：像素风项目强制纹理 `Filter Mode = Point (no filter)`、`Compression = None` 并统一 `Pixels Per Unit (PPU)`；`previs/` 预演目录置于 `Assets/` 之外防打入构建包；核心音效优先 48kHz 零延迟精剪 `.wav`（起音留白 `< 15ms`）。
3. **Unity 双轨全绿门禁**：
   - **轨道 A（逻辑与编译校验）**：通过 Unity BatchMode Test Runner（EditMode / PlayMode）或 Unity MCP 校验编译 **0 C# Error、0 Shader Compile Error、0 Missing Prefab/Script 引用警告、全部单元测试通过**；
   - **轨道 B（GameView 1080p 实机抓图）**：涉及视觉、动画、UI、镜头或 Shader 改动时，在真实渲染管线（URP/HDRP/Built-in）下抓取 1080p 关键帧拼图至 `previs/sheets/*_verify_sheet.png`，通过脚本定量断言与挑刺复检后再交付 `Play` 模式实机核对表。
