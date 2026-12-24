### Godot 4.x 引擎专属工程与双轨验收红线（Engine Profile: `godot4`）

1. **Resource 数据驱动底线**：核心移动物理、战斗帧/判定、构筑词条、敌人行为与镜头参数一律外置至 `data/**/*.tres`（`Resource` 强类型数据驱动，严禁在 `.gd` 业务脚本中硬编码魔法数字）。
2. **像素/画风清晰度与音画管线**：若采用像素风（Pixel Art），严格执行 `Nearest` 邻近点纹理过滤与整数像素网格对齐，严禁线性模糊糊边与大小像素混杂（`Mixels`）；`previs/` 与 `.tmp/` 目录内置 `.gdignore` 防止引擎误导入临时预演资产；核心反馈音效优先 48kHz 零延迟精剪 `.wav`（起音留白 `< 15ms`）。
3. **Godot 双轨全绿门禁（严禁 `--headless` 空白图假绿）**：
   - **轨道 A（无头 `*_console --headless` 回归）**：运行自动化测试套件，并对新增/修改的 `.gdshader` 显式调用 `shader.get_shader_uniform_list()` 与 `RenderingServer.get_shader_parameter_list(shader.get_rid())` 触发着色器编译校验，达成 **0 失败断言、0 脚本报错、0 `SHADER ERROR`、0 缺失资源警告**；
   - **轨道 B（真 GPU 渲染实例实机抓图）**：涉及视觉、动画、UI、镜头或 Shader 改动时，必须在真实 Vulkan/Forward+/Compatibility GPU 实例下抓取 1080p 关键帧拼图至 `previs/sheets/*_verify_sheet.png`，严禁在 `--headless` 下截空图充数，并校验 `0 NaN` 溢出坏点。
