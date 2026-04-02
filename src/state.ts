import type {
  AppState,
  ConversationMessage,
  McpServerState,
  SkillDefinition,
  ToolDefinition,
} from "./types.js";

let state: AppState;

export function initState(overrides: Partial<AppState> = {}): AppState {
  state = {
    sessionId: overrides.sessionId || generateId(),
    cwd: overrides.cwd || process.cwd(),
    model: overrides.model || "glm-4-flash",
    messages: overrides.messages || [],
    tools: overrides.tools || {},
    mcpServers: overrides.mcpServers || new Map(),
    skills: overrides.skills || [],
    totalUsage: { input: 0, output: 0 },
    compactCount: 0,
    isLoading: false,
  };
  return state;
}

export function getState(): AppState {
  if (!state) throw new Error("State not initialized");
  return state;
}

export function updateState(updater: (s: AppState) => Partial<AppState>): AppState {
  const patch = updater(state);
  state = { ...state, ...patch };
  return state;
}

export function addMessage(msg: ConversationMessage): void {
  state.messages.push(msg);
}

export function getMessagesAfterLastCompact(): ConversationMessage[] {
  for (let i = state.messages.length - 1; i >= 0; i--) {
    if (state.messages[i].isCompactBoundary) {
      return state.messages.slice(i);
    }
  }
  return state.messages;
}

export function replaceMessages(newMessages: ConversationMessage[]): void {
  state.messages = newMessages;
}

export function addToUsage(input: number, output: number): void {
  state.totalUsage.input += input;
  state.totalUsage.output += output;
}

export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
