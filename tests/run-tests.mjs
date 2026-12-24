#!/usr/bin/env node
/**
 * Relay Kit — Automated Functional & Strict Privacy Regression Suite
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { installTargets, doctorTargets, uninstallTargets } from "../bin/cli.mjs";
import {
  enableMemoryBank,
  disableMemoryBank,
  getMemoryBankStatus,
  runSessionStart,
} from "../skills/mb/scripts/mb.mjs";
import {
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

    // Simulate broken junction/symlink at .claude/skills/mb if permitted
    try {
      fs.symlinkSync(
        path.join(fakeHome, "non-existent-target"),
        path.join(fakeHome, ".claude", "skills", "mb"),
        process.platform === "win32" ? "junction" : "dir"
      );
    } catch {}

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
    assert.ok(!fs.existsSync(path.join(fakeHome, ".agents", "skills", "mb")));
    assert.ok(
      fs.existsSync(path.join(fakeHome, ".agents", "skills", "unrelated-skill", "SKILL.md"))
    );

    const doc = doctorTargets({ homeDir: fakeHome });
    assert.equal(doc.ok, true, `Doctor failed: ${JSON.stringify(doc, null, 2)}`);
    assert.equal(doc.checks.length, 6);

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
    const gkStatus = statusGameKit({ cwd: customGame });
    assert.equal(gkStatus.skills["game-director"], "custom-unmanaged");
  } finally {
    fs.rmSync(freshGame, { recursive: true, force: true });
    fs.rmSync(customGame, { recursive: true, force: true });
  }
}

function testPublicRepoZeroPrivacyLeaks() {
  const currentUsername = os.userInfo().username;
  const escapedUser = currentUsername.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const forbiddenChecks = [
    {
      label: "Current OS username leak",
      regex: new RegExp(`\\b${escapedUser}\\b`, "i"),
    },
    {
      label: "Hardcoded absolute OS user home or drive paths",
      regex: /[A-Za-z]:\\\\Users\\\\|[A-Za-z]:\/Users\/|\/Users\/[a-zA-Z0-9_-]+\/|\/home\/[a-zA-Z0-9_-]+\/|[A-Za-z]:\\\\(Godot|Study|Projects)/i,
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
  assert.ok(allFiles.length >= 14, "Expected at least 14 repository files");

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
  console.log("PASS 1/4: Multi-harness install, broken-junction recovery, non-destructive hook merge & doctor");

  await testMemoryBankLifecycleAndHookFormats();
  console.log("PASS 2/4: Memory Bank presets, <=80-line budget gate, Antigravity & Claude SessionStart JSON schemas");

  await testGameKitInitAndCustomProjectProtection();
  console.log("PASS 3/4: Game-Kit scaffolding, eject protection & legacy custom-project non-overwrite safety");

  testPublicRepoZeroPrivacyLeaks();
  console.log("PASS 4/4: Strict public-repo privacy, PII, local-path & game-IP desensitization scan");

  console.log("\nALL TESTS PASSED.");
}

main().catch((err) => {
  console.error("TEST SUITE FAILED:", err);
  process.exit(1);
});
