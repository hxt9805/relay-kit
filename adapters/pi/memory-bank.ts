/**
 * Relay Kit — Memory Bank Pi Agent Extension
 *
 * Injects the L0 memory-bank/ACTIVE_CONTEXT.md snapshot once per session start
 * or compaction when the current workspace has an enabled memory-bank/.config.json.
 * Zero injection in projects where memory-bank is absent or disabled.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SNAPSHOT_MARKER = "[memory-bank L0 snapshot]";

export default function relayKitMemoryBankExtension(pi: any) {
  let pendingInject = true;

  pi.on("session_start", async () => {
    pendingInject = true;
  });

  pi.on("session_compact", async () => {
    pendingInject = true;
  });

  pi.on("agent_end", async () => {
    pendingInject = false;
  });

  pi.on("context", async (event: any) => {
    if (!pendingInject) return;

    const cwd = process.cwd();
    const snapshot = readL0Snapshot(cwd);
    if (!snapshot) return;

    const messages = Array.isArray(event?.messages) ? event.messages : [];
    const alreadyInjected = messages.some((m: any) =>
      JSON.stringify(m?.content ?? "").includes(SNAPSHOT_MARKER)
    );
    if (alreadyInjected) return;

    const injectedMessage = {
      role: "user" as const,
      content: [{ type: "text" as const, text: snapshot }],
      timestamp: Date.now(),
    };

    return {
      messages: [injectedMessage, ...messages],
    };
  });
}

function readL0Snapshot(projectDir: string): string | null {
  try {
    const configPath = join(projectDir, "memory-bank", ".config.json");
    const activePath = join(projectDir, "memory-bank", "ACTIVE_CONTEXT.md");
    if (!existsSync(configPath) || !existsSync(activePath)) return null;

    const cfg = JSON.parse(readFileSync(configPath, "utf8"));
    if (cfg && cfg.enabled === false) return null;

    const active = readFileSync(activePath, "utf8").trim();
    if (!active) return null;

    const lines = active.split(/\r?\n/);
    const maxLines = Number(cfg?.activeContextMaxLines) || 80;
    const warning =
      lines.length > maxLines
        ? `\n\n> [memory-bank notice] ACTIVE_CONTEXT.md is ${lines.length} lines (cap: ${maxLines}). Roll older entries into memory-bank/archive/YYYY-MM.md.`
        : "";

    return `${SNAPSHOT_MARKER} (auto-injected; no need to re-read memory-bank/ACTIVE_CONTEXT.md)\n\n${active}${warning}`;
  } catch {
    return null;
  }
}
