import type {
  McpServerConfig,
  McpServerState,
  McpToolInfo,
  ToolDefinition,
} from "../../types.js";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { execa, type ResultPromise } from "execa";

interface ConnectedServer {
  process?: ResultPromise;
  tools: McpToolInfo[];
}

const connections = new Map<string, ConnectedServer>();

/**
 * Connect to an MCP server via stdio
 */
export async function connectToServer(
  config: McpServerConfig,
): Promise<McpServerState> {
  if (config.transport !== "stdio") {
    return {
      config,
      state: "failed",
      tools: [],
      error: `Unsupported transport: ${config.transport}`,
    };
  }

  try {
    // Start the MCP server process
    const proc = execa({
      cmd: [config.command!, ...(config.args || [])],
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, ...config.env },
      reject: false,
    } as any);

    // Give it a moment to start
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // For now, we'll discover tools via a simple list request
    // In a full implementation, this would use @modelcontextprotocol/sdk
    const tools: McpToolInfo[] = await discoverTools(config, proc);

    connections.set(config.name, { process: proc, tools });

    return { config, state: "connected", tools };
  } catch (err: any) {
    return {
      config,
      state: "failed",
      tools: [],
      error: err.message,
    };
  }
}

/**
 * Discover tools from an MCP server
 */
async function discoverTools(
  config: McpServerConfig,
  proc: ResultPromise,
): Promise<McpToolInfo[]> {
  // Send a JSON-RPC tools/list request
  const request = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
  });

  try {
    if (proc.stdin) {
      proc.stdin.write(request + "\n");
    }

    // Read response with timeout
    const response = await Promise.race([
      readMcpResponse(proc),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error("Timeout")), 10000),
      ),
    ]);

    const parsed = JSON.parse(response);
    const tools = parsed?.result?.tools || [];
    return tools.map((t: any) => ({
      serverName: config.name,
      toolName: t.name,
      description: t.description || "",
      inputSchema: t.inputSchema || {},
    }));
  } catch {
    return [];
  }
}

async function readMcpResponse(proc: ResultPromise): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("MCP response timeout")),
      10000,
    );
    proc.stdout?.on("data", (data: Buffer) => {
      const str = data.toString();
      // Look for JSON-RPC response
      const lines = str.split("\n").filter((l: string) => l.trim());
      for (const line of lines) {
        try {
          const parsed = JSON.parse(line);
          if (parsed.jsonrpc === "2.0" && parsed.id === 1) {
            clearTimeout(timeout);
            resolve(line);
            return;
          }
        } catch {}
      }
    });
  });
}

/**
 * Execute an MCP tool
 */
export async function executeMcpTool(
  serverName: string,
  toolName: string,
  args: Record<string, any>,
): Promise<string> {
  const conn = connections.get(serverName);
  if (!conn?.process?.stdin) {
    return `Error: MCP server "${serverName}" not connected`;
  }

  const request = JSON.stringify({
    jsonrpc: "2.0",
    id: Date.now(),
    method: "tools/call",
    params: { name: toolName, arguments: args },
  });

  try {
    conn.process.stdin.write(request + "\n");
    const response = await Promise.race([
      readToolResponse(conn.process),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error("Tool execution timeout")), 30000),
      ),
    ]);
    const parsed = JSON.parse(response);
    if (parsed.error) {
      return `MCP Error: ${parsed.error.message}`;
    }
    // Extract text content from result
    const content = parsed.result?.content || [];
    return content
      .map((c: any) => (typeof c === "string" ? c : c.text || JSON.stringify(c)))
      .join("\n");
  } catch (err: any) {
    return `MCP execution error: ${err.message}`;
  }
}

async function readToolResponse(proc: ResultPromise): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Tool response timeout")),
      30000,
    );
    proc.stdout?.on("data", (data: Buffer) => {
      const str = data.toString();
      const lines = str.split("\n").filter((l: string) => l.trim());
      for (const line of lines) {
        try {
          const parsed = JSON.parse(line);
          if (parsed.jsonrpc === "2.0" && parsed.id) {
            clearTimeout(timeout);
            resolve(line);
            return;
          }
        } catch {}
      }
    });
  });
}

/**
 * Convert MCP tool info to ToolDefinition
 */
export function mcpToolToDefinition(info: McpToolInfo): ToolDefinition {
  const definition: ChatCompletionTool = {
    type: "function",
    function: {
      name: `mcp__${normalizeName(info.serverName)}__${normalizeName(info.toolName)}`,
      description: info.description,
      parameters: info.inputSchema,
    },
  };

  return {
    definition,
    source: "mcp",
    mcpInfo: { serverName: info.serverName, toolName: info.toolName },
    execute: async (args) =>
      executeMcpTool(info.serverName, info.toolName, args),
  };
}

function normalizeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_]/g, "_");
}

/**
 * Disconnect all MCP servers
 */
export function disconnectAll(): void {
  for (const [, conn] of connections) {
    try {
      conn.process?.kill("SIGTERM");
    } catch {}
  }
  connections.clear();
}

export { connections };
