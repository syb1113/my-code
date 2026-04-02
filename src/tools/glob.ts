import type { ChatCompletionTool } from "openai/resources/chat/completions";
import fg from "fast-glob";

export const globTool: ChatCompletionTool = {
  type: "function",
  function: {
    name: "glob",
    description:
      "Find files matching a glob pattern. Returns matching file paths sorted by modification time.",
    parameters: {
      type: "object",
      properties: {
        pattern: {
          type: "string",
          description:
            'The glob pattern to match files against (e.g., "**/*.ts", "src/**/*.tsx")',
        },
        path: {
          type: "string",
          description: "The directory to search in (default: current directory)",
        },
      },
      required: ["pattern"],
    },
  },
};

export async function executeGlob(args: Record<string, any>): Promise<string> {
  const { pattern, path: cwd } = args;
  const entries = await fg(pattern, {
    cwd: cwd || process.cwd(),
    ignore: ["node_modules", ".git", "dist"],
    onlyFiles: true,
  });
  if (entries.length === 0) {
    return "No files matched the pattern.";
  }
  return entries.join("\n");
}
