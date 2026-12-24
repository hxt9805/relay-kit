---
name: game-dev
description: >-
  Activate Game Code & Asset Implementation mode for coding sessions executing an approved design spec
  (docs/design/*.md) OR fast-track <=3-file unambiguous fixes/tweaks routed by AGENTS.md Auto-Triage.
  Grants full code/scene/asset write permissions (explicitly NOT bound by 00_DESIGN_SESSION_PROTOCOL.md
  read-only rules) and enforces data-driven configs, zero-fake-green testing, visual/audio QA gates,
  and memory-bank sync.
---

# `game-dev` — 游戏代码与资产施工会话（双挡位 · 跨工具通用版）

本技能专用于**代码开发、场景/预制体搭建、资产管线落地与自动化回归自检**，同时兼容「规格书里程碑重型施工」与「`AGENTS.md` 自动分诊轻量快修」，可在任意 AI 编程工具中无缝接力执行。

---

## 1. 权限声明与双挡位准入边界

- **完整施工权限**：本会话**不受 `docs/design/00_DESIGN_SESSION_PROTOCOL.md` 零代码只读禁令限制**，可正常读写项目全部源码、场景、着色器、配置资产、测试与 `memory-bank/`，并调用游戏引擎 CLI / MCP 执行自动化测试与实机截图。
- **双挡位运行机制**：
  1. **里程碑规格施工挡**（显式输入 `/game-dev` 或粘贴《开发会话开工提示词》）：若用户仅输入 `/game-dev` 未贴提示词，自动从 `memory-bank/ACTIVE_CONTEXT.md` 的「下一步唯一焦点」定位最新封板规格书 `docs/design/*.md`，严格按规格全量落地，**零自由篡改设计**。
  2. **轻量快修直通挡（Fast-Track）**（由 `AGENTS.md` 自动分诊挂入，或口头下达 `<= 3` 文件无歧义小改）：动手改代码前若发现隐藏架构冲突、2 种以上体感分歧改法或牵连超过 `3` 个文件，**必须立即踩刹车切换读取 `game-director` 技能**请制作人先拍板；确认零歧义则直接高效落地。
- **严禁擅自 `git commit`**：除非制作人明确发出「归档交接」或提交指令，完工后保留干净工作区待制作人实机验收。

---

## 2. $O(1)$ 按需冷启动（防 Token 爆炸）

1. 先只读 `memory-bank/ACTIVE_CONTEXT.md`（若已由 `SessionStart` 注入则无需重读）及本轮任务对应的唯一主规格书章节（快修挡直接精准定位目标源码与外置配置文件）；
2. 仅在涉及具体美术/音效资产处理或底层引擎架构变更时，按需查阅 `docs/ASSET_PIPELINE_SOP.md` 或 `memory-bank/ARCHITECTURE.md`，严禁全量扫文档。

---

## 3. 开发会话专属 5 条执行门禁（底线继承 `AGENTS.md`）

1. **严格数据驱动、测试复位接口解耦与零回归**：
   - 核心移动物理、战斗帧/判定、构筑词条、敌人行为与镜头参数一律外置至引擎数据资源文件（严禁在业务代码中硬编码魔法数字）；
   - 将既有瞬时原型函数升级为耗时状态机（如读条、冷却锁、过热过渡）时，**必须保留原同步满复位 Helper 供历史测试套件做确定性初始化，将实机输入路由至独立异步状态机入口**，严防引发历史回归套件连环误伤。
2. **严格遵守项目 `docs/ASSET_PIPELINE_SOP.md` 与 `00_DESIGN_SESSION_PROTOCOL.md` 音画红线**：
   - 严格对齐项目锁定的分辨率标尺、纹理过滤模式（如像素风强制 `Nearest` 零 `Mixels` 与整数网格对齐）、UI 安全边距与联机本地权威隔离；
   - 核心反馈音效严守零延迟精剪（起音留白 `< 15ms`），杜绝廉价纯白噪公式充数。
3. **禁止“假绿测试”、强制全量回归与诚实多模态验收门禁**：
   - 自动化测试严禁人为锁死敌人 AI / 状态机掩盖真实交互冲突，必须达成 **0 失败断言、0 脚本报错、0 着色器编译错误、0 缺失资源警告**；
   - 涉及视觉、动画、镜头、UI 或 Shader 的改动，必须在真实渲染实例下抓取 1080p 关键帧验收拼图至 `previs/sheets/`（严禁用 `--headless` 空白图充数）并附带脚本级像素定量断言（分辨率、`0 NaN` 溢出坏点、边界检查）；
   - **具备原生看图能力时**：交付前必须亲自读图放大逐格严查糊边、穿模、错位、微 UI 重叠或遮挡瑕疵，发现问题自行返工复检全过后再交付；
   - **纯文本编码模型无看图工具时**：**严禁编造谎言假装已目检截图**，跑通全部引擎测试与像素定量脚本断言后，在回复中诚实标注 `[当前为纯文本模型会话，引擎回归与定量像素断言已全绿，待制作人或多模态窗口目检拼图: <路径>]`。
4. **完工静默同步记忆库与极简实机验收表**：
   - 更新 `memory-bank/ACTIVE_CONTEXT.md`（严控 `<= 80` 行且最近进展 `<= 5` 条，超出旧条目滚入 `memory-bank/archive/YYYY-MM.md`）与 `memory-bank/TASKS.md`（架构/资产变更同步 `ARCHITECTURE.md` / `ASSETS_REGISTRY.md`）；
   - 交付末尾主动附上极简实机验收核对表（**怎么按 → 预期看到什么 → 重点挑什么刺**）。
5. **双窗口 / 跨工具并发防撞锁礼仪**：
   - 策划总监窗口与本施工窗口可能同时在不同软件或分屏在线——施工会话严禁擅自修改 `docs/design/` 与 `memory-bank/DESIGN_RELAY.md`（除非获制作人特批）；
   - 仅在全部测试全绿与自检完成后集中一次增量更新 `ACTIVE_CONTEXT.md` 与 `TASKS.md`，保留策划窗口新增的索引条目，避免互相覆盖。
