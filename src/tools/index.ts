import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { bashTool, executeBash } from "./bash.js";
import { fileReadTool, executeFileRead } from "./fileRead.js";
import { fileWriteTool, executeFileWrite } from "./fileWrite.js";
import { fileEditTool, executeFileEdit } from "./fileEdit.js";
import { globTool, executeGlob } from "./glob.js";
import { grepTool, executeGrep } from "./grep.js";

export interface ToolDefinition {
  definition: ChatCompletionTool;
  execute: (args: Record<string, any>) => Promise<string>;
}

export const tools: Record<string, ToolDefinition> = {
  bash: { definition: bashTool, execute: executeBash },
  file_read: { definition: fileReadTool, execute: executeFileRead },
  file_write: { definition: fileWriteTool, execute: executeFileWrite },
  file_edit: { definition: fileEditTool, execute: executeFileEdit },
  glob: { definition: globTool, execute: executeGlob },
  grep: { definition: grepTool, execute: executeGrep },
};

export function getToolDefinitions(): ChatCompletionTool[] {
  return Object.values(tools).map((t) => t.definition);
}

export async function executeTool(
  name: string,
  args: Record<string, any>,
): Promise<string> {
  const tool = tools[name];
  if (!tool) {
    return `Error: Unknown tool "${name}"`;
  }
  try {
    return await tool.execute(args);
  } catch (error: any) {
    return `Error executing ${name}: ${error.message}`;
  }
}
