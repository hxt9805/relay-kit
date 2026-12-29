---
name: game-kit
description: >-
  Bootstrap, inspect, update, or eject the Dual-Window Game Studio workflow (/game-director, /game-dev,
  /design-relay, Auto-Triage, 00_DESIGN_SESSION_PROTOCOL, and game Memory Bank) inside a specific game
  project without polluting non-game projects globally. Invoke when the user runs /game-kit (init,
  status, update, eject) or asks to set up the game director/dev workflow in a new game repository.
---

# `game-kit` — 游戏策划/施工双窗工作流项目级装载器

本技能平时在全局处于**零干扰待命态**（不给非游戏项目注入任何游戏规则），仅在你对某个具体游戏项目执行 `/game-kit init` 时，将该游戏目录一键装配完整的「纯策划总监 `/game-director` ↔ 60 行换窗交接棒 `/design-relay` ↔ 双挡位施工 `/game-dev`」体系，且装配结果在 **Antigravity / DeepSeek Harness / ZCode / Pi Agent / Claude Code / Codex** 六大工具中 100% 互通。

> **脚本自包含寻址规则**：本技能自带脚本位于当前 `SKILL.md` 所在目录的 `scripts/game-kit.mjs`。请直接用当前 `SKILL.md` 所在目录拼出绝对路径执行。

---

## 子命令路由与标准动作

### 1. `/game-kit init`（为新游戏项目一键开荒装配）
- **可选参数**：`--engine godot4|unity|web-game|generic`（不传时自动探测 `project.godot` / Unity `ProjectSettings` / `*.uproject`→`generic` / `package.json`，空目录默认 `godot4`；显式传入未知引擎名直接报错不静默回退），`--name "<项目名称>"`。
- **执行命令**：
  ```bash
  node "<当前SKILL所在目录>/scripts/game-kit.mjs" init [--engine godot4|unity|web-game|generic] [--name "<项目名>"]
  ```
- **脚本自动完成的装配（100% 保护既有定制项目）**：
  1. 自动开启 `game` 预设 `memory-bank/` 并创建 `memory-bank/DESIGN_RELAY.md`（`status: CLEAR`）；
  2. 生成 `docs/design/00_DESIGN_SESSION_PROTOCOL.md`（含 `TBD` 立项锚点槽）与 `docs/ASSET_PIPELINE_SOP.md`（已存在则自动跳过并记入 `docsSkipped`，绝不覆盖）；
  3. 创建 `previs/{greenscreen,audio,sheets}` 与 `.tmp/`（Godot 4 自动写 `.gdignore` 并更新 `.gitignore`）；
  4. 将实体自包含的 `game-director`、`game-dev`、`design-relay` 三个技能装入项目 `.agents/skills/` 与 `.claude/skills/`，并在 `.relay-kit-stamp.json` 写入 SHA-256 `contentHash`（若检测到项目已有未托管自定义同名技能，**自动跳过绝不覆盖**！）；
  5. 在项目 `AGENTS.md` 追加 `<!-- game-kit:start/end -->` 自动分诊与引擎双轨门禁，并确保 `CLAUDE.md` 单行 `@AGENTS.md` 桥接就位。
- **装配后动作**：简明告知制作人装配已完成，并提示现在可直接输入 `/game-director` 进入 `0→1` 创世立项引导（或在当前窗口直接开始聊玩法构想）。

### 2. `/game-kit status`（检查当前项目的装载状态）
- 运行：
  ```bash
  node "<当前SKILL所在目录>/scripts/game-kit.mjs" status
  ```
- 同时巡检 `.agents/skills/` 与 `.claude/skills/` 双镜像，汇报 `kitVersion`、当前生效 `engine`、各技能托管/魔改（`localModified`）/`eject` 状态及双镜像分歧告警（`skillMirrorsDiverged`）。

### 3. `/game-kit update`（把通用版三技能同步升级到最新母库版本）
- 运行：
  ```bash
  node "<当前SKILL所在目录>/scripts/game-kit.mjs" update
  ```
- **防误覆盖保护**：自动保留已保存的 `projectName`、`engine` 与 `/mb off`（`enabled: false`）状态，跳过已存在协议/SOP 文档并输出结构化 `docsSkipped` 与 `notices`；基于 SHA-256 `contentHash` 自动跳过未 `eject` 但本地手改过的技能（`skipped-local-modified`）；对无 `contentHash` 的旧版 `v1.0.x` 印章平滑升级并补写校验哈希；对已 `eject` 项目同时跳过覆写 `AGENTS.md` 的 `game-kit` 区块（`skipped-ejected`），如需强制覆盖才显式加 `--force`。

### 4. `/game-kit eject`（脱离托管转为本项目独立专属魔改版）
- 当某个游戏项目进入深水区、想把本项目特有的视觉/着色器/玩法红线直接写进项目技能与 `AGENTS.md` 且不再被 `update` 覆盖时运行：
  ```bash
  node "<当前SKILL所在目录>/scripts/game-kit.mjs" eject
  ```
- 标记所有受管技能为 `ejected: true`；后续 `update` 默认同时保护三技能与 `AGENTS.md` 的 `game-kit` 区块（不修改 `memory-bank/.config.json`，不影响 `/mb` 正常托管）。
