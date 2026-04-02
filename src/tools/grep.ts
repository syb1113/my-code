import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { execa } from "execa";

export const grepTool: ChatCompletionTool = {
  type: "function",
  function: {
    name: "grep",
    description:
      "Search for a regex pattern in file contents. Returns matching lines with file paths and line numbers.",
    parameters: {
      type: "object",
      properties: {
        pattern: {
          type: "string",
          description: "The regex pattern to search for",
        },
        path: {
          type: "string",
          description: "The directory or file to search in",
        },
        include: {
          type: "string",
          description: 'File glob pattern to include (e.g., "*.ts", "*.tsx")',
        },
      },
      required: ["pattern"],
    },
  },
};

export async function executeGrep(args: Record<string, any>): Promise<string> {
  const { pattern, path: searchPath, include } = args;
  const rgArgs = ["--line-number", "--color=never", pattern];
  if (searchPath) rgArgs.push(searchPath);
  if (include) {
    rgArgs.unshift("--glob", include);
  }

  try {
    const result = await execa("rg", rgArgs, {
      cwd: process.cwd(),
      maxBuffer: 1024 * 1024 * 10,
      reject: false,
    });
    if (result.exitCode === 1) {
      return "No matches found.";
    }
    return result.stdout || "No matches found.";
  } catch {
    // rg not found, fallback to grep
    try {
      const fallbackArgs = ["-rn", "--color=never", pattern];
      if (searchPath) fallbackArgs.push(searchPath);
      if (include) fallbackArgs.unshift("--include", include);
      const result = await execa("grep", fallbackArgs, {
        cwd: process.cwd(),
        maxBuffer: 1024 * 1024 * 10,
        reject: false,
      });
      return result.stdout || "No matches found.";
    } catch {
      return "Error: neither rg nor grep found. Please install ripgrep.";
    }
  }
}
