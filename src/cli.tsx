import { render } from "ink";
import { Command } from "commander";
import React from "react";
import { App } from "./app.js";
import { loadConfigFromEnv, createClient } from "./api.js";
import { assembleToolPool, getToolDefinitions } from "./tools/index.js";
import { initSkills, getSkillToolDefinitions } from "./skills/index.js";
import { connectToServer, mcpToolToDefinition, disconnectAll } from "./services/mcp/client.js";
import { loadMcpConfigs } from "./services/mcp/config.js";
import { assembleSystemPrompt } from "./context.js";
import { initState, generateId, addMessage } from "./state.js";
import type { ConversationMessage } from "./types.js";

const program = new Command();

program
  .name("glm-code")
  .description("GLM-powered AI coding assistant")
  .version("1.0.0")
  .option("-p, --print <prompt>", "Run a single prompt and print the result (non-interactive)")
  .option("-m, --model <model>", "Override the model to use")
  .option("--no-tools", "Disable tool use")
  .option("--cwd <path>", "Set working directory")
  .parse();

const options = program.opts();

async function runPrintMode(
  client: any,
  model: string,
  prompt: string,
  cwd: string,
  useTools: boolean,
) {
  initState({ cwd, model });

  const skills = await initSkills(cwd);
  const mcpConfigs = await loadMcpConfigs(cwd);
  const mcpTools: any[] = [];
  for (const config of mcpConfigs) {
    const state = await connectToServer(config);
    if (state.state === "connected") {
      for (const toolInfo of state.tools) {
        mcpTools.push(mcpToolToDefinition(toolInfo));
      }
    }
  }

  const skillTools = getSkillToolDefinitions();
  const pool = useTools ? assembleToolPool(mcpTools, skillTools) : {};
  const toolDefs = getToolDefinitions(pool);
  const systemPrompt = await assembleSystemPrompt();

  const userMsg: ConversationMessage = {
    id: generateId(),
    role: "user",
    content: [{ type: "text", text: prompt }],
    timestamp: Date.now(),
  };
  addMessage(userMsg);

  const { runQueryLoop } = await import("./queryEngine.js");
  const generator = runQueryLoop(client, model, systemPrompt, [userMsg], toolDefs, pool, {
    maxTurns: 30,
  });

  let result;
  while (true) {
    const { value, done } = await generator.next();
    if (done) {
      result = value;
      break;
    }
    if (value.type === "tool_call") {
      process.stderr.write(`[Tool: ${value.name}]\n`);
    }
    if (value.type === "tool_result") {
      process.stderr.write(`[Result: ${value.result.slice(0, 100)}...]\n`);
    }
    if (value.type === "error") {
      process.stderr.write(`[Error: ${value.error}]\n`);
    }
  }

  if (result?.content) {
    console.log(result.content);
  }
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
    console.error("  Copy .env.example to .env and fill in your API key.");
    process.exit(1);
  }

  const cwd = options.cwd || process.cwd();
  const client = createClient(config);

  process.on("SIGINT", () => {
    disconnectAll();
    process.exit(0);
  });
  process.on("exit", () => {
    disconnectAll();
  });

  if (options.print) {
    await runPrintMode(client, config.model, options.print, cwd, options.tools);
    return;
  }

  render(
    <App
      client={client}
      model={config.model}
      cwd={cwd}
      enableTools={options.tools}
    />,
  );
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
