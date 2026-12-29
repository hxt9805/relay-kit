#!/usr/bin/env node
/**
 * Relay Kit — Universal Multi-Harness Installer, Doctor & Uninstaller (zero dependencies)
 *
 * Targets:
 *   - antigravity (~/.gemini/config/plugins/memory-bank)
 *   - dsh         (~/.dsh/skills/{mb,game-kit})
 *   - zcode       (~/.zcode/skills/{mb,game-kit})
 *   - pi          (~/.pi/agent/skills/{mb,game-kit} + ~/.pi/agent/extensions/memory-bank.ts)
 *   - claude      (~/.claude/skills/{mb,game-kit} + non-destructive ~/.claude/settings.json SessionStart hook)
 *   - codex       (~/.codex/skills/{mb,game-kit} — official $CODEX_HOME/skills; avoids Antigravity ~/.agents/skills duplicate)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const PKG = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
const STAMP_NAME = ".relay-kit.json";

const ALL_TARGETS = ["antigravity", "dsh", "zcode", "pi", "claude", "codex"];
const TARGET_ALIASES = {
  agy: "antigravity",
  antigravity: "antigravity",
  dsh: "dsh",
  deepseek: "dsh",
  zcode: "zcode",
  pi: "pi",
  claude: "claude",
  cc: "claude",
  codex: "codex",
  agents: "codex",
};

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

function assertNonEmptyHomeDir(homeDir) {
  if (typeof homeDir !== "string" || !homeDir.trim()) {
    throw new Error("--home requires a non-empty directory path");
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

function copyDirClean(src, dest, versionStamp = true) {
  if (pathExistsOrBrokenLink(dest)) {
    safeRemoveEntry(dest);
  }
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirClean(s, d, false);
    } else {
      fs.copyFileSync(s, d);
    }
  }
  if (versionStamp) {
    fs.writeFileSync(
      path.join(dest, STAMP_NAME),
      `${JSON.stringify(
        {
          package: PKG.name,
          version: PKG.version,
          installedAt: new Date().toISOString(),
        },
        null,
        2
      )}\n`,
      "utf8"
    );
  }
}

function installGlobalSkillsPair(skillsContainerDir) {
  if (isBrokenLink(skillsContainerDir)) {
    safeRemoveEntry(skillsContainerDir);
  }
  fs.mkdirSync(skillsContainerDir, { recursive: true });
  copyDirClean(
    path.join(REPO_ROOT, "skills", "mb"),
    path.join(skillsContainerDir, "mb"),
    true
  );
  copyDirClean(
    path.join(REPO_ROOT, "skills", "game-kit"),
    path.join(skillsContainerDir, "game-kit"),
    true
  );
}

function isMbHookEntry(entry) {
  const text = JSON.stringify(entry || "");
  return (
    text.includes("mb/scripts/session-start.mjs") ||
    text.includes("mb\\\\scripts\\\\session-start.mjs")
  );
}

function mergeClaudeSessionStartHook(claudeDir, hookScriptPath) {
  const settingsPath = path.join(claudeDir, "settings.json");
  let settings = {};
  if (fs.existsSync(settingsPath)) {
    const raw = fs.readFileSync(settingsPath, "utf8");
    const backupPath = path.join(claudeDir, "settings.json.relay-kit.bak");
    if (!fs.existsSync(backupPath)) {
      fs.writeFileSync(backupPath, raw, "utf8");
    }
    settings = JSON.parse(raw);
  }

  if (!settings.hooks || typeof settings.hooks !== "object") {
    settings.hooks = {};
  }
  const existingList = Array.isArray(settings.hooks.SessionStart)
    ? settings.hooks.SessionStart
    : [];

  const filtered = existingList.filter((item) => !isMbHookEntry(item));
  const normalizedScript = hookScriptPath.replace(/\\/g, "/");
  filtered.push({
    hooks: [
      {
        type: "command",
        command: `node "${normalizedScript}" --format claude`,
        timeout: 5,
      },
    ],
  });

  settings.hooks.SessionStart = filtered;
  fs.mkdirSync(claudeDir, { recursive: true });
  fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
}

function removeClaudeSessionStartHook(claudeDir) {
  const settingsPath = path.join(claudeDir, "settings.json");
  if (!fs.existsSync(settingsPath)) return false;
  try {
    const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    if (!Array.isArray(settings?.hooks?.SessionStart)) return false;
    const before = settings.hooks.SessionStart.length;
    settings.hooks.SessionStart = settings.hooks.SessionStart.filter(
      (item) => !isMbHookEntry(item)
    );
    if (settings.hooks.SessionStart.length !== before) {
      fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
      return true;
    }
  } catch {}
  return false;
}

function detectAvailableTargets(homeDir) {
  const detected = [];
  if (fs.existsSync(path.join(homeDir, ".gemini", "config"))) detected.push("antigravity");
  if (fs.existsSync(path.join(homeDir, ".dsh"))) detected.push("dsh");
  if (fs.existsSync(path.join(homeDir, ".zcode"))) detected.push("zcode");
  if (fs.existsSync(path.join(homeDir, ".pi"))) detected.push("pi");
  if (fs.existsSync(path.join(homeDir, ".claude"))) detected.push("claude");
  if (fs.existsSync(path.join(homeDir, ".codex"))) {
    detected.push("codex");
  }
  return detected;
}

function isRelayKitManagedDir(dirPath) {
  const stampPath = path.join(dirPath, STAMP_NAME);
  if (!fs.existsSync(stampPath)) return false;
  try {
    const j = JSON.parse(fs.readFileSync(stampPath, "utf8"));
    return j?.package === "relay-kit";
  } catch {
    return false;
  }
}

function cleanupLegacyAgentsDuplicate(homeDir) {
  const cleaned = [];
  for (const s of ["mb", "game-kit"]) {
    const legacyDir = path.join(homeDir, ".agents", "skills", s);
    if (isRelayKitManagedDir(legacyDir)) {
      safeRemoveEntry(legacyDir);
      cleaned.push(legacyDir);
    }
  }
  return cleaned;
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

function resolveRequestedTargets(rawTargets, homeDir) {
  if (rawTargets === undefined) {
    const det = detectAvailableTargets(homeDir);
    return det.length > 0 ? det : ["codex"];
  }
  if (typeof rawTargets !== "string" || !rawTargets.trim()) {
    throw new Error(
      `--targets requires a non-empty value. Supported: ${ALL_TARGETS.join(", ")} (or "all" / "auto")`
    );
  }
  const normalized = rawTargets.trim().toLowerCase();
  if (normalized === "auto") {
    const det = detectAvailableTargets(homeDir);
    return det.length > 0 ? det : ["codex"];
  }
  if (normalized === "all") {
    return [...ALL_TARGETS];
  }
  const out = new Set();
  for (const part of rawTargets.split(",")) {
    const key = part.trim().toLowerCase();
    if (!key) continue;
    const mapped = TARGET_ALIASES[key];
    if (!mapped) {
      throw new Error(
        `Unknown target "${part}". Supported: ${ALL_TARGETS.join(", ")} (or "all" / "auto")`
      );
    }
    out.add(mapped);
  }
  if (out.size === 0) {
    throw new Error(
      `--targets resolved to no valid targets. Supported: ${ALL_TARGETS.join(", ")} (or "all" / "auto")`
    );
  }
  return [...out];
}

export function installTargets({ homeDir, targets }) {
  assertNonEmptyHomeDir(homeDir);
  const report = [];

  for (const target of targets) {
    if (target === "antigravity") {
      const pluginDir = path.join(homeDir, ".gemini", "config", "plugins", "memory-bank");
      if (isSymlinkEntry(pluginDir)) {
        safeRemoveEntry(pluginDir);
      }
      fs.mkdirSync(pluginDir, { recursive: true });
      const pluginJsonDest = path.join(pluginDir, "plugin.json");
      const hooksJsonDest = path.join(pluginDir, "hooks.json");
      if (isSymlinkEntry(pluginJsonDest)) safeRemoveEntry(pluginJsonDest);
      if (isSymlinkEntry(hooksJsonDest)) safeRemoveEntry(hooksJsonDest);
      fs.copyFileSync(
        path.join(REPO_ROOT, "adapters", "antigravity", "plugin.json"),
        pluginJsonDest
      );
      fs.copyFileSync(
        path.join(REPO_ROOT, "adapters", "antigravity", "hooks.json"),
        hooksJsonDest
      );
      const pluginSkillsDir = path.join(pluginDir, "skills");
      if (isSymlinkEntry(pluginSkillsDir)) safeRemoveEntry(pluginSkillsDir);
      installGlobalSkillsPair(pluginSkillsDir);

      // Legacy-compatible forwarding entrypoint at <plugin>/scripts/session-start.mjs
      const legacyScriptsDir = path.join(pluginDir, "scripts");
      if (isSymlinkEntry(legacyScriptsDir)) safeRemoveEntry(legacyScriptsDir);
      fs.mkdirSync(legacyScriptsDir, { recursive: true });
      const legacySessionStart = path.join(legacyScriptsDir, "session-start.mjs");
      if (isSymlinkEntry(legacySessionStart)) safeRemoveEntry(legacySessionStart);
      fs.writeFileSync(
        legacySessionStart,
        `#!/usr/bin/env node\nimport "../skills/mb/scripts/session-start.mjs";\n`,
        "utf8"
      );
      const pluginStamp = path.join(pluginDir, STAMP_NAME);
      if (isSymlinkEntry(pluginStamp)) safeRemoveEntry(pluginStamp);
      fs.writeFileSync(
        pluginStamp,
        `${JSON.stringify({ package: PKG.name, version: PKG.version, installedAt: new Date().toISOString() }, null, 2)}\n`,
        "utf8"
      );
      report.push({ target, status: "installed", path: pluginDir });
    } else if (target === "dsh") {
      const dir = path.join(homeDir, ".dsh", "skills");
      installGlobalSkillsPair(dir);
      report.push({ target, status: "installed", path: dir });
    } else if (target === "zcode") {
      const dir = path.join(homeDir, ".zcode", "skills");
      installGlobalSkillsPair(dir);
      report.push({ target, status: "installed", path: dir });
    } else if (target === "pi") {
      const skillsDir = path.join(homeDir, ".pi", "agent", "skills");
      const extDir = path.join(homeDir, ".pi", "agent", "extensions");
      installGlobalSkillsPair(skillsDir);
      if (isBrokenLink(extDir)) safeRemoveEntry(extDir);
      fs.mkdirSync(extDir, { recursive: true });
      const piExtDest = path.join(extDir, "memory-bank.ts");
      if (isSymlinkEntry(piExtDest)) safeRemoveEntry(piExtDest);
      fs.copyFileSync(
        path.join(REPO_ROOT, "adapters", "pi", "memory-bank.ts"),
        piExtDest
      );
      report.push({ target, status: "installed", path: skillsDir, extension: piExtDest });
    } else if (target === "claude") {
      const claudeDir = path.join(homeDir, ".claude");
      const skillsDir = path.join(claudeDir, "skills");
      installGlobalSkillsPair(skillsDir);
      const hookScript = path.join(skillsDir, "mb", "scripts", "session-start.mjs");
      mergeClaudeSessionStartHook(claudeDir, hookScript);
      report.push({ target, status: "installed", path: skillsDir, hookConfigured: true });
    } else if (target === "codex") {
      const dir = path.join(homeDir, ".codex", "skills");
      installGlobalSkillsPair(dir);
      report.push({ target, status: "installed", path: dir });
    }
  }

  // Clean up v1.0.0 relay-kit-managed ~/.agents/skills/{mb,game-kit} so Antigravity does not show duplicate global entries
  const cleanedLegacy = cleanupLegacyAgentsDuplicate(homeDir);

  return {
    ok: true,
    version: PKG.version,
    homeDir,
    installed: report,
    ...(cleanedLegacy.length > 0 ? { cleanedLegacyDuplicates: cleanedLegacy } : {}),
  };
}

function readJsonVersion(jsonPath) {
  if (!fs.existsSync(jsonPath)) return null;
  try {
    const j = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    return typeof j?.version === "string" ? j.version : null;
  } catch {
    return null;
  }
}

function readStampVersion(dirPath) {
  return readJsonVersion(path.join(dirPath, STAMP_NAME));
}

export function doctorTargets({ homeDir }) {
  assertNonEmptyHomeDir(homeDir);
  const checks = [];
  const checkPair = (target, baseSkillsDir, extraChecks = {}) => {
    const mbDir = path.join(baseSkillsDir, "mb");
    const gkDir = path.join(baseSkillsDir, "game-kit");
    const mbOk = fs.existsSync(path.join(mbDir, "SKILL.md")) &&
      fs.existsSync(path.join(mbDir, "scripts", "mb.mjs"));
    const gkOk = fs.existsSync(path.join(gkDir, "SKILL.md")) &&
      fs.existsSync(path.join(gkDir, "scripts", "game-kit.mjs"));
    const mbVersion = readStampVersion(mbDir);
    const gameKitVersion = readStampVersion(gkDir);
    const versionMatch =
      mbVersion === PKG.version && gameKitVersion === PKG.version;
    checks.push({
      target,
      healthy:
        mbOk &&
        gkOk &&
        versionMatch &&
        Object.values(extraChecks).every(Boolean),
      mbSkill: mbOk,
      gameKitSkill: gkOk,
      mbVersion,
      gameKitVersion,
      versionMatch,
      ...extraChecks,
      baseSkillsDir,
    });
  };

  if (fs.existsSync(path.join(homeDir, ".gemini", "config"))) {
    const pDir = path.join(homeDir, ".gemini", "config", "plugins", "memory-bank");
    const pluginJsonPath = path.join(pDir, "plugin.json");
    const pluginJsonVersion = readJsonVersion(pluginJsonPath);
    checkPair("antigravity", path.join(pDir, "skills"), {
      pluginJson: fs.existsSync(pluginJsonPath),
      hooksJson: fs.existsSync(path.join(pDir, "hooks.json")),
      pluginVersionMatch:
        readStampVersion(pDir) === PKG.version &&
        pluginJsonVersion === PKG.version,
    });
  }
  if (fs.existsSync(path.join(homeDir, ".dsh"))) {
    checkPair("dsh", path.join(homeDir, ".dsh", "skills"));
  }
  if (fs.existsSync(path.join(homeDir, ".zcode"))) {
    checkPair("zcode", path.join(homeDir, ".zcode", "skills"));
  }
  if (fs.existsSync(path.join(homeDir, ".pi"))) {
    checkPair("pi", path.join(homeDir, ".pi", "agent", "skills"), {
      piExtension: fs.existsSync(
        path.join(homeDir, ".pi", "agent", "extensions", "memory-bank.ts")
      ),
    });
  }
  if (fs.existsSync(path.join(homeDir, ".claude"))) {
    const settingsPath = path.join(homeDir, ".claude", "settings.json");
    let hookOk = false;
    if (fs.existsSync(settingsPath)) {
      try {
        const s = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
        hookOk = (s?.hooks?.SessionStart || []).some((e) => isMbHookEntry(e));
      } catch {}
    }
    checkPair("claude", path.join(homeDir, ".claude", "skills"), {
      sessionStartHook: hookOk,
    });
  }
  if (fs.existsSync(path.join(homeDir, ".codex"))) {
    checkPair("codex", path.join(homeDir, ".codex", "skills"));
  }

  const agyInstalled = fs.existsSync(
    path.join(homeDir, ".gemini", "config", "plugins", "memory-bank", "skills", "mb", "SKILL.md")
  );
  const duplicateInAgents =
    agyInstalled &&
    (fs.existsSync(path.join(homeDir, ".agents", "skills", "mb", "SKILL.md")) ||
      fs.existsSync(path.join(homeDir, ".agents", "skills", "game-kit", "SKILL.md")));

  return {
    ok: checks.length > 0 && checks.every((c) => c.healthy) && !duplicateInAgents,
    version: PKG.version,
    homeDir,
    ...(duplicateInAgents
      ? {
          duplicateWarning:
            "Both ~/.gemini/config/plugins/memory-bank and ~/.agents/skills contain mb/game-kit, causing duplicate slash entries in Antigravity.",
        }
      : {}),
    checks,
  };
}

export function uninstallTargets({ homeDir, targets }) {
  assertNonEmptyHomeDir(homeDir);
  const removed = [];
  for (const t of targets) {
    if (t === "antigravity") {
      const pDir = path.join(homeDir, ".gemini", "config", "plugins", "memory-bank");
      if (pathExistsOrBrokenLink(pDir)) {
        safeRemoveEntry(pDir);
        removed.push(pDir);
      }
    } else if (t === "dsh") {
      for (const s of ["mb", "game-kit"]) {
        const p = path.join(homeDir, ".dsh", "skills", s);
        if (pathExistsOrBrokenLink(p)) {
          safeRemoveEntry(p);
          removed.push(p);
        }
      }
    } else if (t === "zcode") {
      for (const s of ["mb", "game-kit"]) {
        const p = path.join(homeDir, ".zcode", "skills", s);
        if (pathExistsOrBrokenLink(p)) {
          safeRemoveEntry(p);
          removed.push(p);
        }
      }
    } else if (t === "pi") {
      for (const s of ["mb", "game-kit"]) {
        const p = path.join(homeDir, ".pi", "agent", "skills", s);
        if (pathExistsOrBrokenLink(p)) {
          safeRemoveEntry(p);
          removed.push(p);
        }
      }
      const ext = path.join(homeDir, ".pi", "agent", "extensions", "memory-bank.ts");
      if (pathExistsOrBrokenLink(ext)) {
        safeRemoveEntry(ext);
        removed.push(ext);
      }
    } else if (t === "claude") {
      for (const s of ["mb", "game-kit"]) {
        const p = path.join(homeDir, ".claude", "skills", s);
        if (pathExistsOrBrokenLink(p)) {
          safeRemoveEntry(p);
          removed.push(p);
        }
      }
      if (removeClaudeSessionStartHook(path.join(homeDir, ".claude"))) {
        removed.push("~/.claude/settings.json#hooks.SessionStart[mb]");
      }
    } else if (t === "codex") {
      for (const s of ["mb", "game-kit"]) {
        const p = path.join(homeDir, ".codex", "skills", s);
        if (pathExistsOrBrokenLink(p)) {
          safeRemoveEntry(p);
          removed.push(p);
        }
      }
      removed.push(...cleanupLegacyAgentsDuplicate(homeDir));
    }
  }
  return { ok: true, homeDir, removed };
}

const CLI_BOOLEAN_FLAGS = new Set(["help"]);

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "-h") {
      args.help = true;
    } else if (t.startsWith("--")) {
      const raw = t.slice(2);
      const eqIdx = raw.indexOf("=");
      if (eqIdx !== -1) {
        const k = raw.slice(0, eqIdx);
        const v = raw.slice(eqIdx + 1);
        args[k] = CLI_BOOLEAN_FLAGS.has(k) ? v !== "false" && v !== "0" : v;
      } else if (CLI_BOOLEAN_FLAGS.has(raw)) {
        args[raw] = true;
      } else {
        const n = argv[i + 1];
        if (n === undefined || n.startsWith("-")) {
          args[raw] = true;
        } else {
          args[raw] = n;
          i++;
        }
      }
    } else if (t.startsWith("-") && t.length > 1) {
      throw new Error(`Unknown option: ${t}`);
    } else {
      args._.push(t);
    }
  }
  return args;
}

const ALLOWED_CLI_FLAGS = new Set(["home", "targets", "help"]);
const KNOWN_COMMANDS = new Set([
  "install",
  "update",
  "doctor",
  "check",
  "uninstall",
  "remove",
]);

function cli() {
  const args = parseArgs(process.argv.slice(2));
  const unknownFlags = Object.keys(args).filter(
    (k) => k !== "_" && !ALLOWED_CLI_FLAGS.has(k)
  );
  if (unknownFlags.length > 0) {
    throw new Error(`Unknown option: --${unknownFlags[0]}`);
  }
  const cmd = args._.length === 0 ? "help" : String(args._[0]).toLowerCase();
  const usage = `relay-kit v${PKG.version}
Usage:
  npx github:hxt9805/relay-kit install [--targets auto|all|antigravity,dsh,zcode,pi,claude,codex]
  npx github:hxt9805/relay-kit doctor
  npx github:hxt9805/relay-kit uninstall [--targets all|...]
`;

  if (args.help === true || cmd === "help" || cmd === "-h" || cmd === "--help") {
    console.log(usage);
    return;
  }

  if (!KNOWN_COMMANDS.has(cmd)) {
    console.error(`Unknown command: "${args._[0]}"\n\n${usage}`);
    process.exitCode = 1;
    return;
  }

  if (args._.length > 1) {
    throw new Error(`Unexpected argument: "${args._[1]}"`);
  }

  if (args.home !== undefined) {
    if (args.home === true || typeof args.home !== "string" || !args.home.trim()) {
      throw new Error("--home requires a non-empty directory path");
    }
  }
  if (args.targets !== undefined) {
    if (args.targets === true || typeof args.targets !== "string" || !args.targets.trim()) {
      throw new Error("--targets requires a non-empty value");
    }
  }
  const homeDir =
    args.home !== undefined ? path.resolve(args.home) : os.homedir();

  if (cmd === "install" || cmd === "update") {
    const targets = resolveRequestedTargets(args.targets, homeDir);
    const res = installTargets({ homeDir, targets });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === "doctor" || cmd === "check") {
    const res = doctorTargets({ homeDir });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (cmd === "uninstall" || cmd === "remove") {
    const targets = resolveRequestedTargets(
      args.targets !== undefined ? args.targets : "all",
      homeDir
    );
    const res = uninstallTargets({ homeDir, targets });
    console.log(JSON.stringify(res, null, 2));
    return;
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  safeRealpath(process.argv[1]) === safeRealpath(fileURLToPath(import.meta.url));
if (isMain) {
  try {
    cli();
  } catch (err) {
    console.error(err?.message || String(err));
    process.exitCode = 1;
  }
}
