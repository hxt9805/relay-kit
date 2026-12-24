---
name: mb
description: >-
  Manage the O(1) anti-bloat 3-tier project Memory Bank (memory-bank/ACTIVE_CONTEXT.md <= 80 lines,
  on-demand topic files, and rolling archive/YYYY-MM.md). Invoke when the user runs /mb (on, off,
  status, check, handoff) or asks to enable, inspect, or archive-handoff project memory across sessions.
---

# `mb` — 跨工具通用三层防膨胀记忆库（Memory Bank）

本技能通过 **L0 唯一必读状态卡（`<= 80` 行）+ 按需懒加载专题 + 按月滚动归档** 的三层结构，让任何项目在不同会话、甚至不同 AI 编程工具（Antigravity / DeepSeek Harness / ZCode / Pi Agent / Claude Code / Codex）之间无缝续接上下文，且永不撑爆 Token。

> **脚本自包含寻址规则**：本技能自带零依赖 CLI 脚本 `scripts/mb.mjs`（位于当前 `SKILL.md` 所在目录的 `scripts/mb.mjs`）。调用时请直接使用当前 `SKILL.md` 所在目录拼出绝对路径执行，不依赖任何宿主环境变量。

---

## 子命令路由与标准动作

### 1. `/mb on`（或初始化项目记忆库）
- **何时使用**：用户在新项目或现有项目要求开启记忆库（可指定 `--preset minimal|app|game|novel`，未指定时脚本会自动按项目特征探测）。
- **执行步骤**：
  1. 运行当前技能目录下的脚本：
     ```bash
     node "<当前SKILL所在目录>/scripts/mb.mjs" on [--preset minimal|app|game|novel] [--name "<项目名>"]
     ```
  2. 脚本会自动创建或启用 `memory-bank/.config.json`、`ACTIVE_CONTEXT.md` 及对应预设的专题文件，在 `AGENTS.md` 中写入 `<!-- memory-bank:start/end -->` 托管块，并确保 `CLAUDE.md` 包含 `@AGENTS.md` 单行引用桥接（零双倍规则损耗）。
  3. **首轮冷启动填充**：若该项目已有代码或文档，快速只读浏览顶层目录结构与 README，把真实的「项目名称、技术栈、当前阶段、下一步焦点」填入 `memory-bank/ACTIVE_CONTEXT.md`（严控 `<= 80` 行），不要只留空模板。

### 2. `/mb status` 与 `/mb check`（状态与防膨胀体检）
- 运行：
  ```bash
  node "<当前SKILL所在目录>/scripts/mb.mjs" status
  ```
- 向用户简明汇报：当前是否启用、预设类型、`ACTIVE_CONTEXT.md` 当前行数 / 上限（默认 `80` 行）、是否存在 `DESIGN_RELAY.md` 热交接棒，以及是否有超行警告。

### 3. `/mb handoff`（或用户说「归档交接」）
- **执行严格 4 步收口流水线**：
  1. **沉淀本轮进展**：把当前会话已完成的核心功能、里程碑推进更新进 `memory-bank/ACTIVE_CONTEXT.md` 与 `memory-bank/TASKS.md`；重要架构或设计取舍追加至 `memory-bank/DECISIONS.md`（踩坑或目录变更同步 `ARCHITECTURE.md`）。
  2. **执行硬性防膨胀裁剪**：
     - 确保 `memory-bank/ACTIVE_CONTEXT.md` **总行数 `<= 80` 行**，且「最近关键进展」严格只留最近 **`5` 条**；
     - 超出的旧进展条目按月迁入 `memory-bank/archive/YYYY-MM.md`（追加归档，绝不丢失历史，但平时绝不自动读取）。
  3. **运行脚本复核**：
     ```bash
     node "<当前SKILL所在目录>/scripts/mb.mjs" check --strict
     ```
     确认 `withinBudget: true`。
  4. **Git 收口确认**：运行 `git status --short` 检查工作区。若 `handoffGitCommit` 为 `true` 且用户明确要求「归档交接」提交代码，在确认无未预期脏文件后执行一次干净的 `git commit`；若用户未要求提交或工作区存在未验收改动，汇报干净状态并询问用户是否提交。

### 4. `/mb off`（暂停当前项目记忆库）
- 运行：
  ```bash
  node "<当前SKILL所在目录>/scripts/mb.mjs" off
  ```
- 仅将 `memory-bank/.config.json` 中 `enabled` 设为 `false`（停止 `SessionStart` 自动注入），**绝不删除** `memory-bank/*.md` 任何历史文档。
