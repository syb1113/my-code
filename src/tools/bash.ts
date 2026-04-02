import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { execa } from "execa";

export const bashTool: ChatCompletionTool = {
  type: "function",
  function: {
    name: "bash",
    description:
      "Execute a bash command and return its output. Use for system commands, build tools, package managers, git, etc.",
    parameters: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "The bash command to execute",
        },
        timeout: {
          type: "number",
          description: "Timeout in milliseconds (default: 120000)",
        },
      },
      required: ["command"],
    },
  },
};

export async function executeBash(args: Record<string, any>): Promise<string> {
  const { command, timeout = 120000 } = args;
  try {
    const result = await execa(command, {
      shell: true,
      timeout,
      maxBuffer: 1024 * 1024 * 10,
      cwd: process.cwd(),
    });
    let output = "";
    if (result.stdout) output += result.stdout;
    if (result.stderr) output += (output ? "\n" : "") + result.stderr;
    return output || "(no output)";
  } catch (error: any) {
    let output = "";
    if (error.stdout) output += error.stdout;
    if (error.stderr) output += (output ? "\n" : "") + error.stderr;
    output += (output ? "\n" : "") + `Exit code: ${error.exitCode}`;
    return output;
  }
}
