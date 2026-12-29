#!/usr/bin/env node
/**
 * Relay Kit — Automated Functional & Strict Privacy Regression Suite
 */
import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installTargets, doctorTargets, uninstallTargets } from "../bin/cli.mjs";
import {
  detectPreset,
  upsertMarkedBlock,
  enableMemoryBank,
  disableMemoryBank,
  getMemoryBankStatus,
  runSessionStart,
} from "../skills/mb/scripts/mb.mjs";
import {
  detectEngine,
  initGameKit,
  statusGameKit,
  ejectGameKit,
} from "../skills/game-kit/scripts/game-kit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function testMultiHarnessInstallAndBrokenLinkRecovery() {
  const fakeHome = makeTempDir("relay-kit-home-");
  try {
    // Seed all 6 harness config roots + an existing third-party Claude hook + a broken symlink/dir
    fs.mkdirSync(path.join(fakeHome, ".gemini", "config"), { recursive: true });
    fs.mkdirSync(path.join(fakeHome, ".dsh"), { recursive: true });
    fs.mkdirSync(path.join(fakeHome, ".zcode"), { recursive: true });
    fs.mkdirSync(path.join(fakeHome, ".pi"), { recursive: true });
    fs.mkdirSync(path.join(fakeHome, ".claude", "skills"), { recursive: true });
    fs.mkdirSync(path.join(fakeHome, ".codex"), { recursive: true });

    // Simulate pre-existing third-party hook + stale mb hook in Claude settings.json
    const claudeSettings = {
      hooks: {
        PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "third-party-hook" }] }],
        SessionStart: [
          { hooks: [{ type: "command", command: "keep-me-hook" }] },
          { hooks: [{ type: "command", command: "node /old/broken/mb/scripts/session-start.mjs --format claude" }] },
        ],
      },
    };
    fs.writeFileSync(
      path.join(fakeHome, ".claude", "settings.json"),
      JSON.stringify(claudeSettings, null, 2),
      "utf8"
    );

    // Simulate broken junction/symlink at .claude/skills/mb AND antigravity pluginDir (no silent catch!)
    fs.symlinkSync(
      path.join(fakeHome, "non-existent-target"),
      path.join(fakeHome, ".claude", "skills", "mb"),
      process.platform === "win32" ? "junction" : "dir"
    );
    fs.mkdirSync(path.join(fakeHome, ".gemini", "config", "plugins"), { recursive: true });
    fs.symlinkSync(
      path.join(fakeHome, "non-existent-plugin-target"),
      path.join(fakeHome, ".gemini", "config", "plugins", "memory-bank"),
      process.platform === "win32" ? "junction" : "dir"
    );

    // Simulate legacy v1.0.0 relay-kit duplicate in ~/.agents/skills + an unrelated user skill that MUST be preserved
    fs.mkdirSync(path.join(fakeHome, ".agents", "skills", "mb"), { recursive: true });
    fs.writeFileSync(
      path.join(fakeHome, ".agents", "skills", "mb", ".relay-kit.json"),
      JSON.stringify({ package: "relay-kit", version: "1.0.0" }),
      "utf8"
    );
    fs.mkdirSync(path.join(fakeHome, ".agents", "skills", "unrelated-skill"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(fakeHome, ".agents", "skills", "unrelated-skill", "SKILL.md"),
      "# Keep me\n",
      "utf8"
    );

    const installRes = installTargets({
      homeDir: fakeHome,
      targets: ["antigravity", "dsh", "zcode", "pi", "claude", "codex"],
    });
    assert.equal(installRes.ok, true);
    assert.equal(installRes.installed.length, 6);
    assert.ok(fs.existsSync(path.join(fakeHome, ".codex", "skills", "mb", "SKILL.md")));
    assert.ok(
      fs.existsSync(
        path.join(fakeHome, ".codex", "skills", "game-kit", "profiles", "generic.md")
      )
    );
    assert.ok(!fs.existsSync(path.join(fakeHome, ".agents", "skills", "mb")));
    assert.ok(
      fs.existsSync(path.join(fakeHome, ".agents", "skills", "unrelated-skill", "SKILL.md"))
    );

    const doc = doctorTargets({ homeDir: fakeHome });
    assert.equal(doc.ok, true, `Doctor failed: ${JSON.stringify(doc, null, 2)}`);
    assert.equal(doc.checks.length, 6);
    for (const c of doc.checks) {
      assert.equal(c.versionMatch, true, `Expected versionMatch=true for ${c.target}`);
      assert.equal(c.mbVersion, doc.version);
      assert.equal(c.gameKitVersion, doc.version);
    }

    // Simulate half-upgraded target with stale game-kit .relay-kit.json version -> doctor MUST fail!
    const staleCodexStamp = path.join(fakeHome, ".codex", "skills", "game-kit", ".relay-kit.json");
    fs.writeFileSync(
      staleCodexStamp,
      JSON.stringify({ package: "relay-kit", version: "1.0.1" }, null, 2),
      "utf8"
    );
    const staleDoc = doctorTargets({ homeDir: fakeHome });
    assert.equal(staleDoc.ok, false, "Doctor must flag stale skill version");
    const codexCheck = staleDoc.checks.find((c) => c.target === "codex");
    assert.equal(codexCheck.mbVersion, staleDoc.version);
    assert.equal(codexCheck.gameKitVersion, "1.0.1");
    assert.equal(codexCheck.versionMatch, false);
    assert.equal(codexCheck.healthy, false);

    // Also simulate stale antigravity plugin root stamp -> doctor MUST flag pluginVersionMatch=false
    const staleAgyRootStamp = path.join(
      fakeHome,
      ".gemini",
      "config",
      "plugins",
      "memory-bank",
      ".relay-kit.json"
    );
    const savedAgyRootStamp = fs.readFileSync(staleAgyRootStamp, "utf8");
    fs.writeFileSync(
      staleAgyRootStamp,
      JSON.stringify({ package: "relay-kit", version: "1.0.1" }, null, 2),
      "utf8"
    );
    const staleAgyDoc = doctorTargets({ homeDir: fakeHome });
    const agyCheck = staleAgyDoc.checks.find((c) => c.target === "antigravity");
    assert.equal(agyCheck.pluginVersionMatch, false);
    assert.equal(agyCheck.healthy, false);

    // Restore root stamp, then simulate stale antigravity plugin.json version -> doctor MUST also flag pluginVersionMatch=false
    fs.writeFileSync(staleAgyRootStamp, savedAgyRootStamp, "utf8");
    const agyPluginJsonPath = path.join(
      fakeHome,
      ".gemini",
      "config",
      "plugins",
      "memory-bank",
      "plugin.json"
    );
    const savedAgyPluginJson = fs.readFileSync(agyPluginJsonPath, "utf8");
    const stalePluginJson = JSON.parse(savedAgyPluginJson);
    stalePluginJson.version = "1.0.1";
    fs.writeFileSync(agyPluginJsonPath, JSON.stringify(stalePluginJson, null, 2), "utf8");
    const stalePluginDoc = doctorTargets({ homeDir: fakeHome });
    const agyPluginCheck = stalePluginDoc.checks.find((c) => c.target === "antigravity");
    assert.equal(agyPluginCheck.pluginVersionMatch, false);
    assert.equal(agyPluginCheck.healthy, false);
    fs.writeFileSync(agyPluginJsonPath, savedAgyPluginJson, "utf8");

    // Global installed game-kit MUST read its own .relay-kit.json version and NOT be polluted by ~/.pi/agent/package.json
    fs.writeFileSync(
      path.join(fakeHome, ".pi", "agent", "package.json"),
      JSON.stringify({ name: "unrelated-pi-extensions", version: "0.0.1" }, null, 2),
      "utf8"
    );
    const piGameKitCli = path.join(
      fakeHome,
      ".pi",
      "agent",
      "skills",
      "game-kit",
      "scripts",
      "game-kit.mjs"
    );
    const piProbeDir = makeTempDir("relay-kit-pi-ver-");
    try {
      const piStatusOut = execFileSync(
        process.execPath,
        [piGameKitCli, "status", `--cwd=${piProbeDir}`],
        { encoding: "utf8" }
      );
      const piStatus = JSON.parse(piStatusOut);
      assert.equal(piStatus.kitVersion, doc.version);
    } finally {
      fs.rmSync(piProbeDir, { recursive: true, force: true });
    }

    // Verify third-party Claude hooks survived intact and stale mb hook was replaced cleanly
    const mergedClaude = JSON.parse(
      fs.readFileSync(path.join(fakeHome, ".claude", "settings.json"), "utf8")
    );
    assert.equal(mergedClaude.hooks.PreToolUse.length, 1);
    assert.equal(mergedClaude.hooks.SessionStart.length, 2);
    assert.ok(JSON.stringify(mergedClaude.hooks.SessionStart[0]).includes("keep-me-hook"));
    assert.ok(
      JSON.stringify(mergedClaude.hooks.SessionStart[1]).includes(
        ".claude/skills/mb/scripts/session-start.mjs"
      )
    );

    // Live subprocess execution of BOTH Antigravity hooks.json and Claude settings.json hook commands
    const hookProj = makeTempDir("relay-kit-hook-proj-");
    const emptyHome = makeTempDir("relay-kit-empty-home-");
    try {
      enableMemoryBank({ cwd: hookProj, preset: "app", projectName: "HookProbeApp" });

      // 1) Antigravity hooks.json: parse command & execute via real node -e subprocess
      const installedHooksJson = JSON.parse(
        fs.readFileSync(
          path.join(fakeHome, ".gemini", "config", "plugins", "memory-bank", "hooks.json"),
          "utf8"
        )
      );
      const agyHookCmd =
        installedHooksJson?.["memory-bank-session-start"]?.SessionStart?.[0]?.command || "";
      const agyMatch = agyHookCmd.match(/^node\s+-e\s+"([\s\S]+)"$/);
      assert.ok(agyMatch, `Unexpected Antigravity hook command format: ${agyHookCmd}`);
      const agyInlineScript = agyMatch[1];

      const cleanBaseEnv = { ...process.env };
      delete cleanBaseEnv.AGY_PLUGIN_ROOT;
      delete cleanBaseEnv.PLUGIN_ROOT;
      delete cleanBaseEnv.GEMINI_HOME;
      delete cleanBaseEnv.CLAUDE_PROJECT_DIR;

      // Resolve plugin through sandboxed homedir (~/.gemini/config/plugins/memory-bank)
      const agyHookOut = execFileSync(process.execPath, ["-e", agyInlineScript], {
        cwd: hookProj,
        env: { ...cleanBaseEnv, HOME: fakeHome, USERPROFILE: fakeHome },
        input: JSON.stringify({ workspacePaths: [hookProj] }),
        encoding: "utf8",
      });
      const agyHookPayload = JSON.parse(agyHookOut);
      const agyInjectedMsg =
        agyHookPayload?.injectSteps?.[0]?.systemMessage?.systemMessage || "";
      assert.ok(
        agyInjectedMsg.includes("[memory-bank L0 snapshot]"),
        `Antigravity hook subprocess missing L0 snapshot: ${agyHookOut}`
      );
      assert.ok(agyInjectedMsg.includes("HookProbeApp"));

      // Resolve plugin through AGY_PLUGIN_ROOT + stdin workspacePaths from an unrelated cwd
      const agyRootOut = execFileSync(process.execPath, ["-e", agyInlineScript], {
        cwd: emptyHome,
        env: {
          ...cleanBaseEnv,
          HOME: emptyHome,
          USERPROFILE: emptyHome,
          AGY_PLUGIN_ROOT: path.join(fakeHome, ".gemini", "config", "plugins", "memory-bank"),
        },
        input: JSON.stringify({ workspacePaths: [hookProj] }),
        encoding: "utf8",
      });
      const agyRootPayload = JSON.parse(agyRootOut);
      assert.ok(
        (agyRootPayload?.injectSteps?.[0]?.systemMessage?.systemMessage || "").includes(
          "[memory-bank L0 snapshot]"
        )
      );

      // Fail-open when plugin is absent in an empty home dir -> exit 0 and {}
      const agyMissingOut = execFileSync(process.execPath, ["-e", agyInlineScript], {
        cwd: hookProj,
        env: { ...cleanBaseEnv, HOME: emptyHome, USERPROFILE: emptyHome },
        input: JSON.stringify({ workspacePaths: [hookProj] }),
        encoding: "utf8",
      });
      assert.equal(agyMissingOut.trim(), "{}");

      // Execute the ACTUAL raw shell command string from hooks.json (catches shell quoting bugs!)
      const nodeBinDir = path.dirname(process.execPath);
      const pathKey =
        Object.keys(cleanBaseEnv).find((k) => k.toLowerCase() === "path") || "PATH";
      const shellEnvWithNode = {
        ...cleanBaseEnv,
        [pathKey]: `${nodeBinDir}${path.delimiter}${cleanBaseEnv[pathKey] || ""}`,
      };
      const agyShellOut = execSync(agyHookCmd, {
        cwd: hookProj,
        env: { ...shellEnvWithNode, HOME: fakeHome, USERPROFILE: fakeHome },
        input: JSON.stringify({ workspacePaths: [hookProj] }),
        encoding: "utf8",
      });
      const agyShellPayload = JSON.parse(agyShellOut);
      assert.ok(
        (agyShellPayload?.injectSteps?.[0]?.systemMessage?.systemMessage || "").includes(
          "[memory-bank L0 snapshot]"
        )
      );
      const agyShellEmptyOut = execSync(agyHookCmd, {
        cwd: hookProj,
        env: { ...shellEnvWithNode, HOME: emptyHome, USERPROFILE: emptyHome },
        input: JSON.stringify({ workspacePaths: [hookProj] }),
        encoding: "utf8",
      });
      assert.equal(agyShellEmptyOut.trim(), "{}");

      // 2) Claude settings.json hook command written by installTargets()
      const claudeHookEntry = mergedClaude.hooks.SessionStart.find((item) =>
        JSON.stringify(item).includes("mb/scripts/session-start.mjs")
      );
      const claudeHookCmd = claudeHookEntry?.hooks?.[0]?.command || "";
      const claudeMatch = claudeHookCmd.match(/^node\s+"([^"]+)"\s+--format\s+claude$/);
      assert.ok(claudeMatch, `Unexpected Claude hook command format: ${claudeHookCmd}`);
      const claudeHookOut = execFileSync(
        process.execPath,
        [claudeMatch[1], "--format", "claude"],
        {
          cwd: hookProj,
          env: { ...cleanBaseEnv, CLAUDE_PROJECT_DIR: hookProj },
          input: JSON.stringify({ cwd: hookProj }),
          encoding: "utf8",
        }
      );
      const claudeHookPayload = JSON.parse(claudeHookOut);
      assert.equal(claudeHookPayload?.hookSpecificOutput?.hookEventName, "SessionStart");
      assert.ok(
        (claudeHookPayload?.hookSpecificOutput?.additionalContext || "").includes(
          "[memory-bank L0 snapshot]"
        )
      );
      assert.ok(claudeHookPayload.hookSpecificOutput.additionalContext.includes("HookProbeApp"));

      // Also execute raw Claude hook command string via OS shell
      const claudeShellOut = execSync(claudeHookCmd, {
        cwd: hookProj,
        env: { ...shellEnvWithNode, CLAUDE_PROJECT_DIR: hookProj },
        input: JSON.stringify({ cwd: hookProj }),
        encoding: "utf8",
      });
      const claudeShellPayload = JSON.parse(claudeShellOut);
      assert.equal(claudeShellPayload?.hookSpecificOutput?.hookEventName, "SessionStart");
      assert.ok(
        (claudeShellPayload?.hookSpecificOutput?.additionalContext || "").includes(
          "[memory-bank L0 snapshot]"
        )
      );

      // When POSIX sh is available (Unix or Windows with Git Bash), also verify POSIX `sh -c` quoting!
      const posixShCandidates =
        process.platform === "win32"
          ? [
              ...(process.env.ProgramFiles
                ? [path.join(process.env.ProgramFiles, "Git", "bin", "sh.exe")]
                : []),
              "sh",
            ]
          : ["/bin/sh", "sh"];
      for (const shBin of posixShCandidates) {
        let shWorks = false;
        try {
          execFileSync(shBin, ["-c", "exit 0"], { stdio: "ignore" });
          shWorks = true;
        } catch {}
        if (!shWorks) continue;
        const shAgyOut = execFileSync(shBin, ["-c", agyHookCmd], {
          cwd: hookProj,
          env: { ...shellEnvWithNode, HOME: fakeHome, USERPROFILE: fakeHome },
          input: JSON.stringify({ workspacePaths: [hookProj] }),
          encoding: "utf8",
        });
        assert.ok(
          (JSON.parse(shAgyOut)?.injectSteps?.[0]?.systemMessage?.systemMessage || "").includes(
            "[memory-bank L0 snapshot]"
          )
        );
        const shAgyEmptyOut = execFileSync(shBin, ["-c", agyHookCmd], {
          cwd: hookProj,
          env: { ...shellEnvWithNode, HOME: emptyHome, USERPROFILE: emptyHome },
          input: JSON.stringify({ workspacePaths: [hookProj] }),
          encoding: "utf8",
        });
        assert.equal(shAgyEmptyOut, "{}\n");
        const shClaudeOut = execFileSync(shBin, ["-c", claudeHookCmd], {
          cwd: hookProj,
          env: { ...shellEnvWithNode, CLAUDE_PROJECT_DIR: hookProj },
          input: JSON.stringify({ cwd: hookProj }),
          encoding: "utf8",
        });
        assert.equal(JSON.parse(shClaudeOut)?.hookSpecificOutput?.hookEventName, "SessionStart");
        break;
      }
    } finally {
      fs.rmSync(hookProj, { recursive: true, force: true });
      fs.rmSync(emptyHome, { recursive: true, force: true });
    }

    // Destructive CLI flag guards: uninstall --targets= / empty --home= / mixed unknown MUST exit non-0 and remove NOTHING
    assert.throws(() => installTargets({ homeDir: "", targets: ["codex"] }), /--home/);
    assert.throws(() => uninstallTargets({ homeDir: "   ", targets: ["codex"] }), /--home/);
    assert.throws(() => doctorTargets({ homeDir: "" }), /--home/);

    const binCliPath = path.join(REPO_ROOT, "bin", "cli.mjs");
    for (const badCliArgs of [
      ["uninstall", "--home", fakeHome, "--targets="],
      ["uninstall", "--home", fakeHome, "--targets", ""],
      ["uninstall", "--home", fakeHome, "--targets=   "],
      ["uninstall", "--home", fakeHome, "--targets=,,,"],
      ["uninstall", "--home", fakeHome, "--targets"],
      ["uninstall", "--home", fakeHome, "--targets=codex,unknown"],
      ["install", "--home", fakeHome, "--targets="],
      ["install", "--home", fakeHome, "--targets=   "],
      ["install", "--home=", "--targets=codex"],
      ["install", "--home", "--targets=codex"],
      ["doctor", "--home="],
      ["doctor", "--home", "   "],
      ["uninstall", "--home", fakeHome, "--target=codex"],
      ["uninstall", "--home", fakeHome, "-t", "codex"],
      ["uninstall", "--home", fakeHome, "codex"],
      ["install", "--home", fakeHome, "extra-arg"],
      ["unknown-cmd"],
      ["unknown-cmd", "extra-arg"],
      [""],
      ["--unknown-flag"],
      ["-x"],
    ]) {
      let failed = false;
      try {
        execFileSync(process.execPath, [binCliPath, ...badCliArgs], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        });
      } catch (err) {
        failed = true;
        assert.equal((err.stdout || "").trim(), "", `Unexpected stdout on ${badCliArgs.join(" ")}`);
        assert.ok((err.stderr || "").trim().length > 0);
      }
      assert.equal(failed, true, `cli.mjs must exit non-0 for: ${badCliArgs.join(" ")}`);
    }

    // Help / no-arg invocations (including subcommand -h / --help) exit 0, print usage, and perform NO mutations
    const helpSandboxHome = makeTempDir("relay-kit-help-noop-");
    try {
      fs.mkdirSync(path.join(helpSandboxHome, ".codex"), { recursive: true });
      for (const helpArgs of [
        [],
        ["help"],
        ["-h"],
        ["--help"],
        ["install", "--home", helpSandboxHome, "-h"],
        ["install", "--home", helpSandboxHome, "--help"],
        ["--help", "install", "--home", helpSandboxHome],
      ]) {
        const helpOut = execFileSync(process.execPath, [binCliPath, ...helpArgs], {
          encoding: "utf8",
        });
        assert.ok(helpOut.includes("Usage:"), `Expected usage output for ${helpArgs.join(" ")}`);
      }
      assert.equal(
        fs.existsSync(path.join(helpSandboxHome, ".codex", "skills", "mb", "SKILL.md")),
        false,
        "install -h / --help must NOT perform any installation"
      );
    } finally {
      fs.rmSync(helpSandboxHome, { recursive: true, force: true });
    }

    // Medium #1: valid symlinks/junctions on relay-kit-owned Antigravity targets & Pi extension are unlinked without mutating external targets,
    // while valid symlinked parent containers (.codex/skills, .pi/agent/extensions) preserve unrelated siblings
    const validLinkWrap = makeTempDir("relay-kit-valid-link-");
    try {
      const vlHome = path.join(validLinkWrap, "home");
      const extPluginTarget = path.join(validLinkWrap, "ext-plugin-target");
      const extCodexSkills = path.join(validLinkWrap, "ext-codex-skills");
      const extMbTarget = path.join(validLinkWrap, "ext-mb-target");
      const extPiExtDir = path.join(validLinkWrap, "ext-pi-extensions");
      const extPiFileTarget = path.join(validLinkWrap, "ext-pi-file-target");
      const extAgySkillsTarget = path.join(validLinkWrap, "ext-agy-skills-target");
      const extAgyScriptsTarget = path.join(validLinkWrap, "ext-agy-scripts-target");
      const extAgyFileTarget = path.join(validLinkWrap, "ext-agy-file-target");

      fs.mkdirSync(path.join(vlHome, ".gemini", "config", "plugins"), { recursive: true });
      fs.mkdirSync(path.join(vlHome, ".codex"), { recursive: true });
      fs.mkdirSync(path.join(vlHome, ".pi", "agent"), { recursive: true });
      for (const d of [
        extPluginTarget,
        path.join(extCodexSkills, "unrelated-skill"),
        extMbTarget,
        extPiExtDir,
        extPiFileTarget,
        extAgySkillsTarget,
        extAgyScriptsTarget,
        extAgyFileTarget,
      ]) {
        fs.mkdirSync(d, { recursive: true });
      }

      fs.writeFileSync(path.join(extPluginTarget, "sentinel.txt"), "do-not-mutate\n", "utf8");
      fs.writeFileSync(
        path.join(extCodexSkills, "unrelated-skill", "SKILL.md"),
        "# Unrelated User Skill\n",
        "utf8"
      );
      fs.writeFileSync(path.join(extMbTarget, "mb-sentinel.txt"), "mb-external\n", "utf8");
      fs.writeFileSync(path.join(extPiExtDir, "other-ext.ts"), "export default {};\n", "utf8");
      fs.writeFileSync(path.join(extPiFileTarget, "sentinel.txt"), "pi-ext-sentinel\n", "utf8");
      fs.writeFileSync(path.join(extAgySkillsTarget, "sentinel.txt"), "agy-skills-sentinel\n", "utf8");
      fs.writeFileSync(path.join(extAgyScriptsTarget, "sentinel.txt"), "agy-scripts-sentinel\n", "utf8");
      fs.writeFileSync(path.join(extAgyFileTarget, "sentinel.txt"), "agy-file-sentinel\n", "utf8");

      const linkType = process.platform === "win32" ? "junction" : "dir";
      const createFileOrDirSymlink = (targetFile, fallbackDir, linkPath) => {
        try {
          fs.symlinkSync(targetFile, linkPath, "file");
          return "file";
        } catch {
          fs.symlinkSync(fallbackDir, linkPath, linkType);
          return linkType;
        }
      };

      const agyPluginDir = path.join(vlHome, ".gemini", "config", "plugins", "memory-bank");
      const codexSkillsLink = path.join(vlHome, ".codex", "skills");
      const piExtLink = path.join(vlHome, ".pi", "agent", "extensions");
      const piExtDest = path.join(extPiExtDir, "memory-bank.ts");
      fs.symlinkSync(extPluginTarget, agyPluginDir, linkType);
      fs.symlinkSync(extCodexSkills, codexSkillsLink, linkType);
      fs.symlinkSync(extMbTarget, path.join(extCodexSkills, "mb"), linkType);
      fs.symlinkSync(extPiExtDir, piExtLink, linkType);
      createFileOrDirSymlink(
        path.join(extPiFileTarget, "sentinel.txt"),
        extPiFileTarget,
        piExtDest
      );

      const vlRes = installTargets({
        homeDir: vlHome,
        targets: ["antigravity", "codex", "pi"],
      });
      assert.equal(vlRes.ok, true);

      // Antigravity pluginDir junction was unlinked and replaced with real dir; external target untouched
      assert.equal(fs.lstatSync(agyPluginDir).isSymbolicLink(), false);
      assert.ok(fs.existsSync(path.join(agyPluginDir, "plugin.json")));
      assert.equal(
        fs.readFileSync(path.join(extPluginTarget, "sentinel.txt"), "utf8"),
        "do-not-mutate\n"
      );
      assert.equal(fs.existsSync(path.join(extPluginTarget, "plugin.json")), false);

      // Also verify Antigravity child paths (skills, scripts, plugin.json, hooks.json, scripts/session-start.mjs, .relay-kit.json) when pluginDir is real
      for (const relSub of [
        "skills",
        "scripts",
        "plugin.json",
        "hooks.json",
        ".relay-kit.json",
      ]) {
        fs.rmSync(path.join(agyPluginDir, relSub), { recursive: true, force: true });
      }
      fs.symlinkSync(extAgySkillsTarget, path.join(agyPluginDir, "skills"), linkType);
      fs.symlinkSync(extAgyScriptsTarget, path.join(agyPluginDir, "scripts"), linkType);
      for (const relFile of ["plugin.json", "hooks.json", ".relay-kit.json"]) {
        createFileOrDirSymlink(
          path.join(extAgyFileTarget, "sentinel.txt"),
          extAgyFileTarget,
          path.join(agyPluginDir, relFile)
        );
      }
      const vlRes2 = installTargets({ homeDir: vlHome, targets: ["antigravity"] });
      assert.equal(vlRes2.ok, true);
      for (const relSub of [
        "skills",
        "scripts",
        "plugin.json",
        "hooks.json",
        ".relay-kit.json",
      ]) {
        assert.equal(
          fs.lstatSync(path.join(agyPluginDir, relSub)).isSymbolicLink(),
          false,
          `Antigravity ${relSub} symlink must be unlinked`
        );
      }
      // Test legacy scripts/session-start.mjs symlink when scripts/ is already a real dir
      const legacyStartPath = path.join(agyPluginDir, "scripts", "session-start.mjs");
      fs.rmSync(legacyStartPath, { force: true });
      createFileOrDirSymlink(
        path.join(extAgyFileTarget, "sentinel.txt"),
        extAgyFileTarget,
        legacyStartPath
      );
      installTargets({ homeDir: vlHome, targets: ["antigravity"] });
      assert.equal(fs.lstatSync(legacyStartPath).isSymbolicLink(), false);
      assert.equal(
        fs.readFileSync(path.join(extAgySkillsTarget, "sentinel.txt"), "utf8"),
        "agy-skills-sentinel\n"
      );
      assert.equal(fs.existsSync(path.join(extAgySkillsTarget, "mb")), false);
      assert.equal(
        fs.readFileSync(path.join(extAgyScriptsTarget, "sentinel.txt"), "utf8"),
        "agy-scripts-sentinel\n"
      );
      assert.equal(fs.existsSync(path.join(extAgyScriptsTarget, "session-start.mjs")), false);
      assert.equal(
        fs.readFileSync(path.join(extAgyFileTarget, "sentinel.txt"), "utf8"),
        "agy-file-sentinel\n"
      );

      // Valid symlinked .codex/skills container preserved unrelated skill, while child mb junction was unlinked safely
      assert.equal(fs.lstatSync(codexSkillsLink).isSymbolicLink(), true);
      assert.equal(
        fs.readFileSync(path.join(extCodexSkills, "unrelated-skill", "SKILL.md"), "utf8"),
        "# Unrelated User Skill\n"
      );
      assert.equal(fs.lstatSync(path.join(extCodexSkills, "mb")).isSymbolicLink(), false);
      assert.equal(
        fs.readFileSync(path.join(extMbTarget, "mb-sentinel.txt"), "utf8"),
        "mb-external\n"
      );
      assert.equal(fs.existsSync(path.join(extMbTarget, "SKILL.md")), false);

      // Valid symlinked Pi extensions dir preserved unrelated extension, while symlinked memory-bank.ts was unlinked without mutating external target
      assert.equal(fs.lstatSync(piExtLink).isSymbolicLink(), true);
      assert.equal(
        fs.readFileSync(path.join(extPiExtDir, "other-ext.ts"), "utf8"),
        "export default {};\n"
      );
      assert.equal(fs.lstatSync(piExtDest).isSymbolicLink(), false);
      assert.ok(fs.readFileSync(piExtDest, "utf8").includes("memory-bank"));
      assert.equal(
        fs.readFileSync(path.join(extPiFileTarget, "sentinel.txt"), "utf8"),
        "pi-ext-sentinel\n"
      );
    } finally {
      fs.rmSync(validLinkWrap, { recursive: true, force: true });
    }
    // Verify NOTHING was removed by the rejected uninstall invocations
    assert.ok(fs.existsSync(path.join(fakeHome, ".codex", "skills", "mb", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(fakeHome, ".claude", "skills", "mb", "SKILL.md")));
    assert.ok(
      fs.existsSync(
        path.join(fakeHome, ".gemini", "config", "plugins", "memory-bank", "hooks.json")
      )
    );

    // Symlink / Windows Junction isMain test for ALL 3 CLIs
    const linkWrap = makeTempDir("relay-kit-link-");
    try {
      const repoLink = path.join(linkWrap, "repo-link");
      const linkHome = path.join(linkWrap, "home");
      const linkProj = path.join(linkWrap, "proj");
      fs.mkdirSync(path.join(linkHome, ".codex"), { recursive: true });
      fs.mkdirSync(linkProj, { recursive: true });
      fs.symlinkSync(REPO_ROOT, repoLink, process.platform === "win32" ? "junction" : "dir");

      // 1) bin/cli.mjs install + doctor through junction/symlink
      const linkInstallOut = execFileSync(
        process.execPath,
        [path.join(repoLink, "bin", "cli.mjs"), "install", "--home", linkHome, "--targets=codex"],
        { encoding: "utf8" }
      );
      const linkInstallJson = JSON.parse(linkInstallOut);
      assert.equal(linkInstallJson.ok, true);
      assert.equal(linkInstallJson.installed.length, 1);

      const linkDoctorOut = execFileSync(
        process.execPath,
        [path.join(repoLink, "bin", "cli.mjs"), "doctor", "--home", linkHome],
        { encoding: "utf8" }
      );
      const linkDoctorJson = JSON.parse(linkDoctorOut);
      assert.equal(linkDoctorJson.ok, true);
      assert.equal(linkDoctorJson.version, doc.version);
      assert.equal(linkDoctorJson.checks.length, 1);

      // 2) skills/mb/scripts/mb.mjs through junction/symlink
      const linkMbOut = execFileSync(
        process.execPath,
        [path.join(repoLink, "skills", "mb", "scripts", "mb.mjs"), "status", "--cwd", linkProj],
        { encoding: "utf8" }
      );
      const linkMbJson = JSON.parse(linkMbOut);
      assert.equal(linkMbJson.exists, false);

      // 3) skills/game-kit/scripts/game-kit.mjs through junction/symlink
      const linkGkOut = execFileSync(
        process.execPath,
        [
          path.join(repoLink, "skills", "game-kit", "scripts", "game-kit.mjs"),
          "status",
          "--cwd",
          linkProj,
        ],
        { encoding: "utf8" }
      );
      const linkGkJson = JSON.parse(linkGkOut);
      assert.equal(linkGkJson.kitVersion, doc.version);
    } finally {
      fs.rmSync(linkWrap, { recursive: true, force: true });
    }

    // Test clean uninstall
    const unRes = uninstallTargets({
      homeDir: fakeHome,
      targets: ["antigravity", "dsh", "zcode", "pi", "claude", "codex"],
    });
    assert.equal(unRes.ok, true);
    const afterUninstallClaude = JSON.parse(
      fs.readFileSync(path.join(fakeHome, ".claude", "settings.json"), "utf8")
    );
    assert.equal(afterUninstallClaude.hooks.SessionStart.length, 1);
    assert.ok(JSON.stringify(afterUninstallClaude.hooks.SessionStart[0]).includes("keep-me-hook"));
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
}

async function testMemoryBankLifecycleAndHookFormats() {
  const proj = makeTempDir("relay-kit-mb-");
  try {
    // Before enabling: session-start outputs empty {}
    const emptyAgy = await runSessionStart({ format: "agy", cwd: proj });
    assert.equal(emptyAgy.trim(), "{}");

    // Enable app preset
    const res = enableMemoryBank({ cwd: proj, preset: "app", projectName: "DemoApp" });
    assert.equal(res.config.preset, "app");
    assert.ok(fs.existsSync(path.join(proj, "memory-bank", "ACTIVE_CONTEXT.md")));
    assert.ok(fs.existsSync(path.join(proj, "memory-bank", "ARCHITECTURE.md")));
    assert.equal(fs.readFileSync(path.join(proj, "CLAUDE.md"), "utf8"), "@AGENTS.md\n");

    const st = getMemoryBankStatus({ cwd: proj });
    assert.equal(st.enabled, true);
    assert.equal(st.withinBudget, true);
    assert.ok(st.activeLines <= 80);

    // Test Antigravity SessionStart JSON schema
    const agyJson = JSON.parse(await runSessionStart({ format: "agy", cwd: proj }));
    assert.ok(
      agyJson?.injectSteps?.[0]?.systemMessage?.systemMessage?.includes(
        "[memory-bank L0 snapshot]"
      )
    );

    // Test Claude SessionStart JSON schema
    const ccJson = JSON.parse(await runSessionStart({ format: "claude", cwd: proj }));
    assert.equal(ccJson?.hookSpecificOutput?.hookEventName, "SessionStart");
    assert.ok(ccJson?.hookSpecificOutput?.additionalContext?.includes("DemoApp"));

    // Test >80 lines bloat warning detection
    const bloatedLines = Array.from({ length: 88 }, (_, i) => `Line ${i + 1}`).join("\n");
    fs.writeFileSync(path.join(proj, "memory-bank", "ACTIVE_CONTEXT.md"), bloatedLines, "utf8");
    const bloatedStatus = getMemoryBankStatus({ cwd: proj });
    assert.equal(bloatedStatus.withinBudget, false);
    assert.ok(bloatedStatus.warnings.length >= 1);

    // Disable preserves files but stops SessionStart injection
    disableMemoryBank({ cwd: proj });
    const afterOff = await runSessionStart({ format: "agy", cwd: proj });
    assert.equal(afterOff.trim(), "{}");
    assert.ok(fs.existsSync(path.join(proj, "memory-bank", "ACTIVE_CONTEXT.md")));

    // DESIGN_RELAY.md status parsing: both "- status: ACTIVE" and "- **status**: ACTIVE" vs CLEAR
    enableMemoryBank({ cwd: proj });
    const relayPath = path.join(proj, "memory-bank", "DESIGN_RELAY.md");

    fs.writeFileSync(relayPath, "# DESIGN RELAY\n\n- status: ACTIVE\n- topic: combat\n", "utf8");
    assert.equal(getMemoryBankStatus({ cwd: proj }).relayStatus, "ACTIVE");
    const agyActivePlain = JSON.parse(await runSessionStart({ format: "agy", cwd: proj }));
    assert.ok(
      agyActivePlain.injectSteps[0].systemMessage.systemMessage.includes("[memory-bank relay]")
    );

    fs.writeFileSync(relayPath, "# DESIGN RELAY\n\n- **status**: ACTIVE\n- topic: ui\n", "utf8");
    assert.equal(getMemoryBankStatus({ cwd: proj }).relayStatus, "ACTIVE");
    const agyActiveBold = JSON.parse(await runSessionStart({ format: "agy", cwd: proj }));
    assert.ok(
      agyActiveBold.injectSteps[0].systemMessage.systemMessage.includes("[memory-bank relay]")
    );

    fs.writeFileSync(relayPath, "# DESIGN RELAY\n\n- **status:** ACTIVE\n- topic: vfx\n", "utf8");
    assert.equal(getMemoryBankStatus({ cwd: proj }).relayStatus, "ACTIVE");

    // Also verify mb.mjs CLI "check" subcommand handles Chinese colon, bold+code, and --cwd= syntax
    const mbCliPath = path.join(REPO_ROOT, "skills", "mb", "scripts", "mb.mjs");
    fs.writeFileSync(relayPath, "# DESIGN RELAY\n\n- **status**：ACTIVE\n- topic: cn\n", "utf8");
    const mbCheckCn = JSON.parse(
      execFileSync(process.execPath, [mbCliPath, "check", `--cwd=${proj}`], { encoding: "utf8" })
    );
    assert.equal(mbCheckCn.relayStatus, "ACTIVE");

    fs.writeFileSync(relayPath, "# DESIGN RELAY\n\n- **status**: **`ACTIVE`**\n", "utf8");
    const mbCheckBoldCode = JSON.parse(
      execFileSync(process.execPath, [mbCliPath, "check", "--cwd", proj], { encoding: "utf8" })
    );
    assert.equal(mbCheckBoldCode.relayStatus, "ACTIVE");

    // Backticked key, backticked value, italic, and CN colon + code variants
    for (const validRelay of [
      "# DESIGN RELAY\n\n- `status`: ACTIVE\n",
      "# DESIGN RELAY\n\n- `status`: `ACTIVE`\n",
      "# DESIGN RELAY\n\n- **status**: `ACTIVE`   \r\n",
      "# DESIGN RELAY\n\n- **status**：`ACTIVE`\n",
      "# DESIGN RELAY\n\n- **status**: *ACTIVE*\n",
      "# DESIGN RELAY\n\n- **status**: ``ACTIVE``\n",
    ]) {
      fs.writeFileSync(relayPath, validRelay, "utf8");
      assert.equal(
        getMemoryBankStatus({ cwd: proj }).relayStatus,
        "ACTIVE",
        `Expected ACTIVE for relay content: ${JSON.stringify(validRelay)}`
      );
    }

    // Trailing garbage and unbalanced Markdown delimiters after ACTIVE MUST be rejected as CLEAR
    for (const badRelay of [
      "# DESIGN RELAY\n\n- **status**: ACTIVE_ARCHIVE\n",
      "# DESIGN RELAY\n\n- **status**: ACTIVE-OLD\n",
      "# DESIGN RELAY\n\n- **status**: `ACTIVE`foo\n",
      "# DESIGN RELAY\n\n- **status**: ACTIVE extra\n",
      "# DESIGN RELAY\n\n- **status**: `ACTIVE\n",
      "# DESIGN RELAY\n\n- **status**: `ACTIVE**\n",
      "# DESIGN RELAY\n\n- **status**: ACTIVE `\n",
      "# DESIGN RELAY\n\n- **status**: **ACTIVE\n",
      "# DESIGN RELAY\n\n- **status**: ACTIVE**\n",
    ]) {
      fs.writeFileSync(relayPath, badRelay, "utf8");
      assert.equal(
        getMemoryBankStatus({ cwd: proj }).relayStatus,
        "CLEAR",
        `Expected CLEAR for relay content: ${JSON.stringify(badRelay)}`
      );
    }

    // Malformed file:/// URI in workspacePaths must skip cleanly to the next valid workspacePath (from unrelated cwd!)
    const unrelatedCwd = makeTempDir("relay-kit-unrelated-cwd-");
    try {
      const cleanEnv = { ...process.env };
      delete cleanEnv.CLAUDE_PROJECT_DIR;
      const uriFallbackOut = execFileSync(
        process.execPath,
        [mbCliPath, "session-start", "--format", "agy"],
        {
          cwd: unrelatedCwd,
          env: cleanEnv,
          input: JSON.stringify({ workspacePaths: ["file:///invalid%ZZuri", proj] }),
          encoding: "utf8",
        }
      );
      const uriFallbackMsg =
        JSON.parse(uriFallbackOut)?.injectSteps?.[0]?.systemMessage?.systemMessage || "";
      assert.ok(uriFallbackMsg.includes("[memory-bank L0 snapshot]"));
      assert.ok(uriFallbackMsg.includes(path.resolve(proj)));

      // Minor #6: session-start.mjs supports --format=<val> and --cwd=<val> equals syntax
      const sessionStartPath = path.join(REPO_ROOT, "skills", "mb", "scripts", "session-start.mjs");
      const eqHookOut = execFileSync(
        process.execPath,
        [sessionStartPath, "--format=claude", `--cwd=${proj}`],
        {
          cwd: unrelatedCwd,
          env: cleanEnv,
          encoding: "utf8",
        }
      );
      const eqHookJson = JSON.parse(eqHookOut);
      assert.equal(eqHookJson?.hookSpecificOutput?.hookEventName, "SessionStart");
      assert.ok(
        (eqHookJson?.hookSpecificOutput?.additionalContext || "").includes("[memory-bank L0 snapshot]")
      );
      assert.ok(eqHookJson.hookSpecificOutput.additionalContext.includes(path.resolve(proj)));

      const eqStdinOut = execFileSync(
        process.execPath,
        [sessionStartPath, "--format=claude"],
        {
          cwd: unrelatedCwd,
          env: cleanEnv,
          input: JSON.stringify({ cwd: proj }),
          encoding: "utf8",
        }
      );
      const eqStdinJson = JSON.parse(eqStdinOut);
      assert.equal(eqStdinJson?.hookSpecificOutput?.hookEventName, "SessionStart");
      assert.ok(eqStdinJson.hookSpecificOutput.additionalContext.includes(path.resolve(proj)));

      // Whitespace-only --format / --cwd must fall back cleanly instead of breaking JSON or skipping stdin
      const wsFmtOut = execFileSync(
        process.execPath,
        [sessionStartPath, "--format=   ", `--cwd=${proj}`],
        { cwd: unrelatedCwd, env: cleanEnv, encoding: "utf8" }
      );
      const wsFmtJson = JSON.parse(wsFmtOut);
      assert.ok(
        (wsFmtJson?.injectSteps?.[0]?.systemMessage?.systemMessage || "").includes(
          "[memory-bank L0 snapshot]"
        )
      );
      const wsCwdOut = execFileSync(
        process.execPath,
        [sessionStartPath, "--format=claude", "--cwd=   "],
        {
          cwd: unrelatedCwd,
          env: cleanEnv,
          input: JSON.stringify({ cwd: proj }),
          encoding: "utf8",
        }
      );
      assert.ok(
        (JSON.parse(wsCwdOut)?.hookSpecificOutput?.additionalContext || "").includes(
          path.resolve(proj)
        )
      );
      const missingValOut = execFileSync(
        process.execPath,
        [sessionStartPath, "--cwd", "--format=claude"],
        {
          cwd: unrelatedCwd,
          env: cleanEnv,
          input: JSON.stringify({ cwd: proj }),
          encoding: "utf8",
        }
      );
      assert.equal(JSON.parse(missingValOut)?.hookSpecificOutput?.hookEventName, "SessionStart");
    } finally {
      fs.rmSync(unrelatedCwd, { recursive: true, force: true });
    }

    fs.writeFileSync(relayPath, "# DESIGN RELAY\n\n- **status**: CLEAR\n", "utf8");
    assert.equal(getMemoryBankStatus({ cwd: proj }).relayStatus, "CLEAR");
    const agyClear = JSON.parse(await runSessionStart({ format: "agy", cwd: proj }));
    assert.ok(
      !agyClear.injectSteps[0].systemMessage.systemMessage.includes("[memory-bank relay]")
    );

    // mb.mjs edge cases: empty flags rejected cleanly, orphan endMarker before startMarker, case-insensitive .UPROJECT
    for (const badMbArgs of [
      ["on", "--cwd", proj, "--preset="],
      ["on", "--cwd="],
      ["on", "--cwd", proj, "--name="],
      ["on", "--cwd", proj, "--name"],
      ["session-start", "--cwd", proj, "--format="],
    ]) {
      let failed = false;
      try {
        execFileSync(process.execPath, [mbCliPath, ...badMbArgs], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        });
      } catch (err) {
        failed = true;
        assert.equal((err.stdout || "").trim(), "");
        assert.ok((err.stderr || "").trim().length > 0);
      }
      assert.equal(failed, true, `mb.mjs must reject: ${badMbArgs.join(" ")}`);
    }

    const orphanInput =
      "<!-- memory-bank:end -->\nHeader\n<!-- memory-bank:start -->\nOLD\n<!-- memory-bank:end -->\nTail\n";
    const upserted = upsertMarkedBlock(
      orphanInput,
      "<!-- memory-bank:start -->\nNEW\n<!-- memory-bank:end -->",
      "<!-- memory-bank:start -->",
      "<!-- memory-bank:end -->"
    );
    assert.equal(
      upserted,
      "<!-- memory-bank:end -->\nHeader\n<!-- memory-bank:start -->\nNEW\n<!-- memory-bank:end -->\nTail\n"
    );

    const upperUprojDir = makeTempDir("relay-kit-uproj-");
    try {
      fs.writeFileSync(path.join(upperUprojDir, "MyAction.UPROJECT"), "{}\n", "utf8");
      assert.equal(detectPreset(upperUprojDir), "game");
    } finally {
      fs.rmSync(upperUprojDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(proj, { recursive: true, force: true });
  }
}

async function testGameKitInitAndCustomProjectProtection() {
  const freshGame = makeTempDir("relay-kit-game-");
  const customGame = makeTempDir("relay-kit-custom-");
  try {
    // 1. Fresh Godot 4 project
    fs.writeFileSync(path.join(freshGame, "project.godot"), "[application]\n", "utf8");
    const initRes = await initGameKit({ cwd: freshGame, projectName: "StarDrifter" });
    assert.equal(initRes.engine, "godot4");
    assert.ok(
      fs.existsSync(path.join(freshGame, "docs", "design", "00_DESIGN_SESSION_PROTOCOL.md"))
    );
    assert.ok(fs.existsSync(path.join(freshGame, "docs", "ASSET_PIPELINE_SOP.md")));
    assert.ok(fs.existsSync(path.join(freshGame, "memory-bank", "DESIGN_RELAY.md")));
    assert.ok(fs.existsSync(path.join(freshGame, "previs", ".gdignore")));
    assert.ok(
      fs.existsSync(path.join(freshGame, ".agents", "skills", "game-director", "SKILL.md"))
    );
    assert.ok(
      fs.existsSync(path.join(freshGame, ".claude", "skills", "game-director", "SKILL.md"))
    );

    // Test eject prevents overwrite on update
    const ej = ejectGameKit({ cwd: freshGame });
    assert.equal(ej.ejected.length, 6);
    fs.writeFileSync(
      path.join(freshGame, ".agents", "skills", "game-director", "SKILL.md"),
      "# MY EJECTED CUSTOM DIRECTOR\n",
      "utf8"
    );
    await initGameKit({ cwd: freshGame, update: true });
    assert.equal(
      fs.readFileSync(
        path.join(freshGame, ".agents", "skills", "game-director", "SKILL.md"),
        "utf8"
      ),
      "# MY EJECTED CUSTOM DIRECTOR\n"
    );

    // 2. Existing custom project (unmanaged skills & unmanaged Auto-Triage in AGENTS.md) MUST NOT be overwritten!
    const customSkillDir = path.join(customGame, ".agents", "skills", "game-director");
    fs.mkdirSync(customSkillDir, { recursive: true });
    fs.writeFileSync(path.join(customSkillDir, "SKILL.md"), "# BESPOKE LEGACY SKILL\n", "utf8");
    fs.writeFileSync(
      path.join(customGame, "AGENTS.md"),
      "<!-- memory-bank:start -->\nold\n<!-- memory-bank:end -->\n## Custom Auto-Triage with /game-director\n",
      "utf8"
    );

    const protectRes = await initGameKit({ cwd: customGame });
    assert.equal(protectRes.agentsMdGameKitBlock, "skipped-existing-custom-triage");
    assert.equal(
      fs.readFileSync(path.join(customSkillDir, "SKILL.md"), "utf8"),
      "# BESPOKE LEGACY SKILL\n"
    );
    // Minor #3: single-mirror custom unmanaged skill MUST NOT install generic template into empty sibling mirror
    assert.equal(
      protectRes.projectSkills.find((s) => s.target === ".agents/skills/game-director").status,
      "skipped-custom-existing"
    );
    assert.equal(
      protectRes.projectSkills.find((s) => s.target === ".claude/skills/game-director").status,
      "skipped-custom-existing-sibling"
    );
    assert.equal(
      fs.existsSync(path.join(customGame, ".claude", "skills", "game-director")),
      false
    );
    const gkStatus = statusGameKit({ cwd: customGame });
    assert.equal(gkStatus.skillDetails["game-director"].agents.status, "custom-unmanaged");
    assert.equal(gkStatus.skillDetails["game-director"].claude.status, "missing");
    assert.equal(gkStatus.skillDetails["game-director"].diverged, true);
    assert.equal(
      gkStatus.skills["game-director"],
      "diverged (custom-unmanaged vs missing-in-claude)"
    );

    // When both mirrors hold matching custom unmanaged copies, summary reports "custom-unmanaged" cleanly
    const customClaudeDir = path.join(customGame, ".claude", "skills", "game-director");
    fs.mkdirSync(customClaudeDir, { recursive: true });
    fs.writeFileSync(path.join(customClaudeDir, "SKILL.md"), "# BESPOKE LEGACY SKILL\n", "utf8");
    const dualCustomStatus = statusGameKit({ cwd: customGame });
    assert.equal(dualCustomStatus.skillDetails["game-director"].diverged, false);
    assert.equal(dualCustomStatus.skills["game-director"], "custom-unmanaged");

    // Reverse mirror check: single-mirror custom unmanaged in .claude MUST NOT inject into missing .agents
    fs.rmSync(customSkillDir, { recursive: true, force: true });
    const reverseProtectRes = await initGameKit({ cwd: customGame, update: true });
    assert.equal(
      reverseProtectRes.projectSkills.find((s) => s.target === ".agents/skills/game-director").status,
      "skipped-custom-existing-sibling"
    );
    assert.equal(fs.existsSync(customSkillDir), false);
    assert.equal(
      statusGameKit({ cwd: customGame }).skills["game-director"],
      "diverged (missing-in-agents vs custom-unmanaged)"
    );
  } finally {
    fs.rmSync(freshGame, { recursive: true, force: true });
    fs.rmSync(customGame, { recursive: true, force: true });
  }
}

function testVersionSyncAndBudgets() {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.version, "1.1.0");

  const versionFiles = [
    "adapters/antigravity/plugin.json",
    ".claude-plugin/plugin.json",
    ".codex-plugin/plugin.json",
  ];
  for (const rel of versionFiles) {
    const j = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"));
    assert.equal(j.version, pkg.version, `Version mismatch in ${rel}: ${j.version} !== ${pkg.version}`);
  }

  const gkScript = fs.readFileSync(
    path.join(REPO_ROOT, "skills", "game-kit", "scripts", "game-kit.mjs"),
    "utf8"
  );
  const fnMatch = gkScript.match(/function readKitVersion\(\)\s*\{[\s\S]*?return\s+"(\d+\.\d+\.\d+)"\s*;/);
  assert.ok(fnMatch, "Could not locate readKitVersion() fallback string in game-kit.mjs");
  assert.equal(
    fnMatch[1],
    pkg.version,
    `readKitVersion() fallback mismatch: ${fnMatch[1]} !== ${pkg.version}`
  );

  const countLines = (text) => text.replace(/\r?\n$/, "").split(/\r?\n/).length;
  const budgets = [
    { rel: "skills/game-kit/templates/00_DESIGN_SESSION_PROTOCOL.md", maxLines: 58, maxBytes: 7000 },
    { rel: "skills/game-kit/project-skills/game-director/SKILL.md", maxLines: 78, maxBytes: 9600 },
    { rel: "skills/game-kit/project-skills/game-dev/SKILL.md", maxLines: 72, maxBytes: 7800 },
    { rel: "skills/game-kit/project-skills/design-relay/SKILL.md", maxLines: 45, maxBytes: 4500 },
    { rel: "skills/game-kit/profiles/godot4.md", maxLines: 10, maxBytes: 2100 },
    { rel: "skills/game-kit/profiles/unity.md", maxLines: 10, maxBytes: 2100 },
    { rel: "skills/game-kit/profiles/web-game.md", maxLines: 10, maxBytes: 2100 },
    { rel: "skills/game-kit/profiles/generic.md", maxLines: 10, maxBytes: 2100 },
  ];

  for (const b of budgets) {
    const content = fs.readFileSync(path.join(REPO_ROOT, b.rel), "utf8");
    const lines = countLines(content);
    const bytes = Buffer.byteLength(content, "utf8");
    assert.ok(lines <= b.maxLines, `${b.rel} line budget exceeded: ${lines} > ${b.maxLines}`);
    assert.ok(bytes <= b.maxBytes, `${b.rel} UTF-8 byte budget exceeded: ${bytes} > ${b.maxBytes}`);
  }

  // Structural sanity assertions on updated templates/skills/profiles
  const protocolText = fs.readFileSync(
    path.join(REPO_ROOT, "skills/game-kit/templates/00_DESIGN_SESSION_PROTOCOL.md"),
    "utf8"
  );
  assert.ok(protocolText.includes("8 条强制红线"));
  assert.ok(protocolText.includes("[Pre-Flight Spike]"));
  assert.ok(protocolText.includes("灰盒验证期") && protocolText.includes("质感交付期"));

  const directorText = fs.readFileSync(
    path.join(REPO_ROOT, "skills/game-kit/project-skills/game-director/SKILL.md"),
    "utf8"
  );
  assert.ok(!directorText.includes("F5"), "game-director/SKILL.md should be engine-neutral (no F5)");
  assert.ok(directorText.includes("实机试玩验收表"));
  assert.ok(directorText.includes("[Pre-Flight Spike]"));

  const devText = fs.readFileSync(
    path.join(REPO_ROOT, "skills/game-kit/project-skills/game-dev/SKILL.md"),
    "utf8"
  );
  for (const token of ["Tier 0", "Tier 1", "Tier 2", "L1", "L2", "L3", "L4", "Default-FAIL"]) {
    assert.ok(devText.includes(token), `game-dev/SKILL.md missing ${token}`);
  }

  const godotProfile = fs.readFileSync(
    path.join(REPO_ROOT, "skills/game-kit/profiles/godot4.md"),
    "utf8"
  );
  assert.ok(!godotProfile.includes("reset_physics_interpolation"));
  assert.ok(!godotProfile.includes(".png.import"));
}

async function testGameKitV110LifecycleAndProtections() {
  const unrealDir = makeTempDir("relay-kit-unreal-");
  const preserveDir = makeTempDir("relay-kit-preserve-");
  const hashDir = makeTempDir("relay-kit-hash-");
  const ejectedV11Dir = makeTempDir("relay-kit-eject11-");
  const ejectedLegacyDir = makeTempDir("relay-kit-eject10-");

  try {
    // 1. .uproject auto-detects generic (even when package.json also exists) & invalid --engine throws
    fs.writeFileSync(path.join(unrealDir, "DemoAction.uproject"), "{}\n", "utf8");
    fs.writeFileSync(path.join(unrealDir, "package.json"), '{"name":"tools"}\n', "utf8");
    assert.equal(detectEngine(unrealDir), "generic");
    const unrealInit = await initGameKit({ cwd: unrealDir, projectName: "ActionSandbox" });
    assert.equal(unrealInit.engine, "generic");
    assert.ok(
      fs.readFileSync(path.join(unrealDir, "AGENTS.md"), "utf8").includes("Profile: `generic`")
    );

    await assert.rejects(
      () => initGameKit({ cwd: unrealDir, engine: "foo" }),
      /Unsupported engine/
    );
    await assert.rejects(
      () => initGameKit({ cwd: unrealDir, engine: "" }),
      /Unsupported engine/
    );
    await assert.rejects(
      () => initGameKit({ cwd: unrealDir, engine: null }),
      /Unsupported engine/
    );

    // CLI subprocess rejects invalid --engine (both space and = forms) with non-zero exit & zero stdout pollution
    const cliPath = path.join(REPO_ROOT, "skills", "game-kit", "scripts", "game-kit.mjs");
    for (const badArgs of [
      ["init", "--cwd", unrealDir, "--engine", "foo"],
      ["init", `--cwd=${unrealDir}`, "--engine=foo"],
      ["init", `--cwd=${unrealDir}`, "--engine="],
      ["init", "--cwd", unrealDir, "--engine", ""],
    ]) {
      let cliFailed = false;
      try {
        execFileSync(process.execPath, [cliPath, ...badArgs], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        });
      } catch (err) {
        cliFailed = true;
        assert.equal((err.stdout || "").trim(), "");
        assert.ok((err.stderr || "").includes("Unsupported engine"));
      }
      assert.equal(cliFailed, true, `CLI should exit non-zero on ${badArgs.join(" ")}`);
    }

    // CLI --engine=unity equals syntax works cleanly (does NOT silently fall back to godot4)
    const eqDir = makeTempDir("relay-kit-eq-");
    try {
      const eqOut = execFileSync(
        process.execPath,
        [cliPath, "init", `--cwd=${eqDir}`, "--engine=unity", "--name=EqualsEngine"],
        { encoding: "utf8" }
      );
      const eqJson = JSON.parse(eqOut);
      assert.equal(eqJson.engine, "unity");
      assert.equal(eqJson.projectName, "EqualsEngine");
    } finally {
      fs.rmSync(eqDir, { recursive: true, force: true });
    }

    let cliMissingValFailed = false;
    try {
      execFileSync(process.execPath, [cliPath, "init", "--cwd", unrealDir, "--engine"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      cliMissingValFailed = true;
      assert.equal((err.stdout || "").trim(), "");
      assert.ok((err.stderr || "").includes("--engine requires a value"));
    }
    assert.equal(cliMissingValFailed, true, "CLI should reject bare --engine flag without value");

    // 2. CLI update outputs pure valid JSON with docsSkipped & notices and preserves customized docs
    const protoPath = path.join(unrealDir, "docs", "design", "00_DESIGN_SESSION_PROTOCOL.md");
    const customProto = "# CUSTOM PROTOCOL DO NOT OVERWRITE\n";
    fs.writeFileSync(protoPath, customProto, "utf8");
    const cliUpdateOut = execFileSync(process.execPath, [cliPath, "update", "--cwd", unrealDir], {
      encoding: "utf8",
    });
    const cliUpdateJson = JSON.parse(cliUpdateOut);
    assert.equal(cliUpdateJson.ok, true);
    assert.ok(cliUpdateJson.docsSkipped.includes("docs/design/00_DESIGN_SESSION_PROTOCOL.md"));
    assert.ok(cliUpdateJson.docsSkipped.includes("docs/ASSET_PIPELINE_SOP.md"));
    assert.ok(cliUpdateJson.docsSkipped.includes("memory-bank/DESIGN_RELAY.md"));
    assert.ok(Array.isArray(cliUpdateJson.notices) && cliUpdateJson.notices.length >= 1);
    assert.equal(fs.readFileSync(protoPath, "utf8"), customProto);

    // 3. update preserves custom projectName, saved engine, and /mb off (enabled: false)
    await initGameKit({ cwd: preserveDir, projectName: "CustomStudioTitle", engine: "generic" });
    disableMemoryBank({ cwd: preserveDir });
    const preservedUpd = await initGameKit({ cwd: preserveDir, update: true });
    assert.equal(preservedUpd.projectName, "CustomStudioTitle");
    assert.equal(preservedUpd.engine, "generic");
    assert.equal(preservedUpd.memoryBankEnabled, false);
    const preservedCfg = JSON.parse(
      fs.readFileSync(path.join(preserveDir, "memory-bank", ".config.json"), "utf8")
    );
    assert.equal(preservedCfg.projectName, "CustomStudioTitle");
    assert.equal(preservedCfg.enabled, false);
    assert.equal((await runSessionStart({ format: "agy", cwd: preserveDir })).trim(), "{}");
    // Explicit /mb on still re-enables cleanly
    const reEnabled = enableMemoryBank({ cwd: preserveDir });
    assert.equal(reEnabled.config.enabled, true);

    // Even if AGENTS.md is removed (e.g. custom mode), saved engine is still recovered from stamp
    fs.rmSync(path.join(preserveDir, "AGENTS.md"), { force: true });
    const stampEngineUpd = await initGameKit({ cwd: preserveDir, update: true });
    assert.equal(stampEngineUpd.engine, "generic");

    // 4. contentHash protects locally modified un-ejected skill + CRLF normalization + smooth upgrade of legacy v1.0.1 stamp + mirror divergence check
    await initGameKit({ cwd: hashDir, projectName: "HashGuard" });
    // Converting LF -> CRLF on an unmodified skill must NOT trigger false-positive localModified
    const crlfSkillPath = path.join(hashDir, ".agents", "skills", "design-relay", "SKILL.md");
    fs.writeFileSync(
      crlfSkillPath,
      fs.readFileSync(crlfSkillPath, "utf8").replace(/\r?\n/g, "\r\n"),
      "utf8"
    );
    assert.equal(statusGameKit({ cwd: hashDir }).skillDetails["design-relay"].agents.localModified, false);
    const agentsDevMd = path.join(hashDir, ".agents", "skills", "game-dev", "SKILL.md");
    const agentsDevStamp = JSON.parse(
      fs.readFileSync(
        path.join(hashDir, ".agents", "skills", "game-dev", ".relay-kit-stamp.json"),
        "utf8"
      )
    );
    assert.match(agentsDevStamp.contentHash, /^[a-f0-9]{64}$/);
    assert.equal(agentsDevStamp.engine, "godot4");

    // Local manual edit on .agents/skills/game-dev/SKILL.md (un-ejected)
    const manualDevText = "# MY UN-EJECTED LOCAL TWEAK\n";
    fs.writeFileSync(agentsDevMd, manualDevText, "utf8");

    // Simulate legacy v1.0.1 stamp lacking contentHash on game-director in both mirrors
    for (const mirror of [".agents", ".claude"]) {
      const legacyStampPath = path.join(
        hashDir,
        mirror,
        "skills",
        "game-director",
        ".relay-kit-stamp.json"
      );
      fs.writeFileSync(
        legacyStampPath,
        JSON.stringify(
          { managedBy: "relay-kit", version: "1.0.1", ejected: false, updatedAt: "2026-01-01T00:00:00Z" },
          null,
          2
        ) + "\n",
        "utf8"
      );
    }

    const hashUpd = await initGameKit({ cwd: hashDir, update: true });
    const agDevEntry = hashUpd.projectSkills.find((s) => s.target === ".agents/skills/game-dev");
    assert.equal(agDevEntry.status, "skipped-local-modified");
    assert.equal(fs.readFileSync(agentsDevMd, "utf8"), manualDevText);

    const agDirEntry = hashUpd.projectSkills.find(
      (s) => s.target === ".agents/skills/game-director"
    );
    assert.equal(agDirEntry.status, "updated");
    assert.equal(agDirEntry.legacyStampUpgraded, true);
    const upgradedDirStamp = JSON.parse(
      fs.readFileSync(
        path.join(hashDir, ".agents", "skills", "game-director", ".relay-kit-stamp.json"),
        "utf8"
      )
    );
    assert.equal(upgradedDirStamp.version, "1.1.0");
    assert.match(upgradedDirStamp.contentHash, /^[a-f0-9]{64}$/);
    assert.ok(hashUpd.notices.some((n) => n.includes("legacy v1.0.x")));
    assert.ok(hashUpd.notices.some((n) => n.includes("contentHash")));

    // statusGameKit() inspects BOTH .agents and .claude and flags divergence
    const hashStatus = statusGameKit({ cwd: hashDir });
    assert.equal(hashStatus.kitVersion, "1.1.0");
    assert.equal(hashStatus.engine, "godot4");
    assert.equal(hashStatus.skillMirrorsDiverged, true);
    assert.equal(hashStatus.skillDetails["game-dev"].agents.localModified, true);
    assert.equal(hashStatus.skillDetails["game-dev"].claude.localModified, false);
    assert.equal(hashStatus.skillDetails["game-dev"].diverged, true);

    // Delete one claude mirror skill -> existence-mismatch flagged AND top-level skills[s] reflects divergence (Minor #3)
    fs.rmSync(path.join(hashDir, ".claude", "skills", "design-relay"), {
      recursive: true,
      force: true,
    });
    const missingMirrorStatus = statusGameKit({ cwd: hashDir });
    assert.ok(
      missingMirrorStatus.mirrorDivergenceDetails.some(
        (d) => d.skill === "design-relay" && d.reason === "existence-mismatch"
      )
    );
    assert.equal(
      missingMirrorStatus.skills["design-relay"],
      "diverged (managed vs missing-in-claude)"
    );

    // Broken link in .claude mirror while .agents exists -> top-level skills[s] reflects broken-link-in-claude
    fs.symlinkSync(
      path.join(hashDir, "non-existent-claude-target"),
      path.join(hashDir, ".claude", "skills", "design-relay"),
      process.platform === "win32" ? "junction" : "dir"
    );
    const brokenClaudeStatus = statusGameKit({ cwd: hashDir });
    assert.equal(
      brokenClaudeStatus.skills["design-relay"],
      "diverged (managed vs broken-link-in-claude)"
    );

    // --force cleans stray extra files, overwrites locally modified skill, and restores full mirror parity
    const strayFile = path.join(hashDir, ".agents", "skills", "game-dev", "extra-stray.md");
    fs.writeFileSync(strayFile, "# stray\n", "utf8");
    const forceCliOut = execFileSync(
      process.execPath,
      [cliPath, "--force", "update", "--cwd", hashDir],
      { encoding: "utf8" }
    );
    const forceCliJson = JSON.parse(forceCliOut);
    assert.equal(forceCliJson.ok, true);
    assert.equal(fs.existsSync(strayFile), false, "--force must clean stray files in skill dir");
    const syncedStatus = statusGameKit({ cwd: hashDir });
    assert.equal(syncedStatus.skillMirrorsDiverged, false);
    assert.equal(syncedStatus.skillDetails["game-dev"].agents.localModified, false);

    // Foreign / non-relay-kit stamp JSON must NOT be silently overwritten as a legacy stamp
    const foreignSkillMd = path.join(hashDir, ".agents", "skills", "game-dev", "SKILL.md");
    const foreignStampPath = path.join(
      hashDir,
      ".agents",
      "skills",
      "game-dev",
      ".relay-kit-stamp.json"
    );
    fs.writeFileSync(foreignSkillMd, "# FOREIGN TOOL SKILL\n", "utf8");
    fs.writeFileSync(foreignStampPath, JSON.stringify({ managedBy: "other-tool" }), "utf8");
    const foreignUpd = await initGameKit({ cwd: hashDir, update: true });
    assert.equal(
      foreignUpd.projectSkills.find((s) => s.target === ".agents/skills/game-dev").status,
      "skipped-invalid-stamp"
    );
    assert.equal(fs.readFileSync(foreignSkillMd, "utf8"), "# FOREIGN TOOL SKILL\n");
    assert.ok(foreignUpd.notices.some((n) => n.includes("invalid or non-relay-kit stamp")));
    assert.equal(
      statusGameKit({ cwd: hashDir }).skillDetails["game-dev"].agents.status,
      "invalid-stamp"
    );

    // Directory junction/symlink added inside a managed skill dir is unconditionally detected as localModified by contentHash
    await initGameKit({ cwd: hashDir, update: true, force: true });
    const junctionTarget = path.join(hashDir, "previs");
    const junctionInSkill = path.join(hashDir, ".agents", "skills", "design-relay", "linked-previs");
    fs.symlinkSync(
      junctionTarget,
      junctionInSkill,
      process.platform === "win32" ? "junction" : "dir"
    );
    assert.equal(
      statusGameKit({ cwd: hashDir }).skillDetails["design-relay"].agents.localModified,
      true
    );
    const symUpd = await initGameKit({ cwd: hashDir, update: true });
    assert.equal(
      symUpd.projectSkills.find((s) => s.target === ".agents/skills/design-relay").status,
      "skipped-local-modified"
    );
    // --force removes the junction safely without touching the target directory
    await initGameKit({ cwd: hashDir, update: true, force: true });
    assert.equal(fs.existsSync(junctionInSkill), false);
    assert.equal(fs.existsSync(junctionTarget), true);
    assert.equal(
      statusGameKit({ cwd: hashDir }).skillDetails["design-relay"].agents.localModified,
      false
    );

    // Programmatic APIs must reject explicit empty/whitespace cwd rather than touching process.cwd()
    await assert.rejects(() => initGameKit({ cwd: "" }), /--cwd/);
    await assert.rejects(() => initGameKit({ cwd: "   " }), /--cwd/);
    assert.throws(() => statusGameKit({ cwd: "" }), /--cwd/);
    assert.throws(() => ejectGameKit({ cwd: "   " }), /--cwd/);

    // Broken Junction/symlink at skill dir MUST be flagged as broken-link in statusGameKit() and recover cleanly WITHOUT --force on both init and update
    const brokenAgentsDev = path.join(hashDir, ".agents", "skills", "game-dev");
    const brokenClaudeDev = path.join(hashDir, ".claude", "skills", "game-dev");
    fs.rmSync(brokenAgentsDev, { recursive: true, force: true });
    fs.rmSync(brokenClaudeDev, { recursive: true, force: true });
    fs.symlinkSync(
      path.join(hashDir, "non-existent-skill-target"),
      brokenAgentsDev,
      process.platform === "win32" ? "junction" : "dir"
    );
    const brokenLinkStatus = statusGameKit({ cwd: hashDir });
    assert.equal(brokenLinkStatus.skillDetails["game-dev"].agents.status, "broken-link");
    assert.equal(brokenLinkStatus.skillDetails["game-dev"].claude.status, "missing");
    assert.equal(brokenLinkStatus.skillDetails["game-dev"].diverged, true);
    assert.equal(brokenLinkStatus.skillMirrorsDiverged, true);
    assert.equal(brokenLinkStatus.skills["game-dev"], "diverged (broken-link vs missing)");

    const recoverInit = await initGameKit({ cwd: hashDir });
    const recoverInitEntry = recoverInit.projectSkills.find(
      (s) => s.target === ".agents/skills/game-dev"
    );
    assert.equal(recoverInitEntry.status, "installed");
    assert.equal(recoverInitEntry.recoveredBrokenLink, true);
    assert.equal(fs.lstatSync(brokenAgentsDev).isSymbolicLink(), false);
    assert.ok(fs.existsSync(path.join(brokenAgentsDev, "SKILL.md")));

    fs.rmSync(brokenClaudeDev, { recursive: true, force: true });
    fs.symlinkSync(
      path.join(hashDir, "non-existent-skill-target-2"),
      brokenClaudeDev,
      process.platform === "win32" ? "junction" : "dir"
    );
    const recoverUpdate = await initGameKit({ cwd: hashDir, update: true });
    const recoverUpdateEntry = recoverUpdate.projectSkills.find(
      (s) => s.target === ".claude/skills/game-dev"
    );
    assert.equal(recoverUpdateEntry.status, "updated");
    assert.equal(recoverUpdateEntry.recoveredBrokenLink, true);
    assert.equal(fs.lstatSync(brokenClaudeDev).isSymbolicLink(), false);
    assert.ok(fs.existsSync(path.join(brokenClaudeDev, "SKILL.md")));

    // Medium #1: valid Junction on game-kit skill dir is unlinked on install/update WITHOUT mutating external target
    const validGkWrap = makeTempDir("relay-kit-gk-valid-link-");
    try {
      const validGkProj = path.join(validGkWrap, "proj");
      const extEmptyTarget = path.join(validGkWrap, "ext-empty-skill");
      const extManagedTarget = path.join(validGkWrap, "ext-managed-skill");
      fs.mkdirSync(path.join(validGkProj, ".agents", "skills"), { recursive: true });
      fs.mkdirSync(extEmptyTarget, { recursive: true });
      fs.mkdirSync(extManagedTarget, { recursive: true });

      const linkType = process.platform === "win32" ? "junction" : "dir";
      const agentsDevLink = path.join(validGkProj, ".agents", "skills", "game-dev");
      fs.symlinkSync(extEmptyTarget, agentsDevLink, linkType);

      // Fresh init on valid junction pointing to empty external dir unlinks junction and keeps external dir empty
      const initLinkedRes = await initGameKit({ cwd: validGkProj, projectName: "LinkGuard" });
      assert.equal(
        initLinkedRes.projectSkills.find((s) => s.target === ".agents/skills/game-dev").status,
        "installed"
      );
      assert.equal(fs.lstatSync(agentsDevLink).isSymbolicLink(), false);
      assert.ok(fs.existsSync(path.join(agentsDevLink, "SKILL.md")));
      assert.deepEqual(fs.readdirSync(extEmptyTarget), []);

      // Replace .agents/skills/game-dev with valid junction to an external managed skill (legacy stamp without hash) -> update MUST unlink without mutating external target
      fs.writeFileSync(path.join(extManagedTarget, "SKILL.md"), "# EXTERNAL MANAGED COPY\n", "utf8");
      fs.writeFileSync(
        path.join(extManagedTarget, ".relay-kit-stamp.json"),
        JSON.stringify({ managedBy: "relay-kit", version: "1.0.1", ejected: false }, null, 2) + "\n",
        "utf8"
      );
      fs.rmSync(agentsDevLink, { recursive: true, force: true });
      fs.symlinkSync(extManagedTarget, agentsDevLink, linkType);

      const updLinkedRes = await initGameKit({ cwd: validGkProj, update: true });
      assert.equal(
        updLinkedRes.projectSkills.find((s) => s.target === ".agents/skills/game-dev").status,
        "updated"
      );
      assert.equal(fs.lstatSync(agentsDevLink).isSymbolicLink(), false);
      assert.equal(
        fs.readFileSync(path.join(extManagedTarget, "SKILL.md"), "utf8"),
        "# EXTERNAL MANAGED COPY\n"
      );

      // Broken parent container (.claude/skills) recovers cleanly without crashing, while valid symlinked parent is preserved
      const brokenParentProj = path.join(validGkWrap, "broken-parent-proj");
      fs.mkdirSync(path.join(brokenParentProj, ".claude"), { recursive: true });
      fs.symlinkSync(
        path.join(validGkWrap, "non-existent-skills-parent"),
        path.join(brokenParentProj, ".claude", "skills"),
        linkType
      );
      assert.equal(
        statusGameKit({ cwd: brokenParentProj }).skillDetails["game-dev"].claude.status,
        "broken-link"
      );
      const brokenParentInit = await initGameKit({ cwd: brokenParentProj, projectName: "ParentFix" });
      assert.equal(brokenParentInit.ok, true);
      assert.equal(
        fs.lstatSync(path.join(brokenParentProj, ".claude", "skills")).isSymbolicLink(),
        false
      );
      assert.ok(
        fs.existsSync(path.join(brokenParentProj, ".claude", "skills", "game-dev", "SKILL.md"))
      );

      // Symlinked SKILL.md and broken/valid symlinked .relay-kit-stamp.json inside a real skill dir are unlinked before write
      const innerSymDir = path.join(validGkProj, ".agents", "skills", "design-relay");
      const innerExtTarget = path.join(validGkWrap, "inner-ext-target");
      fs.mkdirSync(innerExtTarget, { recursive: true });
      fs.writeFileSync(path.join(innerExtTarget, "sentinel.txt"), "inner-untouched\n", "utf8");
      fs.rmSync(path.join(innerSymDir, "SKILL.md"), { force: true });
      fs.rmSync(path.join(innerSymDir, ".relay-kit-stamp.json"), { force: true });
      // Empty dir with broken stamp symlink + valid SKILL.md symlink exercises both copyDirRecursive(d) and stampPath unlinking
      fs.symlinkSync(
        path.join(validGkWrap, "non-existent-stamp-target"),
        path.join(innerSymDir, ".relay-kit-stamp.json"),
        linkType
      );
      const initInnerRes = await initGameKit({ cwd: validGkProj, update: true });
      assert.equal(
        initInnerRes.projectSkills.find((s) => s.target === ".agents/skills/design-relay").status,
        "updated"
      );
      assert.equal(
        fs.lstatSync(path.join(innerSymDir, ".relay-kit-stamp.json")).isSymbolicLink(),
        false
      );
      // Now legacy stamp + symlinked SKILL.md -> update must unlink SKILL.md without mutating innerExtTarget
      fs.rmSync(path.join(innerSymDir, "SKILL.md"), { force: true });
      try {
        fs.symlinkSync(path.join(innerExtTarget, "sentinel.txt"), path.join(innerSymDir, "SKILL.md"), "file");
      } catch {
        fs.symlinkSync(innerExtTarget, path.join(innerSymDir, "SKILL.md"), linkType);
      }
      fs.writeFileSync(
        path.join(innerSymDir, ".relay-kit-stamp.json"),
        JSON.stringify({ managedBy: "relay-kit", version: "1.0.1", ejected: false }, null, 2) + "\n",
        "utf8"
      );
      const updInnerRes = await initGameKit({ cwd: validGkProj, update: true });
      assert.equal(
        updInnerRes.projectSkills.find((s) => s.target === ".agents/skills/design-relay").status,
        "updated"
      );
      assert.equal(fs.lstatSync(path.join(innerSymDir, "SKILL.md")).isSymbolicLink(), false);
      assert.equal(
        fs.readFileSync(path.join(innerExtTarget, "sentinel.txt"), "utf8"),
        "inner-untouched\n"
      );
    } finally {
      fs.rmSync(validGkWrap, { recursive: true, force: true });
    }

    // Paths containing '#' and '%20' MUST work cleanly via pathToFileURL in loadMbModule()
    const specialWrap = makeTempDir("relay-kit-special-");
    try {
      const specialHome = path.join(specialWrap, "home #1%20dir");
      const specialProj = path.join(specialWrap, "game #2%20proj");
      fs.mkdirSync(specialProj, { recursive: true });
      installTargets({ homeDir: specialHome, targets: ["codex"] });
      const installedSpecialGk = path.join(
        specialHome,
        ".codex",
        "skills",
        "game-kit",
        "scripts",
        "game-kit.mjs"
      );
      const specialOut = execFileSync(
        process.execPath,
        [installedSpecialGk, "init", "--cwd", specialProj, "--engine=godot4", "--name=HashPercentGame"],
        { encoding: "utf8" }
      );
      const specialJson = JSON.parse(specialOut);
      assert.equal(specialJson.ok, true);
      assert.equal(specialJson.engine, "godot4");
      assert.equal(specialJson.projectName, "HashPercentGame");
      assert.ok(fs.existsSync(path.join(specialProj, "memory-bank", "ACTIVE_CONTEXT.md")));
    } finally {
      fs.rmSync(specialWrap, { recursive: true, force: true });
    }

    // 5. Ejected v1.1.0 project skips AGENTS.md game-kit block without touching memory-bank/.config.json or breaking /mb
    await initGameKit({ cwd: ejectedV11Dir, projectName: "EjectedV11", engine: "unity" });
    ejectGameKit({ cwd: ejectedV11Dir });
    // Even if user deletes SKILL.md inside an ejected skill dir (stamp remains), update MUST NOT resurrect or un-eject it
    const ejectedDevSkillMd = path.join(ejectedV11Dir, ".agents", "skills", "game-dev", "SKILL.md");
    fs.rmSync(ejectedDevSkillMd);
    const agentsV11Path = path.join(ejectedV11Dir, "AGENTS.md");
    const customAgentsV11 = fs
      .readFileSync(agentsV11Path, "utf8")
      .replace("<!-- game-kit:end -->", "\n<!-- custom-ejected-marker -->\n<!-- game-kit:end -->");
    fs.writeFileSync(agentsV11Path, customAgentsV11, "utf8");

    const ejV11Upd = await initGameKit({ cwd: ejectedV11Dir, update: true });
    assert.equal(ejV11Upd.agentsMdGameKitBlock, "skipped-ejected");
    assert.equal(ejV11Upd.engine, "unity");
    assert.equal(
      ejV11Upd.projectSkills.find((s) => s.target === ".agents/skills/game-dev").status,
      "skipped-ejected"
    );
    assert.equal(fs.existsSync(ejectedDevSkillMd), false);
    assert.equal(
      statusGameKit({ cwd: ejectedV11Dir }).skillDetails["game-dev"].agents.status,
      "missing-ejected"
    );

    // When .agents is missing-ejected and .claude is missing, statusGameKit MUST report state-mismatch divergence (NOT collapsed to "missing")
    fs.rmSync(path.join(ejectedV11Dir, ".claude", "skills", "game-dev"), {
      recursive: true,
      force: true,
    });
    const missingEjectedDivergence = statusGameKit({ cwd: ejectedV11Dir });
    assert.equal(missingEjectedDivergence.skillDetails["game-dev"].agents.status, "missing-ejected");
    assert.equal(missingEjectedDivergence.skillDetails["game-dev"].claude.status, "missing");
    assert.equal(missingEjectedDivergence.skillDetails["game-dev"].diverged, true);
    assert.equal(missingEjectedDivergence.skillMirrorsDiverged, true);
    assert.notEqual(missingEjectedDivergence.skills["game-dev"], "missing");
    assert.equal(
      missingEjectedDivergence.skills["game-dev"],
      "diverged (missing-ejected vs missing)"
    );
    assert.ok(
      missingEjectedDivergence.mirrorDivergenceDetails.some(
        (d) =>
          d.skill === "game-dev" &&
          d.reason === "state-mismatch" &&
          d.agentsStatus === "missing-ejected" &&
          d.claudeStatus === "missing"
      )
    );

    // Medium #2: update MUST NOT resurrect a deleted mirror of an ejected skill (neither when sibling is ejected nor missing-ejected)
    const deletedClaudeDirector = path.join(ejectedV11Dir, ".claude", "skills", "game-director");
    fs.rmSync(deletedClaudeDirector, { recursive: true, force: true });
    const ejDeletedMirrorUpd = await initGameKit({ cwd: ejectedV11Dir, update: true });
    assert.equal(
      ejDeletedMirrorUpd.projectSkills.find((s) => s.target === ".claude/skills/game-director").status,
      "skipped-ejected"
    );
    assert.equal(fs.existsSync(deletedClaudeDirector), false);
    assert.equal(
      ejDeletedMirrorUpd.projectSkills.find((s) => s.target === ".claude/skills/game-dev").status,
      "skipped-ejected"
    );
    assert.equal(
      fs.existsSync(path.join(ejectedV11Dir, ".claude", "skills", "game-dev")),
      false
    );
    assert.equal(
      statusGameKit({ cwd: ejectedV11Dir }).skills["game-director"],
      "diverged (ejected vs missing-in-claude)"
    );
    // When .agents is ejected and .claude is missing-ejected, top-level summary reflects missing-ejected-in-claude
    fs.mkdirSync(deletedClaudeDirector, { recursive: true });
    fs.writeFileSync(
      path.join(deletedClaudeDirector, ".relay-kit-stamp.json"),
      JSON.stringify({ managedBy: "relay-kit", version: "1.1.0", ejected: true }, null, 2) + "\n",
      "utf8"
    );
    assert.equal(
      statusGameKit({ cwd: ejectedV11Dir }).skills["game-director"],
      "diverged (ejected vs missing-ejected-in-claude)"
    );

    // Reverse mirror & stale-stamp guard for Medium #2: deleting .agents mirror (or leaving stale non-ejected stamp without SKILL.md) MUST NOT resurrect when .claude is ejected
    const deletedAgentsRelay = path.join(ejectedV11Dir, ".agents", "skills", "design-relay");
    fs.rmSync(deletedAgentsRelay, { recursive: true, force: true });
    const revEjUpd = await initGameKit({ cwd: ejectedV11Dir, update: true });
    assert.equal(
      revEjUpd.projectSkills.find((s) => s.target === ".agents/skills/design-relay").status,
      "skipped-ejected"
    );
    assert.equal(fs.existsSync(deletedAgentsRelay), false);
    // Even if a stale non-ejected stamp remains without SKILL.md, update still refuses resurrection
    fs.mkdirSync(deletedAgentsRelay, { recursive: true });
    fs.writeFileSync(
      path.join(deletedAgentsRelay, ".relay-kit-stamp.json"),
      JSON.stringify({ managedBy: "relay-kit", version: "1.0.1", ejected: false }, null, 2) + "\n",
      "utf8"
    );
    const staleStampEjUpd = await initGameKit({ cwd: ejectedV11Dir, update: true });
    assert.equal(
      staleStampEjUpd.projectSkills.find((s) => s.target === ".agents/skills/design-relay").status,
      "skipped-ejected"
    );
    assert.equal(fs.existsSync(path.join(deletedAgentsRelay, "SKILL.md")), false);

    // When both mirrors are missing-ejected with different versions, summary & metadata-mismatch must both flag divergence
    const claudeDevDir = path.join(ejectedV11Dir, ".claude", "skills", "game-dev");
    fs.mkdirSync(claudeDevDir, { recursive: true });
    fs.writeFileSync(
      path.join(claudeDevDir, ".relay-kit-stamp.json"),
      JSON.stringify({ managedBy: "relay-kit", version: "1.0.1", ejected: true }, null, 2) + "\n",
      "utf8"
    );
    const missingEjectedVerDivergence = statusGameKit({ cwd: ejectedV11Dir });
    assert.equal(missingEjectedVerDivergence.skillDetails["game-dev"].diverged, true);
    assert.equal(
      missingEjectedVerDivergence.skills["game-dev"],
      "diverged (missing-ejected v1.1.0 vs v1.0.1)"
    );
    assert.ok(
      missingEjectedVerDivergence.mirrorDivergenceDetails.some(
        (d) => d.skill === "game-dev" && d.reason === "metadata-mismatch"
      )
    );
    assert.ok(
      fs.readFileSync(agentsV11Path, "utf8").includes("<!-- custom-ejected-marker -->")
    );
    const ejCfg = JSON.parse(
      fs.readFileSync(path.join(ejectedV11Dir, "memory-bank", ".config.json"), "utf8")
    );
    assert.equal(ejCfg.agentsMdMode, "managed");
    assert.equal("gameKitEjected" in ejCfg, false);
    // /mb block update still works without disturbing ejected game-kit block
    enableMemoryBank({ cwd: ejectedV11Dir, projectName: "EjectedV11Renamed" });
    const afterMbAgents = fs.readFileSync(agentsV11Path, "utf8");
    assert.ok(afterMbAgents.includes("EjectedV11Renamed"));
    assert.ok(afterMbAgents.includes("<!-- custom-ejected-marker -->"));

    // ejectGameKit() with one corrupt stamp still ejects all remaining valid skills without throwing
    const corruptEjectDir = makeTempDir("relay-kit-corrupt-eject-");
    try {
      await initGameKit({ cwd: corruptEjectDir, projectName: "CorruptStampTest" });
      fs.writeFileSync(
        path.join(corruptEjectDir, ".agents", "skills", "game-director", ".relay-kit-stamp.json"),
        "{broken-json",
        "utf8"
      );
      const corruptEj = ejectGameKit({ cwd: corruptEjectDir });
      assert.equal(corruptEj.ok, true);
      assert.equal(corruptEj.ejected.length, 5);
      assert.deepEqual(corruptEj.skippedInvalid, [".agents/skills/game-director"]);
    } finally {
      fs.rmSync(corruptEjectDir, { recursive: true, force: true });
    }

    // 6. Legacy v1.0.1 ejected project (stamps without contentHash/engine) ALSO skips AGENTS.md game-kit block
    await initGameKit({ cwd: ejectedLegacyDir, projectName: "LegacyEjected", engine: "web-game" });
    for (const mirror of [".agents", ".claude"]) {
      for (const s of ["game-director", "game-dev", "design-relay"]) {
        const sp = path.join(ejectedLegacyDir, mirror, "skills", s, ".relay-kit-stamp.json");
        fs.writeFileSync(
          sp,
          JSON.stringify(
            { managedBy: "relay-kit", version: "1.0.1", ejected: true, updatedAt: "2026-01-01T00:00:00Z" },
            null,
            2
          ) + "\n",
          "utf8"
        );
      }
    }
    const agentsLegacyPath = path.join(ejectedLegacyDir, "AGENTS.md");
    fs.writeFileSync(
      agentsLegacyPath,
      fs
        .readFileSync(agentsLegacyPath, "utf8")
        .replace("<!-- game-kit:end -->", "\n<!-- legacy-ejected-marker -->\n<!-- game-kit:end -->"),
      "utf8"
    );
    const ejLegacyUpd = await initGameKit({ cwd: ejectedLegacyDir, update: true });
    assert.equal(ejLegacyUpd.agentsMdGameKitBlock, "skipped-ejected");
    assert.equal(ejLegacyUpd.engine, "web-game");
    assert.ok(
      fs.readFileSync(agentsLegacyPath, "utf8").includes("<!-- legacy-ejected-marker -->")
    );
  } finally {
    for (const d of [unrealDir, preserveDir, hashDir, ejectedV11Dir, ejectedLegacyDir]) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  }
}

const GENERIC_CI_USERNAMES = new Set([
  "runner",
  "root",
  "admin",
  "administrator",
  "user",
  "ubuntu",
  "vscode",
  "codespace",
  "circleci",
  "jenkins",
  "gitlab-runner",
  "node",
  "default",
  "test",
  "ci",
  "build",
  "agent",
  "dev",
  "guest",
  "owner",
  "work",
  "code",
  "home",
  "main",
  "data",
  "local",
  "pixel",
  "alpha",
  "beta",
  "docs",
  "demo",
  "sandbox",
  "desktop",
  "laptop",
  "mac",
  "developer",
  "project",
  "workspace",
  "system",
  "public",
  "core",
  "base",
  "kit",
  "cli",
  "tools",
  "scripts",
  "assets",
  "engine",
  "editor",
  "readme",
  "mark",
  "gemini",
  "docker",
  "bash",
  "shell",
  "zero",
  "world",
  "audio",
  "shader",
  "script",
  "config",
  "status",
  "notes",
  "temp",
  "scene",
  "asset",
  "action",
  "combat",
  "clean",
  "clear",
  "check",
  "fresh",
  "link",
  "sync",
  "hash",
  "pack",
  "json",
  "yaml",
  "toml",
  "author",
  "personal",
  "maker",
  "boss",
  "model",
  "level",
  "edge",
  "reset",
  "win32",
  // Public repo / engine / harness domain tokens
  "godot",
  "godot4",
  "unity",
  "unreal",
  "claude",
  "codex",
  "relay",
  "antigravity",
  "deepseek",
  "zcode",
  "game",
  "studio",
  "director",
  "design",
  "memory",
  "bank",
  "skill",
  "skills",
  "plugin",
  "generic",
  "web",
  "app",
  "novel",
  "minimal",
  "github",
  "git",
  "mit",
  "windows",
  "linux",
  "macos",
]);

function collectPublicMetadataTokens() {
  const tokens = new Set(GENERIC_CI_USERNAMES);
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
    const addToken = (raw) => {
      if (typeof raw !== "string") return;
      const lower = raw.trim().toLowerCase();
      if (lower) tokens.add(lower);
      for (const part of lower.split(/[^a-z0-9_]+/)) {
        if (part.length >= 2) tokens.add(part);
      }
    };
    addToken(pkg.name);
    if (typeof pkg.author === "string") addToken(pkg.author);
    else if (pkg.author && typeof pkg.author.name === "string") addToken(pkg.author.name);
    if (Array.isArray(pkg.keywords)) {
      for (const kw of pkg.keywords) addToken(kw);
    }
    const repoUrl =
      typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url || "";
    const ghMatch = repoUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)/i);
    if (ghMatch) {
      addToken(ghMatch[1]);
      addToken(ghMatch[2]);
    }
  } catch {}
  return tokens;
}

const PUBLIC_SAFE_BARE_USERNAMES = collectPublicMetadataTokens();

const LOCAL_PATH_LEAK_REGEX =
  /(?<![A-Za-z0-9_+-])[A-Za-z]:(?:\\{1,2}|\/)(?:Users|users|Godot|godot|Study|study|Projects|projects|Work|work|Desktop|desktop|Documents|documents)\b|(?<![A-Za-z0-9_+-])[A-Za-z]:(?:\/|\\\\)(?:[^\s\\/:*?"<>|\r\n'`]{2,}|[^\\/:*?"<>|\r\n'`]+(?:\\{1,2}|\/))|(?<![A-Za-z0-9_+-])[A-Za-z]:\\(?![nrt\\/"'`\s])(?:[^\s\\/:*?"<>|\r\n'`]{2,}|[^\\/:*?"<>|\r\n'`]+(?:\\{1,2}|\/))|(?<![A-Za-z0-9_+-])[A-Za-z]:\\(?:n[aeiouy]|r[aeiouy]|t[aeiouymrsh])[^\s\\/:*?"<>|\r\n'`]+|(?<![A-Za-z0-9_+-])(?:\/Users\/|\/home\/)[^\s\\/:*?"<>|\r\n'`]+/;

function resolveCurrentUsername(userInfoFn = os.userInfo, env = process.env) {
  let username = "";
  try {
    username = userInfoFn()?.username || "";
  } catch {}
  if (!username) {
    username = env?.USER || env?.USERNAME || "";
  }
  return username;
}

function buildUsernameChecks(username) {
  if (typeof username !== "string" || !username.trim()) return [];
  const escapedUser = username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const checks = [
    {
      label: "OS username in path/home/email context",
      regex: new RegExp(
        `(?<![A-Za-z0-9_+-])(?:[A-Za-z]:(?:\\\\{1,2}|\\/)Users(?:\\\\{1,2}|\\/)|\\/Users\\/|\\/home\\/|~\\/)${escapedUser}(?=$|[\\\\/\\s:'"\`<>|),;])|(?<![\\p{L}\\p{N}_])${escapedUser}@[a-zA-Z0-9.-]+\\.[a-z]{2,}`,
        "iu"
      ),
    },
  ];
  if (
    username.length >= 2 &&
    !/^[a-z0-9_]{1,2}$/i.test(username) &&
    !PUBLIC_SAFE_BARE_USERNAMES.has(username.toLowerCase())
  ) {
    checks.push({
      label: "Current OS username leak",
      regex: new RegExp(`(?<![\\p{L}\\p{N}_])${escapedUser}(?![\\p{L}\\p{N}_])`, "iu"),
    });
  }
  return checks;
}

function testPrivacyRegexSelfChecks() {
  // Verify resolveCurrentUsername() handles throwing os.userInfo() (minimal containers without /etc/passwd)
  const throwingUserInfo = () => {
    throw new Error("uv_os_get_passwd returned ENOENT");
  };
  assert.equal(resolveCurrentUsername(throwingUserInfo, { USER: "container_user" }), "container_user");
  assert.equal(resolveCurrentUsername(throwingUserInfo, { USERNAME: "win_fallback" }), "win_fallback");
  assert.equal(resolveCurrentUsername(throwingUserInfo, {}), "");
  assert.deepEqual(buildUsernameChecks(""), []);
  assert.equal(
    resolveCurrentUsername(() => ({ username: "primary_user" }), { USER: "ignored" }),
    "primary_user"
  );

  // Verify path leak regex catches single backslash, double backslash, forward slash, spaces, Unicode, single-level & Unix homes
  const mustCatch = [
    ["C:", "Users", "example_user_a"].join("\\"),
    ["C:", "Users", "example_user_a"].join("\\\\"),
    ["C:", "Users", "example_user_a"].join("/"),
    ["E:", "Godot-Game", "demo"].join("\\"),
    ["E:", "Godot-Game", "demo"].join("\\\\"),
    ["E:", "Godot-Game", "demo"].join("/"),
    ["D:", "My Projects", "SecretGame"].join("\\"),
    ["E:", "项目", "游戏"].join("\\"),
    ["E:", "MySecretRepo"].join("/"),
    ["D:", "SecretFile"].join("\\"),
    ["C:", "temp"].join("\\"),
    ["D:", "repo"].join("\\"),
    ["E:", "notes"].join("\\"),
    ["c:", "temp"].join("\\"),
    ["A:", "temp"].join("\\"),
    ["B:", "repo"].join("\\"),
    "Option " + ["C:", "temp"].join("\\"),
    ["C:", "a", "b"].join("\\"),
    ["C:", "a", "b"].join("/"),
    ["", "Users", "example_user_a", "repo"].join("/"),
    ["", "home", "example_user_a", "repo"].join("/"),
    ["", "Users", "example_user_a"].join("/"),
    ["", "home", "example_user_a"].join("/"),
    ["", "home", "example_user_b:123"].join("/"),
    ["", "home", "示例用户甲", "repo"].join("/"),
    "file:///" + ["C:", "Users", "example_user_a"].join("/"),
  ];
  for (const sample of mustCatch) {
    assert.ok(
      LOCAL_PATH_LEAK_REGEX.test(sample),
      `Path leak regex FAILED to catch sample: ${sample}`
    );
  }

  // Verify URLs and regex/text constructs do NOT false-positive
  const mustAllow = [
    "https://github.com/hxt9805/relay-kit",
    "http://localhost:3000/game",
    "https://example.com/home/example_user_b",
    "file:///tmp/sandbox",
    "status:\\s*ACTIVE",
    "Engine Profile: `godot4`",
    ["Option A:", "nnext"].join("\\"),
    ["Option A:", "r", "nnext"].join("\\"),
    ["Option A:", "tnext"].join("\\"),
    ["Option A:", "n", "tnext"].join("\\"),
    ["Option A:", "nnext", "tfoo"].join("\\"),
    ["Option C:", "nnext"].join("\\"),
    '"' + ["A:", "nnext"].join("\\") + '"',
    '"' + ["A:", "n", "tnext"].join("\\") + '"',
    '"' + ["C:", "n"].join("\\") + '"',
    '"' + ["C:", "nnext"].join("\\") + '"',
    '"' + ["Grade C:", "nnext"].join("\\") + '"',
    '"' + ["Branch D:", "tnext"].join("\\") + '"',
    '"' + ["Rule E:", "rnext"].join("\\") + '"',
    '"' + ["A:", "nfoo", "nbar"].join("\\") + '"',
  ];
  for (const sample of mustAllow) {
    assert.equal(
      LOCAL_PATH_LEAK_REGEX.test(sample),
      false,
      `Path leak regex falsely matched safe sample: ${sample}`
    );
  }

  // Verify CI generic username and public repo metadata/engine/tool/common-word names do not false-positive as bare words or inside URLs, while path/email leaks are still caught
  for (const safeUser of [
    "runner",
    "hxt9805",
    "godot",
    "unity",
    "claude",
    "codex",
    "relay",
    "work",
    "code",
    "home",
    "main",
    "data",
    "local",
    "pixel",
    "alpha",
    "docs",
    "guest",
    "owner",
    "mark",
    "gemini",
  ]) {
    const checks = buildUsernameChecks(safeUser);
    assert.equal(
      checks.some((c) =>
        c.regex.test(
          `https://github.com/hxt9805/relay-kit https://example.com/home/${safeUser} Unity BatchMode Test Runner godot claude codex ${safeUser}`
        )
      ),
      false,
      `buildUsernameChecks(${safeUser}) should not false-positive on public metadata/tool tokens or URLs`
    );
    assert.equal(
      checks.some((c) => c.regex.test(["", "home", safeUser, "secret"].join("/"))),
      true,
      `buildUsernameChecks(${safeUser}) must catch Unix home path leak`
    );
    assert.equal(
      checks.some((c) => c.regex.test(["C:", "Users", safeUser, "docs"].join("\\"))),
      true,
      `buildUsernameChecks(${safeUser}) must catch Windows home path leak`
    );
    assert.equal(
      checks.some((c) => c.regex.test(["C:", "Users", safeUser, "docs"].join("\\\\"))),
      true,
      `buildUsernameChecks(${safeUser}) must catch escaped Windows home path leak`
    );
    assert.equal(
      checks.some((c) => c.regex.test(`${safeUser}@example.com`)),
      true,
      `buildUsernameChecks(${safeUser}) must catch email leak`
    );
  }

  // Verify non-generic ASCII and Unicode OS usernames ARE caught in both bare and path contexts, while URL /home/<user> does not trigger path check
  const customChecks = buildUsernameChecks("sample_dev_99");
  assert.equal(
    customChecks[0].regex.test("https://example.com/home/sample_dev_99"),
    false,
    "Path username check must not false-positive on HTTP(S) URLs"
  );
  assert.equal(
    customChecks.some((c) => c.regex.test("authored by sample_dev_99")),
    true
  );
  const unicodeChecks = buildUsernameChecks("示例用户甲");
  assert.equal(
    unicodeChecks.some((c) => c.regex.test("authored by 示例用户甲")),
    true
  );
  assert.equal(
    unicodeChecks.some((c) => c.regex.test(["C:", "Users", "示例用户甲", "docs"].join("\\"))),
    true
  );
  assert.equal(
    unicodeChecks.some((c) => c.regex.test(["", "home", "示例用户甲", "repo"].join("/"))),
    true
  );
}

function testPublicRepoZeroPrivacyLeaks() {
  testPrivacyRegexSelfChecks();

  const currentUsername = resolveCurrentUsername();
  const forbiddenChecks = [
    ...buildUsernameChecks(currentUsername),
    {
      label: "Hardcoded absolute OS user home or drive paths",
      regex: LOCAL_PATH_LEAK_REGEX,
    },
    {
      label: "Personal email domains",
      regex: /[a-zA-Z0-9._%+-]+@(qq|163|126|gmail|outlook|hotmail|yahoo)\.com/i,
    },
    {
      label: "Vendor-locked internal model codenames in portable skills",
      regex: /Gemini\s+(Neon|Helium|Carbon|Hydrogen)/i,
    },
  ];

  const walk = (dir) => {
    const files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...walk(full));
      } else {
        files.push(full);
      }
    }
    return files;
  };

  const allFiles = walk(REPO_ROOT);
  assert.ok(allFiles.length >= 15, "Expected at least 15 repository files");

  for (const file of allFiles) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(REPO_ROOT, file);
    for (const check of forbiddenChecks) {
      const match = content.match(check.regex);
      assert.equal(
        match,
        null,
        `Privacy check [${check.label}] failed in ${rel}: matched "${match?.[0]}"`
      );
    }
  }
}

async function main() {
  await testMultiHarnessInstallAndBrokenLinkRecovery();
  console.log("PASS 1/6: Multi-harness install, broken-junction recovery, non-destructive hook merge & doctor version check");

  await testMemoryBankLifecycleAndHookFormats();
  console.log("PASS 2/6: Memory Bank presets, <=80-line budget gate, DESIGN_RELAY status formats & SessionStart JSON schemas");

  await testGameKitInitAndCustomProjectProtection();
  console.log("PASS 3/6: Game-Kit scaffolding, eject protection & legacy custom-project non-overwrite safety");

  testVersionSyncAndBudgets();
  console.log("PASS 4/6: 5-site version sync (1.1.0), template/skill/profile line & UTF-8 byte dual budgets");

  await testGameKitV110LifecycleAndProtections();
  console.log("PASS 5/6: v1.1.0 generic profile, strict --engine, contentHash, legacy upgrades, ejected AGENTS.md & dual-mirror status");

  testPublicRepoZeroPrivacyLeaks();
  console.log("PASS 6/6: Strict public-repo privacy, regex self-tests, CI username safety & local-path desensitization scan");

  console.log("\nALL TESTS PASSED.");
}

main().catch((err) => {
  console.error("TEST SUITE FAILED:", err);
  process.exit(1);
});
