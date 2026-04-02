import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";

// ===================== Message Types =====================

export interface TextContent {
  type: "text";
  text: string;
}

export interface ToolCallContent {
  type: "tool_call";
  id: string;
  name: string;
  arguments: string;
}

export interface ToolResultContent {
  type: "tool_result";
  tool_call_id: string;
  content: string;
}

export type ContentBlock = TextContent | ToolCallContent | ToolResultContent;

export interface ConversationMessage {
  id: string;
  role: "system" | "user" | "assistant" | "tool";
  content: ContentBlock[];
  timestamp: number;
  /** Token usage for this message (if available) */
  usage?: { input: number; output: number };
  /** For compact boundary markers */
  isCompactBoundary?: boolean;
  isCompactSummary?: boolean;
}

// ===================== Tool Types =====================

export interface ToolDefinition {
  definition: ChatCompletionTool;
  execute: (args: Record<string, any>) => Promise<string>;
  /** Tool is read-only (no side effects) */
  isReadOnly?: boolean;
  /** Source of the tool */
  source?: "builtin" | "mcp" | "skill";
  /** MCP metadata */
  mcpInfo?: { serverName: string; toolName: string };
}

// ===================== Skill Types =====================

export interface SkillDefinition {
  name: string;
  description: string;
  whenToUse?: string;
  /** YAML frontmatter fields */
  allowedTools?: string[];
  argumentHint?: string;
  /** Prompt template content */
  promptContent: string;
  /** Directory where the skill lives */
  skillDir: string;
  /** User-invocable via /name */
  userInvocable: boolean;
}

// ===================== MCP Types =====================

export type McpTransportType = "stdio" | "sse" | "http";

export interface McpServerConfig {
  name: string;
  transport: McpTransportType;
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  disabled?: boolean;
}

export interface McpToolInfo {
  serverName: string;
  toolName: string;
  description: string;
  inputSchema: Record<string, any>;
}

export type McpConnectionState =
  | "pending"
  | "connected"
  | "failed"
  | "disabled";

export interface McpServerState {
  config: McpServerConfig;
  state: McpConnectionState;
  tools: McpToolInfo[];
  error?: string;
}

// ===================== Query Types =====================

export interface QueryConfig {
  client: any;
  model: string;
  systemPrompt: string;
  tools: ChatCompletionTool[];
  toolRegistry: Record<string, ToolDefinition>;
  maxTurns: number;
  maxBudgetUsd?: number;
  enableStreaming: boolean;
  onChunk?: (chunk: string) => void;
  onToolStart?: (name: string) => void;
  onToolEnd?: (name: string, result: string) => void;
}

export interface QueryResult {
  content: string;
  toolCalls: number;
  usage: { input: number; output: number; total: number };
  stoppedBy: "end_turn" | "max_turns" | "budget" | "error";
  error?: string;
}

// ===================== Session Types =====================

export interface SessionEntry {
  id: string;
  timestamp: number;
  type: "message" | "metadata" | "compact_boundary";
  data: ConversationMessage | SessionMetadata;
}

export interface SessionMetadata {
  key: string;
  value: string;
}

// ===================== Compact Types =====================

export interface CompactResult {
  summary: string;
  removedCount: number;
  keptCount: number;
  tokenEstimate: number;
}

// ===================== State Types =====================

export interface AppState {
  sessionId: string;
  cwd: string;
  model: string;
  messages: ConversationMessage[];
  tools: Record<string, ToolDefinition>;
  mcpServers: Map<string, McpServerState>;
  skills: SkillDefinition[];
  totalUsage: { input: number; output: number };
  compactCount: number;
  isLoading: boolean;
}
