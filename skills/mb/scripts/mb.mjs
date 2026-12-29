#!/usr/bin/env node
/**
 * Relay Kit — Universal O(1) Anti-Bloat Memory Bank CLI (zero dependencies)
 *
 * Compatible across Antigravity, DeepSeek Harness, ZCode, Pi Agent, Claude Code, and Codex.
 * Preserves 100% backward compatibility with memory-bank/.config.json (schemaVersion: 1).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const START_MARKER = "<!-- memory-bank:start -->";
const END_MARKER = "<!-- memory-bank:end -->";

const PRESET_TOPICS = {
  minimal: [
    {
      file: "memory-bank/TASKS.md",
      title: "TASKS（阶段里程碑与任务看板）",
      purpose: "完整任务看板、阶段里程碑与 Backlog",
      template: (name) =>
        `# ${name} — 任务看板（TASKS）\n\n## 当前进行中（In Progress）\n- [ ] 初始化核心目标与首个里程碑\n\n## 待办队列（Backlog）\n- [ ] 待补充\n\n## 已完成（Done）\n- [x] 启用 Memory Bank 防膨胀记忆库\n`,
    },
    {
      file: "memory-bank/DECISIONS.md",
      title: "DECISIONS（关键架构与设计决策 ADR）",
      purpose: "关键方案取舍与技术/产品决策日志（ADR）",
      template: (name) =>
        `# ${name} — 决策日志（DECISIONS / ADR）\n\n## ADR-001：启用三层防膨胀记忆库\n- **日期**：${todayStr()}\n- **状态**：已锁定\n- **背景与决定**：采用 \`ACTIVE_CONTEXT.md\`（<=80 行 L0 唯一必读）+ 按需专题文件 + \`archive/YYYY-MM.md\` 滚动归档，杜绝跨会话失忆与上下文爆炸。\n`,
    },
  ],
  app: [
    {
      file: "memory-bank/TASKS.md",
      purpose: "完整任务看板、阶段里程碑与 Backlog",
      template: (name) =>
        `# ${name} — 任务看板（TASKS）\n\n## 当前进行中（In Progress）\n- [ ] 定义核心架构与 MVP 里程碑\n\n## 待办队列（Backlog）\n- [ ] 待补充\n\n## 已完成（Done）\n- [x] 初始化 \`app\` 预设记忆库\n`,
    },
    {
      file: "memory-bank/ARCHITECTURE.md",
      purpose: "系统模块架构、目录约定、接口契约与实战避坑指南",
      template: (name) =>
        `# ${name} — 系统架构与避坑指南（ARCHITECTURE）\n\n## 1. 技术栈与运行环境\n- 待补充\n\n## 2. 核心目录与模块边界\n- 待补充\n\n## 3. 已知陷阱与工程规范\n- 待补充\n`,
    },
    {
      file: "memory-bank/DECISIONS.md",
      purpose: "关键产品与技术架构决策日志（ADR）",
      template: (name) =>
        `# ${name} — 架构决策日志（DECISIONS / ADR）\n\n## ADR-001：初始化项目记忆库基线\n- **日期**：${todayStr()}\n- **状态**：已锁定\n- **决定**：所有关键技术选型与破坏性变更在此登记原因与替代方案对比。\n`,
    },
    {
      file: "memory-bank/IDEAS_INBOX.md",
      purpose: "未来功能灵感、优化脑洞与远期规划收集箱",
      template: (name) =>
        `# ${name} — 灵感与远期收集箱（IDEAS INBOX）\n\n> 暂不进入当前迭代的好点子统一记在此处，避免干扰主线开发。\n\n- 待补充\n`,
    },
  ],
  game: [
    {
      file: "memory-bank/TASKS.md",
      purpose: "完整任务看板、阶段里程碑与 Backlog",
      template: (name) =>
        `# ${name} — 任务看板与里程碑（TASKS）\n\n## 当前里程碑（Active Milestone）\n- [ ] M0：完成核心玩法循环立项锚点与最小可玩灰盒切片（MVP）\n\n## 待办队列（Backlog）\n- [ ] 待补充\n\n## 已完成（Done）\n- [x] 初始化 \`game\` 预设记忆库\n`,
    },
    {
      file: "memory-bank/ARCHITECTURE.md",
      purpose: "引擎配置、模块架构、层级约定与实战避坑指南",
      template: (name) =>
        `# ${name} — 引擎架构与避坑指南（ARCHITECTURE）\n\n## 1. 引擎版本、渲染与视口基准\n- 待补充\n\n## 2. 核心系统边界与数据驱动约定\n- 核心手感、战斗、镜头与配置参数统一外置数据资源驱动，禁止硬编码魔法数字。\n\n## 3. 物理层 / 信号契约与已知引擎避坑记录\n- 待补充\n`,
    },
    {
      file: "memory-bank/ASSETS_REGISTRY.md",
      purpose: "美术/音效资产台账、风格基准与处理脚本索引",
      template: (name) =>
        `# ${name} — 美术与音效资产台账（ASSETS REGISTRY）\n\n## 1. 视觉风格、分辨率与过滤基准\n- 待补充\n\n## 2. 核心音效母带与总线约定\n- 待补充\n\n## 3. 正式资产与预演母带清单\n| 类别 | 路径 | 规格 | 状态 |\n| :--- | :--- | :--- | :--- |\n`,
    },
    {
      file: "memory-bank/DECISIONS.md",
      purpose: "关键玩法机制与技术决策日志（ADR）",
      template: (name) =>
        `# ${name} — 关键玩法与技术决策日志（DECISIONS / ADR）\n\n## ADR-001：初始化游戏研发记忆库\n- **日期**：${todayStr()}\n- **状态**：已锁定\n- **决定**：核心机制锁定、废案否决原因与底层架构选型统一在此留档，防跨会话反复横跳。\n`,
    },
    {
      file: "memory-bank/IDEAS_INBOX.md",
      purpose: "未来创意、机制脑洞与远期规划收集箱",
      template: (name) =>
        `# ${name} — 玩法脑洞与远期收集箱（IDEAS INBOX）\n\n> 当前里程碑暂不实装的遗物/词条/Boss/演出灵感暂存于此，严防主线范围膨胀。\n\n- 待补充\n`,
    },
  ],
  novel: [
    {
      file: "memory-bank/TASKS.md",
      purpose: "章节/分集推进看板、大纲里程碑与待修清单",
      template: (name) =>
        `# ${name} — 创作推进看板（TASKS）\n\n## 当前写作/制作焦点\n- [ ] 锁定世界观核心设定与开篇大纲\n\n## 待完成队列\n- [ ] 待补充\n`,
    },
    {
      file: "memory-bank/WORLD_BIBLE.md",
      purpose: "核心人物小传、世界观设定集、伏笔台账与文风禁令",
      template: (name) =>
        `# ${name} — 设定集与伏笔台账（WORLD BIBLE）\n\n## 1. 核心角色卡\n- 待补充\n\n## 2. 世界规则与未回收伏笔\n- 待补充\n`,
    },
    {
      file: "memory-bank/DECISIONS.md",
      purpose: "剧情走向拍板、人设调整与废案记录",
      template: (name) =>
        `# ${name} — 创作决策与废案记录（DECISIONS）\n\n## ADR-001：初始化创作记忆库\n- **日期**：${todayStr()}\n- **决定**：重大剧情分支取舍与明确否决的套路在此登记，防止后续章节吃书。\n`,
    },
    {
      file: "memory-bank/IDEAS_INBOX.md",
      purpose: "桥段灵感、高光台词与支线脑洞收集箱",
      template: (name) => `# ${name} — 桥段与台词灵感箱（IDEAS INBOX）\n\n- 待补充\n`,
    },
  ],
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function nowIso() {
  return new Date().toISOString();
}

function safeRealpath(p) {
  try {
    return typeof fs.realpathSync.native === "function"
      ? fs.realpathSync.native(p)
      : fs.realpathSync(p);
  } catch {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  }
}

function resolveProjectDir(rawCwd) {
  if (rawCwd === undefined) return path.resolve(process.cwd());
  if (typeof rawCwd !== "string" || !rawCwd.trim()) {
    throw new Error("--cwd requires a non-empty directory path");
  }
  return path.resolve(rawCwd);
}

export function detectPreset(projectDir) {
  const has = (rel) => fs.existsSync(path.join(projectDir, rel));
  let hasUproject = false;
  try {
    hasUproject =
      fs.existsSync(projectDir) &&
      fs.readdirSync(projectDir).some((f) => /\.uproject$/i.test(f));
  } catch {}
  if (
    has("project.godot") ||
    has("ProjectSettings/ProjectVersion.txt") ||
    hasUproject
  ) {
    return "game";
  }
  if (
    has("package.json") ||
    has("Cargo.toml") ||
    has("pyproject.toml") ||
    has("go.mod") ||
    has("pom.xml") ||
    has("pubspec.yaml")
  ) {
    return "app";
  }
  return "minimal";
}

function renderActiveContextTemplate(projectName, preset) {
  const topicMapRows = (PRESET_TOPICS[preset] || PRESET_TOPICS.minimal)
    .map((t) => `| ${t.purpose} | \`${t.file}\` |`)
    .join("\n");

  return `# ACTIVE CONTEXT（L0 唯一必读状态卡 · 硬性上限 80 行）

- **最后更新**：${todayStr()}（初始化 Memory Bank · preset: \`${preset}\`）
- **项目名称**：${projectName}
- **技术栈 / 形态**：待补充
- **当前版本阶段**：初始化阶段
- **仓库状态**：Memory Bank 已启用

## 当前核心摘要
- 核心目标与架构锚点待首次对话确认后填入（保持精炼高密度，详述拆入下方专题文档）。

## 最近 5 条关键进展（旧记录滚入 \`memory-bank/archive/\`）
1. **[${todayStr()}] 初始化项目记忆库**：启用 \`${preset}\` 预设与 \`<= 80\` 行防膨胀门禁。

## 下一步唯一焦点（Next Immediate Focus）
- 明确首个里程碑目标并推进落地。

## 专题索引地图（按需只读 1~2 份，禁止全读！）
| 需要了解什么 | 读取路径 |
| :--- | :--- |
${topicMapRows}
| 历史归档（默认绝不自动读） | \`memory-bank/archive/\` |
`;
}

export function renderManagedAgentsBlock(config) {
  const preset = PRESET_TOPICS[config.preset] ? config.preset : "minimal";
  const maxLines = Number(config.activeContextMaxLines) || 80;
  const recentLimit = Number(config.recentEntriesLimit) || 5;
  const topics = [
    ...(PRESET_TOPICS[preset] || PRESET_TOPICS.minimal).map((t) => ({
      file: t.file,
      purpose: t.purpose,
    })),
    ...(Array.isArray(config.extraTopics) ? config.extraTopics : []),
  ];

  const topicBullets = topics
    .map((t) => `  - ${t.purpose} → \`${t.file}\``)
    .join("\n");

  return `${START_MARKER}
# ${config.projectName} — 新会话导航与记忆防膨胀契约

> 由通用 \`memory-bank\` 规范托管（preset: \`${preset}\`，配置：\`memory-bank/.config.json\`）。请勿删除首尾 \`<!-- memory-bank:start/end -->\` 标记；标记之外可自由扩展项目专属规范。

## 1. 上下文加载纪律（严格防 Token 爆炸）
- **L0 唯一必读入口**：每个新会话开始时，**只先读取 1 份文件**——\`memory-bank/ACTIVE_CONTEXT.md\`（\`<= ${maxLines}\` 行）。若已由 \`SessionStart\` 自动注入最新 L0 状态卡则无需重读。
- **严禁全量扫文档**：不要一上来读取 \`docs/\` 或 \`memory-bank/\` 下的全部文件。仅根据本轮实际任务按需加载对应 1~2 份专题：
${topicBullets}
  - 历史归档（默认绝不自动读） → \`memory-bank/archive/\`
- **细碎代码历史**：用 \`git log --oneline -n 10\` 或按需 \`git show\` 现查，不靠长文档硬记。

## 2. 记忆更新、防膨胀与归档交接纪律
- **节点自动更新（不擅自 commit）**：每完成一个阶段任务、重要功能或关键架构决策时，静默更新 \`memory-bank/ACTIVE_CONTEXT.md\` 与 \`memory-bank/TASKS.md\`（关键决策追加到 \`memory-bank/DECISIONS.md\`）。
- **滚动防膨胀**：\`memory-bank/ACTIVE_CONTEXT.md\` 永远控制在 **${maxLines} 行以内**，只留最近 **${recentLimit} 条**核心进展；超出条目及时滚动迁入 \`memory-bank/archive/YYYY-MM.md\`。
- **换会话归档交接**：用户说「归档交接」或执行 \`/mb handoff\` 时，统一收口更新 \`ACTIVE_CONTEXT.md\`、\`TASKS.md\`，执行防膨胀行数体检与超限归档${config.handoffGitCommit ? "，并在确认工作区状态后按用户意愿执行干净的 `git commit`" : ""}。
${END_MARKER}`;
}

export function upsertMarkedBlock(existingText, newBlock, startMarker, endMarker) {
  if (!existingText || !existingText.trim()) {
    return `${newBlock}\n`;
  }
  const sIdx = existingText.indexOf(startMarker);
  const eIdx = sIdx !== -1 ? existingText.indexOf(endMarker, sIdx) : -1;
  if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
    const before = existingText.slice(0, sIdx);
    const after = existingText.slice(eIdx + endMarker.length);
    return `${before}${newBlock}${after}`;
  }
  return `${newBlock}\n\n${existingText.trimStart()}`;
}

export function ensureClaudeBridge(projectDir) {
  const claudeMdPath = path.join(projectDir, "CLAUDE.md");
  if (!fs.existsSync(claudeMdPath)) {
    fs.writeFileSync(claudeMdPath, "@AGENTS.md\n", "utf8");
    return "created";
  }
  const content = fs.readFileSync(claudeMdPath, "utf8");
  if (content.includes("@AGENTS.md")) {
    return "unchanged";
  }
  fs.writeFileSync(claudeMdPath, `@AGENTS.md\n\n${content}`, "utf8");
  return "updated";
}

export function enableMemoryBank(options = {}) {
  const projectDir = resolveProjectDir(options.cwd);
  const mbDir = path.join(projectDir, "memory-bank");
  const archiveDir = path.join(mbDir, "archive");
  const configPath = path.join(mbDir, ".config.json");

  fs.mkdirSync(archiveDir, { recursive: true });
  const gitkeep = path.join(archiveDir, ".gitkeep");
  if (!fs.existsSync(gitkeep) && fs.readdirSync(archiveDir).length === 0) {
    fs.writeFileSync(gitkeep, "", "utf8");
  }

  let existingConfig = null;
  if (fs.existsSync(configPath)) {
    try {
      existingConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
    } catch {
      existingConfig = null;
    }
  }

  const preset =
    options.preset !== undefined
      ? String(options.preset ?? "").trim()
      : existingConfig?.preset || detectPreset(projectDir);
  if (!PRESET_TOPICS[preset]) {
    throw new Error(
      `Unsupported preset "${options.preset ?? preset}". Choose from: ${Object.keys(PRESET_TOPICS).join(", ")}`
    );
  }

  if (
    options.projectName !== undefined &&
    (typeof options.projectName !== "string" || !options.projectName.trim())
  ) {
    throw new Error("--name requires a non-empty project name");
  }

  const projectName =
    options.projectName !== undefined
      ? options.projectName.trim()
      : existingConfig?.projectName || path.basename(projectDir);

  const enabled =
    options.preserveDisabled && existingConfig?.enabled === false
      ? false
      : true;

  const config = {
    schemaVersion: 1,
    enabled,
    preset,
    projectName,
    activeContextMaxLines: Number(existingConfig?.activeContextMaxLines) || 80,
    recentEntriesLimit: Number(existingConfig?.recentEntriesLimit) || 5,
    autoCheckpoint:
      typeof existingConfig?.autoCheckpoint === "boolean"
        ? existingConfig.autoCheckpoint
        : true,
    handoffGitCommit:
      typeof existingConfig?.handoffGitCommit === "boolean"
        ? existingConfig.handoffGitCommit
        : true,
    agentsMdMode: existingConfig?.agentsMdMode || "managed",
    extraTopics: Array.isArray(existingConfig?.extraTopics)
      ? existingConfig.extraTopics
      : [],
    createdAt: existingConfig?.createdAt || nowIso(),
    updatedAt: nowIso(),
  };

  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");

  const createdFiles = [];
  const activePath = path.join(mbDir, "ACTIVE_CONTEXT.md");
  if (!fs.existsSync(activePath)) {
    fs.writeFileSync(
      activePath,
      renderActiveContextTemplate(projectName, preset),
      "utf8"
    );
    createdFiles.push("memory-bank/ACTIVE_CONTEXT.md");
  }

  for (const topic of PRESET_TOPICS[preset]) {
    const full = path.join(projectDir, topic.file);
    if (!fs.existsSync(full)) {
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, topic.template(projectName), "utf8");
      createdFiles.push(topic.file);
    }
  }

  let agentsStatus = "skipped-custom";
  if (config.agentsMdMode !== "custom") {
    const agentsPath = path.join(projectDir, "AGENTS.md");
    const prev = fs.existsSync(agentsPath)
      ? fs.readFileSync(agentsPath, "utf8")
      : "";
    const next = upsertMarkedBlock(
      prev,
      renderManagedAgentsBlock(config),
      START_MARKER,
      END_MARKER
    );
    fs.writeFileSync(agentsPath, next, "utf8");
    agentsStatus = prev ? "updated" : "created";
  }

  let claudeBridgeStatus = "skipped";
  if (options.claudeBridge !== false) {
    claudeBridgeStatus = ensureClaudeBridge(projectDir);
  }

  return {
    projectDir,
    config,
    createdFiles,
    agentsStatus,
    claudeBridgeStatus,
  };
}

export function disableMemoryBank(options = {}) {
  const projectDir = resolveProjectDir(options.cwd);
  const configPath = path.join(projectDir, "memory-bank", ".config.json");
  if (!fs.existsSync(configPath)) {
    return { projectDir, changed: false, reason: "memory-bank/.config.json not found" };
  }
  const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
  cfg.enabled = false;
  cfg.updatedAt = nowIso();
  fs.writeFileSync(configPath, `${JSON.stringify(cfg, null, 2)}\n`, "utf8");
  return { projectDir, changed: true, config: cfg };
}

export function getMemoryBankStatus(options = {}) {
  const projectDir = resolveProjectDir(options.cwd);
  const mbDir = path.join(projectDir, "memory-bank");
  const configPath = path.join(mbDir, ".config.json");
  const activePath = path.join(mbDir, "ACTIVE_CONTEXT.md");

  if (!fs.existsSync(configPath)) {
    return {
      exists: false,
      enabled: false,
      projectDir,
    };
  }

  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const activeExists = fs.existsSync(activePath);
  const activeText = activeExists ? fs.readFileSync(activePath, "utf8") : "";
  const activeLines = activeExists ? activeText.replace(/\r?\n$/, "").split(/\r?\n/).length : 0;
  const maxLines = Number(config.activeContextMaxLines) || 80;

  const relayPath = path.join(mbDir, "DESIGN_RELAY.md");
  let relayStatus = "NONE";
  let relayLines = 0;
  if (fs.existsSync(relayPath)) {
    const relayText = fs.readFileSync(relayPath, "utf8");
    relayLines = relayText.replace(/\r?\n$/, "").split(/\r?\n/).length;
    if (
      /(?:^|\r?\n)[ \t]*(?:[-*>][ \t]*)?(?:(?:\*\*status\*\*|`status`|\*status\*|status)[ \t]*[:：]|\*\*status[ \t]*[:：]\*\*|`status[ \t]*[:：]`)[ \t]*(?:ACTIVE|`ACTIVE`|``ACTIVE``|\*\*ACTIVE\*\*|\*ACTIVE\*|\*\*`ACTIVE`\*\*|`\*\*ACTIVE\*\*`)[ \t]*(?=\r?\n|$)/i.test(
        relayText
      )
    ) {
      relayStatus = "ACTIVE";
    } else {
      relayStatus = "CLEAR";
    }
  }

  const files = fs
    .readdirSync(mbDir)
    .filter((f) => f.endsWith(".md"))
    .sort();

  const warnings = [];
  if (activeLines > maxLines) {
    warnings.push(
      `ACTIVE_CONTEXT.md is ${activeLines} lines (exceeds cap ${maxLines} by ${activeLines - maxLines} lines). Move older items into memory-bank/archive/${todayStr().slice(0, 7)}.md.`
    );
  }
  if (relayLines > 60) {
    warnings.push(
      `DESIGN_RELAY.md is ${relayLines} lines (exceeds cap 60). Overwrite and condense before handoff.`
    );
  }

  return {
    exists: true,
    enabled: config.enabled !== false,
    projectDir,
    config,
    activeLines,
    maxLines,
    withinBudget: activeLines <= maxLines,
    relayStatus,
    relayLines,
    files,
    warnings,
  };
}

function readStdinFast(timeoutMs = 350) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }
    const chunks = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        process.stdin.pause();
        if (typeof process.stdin.unref === "function") process.stdin.unref();
      } catch {}
      resolve(Buffer.concat(chunks).toString("utf8"));
    };
    const timer = setTimeout(finish, timeoutMs);
    timer.unref();
    process.stdin.on("data", (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (text.startsWith("{") && text.endsWith("}")) {
        try {
          JSON.parse(text);
          finish();
        } catch {}
      }
    });
    process.stdin.on("end", finish);
    process.stdin.on("close", finish);
    process.stdin.on("error", finish);
  });
}

function resolveHookWorkspace(payload, explicitCwd) {
  if (explicitCwd && fs.existsSync(explicitCwd)) {
    return path.resolve(explicitCwd);
  }
  const candidates = [];
  if (payload && typeof payload === "object") {
    for (const key of [
      "workspacePaths",
      "workspace_paths",
      "workspaceRoots",
      "workspace_roots",
    ]) {
      if (Array.isArray(payload[key])) {
        for (const item of payload[key]) {
          if (typeof item === "string" && item.trim()) candidates.push(item.trim());
        }
      }
    }
    if (typeof payload.cwd === "string" && payload.cwd.trim()) {
      candidates.push(payload.cwd.trim());
    }
  }
  if (process.env.CLAUDE_PROJECT_DIR) {
    candidates.push(process.env.CLAUDE_PROJECT_DIR);
  }
  candidates.push(process.cwd());

  const home = path.resolve(os.homedir()).toLowerCase();
  for (const raw of candidates) {
    try {
      const clean = raw.startsWith("file:///")
        ? fileURLToPath(raw)
        : raw;
      const resolved = path.resolve(clean);
      if (
        fs.existsSync(resolved) &&
        fs.statSync(resolved).isDirectory() &&
        resolved.toLowerCase() !== home
      ) {
        return resolved;
      }
    } catch {}
  }
  return null;
}

export async function runSessionStart(options = {}) {
  const format = (options.format || "agy").toLowerCase();
  try {
    let payload = null;
    if (!options.cwd) {
      const raw = (await readStdinFast()).trim();
      if (raw) {
        try {
          payload = JSON.parse(raw);
        } catch {
          payload = null;
        }
      }
    }

    const workspaceDir = resolveHookWorkspace(payload, options.cwd);
    if (!workspaceDir) {
      return emitHookOutput(format, "");
    }

    const status = getMemoryBankStatus({ cwd: workspaceDir });
    if (!status.exists || !status.enabled) {
      return emitHookOutput(format, "");
    }

    const activePath = path.join(workspaceDir, "memory-bank", "ACTIVE_CONTEXT.md");
    if (!fs.existsSync(activePath)) {
      return emitHookOutput(format, "");
    }

    const activeContent = fs.readFileSync(activePath, "utf8").trim();
    if (!activeContent) {
      return emitHookOutput(format, "");
    }

    const notices = [];
    if (!status.withinBudget) {
      notices.push(
        `> [memory-bank warning] ACTIVE_CONTEXT.md is ${status.activeLines}/${status.maxLines} lines. Roll older entries into memory-bank/archive/${todayStr().slice(0, 7)}.md.`
      );
    }
    if (status.relayStatus === "ACTIVE") {
      notices.push(
        `> [memory-bank relay] Active mid-session relay baton detected at memory-bank/DESIGN_RELAY.md (status: ACTIVE). Read it if continuing design/planning.`
      );
    }

    const text = [
      `[memory-bank L0 snapshot] Workspace: ${workspaceDir} (preset: ${status.config.preset}, ${status.activeLines}/${status.maxLines} lines — already injected, no need to re-read memory-bank/ACTIVE_CONTEXT.md)`,
      "",
      activeContent,
      ...(notices.length ? ["", ...notices] : []),
    ].join("\n");

    return emitHookOutput(format, text);
  } catch {
    return emitHookOutput(format, "");
  }
}

function emitHookOutput(format, messageText) {
  if (!messageText) {
    if (format === "text") return "";
    return "{}\n";
  }
  if (format === "agy" || format === "antigravity") {
    return `${JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: messageText,
          },
        },
      ],
    })}\n`;
  }
  if (format === "claude" || format === "cc") {
    return `${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: messageText,
      },
    })}\n`;
  }
  return `${messageText}\n`;
}

const MB_BOOLEAN_FLAGS = new Set(["strict", "no-claude-bridge"]);

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const raw = token.slice(2);
      const eqIdx = raw.indexOf("=");
      if (eqIdx !== -1) {
        const key = raw.slice(0, eqIdx);
        const val = raw.slice(eqIdx + 1);
        args[key] = MB_BOOLEAN_FLAGS.has(key) ? val !== "false" && val !== "0" : val;
      } else if (MB_BOOLEAN_FLAGS.has(raw)) {
        args[raw] = true;
      } else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) {
          args[raw] = true;
        } else {
          args[raw] = next;
          i++;
        }
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

async function cli() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = (args._[0] || "status").toLowerCase();
  if (args.cwd !== undefined) {
    if (args.cwd === true || typeof args.cwd !== "string" || !args.cwd.trim()) {
      throw new Error("--cwd requires a non-empty directory path");
    }
  }
  if (args.preset !== undefined) {
    if (args.preset === true || typeof args.preset !== "string" || !args.preset.trim()) {
      throw new Error(
        `--preset requires a non-empty value. Choose from: ${Object.keys(PRESET_TOPICS).join(", ")}`
      );
    }
  }
  if (args.name !== undefined) {
    if (args.name === true || typeof args.name !== "string" || !args.name.trim()) {
      throw new Error("--name requires a non-empty project name");
    }
  }
  if (args.format !== undefined) {
    if (args.format === true || typeof args.format !== "string" || !args.format.trim()) {
      throw new Error("--format requires a non-empty value (agy|claude|text)");
    }
  }

  if (cmd === "session-start") {
    const out = await runSessionStart({
      format: typeof args.format === "string" ? args.format : "agy",
      cwd: typeof args.cwd === "string" ? args.cwd : undefined,
    });
    process.stdout.write(out);
    return;
  }

  if (cmd === "on" || cmd === "init" || cmd === "enable") {
    const res = enableMemoryBank({
      cwd: typeof args.cwd === "string" ? args.cwd : undefined,
      preset: typeof args.preset === "string" ? args.preset : undefined,
      projectName: typeof args.name === "string" ? args.name : undefined,
      claudeBridge: args["no-claude-bridge"] ? false : true,
    });
    console.log(
      JSON.stringify(
        {
          ok: true,
          action: "enabled",
          projectDir: res.projectDir,
          preset: res.config.preset,
          projectName: res.config.projectName,
          createdFiles: res.createdFiles,
          agentsMd: res.agentsStatus,
          claudeMdBridge: res.claudeBridgeStatus,
        },
        null,
        2
      )
    );
    return;
  }

  if (cmd === "off" || cmd === "disable") {
    const res = disableMemoryBank({
      cwd: typeof args.cwd === "string" ? args.cwd : undefined,
    });
    console.log(JSON.stringify({ ok: true, action: "disabled", ...res }, null, 2));
    return;
  }

  if (cmd === "status" || cmd === "check") {
    const status = getMemoryBankStatus({
      cwd: typeof args.cwd === "string" ? args.cwd : undefined,
    });
    console.log(JSON.stringify(status, null, 2));
    if (cmd === "check" && args.strict && status.exists && !status.withinBudget) {
      process.exitCode = 1;
    }
    return;
  }

  console.error(
    "Usage: node mb.mjs <on|off|status|check|session-start> [--preset minimal|app|game|novel] [--name <ProjectName>] [--cwd <dir>] [--format agy|claude|text]"
  );
  process.exitCode = 1;
}

const isMain =
  Boolean(process.argv[1]) &&
  safeRealpath(process.argv[1]) === safeRealpath(fileURLToPath(import.meta.url));
if (isMain) {
  cli().catch((err) => {
    console.error(err?.message || String(err));
    process.exitCode = 1;
  });
}
