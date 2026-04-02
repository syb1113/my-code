import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { writeFile, mkdir } from "fs/promises";
import { resolve, dirname } from "path";

export const fileWriteTool: ChatCompletionTool = {
  type: "function",
  function: {
    name: "file_write",
    description:
      "Write content to a file. Creates the file if it does not exist, overwrites if it does.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "The absolute path to the file to write",
        },
        content: {
          type: "string",
          description: "The content to write to the file",
        },
      },
      required: ["path", "content"],
    },
  },
};

export async function executeFileWrite(
  args: Record<string, any>,
): Promise<string> {
  const { path, content } = args;
  const filePath = resolve(path);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, content, "utf-8");
  return `Successfully wrote to ${filePath}`;
}
