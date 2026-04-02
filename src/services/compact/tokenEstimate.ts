import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import type { ConversationMessage } from "../../types.js";
import { CONTEXT_WINDOW_TOKENS } from "../../constants.js";

/**
 * Rough token estimation: ~4 chars per token for English/code
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Estimate tokens for a full message array (OpenAI format)
 */
export function estimateMessagesTokens(
  messages: ChatCompletionMessageParam[],
): number {
  let total = 0;
  for (const msg of messages) {
    // Role overhead
    total += 4;
    const content =
      typeof msg.content === "string"
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content
              .map((b: any) =>
                typeof b === "string" ? b : b.text || JSON.stringify(b),
              )
              .join("")
          : "";
    total += estimateTokens(content);
    if ("tool_calls" in msg && (msg as any).tool_calls) {
      for (const tc of (msg as any).tool_calls) {
        total += estimateTokens(tc.function?.name || "");
        total += estimateTokens(tc.function?.arguments || "");
        total += 8; // overhead
      }
    }
  }
  return total;
}

/**
 * Estimate tokens for ConversationMessage format
 */
export function estimateConversationTokens(
  messages: ConversationMessage[],
): number {
  let total = 0;
  for (const msg of messages) {
    total += 4;
    for (const block of msg.content) {
      switch (block.type) {
        case "text":
          total += estimateTokens(block.text);
          break;
        case "tool_call":
          total += estimateTokens(block.name) + estimateTokens(block.arguments) + 8;
          break;
        case "tool_result":
          total += estimateTokens(block.content) + 8;
          break;
      }
    }
  }
  return total;
}

/**
 * Check if context is approaching the limit
 */
export function shouldCompact(messages: ConversationMessage[]): boolean {
  const estimate = estimateConversationTokens(messages);
  return estimate > CONTEXT_WINDOW_TOKENS - 16000;
}

/**
 * Get token usage percentage
 */
export function getUsagePercent(messages: ConversationMessage[]): number {
  return Math.min(
    100,
    Math.round(
      (estimateConversationTokens(messages) / CONTEXT_WINDOW_TOKENS) * 100,
    ),
  );
}
