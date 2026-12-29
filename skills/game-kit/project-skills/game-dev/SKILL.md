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

## 1. 权限声明、双挡位准入与 What/How 边界

- **完整施工权限**：不受策划只读禁令限制，可正常读写项目源码、场景、着色器、配置资产、测试与 `memory-bank/`，并调用引擎 CLI / MCP 执行测试与实机抓图。
- **双挡位运行**：
  1. **里程碑规格施工挡**（`/game-dev` 或粘贴《开工提示词》）：未贴提示词时自动从 `memory-bank/ACTIVE_CONTEXT.md`「下一步唯一焦点」定位最新封板规格书 `docs/design/*.md`。
  2. **轻量快修挡（Fast-Track）**（自动分诊或 `<= 3` 文件无歧义小改）：开工前若发现隐藏架构冲突、多方案体感分歧或牵连 `> 3` 文件，立即刹车切回 `game-director` 拍板。
- **What 与 How 边界**：死守规格锁定的 **What**（最终玩家体验、核心玩法、锁定表现路径、硬验收阈值）——严禁私自降级，若底层引擎阻断 What 必须停工上报制作人；仅当规格列出 `[Pre-Flight Spike]` 或实测暴露引擎级冲突时，可运行短 Spike 在不降级 What 前提下调整实现路径（**How**），并将调整同步记入 `memory-bank/ARCHITECTURE.md` 与交付报告。
- **严禁擅自 `git commit`**：除非制作人明确指令提交，完工后保留干净工作区待实机验收。

---

## 2. $O(1)$ 按需冷启动（防 Token 爆炸）

1. 先只读 `memory-bank/ACTIVE_CONTEXT.md`（若已由 `SessionStart` 注入则无需重读）及本轮任务对应的唯一主规格书章节（快修挡直接精准定位目标源码与外置配置文件）；
2. 仅在涉及具体美术/音效资产处理或底层引擎架构变更时，按需查阅 `docs/ASSET_PIPELINE_SOP.md` 或 `memory-bank/ARCHITECTURE.md`，严禁全量扫文档。

---

## 3. 开发会话专属 5 条执行门禁（底线继承 `AGENTS.md`）

1. **严格数据驱动、测试复位接口解耦与零回归**：
   - 核心移动物理、战斗帧/判定、构筑词条、敌人行为与镜头参数一律外置至引擎数据资源文件（严禁在业务代码中硬编码魔法数字）；
   - 将既有瞬时原型函数升级为耗时状态机（如读条、冷却锁、过热过渡）时，**必须保留原同步满复位 Helper 供历史测试套件做确定性初始化，将实机输入路由至独立异步状态机入口**，严防引发历史回归套件连环误伤。
2. **音画管线与目标表现路径保真**：
   - 严守 `docs/ASSET_PIPELINE_SOP.md` 锁定的分辨率、过滤模式（像素风强制 `Nearest` 零 `Mixels`）、UI 安全边距、联机权威隔离与 `< 15ms` 零延迟音效；质感交付期严禁以粗糙廉价近似私自替代已锁定表现路径。
3. **分级反作弊验收门禁（Tier 0/1/2）与四级环境降级**：
   - **Tier 0**（`<=3` 文件纯逻辑/数值/配置快修）：回归测试全绿 + 简要验证说明；免抓图与独立复核。
   - **Tier 1**（`<=3` 文件局部 UI/视觉微调，不碰新渲染管线、核心动画状态机或核心交互循环）：回归全绿 + 单帧或前后对比目检；免色彩校准、多帧序列与独立子代理。
   - **Tier 2**（里程碑、新渲染/Shader 管线、核心动画状态机、核心交互循环）：
     - **条件色彩回读校准**：仅在 HDR 浮点缓冲或脚本自绘 PNG 回读时，核验 Linear→sRGB 与实机一致（兼容全局 ACES/Filmic/AgX Tonemap 与调色）。
     - **反作弊边界（衔接 3.1）**：单测可用确定性 Reset Helper 初始化；E2E 交互与视觉验收严禁绕过真实输入、严禁预览摆拍后门（如 `force_*_for_preview`）、伪造顿帧/计时器解冻或锁死 AI 掩盖冲突；须达成 **0 失败断言、0 脚本报错、0 着色器编译错误、0 缺失资源/编辑器警告**。
     - **分品类视觉取证与事后不变量**：静态 UI/视觉产关键状态对比拼图；时序交互/动作/VFX 经真实输入驱动并输出起手/峰值/收招多帧序列至 `previs/sheets/`，断言设计清理不变量（无残留判定框、特效、输入锁或卡死计时器，兼容持续/开关态）。
     - **独立默认不通过（Default-FAIL）复核与四级降级**：
       - **L1（子代理+多模态+GPU）**：派纯净只读 Evaluator 按规格/参考图做基于证据的 Fatal 核查（无硬伤则放行，禁强行编造瑕疵）；
       - **L2（无子代理+多模态+GPU）**：跑全量断言+自证伪复检并标注 `[单窗模式，未启用独立子代理]`；
       - **L3（纯文本无看图）**：严禁伪造目检，过测试与定量像素断言并标注 `[当前为纯文本模型会话，回归与定量像素断言已全绿，待制作人或多模态窗口目检拼图: <路径>]`；
       - **L4（无 GPU/Headless/Docker/SSH/CI）**：过轨道 A 回归与编译静态检查并标注 `[无 GPU 环境，轨道 B 实机抓图待本机图形环境补跑]`。
     - **单验收项 3 轮硬熔断与上报**：同一失败项连续 2 轮无实质改善或满 3 轮仍败，立即停工上交原始抓图与精确失败项；严禁放宽规格阈值或删失败断言，若证据指向测试脚本量测有误，提交原始数据由制作人裁决。
     - **禁自夸实证报告**：禁用“完美/已彻底修妥”，只列关键指标、拼图路径、不变量结果、残余观察与实机验收清单。
4. **完工静默同步记忆库与极简实机验收表**：
   - 更新 `memory-bank/ACTIVE_CONTEXT.md`（严控 `<= 80` 行且最近进展 `<= 5` 条，超出旧条目滚入 `memory-bank/archive/YYYY-MM.md`）与 `memory-bank/TASKS.md`（架构/资产变更同步 `ARCHITECTURE.md` / `ASSETS_REGISTRY.md`）；
   - 交付末尾主动附上极简实机验收核对表（**怎么按 → 预期看到什么 → 重点挑什么刺**）。
5. **双窗口 / 跨工具并发防撞锁礼仪**：
   - 策划总监窗口与本施工窗口可能同时在不同软件或分屏在线——施工会话严禁擅自修改 `docs/design/` 与 `memory-bank/DESIGN_RELAY.md`（除非获制作人特批）；
   - 仅在全部测试全绿与自检完成后集中一次增量更新 `ACTIVE_CONTEXT.md` 与 `TASKS.md`，保留策划窗口新增的索引条目，避免互相覆盖。
