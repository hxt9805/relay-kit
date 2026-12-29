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
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const SUPPORTED_ENGINES = ["godot4", "unity", "web-game", "generic"];
const PROJECT_SKILLS = ["game-director", "game-dev", "design-relay"];
const STAMP_FILE = ".relay-kit-stamp.json";

const GK_START = "<!-- game-kit:start -->";
const GK_END = "<!-- game-kit:end -->";

export function detectEngine(projectDir) {
  if (fs.existsSync(path.join(projectDir, "project.godot"))) return "godot4";
  if (fs.existsSync(path.join(projectDir, "ProjectSettings", "ProjectVersion.txt"))) {
    return "unity";
  }
  try {
    if (
      fs.existsSync(projectDir) &&
      fs.readdirSync(projectDir).some((f) => f.toLowerCase().endsWith(".uproject"))
    ) {
      return "generic";
    }
  } catch {}
  if (fs.existsSync(path.join(projectDir, "package.json"))) return "web-game";
  return "godot4";
}

function readValidStamp(stampPath) {
  if (!fs.existsSync(stampPath)) {
    return { state: "missing", stamp: null };
  }
  try {
    const j = JSON.parse(fs.readFileSync(stampPath, "utf8"));
    if (
      !j ||
      typeof j !== "object" ||
      Array.isArray(j) ||
      j.managedBy !== "relay-kit"
    ) {
      return { state: "invalid", stamp: null };
    }
    return { state: "valid", stamp: j };
  } catch {
    return { state: "invalid", stamp: null };
  }
}

function readSavedEngine(projectDir) {
  const agentsPath = path.join(projectDir, "AGENTS.md");
  if (fs.existsSync(agentsPath)) {
    try {
      const agentsText = fs.readFileSync(agentsPath, "utf8");
      const sIdx = agentsText.indexOf(GK_START);
      const eIdx = sIdx !== -1 ? agentsText.indexOf(GK_END, sIdx) : -1;
      if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
        const block = agentsText.slice(sIdx, eIdx);
        const m = block.match(/Profile:\s*`([a-z0-9-]+)`/i);
        if (m) {
          const found = m[1].toLowerCase();
          if (SUPPORTED_ENGINES.includes(found)) return found;
        }
      }
    } catch {}
  }
  const containers = [
    path.join(projectDir, ".agents", "skills"),
    path.join(projectDir, ".claude", "skills"),
  ];
  for (const base of containers) {
    for (const s of PROJECT_SKILLS) {
      const { state, stamp } = readValidStamp(path.join(base, s, STAMP_FILE));
      if (state === "valid" && typeof stamp.engine === "string") {
        const found = stamp.engine.toLowerCase();
        if (SUPPORTED_ENGINES.includes(found)) return found;
      }
    }
  }
  return null;
}

function readKitVersion() {
  const stampCandidate = path.resolve(SKILL_ROOT, ".relay-kit.json");
  if (fs.existsSync(stampCandidate)) {
    try {
      const j = JSON.parse(fs.readFileSync(stampCandidate, "utf8"));
      if (j && j.version && (!j.package || j.package === "relay-kit")) {
        return String(j.version);
      }
    } catch {}
  }
  const repoPkgCandidate = path.resolve(SKILL_ROOT, "..", "..", "package.json");
  if (fs.existsSync(repoPkgCandidate)) {
    try {
      const j = JSON.parse(fs.readFileSync(repoPkgCandidate, "utf8"));
      if (j && j.name === "relay-kit" && j.version) {
        return String(j.version);
      }
    } catch {}
  }
  return "1.1.0";
}

function loadEngineProfile(engine) {
  const normalized = String(engine ?? "").trim().toLowerCase();
  if (!SUPPORTED_ENGINES.includes(normalized)) {
    throw new Error(
      `Unsupported engine "${engine}". Supported: ${SUPPORTED_ENGINES.join(", ")}`
    );
  }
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
  const eIdx = sIdx !== -1 ? existingText.indexOf(endMarker, sIdx) : -1;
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

function resolveProjectDir(rawCwd) {
  if (rawCwd === undefined) return path.resolve(process.cwd());
  if (typeof rawCwd !== "string" || !rawCwd.trim()) {
    throw new Error("--cwd requires a non-empty directory path");
  }
  return path.resolve(rawCwd);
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

function pathExistsOrBrokenLink(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function isSymlinkEntry(p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function isBrokenLink(p) {
  try {
    const st = fs.lstatSync(p);
    return st.isSymbolicLink() && !fs.existsSync(p);
  } catch {
    return false;
  }
}

function safeRemoveEntry(targetPath) {
  try {
    const st = fs.lstatSync(targetPath);
    if (st.isSymbolicLink()) {
      try {
        fs.unlinkSync(targetPath);
        return;
      } catch {
        fs.rmdirSync(targetPath);
        return;
      }
    }
    fs.rmSync(targetPath, { recursive: true, force: true });
  } catch {}
}

function copyDirRecursive(src, dest) {
  if (isSymlinkEntry(dest)) {
    safeRemoveEntry(dest);
  }
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else {
      if (isSymlinkEntry(d)) {
        safeRemoveEntry(d);
      }
      fs.copyFileSync(s, d);
    }
  }
}

function normalizeForHash(buf) {
  if (buf.includes(0)) return buf;
  return Buffer.from(buf.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
}

function computeDirContentHash(dirPath) {
  if (!fs.existsSync(dirPath)) return null;
  const entries = [];
  const walk = (cur, relBase) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        if (rel === STAMP_FILE) continue;
        entries.push({ kind: "symlink", rel, full });
      } else if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile()) {
        if (rel === STAMP_FILE) continue;
        entries.push({ kind: "file", rel, full });
      }
    }
  };
  walk(dirPath, "");
  entries.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

  const hash = crypto.createHash("sha256");
  for (const item of entries) {
    if (item.kind === "symlink") {
      let target = "";
      try {
        target = fs.readlinkSync(item.full);
      } catch {}
      hash.update("symlink\0", "utf8");
      hash.update(item.rel, "utf8");
      hash.update("\0");
      hash.update(target, "utf8");
      hash.update("\0");
    } else {
      const data = normalizeForHash(fs.readFileSync(item.full));
      hash.update(item.rel, "utf8");
      hash.update("\0");
      hash.update(String(data.length), "utf8");
      hash.update("\0");
      hash.update(data);
      hash.update("\0");
    }
  }
  return hash.digest("hex");
}

function hasAnyEjectedSkill(projectDir) {
  const containers = [
    path.join(projectDir, ".agents", "skills"),
    path.join(projectDir, ".claude", "skills"),
  ];
  for (const base of containers) {
    for (const s of PROJECT_SKILLS) {
      const { state, stamp } = readValidStamp(path.join(base, s, STAMP_FILE));
      if (state === "valid" && stamp.ejected === true) return true;
    }
  }
  return false;
}

function installProjectSkills(projectDir, options = {}) {
  const version = readKitVersion();
  const containers = [
    path.join(projectDir, ".agents", "skills"),
    path.join(projectDir, ".claude", "skills"),
  ];
  const results = [];
  const legacyUpgraded = [];
  const localModified = [];
  const invalidStamps = [];

  const ejectedSkills = new Set();
  const customUnmanagedSkills = new Set();
  for (const baseDir of containers) {
    if (isBrokenLink(baseDir)) continue;
    for (const skillName of PROJECT_SKILLS) {
      const destDir = path.join(baseDir, skillName);
      if (isBrokenLink(destDir)) continue;
      const stampInfo = readValidStamp(path.join(destDir, STAMP_FILE));
      if (stampInfo.state === "valid" && stampInfo.stamp.ejected === true) {
        ejectedSkills.add(skillName);
      } else if (
        stampInfo.state === "missing" &&
        fs.existsSync(path.join(destDir, "SKILL.md"))
      ) {
        customUnmanagedSkills.add(skillName);
      }
    }
  }

  for (const baseDir of containers) {
    const relContainer = path.relative(projectDir, baseDir).split(path.sep).join("/");
    for (const skillName of PROJECT_SKILLS) {
      const srcDir = path.join(SKILL_ROOT, "project-skills", skillName);
      const destDir = path.join(baseDir, skillName);
      const stampPath = path.join(destDir, STAMP_FILE);
      const skillMdPath = path.join(destDir, "SKILL.md");
      const targetRel = `${relContainer}/${skillName}`;
      let isLegacyUpgrade = false;
      let recoveredBrokenLink = false;

      if (!options.force) {
        const containerBroken = isBrokenLink(baseDir);
        const destBroken = !containerBroken && isBrokenLink(destDir);
        if (containerBroken || destBroken) {
          if (ejectedSkills.has(skillName)) {
            results.push({
              target: targetRel,
              status: "skipped-ejected",
            });
            continue;
          }
          if (customUnmanagedSkills.has(skillName)) {
            results.push({
              target: targetRel,
              status: "skipped-custom-existing-sibling",
            });
            continue;
          }
          safeRemoveEntry(containerBroken ? baseDir : destDir);
          recoveredBrokenLink = true;
        } else {
          const hasSkillMd = fs.existsSync(skillMdPath);
          const stampInfo = readValidStamp(stampPath);

          if (!hasSkillMd) {
            if (stampInfo.state === "valid" && stampInfo.stamp.ejected) {
              results.push({
                target: targetRel,
                status: "skipped-ejected",
              });
              continue;
            }
            if (stampInfo.state === "invalid") {
              invalidStamps.push(targetRel);
              results.push({
                target: targetRel,
                status: "skipped-invalid-stamp",
              });
              continue;
            }
            if (ejectedSkills.has(skillName)) {
              results.push({
                target: targetRel,
                status: "skipped-ejected",
              });
              continue;
            }
            if (customUnmanagedSkills.has(skillName)) {
              results.push({
                target: targetRel,
                status: "skipped-custom-existing-sibling",
              });
              continue;
            }
          } else {
            if (stampInfo.state === "missing") {
              results.push({
                target: targetRel,
                status: "skipped-custom-existing",
              });
              continue;
            }
            if (stampInfo.state === "invalid") {
              invalidStamps.push(targetRel);
              results.push({
                target: targetRel,
                status: "skipped-invalid-stamp",
              });
              continue;
            }
            const stamp = stampInfo.stamp;
            if (stamp.ejected) {
              results.push({
                target: targetRel,
                status: "skipped-ejected",
              });
              continue;
            }
            const hasRecordedHash =
              typeof stamp.contentHash === "string" && stamp.contentHash.length > 0;
            if (hasRecordedHash) {
              const currentHash = computeDirContentHash(destDir);
              if (currentHash !== stamp.contentHash) {
                localModified.push(targetRel);
                results.push({
                  target: targetRel,
                  status: "skipped-local-modified",
                });
                continue;
              }
            } else if (options.update) {
              isLegacyUpgrade = true;
            }
            if (!options.update) {
              results.push({
                target: targetRel,
                status: "unchanged",
              });
              continue;
            }
          }
        }
      } else if (pathExistsOrBrokenLink(destDir)) {
        safeRemoveEntry(destDir);
      }

      if (isBrokenLink(baseDir)) {
        safeRemoveEntry(baseDir);
      }
      if (isSymlinkEntry(destDir)) {
        safeRemoveEntry(destDir);
      }
      copyDirRecursive(srcDir, destDir);
      const contentHash = computeDirContentHash(destDir);
      if (isSymlinkEntry(stampPath)) {
        safeRemoveEntry(stampPath);
      }
      fs.writeFileSync(
        stampPath,
        `${JSON.stringify(
          {
            managedBy: "relay-kit",
            version,
            ...(options.engine ? { engine: options.engine } : {}),
            ejected: false,
            contentHash,
            updatedAt: new Date().toISOString(),
          },
          null,
          2
        )}\n`,
        "utf8"
      );
      if (isLegacyUpgrade) {
        legacyUpgraded.push(targetRel);
      }
      results.push({
        target: targetRel,
        status: options.update ? "updated" : "installed",
        ...(isLegacyUpgrade ? { legacyStampUpgraded: true } : {}),
        ...(recoveredBrokenLink ? { recoveredBrokenLink: true } : {}),
      });
    }
  }
  return { results, legacyUpgraded, localModified, invalidStamps };
}

async function loadMbModule() {
  const candidates = [
    path.resolve(SKILL_ROOT, "..", "mb", "scripts", "mb.mjs"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return import(pathToFileURL(path.resolve(c)).href);
    }
  }
  throw new Error(
    "Sibling skill 'mb' not found at ../mb/scripts/mb.mjs. Please ensure both 'mb' and 'game-kit' skills are installed together."
  );
}

export async function initGameKit(options = {}) {
  const projectDir = resolveProjectDir(options.cwd);
  const rawEngine =
    options.engine !== undefined
      ? options.engine
      : readSavedEngine(projectDir) || detectEngine(projectDir);
  const { engine, body: engineBody } = loadEngineProfile(rawEngine);
  const kitVersion = readKitVersion();

  const mb = await loadMbModule();
  const mbRes = mb.enableMemoryBank({
    cwd: projectDir,
    preset: "game",
    projectName: options.projectName,
    claudeBridge: options.claudeBridge !== false,
    preserveDisabled: Boolean(options.update),
  });
  const projectName = mbRes.config.projectName;

  // Ensure DESIGN_RELAY.md exists in CLEAR state (<= 12 lines)
  const relayPath = path.join(projectDir, "memory-bank", "DESIGN_RELAY.md");
  const createdDocs = [];
  const docsSkipped = [];
  if (!fs.existsSync(relayPath)) {
    fs.writeFileSync(
      relayPath,
      `# DESIGN RELAY（策划中途换窗 / 跨工具交接棒 · 硬性上限 60 行）\n\n- **status**: CLEAR\n- **updated_at**: ${new Date().toISOString().slice(0, 10)}\n- **说明**：当前无未完半截策划讨论。若聊到一半需换新窗口或切换 AI 工具续聊，执行 \`/design-relay\` 覆写本文件。\n`,
      "utf8"
    );
    createdDocs.push("memory-bank/DESIGN_RELAY.md");
  } else {
    docsSkipped.push("memory-bank/DESIGN_RELAY.md");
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
  } else {
    docsSkipped.push("docs/design/00_DESIGN_SESSION_PROTOCOL.md");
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
  } else {
    docsSkipped.push("docs/ASSET_PIPELINE_SOP.md");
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

  // Append/update game-kit Auto-Triage block in AGENTS.md unless custom mode, ejected project, or existing unmanaged Auto-Triage
  const agentsPath = path.join(projectDir, "AGENTS.md");
  const projectIsEjected = hasAnyEjectedSkill(projectDir);
  let gameKitAgentsStatus = "skipped";
  if (mbRes.config.agentsMdMode !== "custom") {
    const currentAgents = fs.existsSync(agentsPath)
      ? fs.readFileSync(agentsPath, "utf8")
      : "";
    const hasUnmanagedAutoTriage =
      !currentAgents.includes(GK_START) &&
      currentAgents.includes("Auto-Triage") &&
      currentAgents.includes("/game-director");
    if (projectIsEjected && !options.force) {
      gameKitAgentsStatus = "skipped-ejected";
    } else if (hasUnmanagedAutoTriage && !options.force) {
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

  const skillsOutcome = installProjectSkills(projectDir, {
    update: Boolean(options.update),
    force: Boolean(options.force),
    engine,
  });

  const notices = [];
  if (options.update && docsSkipped.length > 0) {
    notices.push(
      `Existing project docs were skipped to preserve customizations (${docsSkipped.join(", ")}). Review updated v${kitVersion} templates manually if you want new protocol/SOP clauses.`
    );
  }
  if (skillsOutcome.legacyUpgraded.length > 0) {
    notices.push(
      `Upgraded legacy v1.0.x stamp(s) without contentHash (${skillsOutcome.legacyUpgraded.join(", ")}) and recorded SHA-256 contentHash. Run "git diff" to inspect if you had un-ejected manual edits.`
    );
  }
  if (skillsOutcome.localModified.length > 0) {
    notices.push(
      `Skipped locally modified skill(s) protected by contentHash (${skillsOutcome.localModified.join(", ")}). Run "eject" to mark as project-owned or pass "--force" to overwrite.`
    );
  }
  if (skillsOutcome.invalidStamps.length > 0) {
    notices.push(
      `Skipped skill(s) with invalid or non-relay-kit stamp (${skillsOutcome.invalidStamps.join(", ")}). Inspect manually or pass "--force" to reset.`
    );
  }
  if (gameKitAgentsStatus === "skipped-ejected") {
    notices.push(
      "Skipped updating AGENTS.md game-kit block because project skills are ejected (pass --force to overwrite)."
    );
  }

  return {
    ok: true,
    kitVersion,
    projectDir,
    projectName,
    engine,
    memoryBankEnabled: mbRes.config.enabled !== false,
    memoryBankCreated: mbRes.createdFiles,
    docsCreated: createdDocs,
    docsSkipped,
    agentsMdGameKitBlock: gameKitAgentsStatus,
    claudeMdBridge: mbRes.claudeBridgeStatus,
    projectSkills: skillsOutcome.results,
    notices,
  };
}

export function ejectGameKit(options = {}) {
  const projectDir = resolveProjectDir(options.cwd);
  const containers = [
    path.join(projectDir, ".agents", "skills"),
    path.join(projectDir, ".claude", "skills"),
  ];
  const ejected = [];
  const skippedInvalid = [];
  for (const base of containers) {
    for (const s of PROJECT_SKILLS) {
      const stampPath = path.join(base, s, STAMP_FILE);
      const rel = path.relative(projectDir, path.join(base, s)).replace(/\\/g, "/");
      const info = readValidStamp(stampPath);
      if (info.state === "valid") {
        const j = info.stamp;
        j.ejected = true;
        j.ejectedAt = new Date().toISOString();
        if (isSymlinkEntry(stampPath)) {
          safeRemoveEntry(stampPath);
        }
        fs.writeFileSync(stampPath, `${JSON.stringify(j, null, 2)}\n`, "utf8");
        ejected.push(rel);
      } else if (info.state === "invalid") {
        skippedInvalid.push(rel);
      }
    }
  }
  return {
    ok: true,
    projectDir,
    ejected,
    ...(skippedInvalid.length > 0 ? { skippedInvalid } : {}),
  };
}

function inspectSkillMirror(skillDir) {
  if (isBrokenLink(skillDir) || isBrokenLink(path.dirname(skillDir))) {
    return {
      exists: false,
      status: "broken-link",
      version: null,
      ejected: false,
      localModified: false,
      contentHash: null,
    };
  }
  const skillMd = path.join(skillDir, "SKILL.md");
  const stampPath = path.join(skillDir, STAMP_FILE);
  const stampInfo = readValidStamp(stampPath);
  if (!fs.existsSync(skillMd)) {
    const ejected = stampInfo.state === "valid" && Boolean(stampInfo.stamp.ejected);
    const version =
      stampInfo.state === "valid" && typeof stampInfo.stamp.version === "string"
        ? stampInfo.stamp.version
        : null;
    return {
      exists: false,
      status: ejected
        ? "missing-ejected"
        : stampInfo.state === "invalid"
          ? "invalid-stamp"
          : "missing",
      version,
      ejected,
      localModified: false,
      contentHash: null,
    };
  }
  const actualHash = computeDirContentHash(skillDir);
  if (stampInfo.state === "missing") {
    return {
      exists: true,
      status: "custom-unmanaged",
      version: null,
      ejected: false,
      localModified: false,
      contentHash: actualHash,
    };
  }
  if (stampInfo.state === "invalid") {
    return {
      exists: true,
      status: "invalid-stamp",
      version: null,
      ejected: false,
      localModified: false,
      contentHash: actualHash,
    };
  }
  const j = stampInfo.stamp;
  const ejected = Boolean(j.ejected);
  const version = typeof j.version === "string" ? j.version : null;
  const recordedHash =
    typeof j.contentHash === "string" && j.contentHash.length > 0
      ? j.contentHash
      : null;
  const localModified = Boolean(recordedHash && actualHash !== recordedHash);
  const status = ejected
    ? "ejected"
    : localModified
      ? "local-modified"
      : "managed";
  return {
    exists: true,
    status,
    version,
    ejected,
    localModified,
    contentHash: actualHash,
  };
}

function formatSkillSummary(agentsInfo, claudeInfo) {
  if (!agentsInfo.exists && !claudeInfo.exists) {
    if (agentsInfo.status !== claudeInfo.status) {
      return `diverged (${agentsInfo.status} vs ${claudeInfo.status})`;
    }
    if (agentsInfo.version !== claudeInfo.version) {
      return `diverged (${agentsInfo.status} v${agentsInfo.version || "?"} vs v${claudeInfo.version || "?"})`;
    }
    if (agentsInfo.status === "missing-ejected") {
      return agentsInfo.version
        ? `missing-ejected (v${agentsInfo.version})`
        : "missing-ejected";
    }
    return agentsInfo.status;
  }
  if (!agentsInfo.exists) {
    return `diverged (${agentsInfo.status}-in-agents vs ${claudeInfo.status})`;
  }
  if (!claudeInfo.exists) {
    return `diverged (${agentsInfo.status} vs ${claudeInfo.status}-in-claude)`;
  }
  if (agentsInfo.status !== claudeInfo.status) {
    return `diverged (${agentsInfo.status} vs ${claudeInfo.status})`;
  }
  if (agentsInfo.version !== claudeInfo.version) {
    return `diverged (${agentsInfo.status} v${agentsInfo.version || "?"} vs v${claudeInfo.version || "?"})`;
  }
  if (agentsInfo.contentHash !== claudeInfo.contentHash) {
    return `diverged (${agentsInfo.status} content-mismatch)`;
  }
  if (agentsInfo.status === "custom-unmanaged") return "custom-unmanaged";
  if (agentsInfo.status === "ejected") {
    return agentsInfo.version ? `ejected (v${agentsInfo.version})` : "ejected";
  }
  if (agentsInfo.status === "local-modified") {
    return agentsInfo.version
      ? `local-modified (v${agentsInfo.version})`
      : "local-modified";
  }
  if (agentsInfo.status === "managed") {
    return agentsInfo.version ? `managed (v${agentsInfo.version})` : "managed";
  }
  return agentsInfo.status;
}

export function statusGameKit(options = {}) {
  const projectDir = resolveProjectDir(options.cwd);
  const detectedEngine = detectEngine(projectDir);
  const savedEngine = readSavedEngine(projectDir);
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
  const skillDetails = {};
  const mirrorDivergenceDetails = [];

  for (const s of PROJECT_SKILLS) {
    const agentsInfo = inspectSkillMirror(
      path.join(projectDir, ".agents", "skills", s)
    );
    const claudeInfo = inspectSkillMirror(
      path.join(projectDir, ".claude", "skills", s)
    );
    let divergenceReason = null;
    if (agentsInfo.exists !== claudeInfo.exists) {
      divergenceReason = "existence-mismatch";
    } else if (!agentsInfo.exists && !claudeInfo.exists) {
      if (agentsInfo.status !== claudeInfo.status) {
        divergenceReason = "state-mismatch";
      } else if (
        agentsInfo.ejected !== claudeInfo.ejected ||
        agentsInfo.version !== claudeInfo.version
      ) {
        divergenceReason = "metadata-mismatch";
      }
    } else if (agentsInfo.contentHash !== claudeInfo.contentHash) {
      divergenceReason = "content-mismatch";
    } else if (
      agentsInfo.status !== claudeInfo.status ||
      agentsInfo.ejected !== claudeInfo.ejected ||
      agentsInfo.version !== claudeInfo.version
    ) {
      divergenceReason = "metadata-mismatch";
    }
    const diverged = divergenceReason !== null;
    if (diverged) {
      mirrorDivergenceDetails.push({
        skill: s,
        reason: divergenceReason,
        agentsStatus: agentsInfo.status,
        claudeStatus: claudeInfo.status,
      });
    }
    skills[s] = formatSkillSummary(agentsInfo, claudeInfo);
    skillDetails[s] = {
      agents: agentsInfo,
      claude: claudeInfo,
      diverged,
    };
  }
  return {
    kitVersion: readKitVersion(),
    projectDir,
    engine: savedEngine || detectedEngine,
    detectedEngine,
    savedEngine,
    protocolExists,
    sopExists,
    relayExists,
    skills,
    skillDetails,
    skillMirrorsDiverged: mirrorDivergenceDetails.length > 0,
    mirrorDivergenceDetails,
  };
}

const BOOLEAN_FLAGS = new Set(["force", "update", "no-claude-bridge"]);

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t.startsWith("--")) {
      const raw = t.slice(2);
      const eqIdx = raw.indexOf("=");
      if (eqIdx !== -1) {
        const k = raw.slice(0, eqIdx);
        const v = raw.slice(eqIdx + 1);
        args[k] = BOOLEAN_FLAGS.has(k) ? v !== "false" && v !== "0" : v;
      } else if (BOOLEAN_FLAGS.has(raw)) {
        args[raw] = true;
      } else {
        const n = argv[i + 1];
        if (n === undefined || n.startsWith("--")) {
          args[raw] = true;
        } else {
          args[raw] = n;
          i++;
        }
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
  if (args.cwd !== undefined) {
    if (args.cwd === true || typeof args.cwd !== "string" || !args.cwd.trim()) {
      throw new Error("--cwd requires a non-empty directory path");
    }
  }
  if (args.name !== undefined) {
    if (args.name === true || typeof args.name !== "string" || !args.name.trim()) {
      throw new Error("--name requires a non-empty project name");
    }
  }
  const cwd = typeof args.cwd === "string" ? args.cwd : undefined;

  if (cmd === "init" || cmd === "on" || cmd === "update") {
    if (args.engine === true) {
      throw new Error(
        `--engine requires a value. Supported: ${SUPPORTED_ENGINES.join(", ")}`
      );
    }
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
    "Usage: node game-kit.mjs <init|status|update|eject> [--engine godot4|unity|web-game|generic] [--name <GameName>] [--cwd <dir>] [--force]"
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
