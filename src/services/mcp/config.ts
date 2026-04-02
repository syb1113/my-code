import { readFile } from "fs/promises";
import { existsSync } from "fs";
import { join, resolve } from "path";
import type { McpServerConfig } from "../../types.js";

/**
 * Load MCP server configs from .mcp.json files and settings
 */
export async function loadMcpConfigs(
  cwd: string,
): Promise<McpServerConfig[]> {
  const configs: McpServerConfig[] = [];

  // 1. Project-level .mcp.json
  const projectConfig = await loadMcpJsonFile(join(cwd, ".mcp.json"));
  configs.push(...projectConfig);

  // 2. User-level config (~/.claude/mcp.json)
  const homeDir = process.env.HOME || process.env.USERPROFILE || "";
  if (homeDir) {
    const userConfig = await loadMcpJsonFile(
      join(homeDir, ".claude", "mcp.json"),
    );
    configs.push(...userConfig);
  }

  return configs.filter((c) => !c.disabled);
}

async function loadMcpJsonFile(
  path: string,
): Promise<McpServerConfig[]> {
  if (!existsSync(path)) return [];
  try {
    const content = await readFile(path, "utf-8");
    const json = JSON.parse(content);
    const servers = json.mcpServers || json.servers || {};
    return Object.entries(servers).map(([name, config]: [string, any]) => ({
      name,
      transport: detectTransport(config),
      command: config.command,
      args: config.args,
      url: config.url,
      env: expandEnvVars(config.env || {}),
      disabled: config.disabled === true,
    }));
  } catch {
    return [];
  }
}

function detectTransport(config: any): McpServerConfig["transport"] {
  if (config.command) return "stdio";
  if (config.url) {
    if (config.url.includes("/sse")) return "sse";
    return "http";
  }
  return "stdio";
}

function expandEnvVars(
  env: Record<string, string>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    result[key] = value.replace(
      /\$\{([^}]+)(?::-([^}]*))?\}/g,
      (_, varName, defaultVal) => {
        return process.env[varName] || defaultVal || "";
      },
    );
  }
  return result;
}
