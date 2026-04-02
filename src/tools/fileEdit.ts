import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { readFile, writeFile } from "fs/promises";
import { resolve } from "path";

export const fileEditTool: ChatCompletionTool = {
  type: "function",
  function: {
    name: "file_edit",
    description:
      "Replace a specific string in a file with a new string. The old_string must be unique in the file.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "The absolute path to the file to edit",
        },
        old_string: {
          type: "string",
          description: "The text to replace (must be unique in the file)",
        },
        new_string: {
          type: "string",
          description: "The text to replace it with",
        },
      },
      required: ["path", "old_string", "new_string"],
    },
  },
};

export async function executeFileEdit(
  args: Record<string, any>,
): Promise<string> {
  const { path, old_string, new_string } = args;
  const filePath = resolve(path);
  const content = await readFile(filePath, "utf-8");

  const count = content.split(old_string).length - 1;
  if (count === 0) {
    return `Error: old_string not found in ${filePath}`;
  }
  if (count > 1) {
    return `Error: old_string appears ${count} times in ${filePath}. Provide more context to make it unique.`;
  }

  const newContent = content.replace(old_string, new_string);
  await writeFile(filePath, newContent, "utf-8");
  return `Successfully edited ${filePath}`;
}
