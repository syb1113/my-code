import React from "react";
import { render } from "ink";
import { Command } from "commander";
import { App } from "./app.js";
import { loadConfigFromEnv, createClient, chat } from "./api.js";
import { getToolDefinitions, executeTool } from "./tools/index.js";

const SYSTEM_PROMPT = `You are GLM Code, an AI coding assistant powered by GLM (Zhipu AI). You help users with software engineering tasks.

You have access to these tools:
- bash: Execute shell commands
- file_read: Read file contents
- file_write: Write/create files
- file_edit: Edit files by replacing specific strings
- glob: Find files by pattern
- grep: Search file contents by regex

Guidelines:
- Be concise and direct
- Use tools when needed to accomplish tasks
- Always read files before modifying them
- Provide clear explanations of your changes`;

const program = new Command();

program
  .name("glm-code")
  .description("GLM-powered AI coding assistant")
  .version("1.0.0")
  .option("-p, --print <prompt>", "Run a single prompt and print the result")
  .option("-m, --model <model>", "Override the model to use")
  .option("--no-tools", "Disable tool use")
  .parse();

const options = program.opts();

async function runPrintMode(
  client: any,
  model: string,
  prompt: string,
  useTools: boolean,
) {
  const tools = useTools ? getToolDefinitions() : undefined;
  const messages: any[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: prompt },
  ];

  let response = await chat(client, model, messages, tools);

  for (let i = 0; i < 20; i++) {
    const msg = response.choices[0]?.message;
    if (!msg?.tool_calls?.length) break;

    messages.push(msg);
    for (const tc of msg.tool_calls) {
      const args = JSON.parse(tc.function.arguments);
      process.stderr.write(`[Tool: ${tc.function.name}]\n`);
      const result = await executeTool(tc.function.name, args);
      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: result,
      });
    }
    response = await chat(client, model, messages, tools);
  }

  console.log(response.choices[0]?.message?.content || "");
}

async function main() {
  const config = loadConfigFromEnv();
  if (options.model) {
    config.model = options.model;
  }

  if (!config.apiKey) {
    console.error(
      "Error: GLM_API_KEY is required. Set it in .env or as environment variable.",
    );
    process.exit(1);
  }

  const client = createClient(config);

  if (options.print) {
    await runPrintMode(client, config.model, options.print, options.tools);
    return;
  }

  // Interactive mode
  render(<App client={client} model={config.model} enableTools={options.tools} />);
}

main().catch(console.error);
