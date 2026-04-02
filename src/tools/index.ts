import type { ChatCompletionTool } from "openai/resources/chat/completions";
import type { ToolDefinition } from "../types.js";
import { bashTool, executeBash } from "./bash.js";
import { fileReadTool, executeFileRead } from "./fileRead.js";
import { fileWriteTool, executeFileWrite } from "./fileWrite.js";
import { fileEditTool, executeFileEdit } from "./fileEdit.js";
import { globTool, executeGlob } from "./glob.js";
import { grepTool, executeGrep } from "./grep.js";

/** Built-in tool definitions */
export const builtinTools: Record<string, ToolDefinition> = {
  bash: { definition: bashTool, execute: executeBash, source: "builtin", isReadOnly: false },
  file_read: { definition: fileReadTool, execute: executeFileRead, source: "builtin", isReadOnly: true },
  file_write: { definition: fileWriteTool, execute: executeFileWrite, source: "builtin", isReadOnly: false },
  file_edit: { definition: fileEditTool, execute: executeFileEdit, source: "builtin", isReadOnly: false },
  glob: { definition: globTool, execute: executeGlob, source: "builtin", isReadOnly: true },
  grep: { definition: grepTool, execute: executeGrep, source: "builtin", isReadOnly: true },
};

/**
 * Assemble the full tool pool: built-in + MCP + skills
 */
export function assembleToolPool(
  mcpTools: ToolDefinition[] = [],
  skillTools: ToolDefinition[] = [],
): Record<string, ToolDefinition> {
  const pool: Record<string, ToolDefinition> = { ...builtinTools };

  // Add MCP tools (namespaced as mcp__server__tool)
  for (const tool of mcpTools) {
    pool[tool.definition.function.name] = tool;
  }

  // Add skill tools
  for (const tool of skillTools) {
    pool[tool.definition.function.name] = tool;
  }

  return pool;
}

/**
 * Get ChatCompletionTool[] from a tool pool
 */
export function getToolDefinitions(
  pool: Record<string, ToolDefinition>,
): ChatCompletionTool[] {
  return Object.values(pool).map((t) => t.definition);
}

/**
 * Execute a tool by name from a tool pool
 */
export async function executeToolFromPool(
  pool: Record<string, ToolDefinition>,
  name: string,
  args: Record<string, any>,
): Promise<string> {
  const tool = pool[name];
  if (!tool) return `Error: Unknown tool "${name}"`;
  try {
    return await tool.execute(args);
  } catch (error: any) {
    return `Error executing ${name}: ${error.message}`;
  }
}
