---
name: design-relay
description: >-
  Pack an in-progress game design/planning conversation into a bounded, <=60-line relay baton
  (memory-bank/DESIGN_RELAY.md) so the producer can open a fresh /game-director session—in the same
  or a completely different AI agent tool—mid-discussion without losing decisions, rejected ideas,
  or active evidence, and without ever bloating long-term context. Invoke when the user runs
  /design-relay or asks to hand off / switch to a new design window mid-topic.
---

# `design-relay` — 策划会话中途换窗 / 跨工具“恒定防爆”交接棒

本技能专门解决**“策划讨论聊到一半、尚未写完正式规格书，想换一个轻装新窗口（甚至换另一个 AI 工具）继续聊且不失忆”**的问题。通过**全量覆写不追加 + `<= 60` 行硬封顶**，确保项目持续迭代数月也永远保持 $O(1)$ 恒定体积。

---

## 执行流水线（严格按序 5 步，严禁碰任何游戏业务代码）

1. **先沉正式进展（防半路丢长期记忆）**：
   - 若本会话中已有**已经最终封板**的规格书、母带资产或 ADR 结论尚未同步到长期记忆库，先更新 `memory-bank/ACTIVE_CONTEXT.md` / `TASKS.md` / `DECISIONS.md`（若已同步则跳过）；
   - 自检防膨胀红线：确认 `memory-bank/ACTIVE_CONTEXT.md` 总行数 `<= 80` 行且最近进展 `<= 5` 条（超出旧条目滚入 `memory-bank/archive/YYYY-MM.md`）；
   - 严禁在本技能中擅自执行 `git commit`（除非制作人明确口头要求）。
2. **蒸馏“仅未入正式文档”的活跃现场（严禁抄书！）**：
   - **绝对不要**把已经写进 `docs/design/*.md` 或 `memory-bank/ACTIVE_CONTEXT.md` 的内容重复抄进交接棒——只写文件路径索引！
   - 只提取当前**仍在讨论中、尚未正式落盘**的 5 项高密度断点：
     1. **当前未完议题与目标**（1~2 句）；
     2. **本轮已拍板的中间分支**（逐条列清，防止新窗口重复提问）；
     3. **制作人明确否决的雷区 / 不喜欢的方向**（极其关键，防止新会话踩重复坑！）；
     4. **下一轮立刻要拍板的待解分支 + 活跃实证文件路径**（如 `previs/` 或 `.tmp/` 下的候选截图/音频路径）；
     5. **交接时间戳与来源备注**（1 行即可）。
3. **全量覆写（Overwrite）唯一交接棒 `memory-bank/DESIGN_RELAY.md`**：
   - **必须全量覆写替换原文件，严禁追加历史日期记录！**
   - 顶部必须包含状态头 `status: ACTIVE` 与更新时间，**总行数硬红线 `<= 60` 行**（超行必须精简到 60 行以内）。
4. **安全校验**：
   - 核查 `memory-bank/DESIGN_RELAY.md` 实际行数 `<= 60` 行，`memory-bank/ACTIVE_CONTEXT.md` 实际行数 `<= 80` 行；
   - 核查本轮未误修改任何游戏业务源码、场景、配置资产或工程文件。
5. **输出极简 3 行换窗指引卡**：
   - 告知已压至 `XX/60` 行并列出刚冻结的 1 句核心断点；
   - 提醒制作人：**在当前或任意其他 AI 工具中打开本项目目录 → 新建空白对话 → 直接输入 `/game-director`（无需复制任何背景提示词）即可秒速接棒续聊！**
