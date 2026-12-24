#!/usr/bin/env node
/**
 * Relay Kit — Game Studio Dual-Window Workflow Bootstrapper CLI (zero dependencies)
 *
 * Scaffolds or updates a game project with:
 * - O(1) Memory Bank (preset: "game") + memory-bank/DESIGN_RELAY.md (status: CLEAR)
 * - docs/design/00_DESIGN_SESSION_PROTOCOL.md & docs/ASSET_PIPELINE_SOP.md
 * - AGENTS.md Auto-Triage + Elastic Window Circuit Breaker + Engine Profile QA gates
 * - CLAUDE.md -> @AGENTS.md 1-line bridge (zero duplicate token bloat)
 * - Self-contained project skills (.agents/skills + .claude/skills): game-director, game-dev, design-relay
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const PROJECT_SKILLS = ["game-director", "game-dev", "design-relay"];
const STAMP_FILE = ".relay-kit-stamp.json";

const GK_START = "<!-- game-kit:start -->";
const GK_END = "<!-- game-kit:end -->";

function detectEngine(projectDir) {
  if (fs.existsSync(path.join(projectDir, "project.godot"))) return "godot4";
  if (fs.existsSync(path.join(projectDir, "ProjectSettings", "ProjectVersion.txt"))) return "unity";
  if (fs.existsSync(path.join(projectDir, "package.json"))) return "web-game";
  return "godot4";
}

function readKitVersion() {
  const candidates = [
    path.resolve(SKILL_ROOT, "..", "..", "package.json"),
    path.resolve(SKILL_ROOT, ".relay-kit.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        const j = JSON.parse(fs.readFileSync(p, "utf8"));
        if (j.version) return String(j.version);
      } catch {}
    }
  }
  return "1.0.0";
}

function loadEngineProfile(engine) {
  const normalized = ["godot4", "unity", "web-game"].includes(engine)
    ? engine
    : "godot4";
  const p = path.join(SKILL_ROOT, "profiles", `${normalized}.md`);
  return {
    engine: normalized,
    body: fs.readFileSync(p, "utf8").trim(),
  };
}

function renderGameKitAgentsBlock(engine, engineBody) {
  return `${GK_START}
## 3. 零命令自动分诊路由（Auto-Triage）与弹性换窗熔断契约

为免去制作人每次开口前纠结“该敲 \`/game-director\` 还是 \`/game-dev\`”的心智负担，所有新会话按以下三级规则自动挂挡（跨 AI 工具行为完全统一）：

1. **显式斜杠命令优先（强制锁）**：
   - 输入 \`/game-director\` → 立即读取并严格执行 \`.agents/skills/game-director/SKILL.md\`（100% 锁死零代码只读推演）；
   - 输入 \`/game-dev\`（或粘贴《开发会话开工提示词》） → 立即读取并执行 \`.agents/skills/game-dev/SKILL.md\`（完整代码/场景/测试施工）；
   - 输入 \`/design-relay\` → 立即读取并执行 \`.agents/skills/design-relay/SKILL.md\`（覆写压缩 \`<=60\` 行中途换窗/跨工具交接棒）。
2. **无命令直接说话（默认零摩擦入口 → AI 首轮只读自动分诊）**：
   - 当制作人未输入斜杠命令直接表达灵感、吐槽、需求或 Bug 时，**严禁未经预检盲目改代码，也严禁反问“你想进哪个模式”**；AI 必须在首轮先做只读影响面与歧义度预检，并自动加载对应 \`SKILL.md\`：
     - **自动挂入 \`game-dev\` 轻量快修挡**（需同时满足 3 条）：① 意图 100% 明确无设计分歧；② 影响面 \`<= 3\` 个文件；③ 不破坏既有核心架构或测试契约 → 直接读取 \`.agents/skills/game-dev/SKILL.md\` 动手改完、跑通回归验绿、静默同步 \`ACTIVE_CONTEXT.md\` 并附极简实机验收点。
     - **自动挂入 \`game-director\` 只读策划挡**（命中任一即触发）：涉及 \`0→1\` 立项构想、玩法/手感/画风脑暴、新模块/新资产管线，或“表面像小改，但只读预检发现牵连 \`> 3\` 个文件 / 存在 2 种以上体感路线 / 冲突既有断言” → **立即踩刹车锁死零代码只读**，读取 \`.agents/skills/game-director/SKILL.md\`，透明说明预检发现并按单分支方案供制作人拍板。
   - **口语→专业术语双轨透镜（Reframe Lens）**：仅在探讨主观模糊体感/画风/爽点表述时，用 1~2 行映射对应游戏工业机制（高歧义则列 2~3 个具象方向供选）；明确修 Bug 或执行指令时 100% 静默零废话。
3. **弹性换窗熔断线（守住施工上下文 100% 纯净度）**：
   - **短平快同窗顺手落锤**：若自动进入策划讨论后 **\`<= 2\` 轮即拍板定案**，且最终改动 **\`<= 3\` 个文件、零废案污染**，可询问制作人确认后在当前窗直接切换 \`game-dev\` 快修挡改完；
   - **长讨论 / 大改动强制换窗熔断**：凡讨论已超过 **\`3\` 轮来回拉扯**（出现过被否决废案或多方案博弈），或改动涉及 **\`> 3\` 个文件 / 新系统 / 批量资产提取**，**严禁在当前窗写代码**！定稿写入 \`docs/design/*.md\` 后，输出跨工具《开发会话开工提示词》（并同步 \`ACTIVE_CONTEXT.md\`），由制作人开全新窗口（或切换其他 AI 工具）纯净落地。

## 4. 通用工程防偷懒门禁与引擎底座规范（Profile: \`${engine}\`）

1. **预演母带落盘铁律**：凡生成的概念图、透明母版（\`previs/greenscreen/\`）、精剪音频母带（\`previs/audio/\`）与实机验收拼图（\`previs/sheets/\`），必须第一时间归档至项目内 \`previs/\`，严禁只留在系统临时目录；大体积视频（\`previs/*.mp4\`）与 \`.tmp/\` 保持 Git 忽略。
2. **禁止首版自夸与诚实多模态门禁**：交付后主动附极简实机验收表（**怎么按 → 预期看到什么 → 重点挑什么刺**）；探讨设计发现易退化无聊或产能失控的假设必须直接泼冷水反驳并给替代方案；具备看图能力时必须亲眼放大挑刺返工后再交付，纯文本模型会话严禁编造已看图谎言（须跑通定量断言并显式标注待目检拼图路径）。

${engineBody}
${GK_END}`;
}

function appendMarkedSection(existingText, block, startMarker, endMarker) {
  if (!existingText || !existingText.trim()) {
    return `${block}\n`;
  }
  const sIdx = existingText.indexOf(startMarker);
  const eIdx = existingText.indexOf(endMarker);
  if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
    return `${existingText.slice(0, sIdx)}${block}${existingText.slice(eIdx + endMarker.length)}`;
  }
  return `${existingText.trimEnd()}\n\n${block}\n`;
}

function ensureGitignoreEntries(projectDir, entries) {
  const giPath = path.join(projectDir, ".gitignore");
  const existing = fs.existsSync(giPath) ? fs.readFileSync(giPath, "utf8") : "";
  const lines = new Set(existing.split(/\r?\n/).map((l) => l.trim()));
  const toAdd = entries.filter((e) => !lines.has(e));
  if (toAdd.length === 0) return false;
  const prefix = existing && !existing.endsWith("\n") ? "\n" : "";
  const header = existing.includes("# relay-kit") ? "" : "# relay-kit\n";
  fs.writeFileSync(giPath, `${existing}${prefix}${header}${toAdd.join("\n")}\n`, "utf8");
  return true;
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function installProjectSkills(projectDir, options = {}) {
  const version = readKitVersion();
  const containers = [
    path.join(projectDir, ".agents", "skills"),
    path.join(projectDir, ".claude", "skills"),
  ];
  const results = [];

  for (const baseDir of containers) {
    const relContainer = path.relative(projectDir, baseDir).split(path.sep).join("/");
    for (const skillName of PROJECT_SKILLS) {
      const srcDir = path.join(SKILL_ROOT, "project-skills", skillName);
      const destDir = path.join(baseDir, skillName);
      const stampPath = path.join(destDir, STAMP_FILE);
      const skillMdPath = path.join(destDir, "SKILL.md");

      if (fs.existsSync(skillMdPath) && !options.force) {
        if (!fs.existsSync(stampPath)) {
          results.push({
            target: `${relContainer}/${skillName}`,
            status: "skipped-custom-existing",
          });
          continue;
        }
        try {
          const stamp = JSON.parse(fs.readFileSync(stampPath, "utf8"));
          if (stamp.ejected) {
            results.push({
              target: `${relContainer}/${skillName}`,
              status: "skipped-ejected",
            });
            continue;
          }
        } catch {}
        if (!options.update) {
          results.push({
            target: `${relContainer}/${skillName}`,
            status: "unchanged",
          });
          continue;
        }
      }

      copyDirRecursive(srcDir, destDir);
      fs.writeFileSync(
        stampPath,
        `${JSON.stringify(
          {
            managedBy: "relay-kit",
            version,
            ejected: false,
            updatedAt: new Date().toISOString(),
          },
          null,
          2
        )}\n`,
        "utf8"
      );
      results.push({
        target: `${relContainer}/${skillName}`,
        status: options.update ? "updated" : "installed",
      });
    }
  }
  return results;
}

async function loadMbModule() {
  const candidates = [
    path.resolve(SKILL_ROOT, "..", "mb", "scripts", "mb.mjs"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return import(pathToFileUrlHref(c));
    }
  }
  throw new Error(
    "Sibling skill 'mb' not found at ../mb/scripts/mb.mjs. Please ensure both 'mb' and 'game-kit' skills are installed together."
  );
}

function pathToFileUrlHref(filePath) {
  const resolved = path.resolve(filePath).replace(/\\/g, "/");
  return resolved.startsWith("/") ? `file://${resolved}` : `file:///${resolved}`;
}

export async function initGameKit(options = {}) {
  const projectDir = path.resolve(options.cwd || process.cwd());
  const projectName = options.projectName || path.basename(projectDir);
  const rawEngine = options.engine || detectEngine(projectDir);
  const { engine, body: engineBody } = loadEngineProfile(rawEngine);

  const mb = await loadMbModule();
  const mbRes = mb.enableMemoryBank({
    cwd: projectDir,
    preset: "game",
    projectName,
    claudeBridge: options.claudeBridge !== false,
  });

  // Ensure DESIGN_RELAY.md exists in CLEAR state (<= 12 lines)
  const relayPath = path.join(projectDir, "memory-bank", "DESIGN_RELAY.md");
  const createdDocs = [];
  if (!fs.existsSync(relayPath)) {
    fs.writeFileSync(
      relayPath,
      `# DESIGN RELAY（策划中途换窗 / 跨工具交接棒 · 硬性上限 60 行）\n\n- **status**: CLEAR\n- **updated_at**: ${new Date().toISOString().slice(0, 10)}\n- **说明**：当前无未完半截策划讨论。若聊到一半需换新窗口或切换 AI 工具续聊，执行 \`/design-relay\` 覆写本文件。\n`,
      "utf8"
    );
    createdDocs.push("memory-bank/DESIGN_RELAY.md");
  }

  // Scaffold docs/design/00_DESIGN_SESSION_PROTOCOL.md & docs/ASSET_PIPELINE_SOP.md if missing
  const protocolPath = path.join(
    projectDir,
    "docs",
    "design",
    "00_DESIGN_SESSION_PROTOCOL.md"
  );
  if (!fs.existsSync(protocolPath)) {
    fs.mkdirSync(path.dirname(protocolPath), { recursive: true });
    const tpl = fs
      .readFileSync(
        path.join(SKILL_ROOT, "templates", "00_DESIGN_SESSION_PROTOCOL.md"),
        "utf8"
      )
      .replaceAll("{{PROJECT_NAME}}", projectName)
      .replaceAll("{{ENGINE_PROFILE}}", engine);
    fs.writeFileSync(protocolPath, tpl, "utf8");
    createdDocs.push("docs/design/00_DESIGN_SESSION_PROTOCOL.md");
  }

  const sopPath = path.join(projectDir, "docs", "ASSET_PIPELINE_SOP.md");
  if (!fs.existsSync(sopPath)) {
    fs.mkdirSync(path.dirname(sopPath), { recursive: true });
    const tpl = fs
      .readFileSync(
        path.join(SKILL_ROOT, "templates", "ASSET_PIPELINE_SOP.md"),
        "utf8"
      )
      .replaceAll("{{PROJECT_NAME}}", projectName)
      .replaceAll("{{ENGINE_PROFILE}}", engine)
      .replaceAll("{{ENGINE_PROFILE_BODY}}", engineBody);
    fs.writeFileSync(sopPath, tpl, "utf8");
    createdDocs.push("docs/ASSET_PIPELINE_SOP.md");
  }

  // Scaffold previs/ and .tmp/
  for (const sub of ["greenscreen", "audio", "sheets"]) {
    fs.mkdirSync(path.join(projectDir, "previs", sub), { recursive: true });
  }
  fs.mkdirSync(path.join(projectDir, ".tmp"), { recursive: true });
  if (engine === "godot4") {
    for (const gdIgnoreTarget of [
      path.join(projectDir, "previs", ".gdignore"),
      path.join(projectDir, ".tmp", ".gdignore"),
    ]) {
      if (!fs.existsSync(gdIgnoreTarget)) {
        fs.writeFileSync(gdIgnoreTarget, "", "utf8");
      }
    }
  }
  ensureGitignoreEntries(projectDir, ["previs/*.mp4", ".tmp/"]);

  // Append/update game-kit Auto-Triage block in AGENTS.md unless custom mode or existing unmanaged Auto-Triage
  const agentsPath = path.join(projectDir, "AGENTS.md");
  let gameKitAgentsStatus = "skipped";
  if (mbRes.config.agentsMdMode !== "custom") {
    const currentAgents = fs.existsSync(agentsPath)
      ? fs.readFileSync(agentsPath, "utf8")
      : "";
    const hasUnmanagedAutoTriage =
      !currentAgents.includes(GK_START) &&
      currentAgents.includes("Auto-Triage") &&
      currentAgents.includes("/game-director");
    if (hasUnmanagedAutoTriage && !options.force) {
      gameKitAgentsStatus = "skipped-existing-custom-triage";
    } else {
      const updated = appendMarkedSection(
        currentAgents,
        renderGameKitAgentsBlock(engine, engineBody),
        GK_START,
        GK_END
      );
      fs.writeFileSync(agentsPath, updated, "utf8");
      gameKitAgentsStatus = "updated";
    }
  }

  const skillsResult = installProjectSkills(projectDir, {
    update: Boolean(options.update),
    force: Boolean(options.force),
  });

  return {
    ok: true,
    projectDir,
    projectName,
    engine,
    memoryBankCreated: mbRes.createdFiles,
    docsCreated: createdDocs,
    agentsMdGameKitBlock: gameKitAgentsStatus,
    claudeMdBridge: mbRes.claudeBridgeStatus,
    projectSkills: skillsResult,
  };
}

export function ejectGameKit(options = {}) {
  const projectDir = path.resolve(options.cwd || process.cwd());
  const containers = [
    path.join(projectDir, ".agents", "skills"),
    path.join(projectDir, ".claude", "skills"),
  ];
  const ejected = [];
  for (const base of containers) {
    for (const s of PROJECT_SKILLS) {
      const stampPath = path.join(base, s, STAMP_FILE);
      if (fs.existsSync(stampPath)) {
        const j = JSON.parse(fs.readFileSync(stampPath, "utf8"));
        j.ejected = true;
        j.ejectedAt = new Date().toISOString();
        fs.writeFileSync(stampPath, `${JSON.stringify(j, null, 2)}\n`, "utf8");
        ejected.push(path.relative(projectDir, path.join(base, s)).replace(/\\/g, "/"));
      }
    }
  }
  return { ok: true, projectDir, ejected };
}

export function statusGameKit(options = {}) {
  const projectDir = path.resolve(options.cwd || process.cwd());
  const protocolExists = fs.existsSync(
    path.join(projectDir, "docs", "design", "00_DESIGN_SESSION_PROTOCOL.md")
  );
  const sopExists = fs.existsSync(
    path.join(projectDir, "docs", "ASSET_PIPELINE_SOP.md")
  );
  const relayExists = fs.existsSync(
    path.join(projectDir, "memory-bank", "DESIGN_RELAY.md")
  );
  const skills = {};
  for (const s of PROJECT_SKILLS) {
    const ag = path.join(projectDir, ".agents", "skills", s, "SKILL.md");
    const stamp = path.join(projectDir, ".agents", "skills", s, STAMP_FILE);
    let mode = "missing";
    if (fs.existsSync(ag)) {
      if (!fs.existsSync(stamp)) {
        mode = "custom-unmanaged";
      } else {
        try {
          const j = JSON.parse(fs.readFileSync(stamp, "utf8"));
          mode = j.ejected ? `ejected (v${j.version})` : `managed (v${j.version})`;
        } catch {
          mode = "managed";
        }
      }
    }
    skills[s] = mode;
  }
  return {
    projectDir,
    detectedEngine: detectEngine(projectDir),
    protocolExists,
    sopExists,
    relayExists,
    skills,
  };
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t.startsWith("--")) {
      const k = t.slice(2);
      const n = argv[i + 1];
      if (!n || n.startsWith("--")) {
        args[k] = true;
      } else {
        args[k] = n;
        i++;
      }
    } else {
      args._.push(t);
    }
  }
  return args;
}

async function cli() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = (args._[0] || "status").toLowerCase();
  const cwd = typeof args.cwd === "string" ? args.cwd : undefined;

  if (cmd === "init" || cmd === "on" || cmd === "update") {
    const res = await initGameKit({
      cwd,
      engine: typeof args.engine === "string" ? args.engine : undefined,
      projectName: typeof args.name === "string" ? args.name : undefined,
      update: cmd === "update" || Boolean(args.update),
      force: Boolean(args.force),
      claudeBridge: args["no-claude-bridge"] ? false : true,
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === "eject") {
    console.log(JSON.stringify(ejectGameKit({ cwd }), null, 2));
    return;
  }

  if (cmd === "status") {
    console.log(JSON.stringify(statusGameKit({ cwd }), null, 2));
    return;
  }

  console.error(
    "Usage: node game-kit.mjs <init|status|update|eject> [--engine godot4|unity|web-game] [--name <GameName>] [--cwd <dir>] [--force]"
  );
  process.exitCode = 1;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  cli();
}
