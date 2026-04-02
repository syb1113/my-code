import type OpenAI from "openai";
import type { ConversationMessage } from "../../types.js";
import {
  AUTOCOMPACT_THRESHOLD,
  MIN_MESSAGES_TO_KEEP,
  MAX_COMPACT_FAILURES,
  COMPACT_SUMMARY_PROMPT,
} from "../../constants.js";
import {
  estimateConversationTokens,
  shouldCompact,
} from "./tokenEstimate.js";
import { summarize } from "../../api.js";

let consecutiveFailures = 0;

/**
 * Auto-compact: summarize old messages and replace with a summary
 */
export async function autoCompact(
  messages: ConversationMessage[],
  client: OpenAI,
  model: string,
): Promise<ConversationMessage[]> {
  if (!shouldCompact(messages)) return messages;
  if (consecutiveFailures >= MAX_COMPACT_FAILURES) return messages;

  try {
    const result = await compactMessages(messages, client, model);
    consecutiveFailures = 0;
    return result;
  } catch (err) {
    consecutiveFailures++;
    console.error(`[compact] Failed (${consecutiveFailures}/${MAX_COMPACT_FAILURES}):`, err);
    return messages;
  }
}

/**
 * Core compaction logic:
 * 1. Find messages to summarize (everything except the last N)
 * 2. Call the API to generate a summary
 * 3. Return: [boundary_marker, summary_message, ...recent_messages]
 */
async function compactMessages(
  messages: ConversationMessage[],
  client: OpenAI,
  model: string,
): Promise<ConversationMessage[]> {
  const totalCount = messages.length;
  // Keep at least MIN_MESSAGES_TO_KEEP recent messages
  const keepCount = Math.max(
    MIN_MESSAGES_TO_KEEP,
    Math.ceil(totalCount * 0.3),
  );
  const toSummarize = messages.slice(0, totalCount - keepCount);
  const toKeep = messages.slice(totalCount - keepCount);

  if (toSummarize.length === 0) return messages;

  // Build a text representation for summarization
  const summaryInput = toSummarize
    .map((msg) => formatMessageForSummary(msg))
    .join("\n\n");

  const summary = await summarize(
    client,
    model,
    summaryInput.slice(0, 50000), // Cap input size
    COMPACT_SUMMARY_PROMPT,
  );

  // Create compact boundary marker
  const boundary: ConversationMessage = {
    id: `compact-${Date.now()}`,
    role: "system",
    content: [
      {
        type: "text",
        text: `[Context was compacted. ${toSummarize.length} messages summarized.]`,
      },
    ],
    timestamp: Date.now(),
    isCompactBoundary: true,
  };

  // Create summary message
  const summaryMsg: ConversationMessage = {
    id: `summary-${Date.now()}`,
    role: "user",
    content: [
      {
        type: "text",
        text: `[Session continued from a previous conversation. Summary:\n\n${summary}]`,
      },
    ],
    timestamp: Date.now(),
    isCompactSummary: true,
  };

  return [boundary, summaryMsg, ...toKeep];
}

function formatMessageForSummary(msg: ConversationMessage): string {
  const role = msg.role.toUpperCase();
  const parts = msg.content
    .map((block) => {
      switch (block.type) {
        case "text":
          return block.text;
        case "tool_call":
          return `[Tool Call: ${block.name}(${block.arguments.slice(0, 200)})]`;
        case "tool_result":
          return `[Tool Result: ${block.content.slice(0, 300)}]`;
        default:
          return "";
      }
    })
    .filter(Boolean)
    .join("\n");
  return `${role}: ${parts}`;
}

/**
 * Micro-compact: truncate large tool results in old messages
 */
export function microCompact(
  messages: ConversationMessage[],
  maxAgeMs: number = 60 * 60 * 1000,
  keepRecent: number = 5,
): ConversationMessage[] {
  const now = Date.now();
  let recentToolResults = 0;

  return messages.map((msg) => {
    if (msg.role !== "tool" && msg.role !== "assistant") return msg;
    const age = now - msg.timestamp;
    const isOld = age > maxAgeMs;

    return {
      ...msg,
      content: msg.content.map((block) => {
        if (block.type === "tool_result") {
          recentToolResults++;
          if (isOld && recentToolResults > keepRecent) {
            return {
              ...block,
              content:
                block.content.slice(0, 100) +
                `\n[... old tool result truncated (${block.content.length} chars)]`,
            };
          }
        }
        return block;
      }),
    };
  });
}

export function resetCompactFailures(): void {
  consecutiveFailures = 0;
}
