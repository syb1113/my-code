import { readFile, readdir, stat } from "fs/promises";
import { existsSync } from "fs";
import { resolve, join } from "path";
import { execa } from "execa";
import { SYSTEM_PROMPT_BASE } from "./constants.js";
import { getState } from "./state.js";

/**
 * Assemble the full system prompt with project context
 */
export async function assembleSystemPrompt(): Promise<string> {
  const parts: string[] = [SYSTEM_PROMPT_BASE];

  // 1. Load CLAUDE.md from project directories
  const claudeMd = await loadClaudeMd();
  if (claudeMd) {
    parts.push("\n## Project Instructions\n" + claudeMd);
  }

  // 2. Load project context (git status, file structure)
  const projectCtx = await loadProjectContext();
  if (projectCtx) {
    parts.push("\n## Project Context\n" + projectCtx);
  }

  // 3. Load session memory
  const memory = await loadSessionMemory();
  if (memory) {
    parts.push("\n## Session Memory\n" + memory);
  }

  // 4. MCP server instructions
  const mcpInstructions = loadMcpInstructions();
  if (mcpInstructions) {
    parts.push("\n## MCP Servers\n" + mcpInstructions);
  }

  // 5. Inject environment info
  parts.push(`\n## Environment
- OS: ${process.platform}
- CWD: ${getState().cwd}
- Session: ${getState().sessionId}
- Model: ${getState().model}`);

  return parts.join("\n");
}

async function loadClaudeMd(): Promise<string | null> {
  const cwd = getState().cwd;
  const candidates = [
    join(cwd, "CLAUDE.md"),
    join(cwd, ".claude", "CLAUDE.md"),
  ];

  for (const path of candidates) {
    try {
      if (existsSync(path)) {
        return await readFile(path, "utf-8");
      }
    } catch {}
  }
  return null;
}

async function loadProjectContext(): Promise<string | null> {
  const parts: string[] = [];
  const cwd = getState().cwd;

  // Git status
  try {
    const { stdout } = await execa("git", ["status", "--short"], {
      cwd,
      reject: false,
      timeout: 5000,
    });
    if (stdout.trim()) {
      parts.push("### Git Status\n```\n" + stdout.trim() + "\n```");
    }

    const { stdout: branch } = await execa(
      "git",
      ["rev-parse", "--abbrev-ref", "HEAD"],
      { cwd, reject: false, timeout: 5000 },
    );
    if (branch.trim()) {
      parts.push(`Current branch: ${branch.trim()}`);
    }
  } catch {}

  // Top-level file listing (non-recursive, limited)
  try {
    const entries = await readdir(cwd);
    const filtered = entries.filter(
      (e) => !e.startsWith(".") && e !== "node_modules" && e !== "dist",
    );
    const limited = filtered.slice(0, 30);
    parts.push(
      "### Files (top-level)\n" + limited.join(", ") +
      (filtered.length > 30 ? ` ... and ${filtered.length - 30} more` : ""),
    );
  } catch {}

  return parts.length > 0 ? parts.join("\n\n") : null;
}

async function loadSessionMemory(): Promise<string | null> {
  const cwd = getState().cwd;
  const memoryFile = join(cwd, ".claude", "memory", "MEMORY.md");
  try {
    if (existsSync(memoryFile)) {
      return await readFile(memoryFile, "utf-8");
    }
  } catch {}
  return null;
}

function loadMcpInstructions(): string | null {
  const servers = getState().mcpServers;
  const connected: string[] = [];
  for (const [, server] of servers) {
    if (server.state === "connected" && server.tools.length > 0) {
      connected.push(
        `- **${server.config.name}**: ${server.tools.map((t) => t.toolName).join(", ")}`,
      );
    }
  }
  return connected.length > 0
    ? `Connected MCP servers:\n${connected.join("\n")}`
    : null;
}
