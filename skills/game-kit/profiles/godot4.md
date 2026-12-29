### Godot 4.x 引擎专属工程与双轨验收红线（Engine Profile: `godot4`）

1. **Resource 数据驱动底线**：核心移动物理、战斗帧/判定、构筑词条、敌人行为与镜头参数一律外置至 `data/**/*.tres`（`Resource` 强类型数据驱动，严禁在 `.gd` 业务脚本中硬编码魔法数字）。
2. **像素/画风清晰度与音画管线**：若采用像素风（Pixel Art），严格执行 `Nearest` 邻近点纹理过滤与整数像素网格对齐，严禁线性模糊糊边与大小像素混杂（`Mixels`）；`previs/` 与 `.tmp/` 目录内置 `.gdignore` 防止引擎误导入临时预演资产；核心反馈音效优先 48kHz 零延迟精剪 `.wav`（起音留白 `< 15ms`）。
3. **Godot 4 渲染/输入守则与双轨全绿门禁（严禁 `--headless` 空图假绿）**：
   - **Shader/色彩/输入守则**：避免把 `>1.0` HDR 值直接写入 `: source_color` uniform（拆成 `[0,1] : source_color` × 强度标量）；仅做 `hdr_2d`/浮点 `Viewport.get_image()` 自定义存图时核验 Linear→sRGB 回读一致性（兼容 Tonemap 与调色）；E2E 交互优先用 `Input.parse_input_event()` / `Viewport.push_input()` 推进主循环并配对释放按键；
   - **轨道 A（无头 `*_console --headless` 回归）**：运行自动化测试，并对新增/修改 `.gdshader` 显式调用 `shader.get_shader_uniform_list()` 与 `RenderingServer.get_shader_parameter_list(shader.get_rid())` 触发编译校验，达成 **0 失败断言、0 脚本报错、0 `SHADER ERROR`、0 缺失资源警告**；
   - **轨道 B（真 GPU 实机抓图 · 对齐 Tier 1/2）**：真实 Vulkan/Forward+/Compatibility GPU 下取证（Tier 1 局部微调做单帧/前后对比；Tier 2 里程碑/新管线/核心交互抓 1080p 关键帧或多帧序列至 `previs/sheets/*_verify_sheet.png` 并校验 `0 NaN` 坏点），无 GPU 环境按 L4 降级标注。
