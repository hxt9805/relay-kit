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

function resolveRequestedTargets(rawTargets, homeDir) {
  if (!rawTargets || rawTargets === "auto") {
    const det = detectAvailableTargets(homeDir);
    return det.length > 0 ? det : ["codex"];
  }
  if (rawTargets === "all") {
    return [...ALL_TARGETS];
  }
  const out = new Set();
  for (const part of String(rawTargets).split(",")) {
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
  return [...out];
}

export function installTargets({ homeDir, targets }) {
  const report = [];

  for (const target of targets) {
    if (target === "antigravity") {
      const pluginDir = path.join(homeDir, ".gemini", "config", "plugins", "memory-bank");
      fs.mkdirSync(pluginDir, { recursive: true });
      fs.copyFileSync(
        path.join(REPO_ROOT, "adapters", "antigravity", "plugin.json"),
        path.join(pluginDir, "plugin.json")
      );
      fs.copyFileSync(
        path.join(REPO_ROOT, "adapters", "antigravity", "hooks.json"),
        path.join(pluginDir, "hooks.json")
      );
      installGlobalSkillsPair(path.join(pluginDir, "skills"));

      // Legacy-compatible forwarding entrypoint at <plugin>/scripts/session-start.mjs
      const legacyScriptsDir = path.join(pluginDir, "scripts");
      fs.mkdirSync(legacyScriptsDir, { recursive: true });
      fs.writeFileSync(
        path.join(legacyScriptsDir, "session-start.mjs"),
        `#!/usr/bin/env node\nimport "../skills/mb/scripts/session-start.mjs";\n`,
        "utf8"
      );
      fs.writeFileSync(
        path.join(pluginDir, STAMP_NAME),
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
      fs.mkdirSync(extDir, { recursive: true });
      fs.copyFileSync(
        path.join(REPO_ROOT, "adapters", "pi", "memory-bank.ts"),
        path.join(extDir, "memory-bank.ts")
      );
      report.push({ target, status: "installed", path: skillsDir, extension: path.join(extDir, "memory-bank.ts") });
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

export function doctorTargets({ homeDir }) {
  const checks = [];
  const checkPair = (target, baseSkillsDir, extraChecks = {}) => {
    const mbOk = fs.existsSync(path.join(baseSkillsDir, "mb", "SKILL.md")) &&
      fs.existsSync(path.join(baseSkillsDir, "mb", "scripts", "mb.mjs"));
    const gkOk = fs.existsSync(path.join(baseSkillsDir, "game-kit", "SKILL.md")) &&
      fs.existsSync(path.join(baseSkillsDir, "game-kit", "scripts", "game-kit.mjs"));
    checks.push({
      target,
      healthy: mbOk && gkOk && Object.values(extraChecks).every(Boolean),
      mbSkill: mbOk,
      gameKitSkill: gkOk,
      ...extraChecks,
      baseSkillsDir,
    });
  };

  if (fs.existsSync(path.join(homeDir, ".gemini", "config"))) {
    const pDir = path.join(homeDir, ".gemini", "config", "plugins", "memory-bank");
    checkPair("antigravity", path.join(pDir, "skills"), {
      pluginJson: fs.existsSync(path.join(pDir, "plugin.json")),
      hooksJson: fs.existsSync(path.join(pDir, "hooks.json")),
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

function cli() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = (args._[0] || "help").toLowerCase();
  const homeDir =
    typeof args.home === "string" ? path.resolve(args.home) : os.homedir();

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
    const targets = resolveRequestedTargets(args.targets || "all", homeDir);
    const res = uninstallTargets({ homeDir, targets });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  console.log(`relay-kit v${PKG.version}
Usage:
  npx github:hxt9805/relay-kit install [--targets auto|all|antigravity,dsh,zcode,pi,claude,codex]
  npx github:hxt9805/relay-kit doctor
  npx github:hxt9805/relay-kit uninstall [--targets all|...]
`);
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  cli();
}
