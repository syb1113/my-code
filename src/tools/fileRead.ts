import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { readFile } from "fs/promises";
import { resolve } from "path";

export const fileReadTool: ChatCompletionTool = {
  type: "function",
  function: {
    name: "file_read",
    description:
      "Read the contents of a file from the local filesystem. Returns content with line numbers.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "The absolute path to the file to read",
        },
        offset: {
          type: "number",
          description: "Line number to start reading from (0-indexed)",
        },
        limit: {
          type: "number",
          description: "Maximum number of lines to read",
        },
      },
      required: ["path"],
    },
  },
};

export async function executeFileRead(
  args: Record<string, any>,
): Promise<string> {
  const { path, offset = 0, limit } = args;
  const filePath = resolve(path);
  const content = await readFile(filePath, "utf-8");
  const lines = content.split("\n");
  const start = offset || 0;
  const end = limit ? start + limit : lines.length;
  const selected = lines.slice(start, end);
  return selected.map((line, i) => `${start + i + 1}\t${line}`).join("\n");
}
