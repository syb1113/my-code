import type OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
import type { ConversationMessage, ToolDefinition, QueryResult } from "./types.js";
import { MAX_TOOL_ROUNDS } from "./constants.js";
import { chat } from "./api.js";
import { addMessage, addToUsage, generateId, getState, replaceMessages } from "./state.js";
import { autoCompact } from "./services/compact/index.js";
import { estimateConversationTokens, shouldCompact } from "./services/compact/tokenEstimate.js";

// ================== Yield Event Types ==================

export interface AssistantTextEvent {
  type: "assistant_text";
  content: string;
}
export interface ToolCallEvent {
  type: "tool_call";
  name: string;
  args: string;
}
export interface ToolResultEvent {
  type: "tool_result";
  name: string;
  result: string;
}
export interface StreamingEvent {
  type: "streaming";
  content: string;
}
export interface CompactEvent {
  type: "compact";
  summary: string;
  removedCount: number;
}
export interface UsageEvent {
  type: "usage";
  input: number;
  output: number;
}
export interface ErrorEvent {
  type: "error";
  error: string;
}

export type QueryEvent =
  | AssistantTextEvent
  | ToolCallEvent
  | ToolResultEvent
  | StreamingEvent
  | CompactEvent
  | UsageEvent
  | ErrorEvent;

export interface QueryLoopOptions {
  maxTurns?: number;
  maxBudgetUsd?: number;
  onChunk?: (chunk: string) => void;
  onToolStart?: (name: string) => void;
  onToolEnd?: (name: string, result: string) => void;
}

// ================== Message Conversion ==================

export function toOpenAIMessages(
  messages: ConversationMessage[],
): ChatCompletionMessageParam[] {
  const result: ChatCompletionMessageParam[] = [];

  for (const msg of messages) {
    if (msg.isCompactBoundary) continue;

    if (msg.role === "system") continue;

    if (msg.role === "user") {
      const textParts = msg.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n");
      if (textParts) {
        result.push({ role: "user", content: textParts });
      }
    } else if (msg.role === "assistant") {
      const textParts = msg.content.filter((b) => b.type === "text");
      const toolParts = msg.content.filter((b) => b.type === "tool_call");

      if (toolParts.length > 0) {
        result.push({
          role: "assistant",
          content: textParts.length > 0 ? textParts[0].text : null,
          tool_calls: toolParts.map((tc) => ({
            id: (tc as any).id,
            type: "function" as const,
            function: {
              name: (tc as any).name,
              arguments: (tc as any).arguments,
            },
          })),
        } as any);
      } else if (textParts.length > 0) {
        result.push({ role: "assistant", content: textParts[0].text });
      }
    } else if (msg.role === "tool") {
      const toolResults = msg.content.filter((b) => b.type === "tool_result");
      for (const tr of toolResults) {
        result.push({
          role: "tool" as const,
          tool_call_id: (tr as any).tool_call_id,
          content: (tr as any).content,
        } as any);
      }
    }
  }

  return result;
}

// ================== Query Loop ==================

export async function* runQueryLoop(
  client: OpenAI,
  model: string,
  systemPrompt: string,
  messages: ConversationMessage[],
  toolDefs: ChatCompletionTool[],
  toolRegistry: Record<string, ToolDefinition>,
  options: QueryLoopOptions = {},
): AsyncGenerator<QueryEvent, QueryResult, unknown> {
  const maxTurns = options.maxTurns || MAX_TOOL_ROUNDS;
  let totalToolCalls = 0;
  let totalUsage = { input: 0, output: 0 };
  let stoppedBy: QueryResult["stoppedBy"] = "end_turn";

  // Build initial API messages
  const apiMessages: ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...toOpenAIMessages(messages),
  ];

  try {
    for (let turn = 0; turn < maxTurns; turn++) {
      // Auto-compact check before sending
      const state = getState();
      if (shouldCompact(state.messages)) {
        const compacted = await autoCompact(state.messages, client, model);
        const removedCount = state.messages.length - compacted.length;
        if (removedCount > 0) {
          replaceMessages(compacted);
          // Rebuild API messages from compacted state
          apiMessages.length = 0;
          apiMessages.push(
            { role: "system", content: systemPrompt },
            ...toOpenAIMessages(compacted),
          );
          const summaryMsg = compacted.find((m) => m.isCompactSummary);
          yield {
            type: "compact",
            summary: summaryMsg?.content[0] && "text" in summaryMsg.content[0]
              ? (summaryMsg.content[0] as any).text
              : "Context compacted",
            removedCount,
          } as CompactEvent;
        }
      }

      // Call the API with streaming
      const useStreaming = options.onChunk != null;
      const response = await client.chat.completions.create({
        model,
        messages: apiMessages,
        tools: toolDefs.length > 0 ? toolDefs : undefined,
        stream: useStreaming,
      });

      let fullContent = "";
      const toolCalls: OpenAI.Chat.Completions.ChatCompletionMessageToolCall[] = [];
      let usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

      if (useStreaming) {
        // Process stream
        for await (const chunk of response as AsyncIterable<any>) {
          const chunkUsage = (chunk as any).usage;
          if (chunkUsage) usage = chunkUsage;

          const delta = chunk.choices?.[0]?.delta;
          if (delta?.content) {
            fullContent += delta.content;
            options.onChunk?.(delta.content);
          }
          if (delta?.tool_calls) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index ?? toolCalls.length;
              if (!toolCalls[idx]) {
                toolCalls[idx] = {
                  id: tc.id || "",
                  type: "function",
                  function: { name: "", arguments: "" },
                };
              }
              if (tc.id) toolCalls[idx].id = tc.id;
              if (tc.function?.name) toolCalls[idx].function.name += tc.function.name;
              if (tc.function?.arguments)
                toolCalls[idx].function.arguments += tc.function.arguments;
            }
          }
        }
      } else {
        // Non-streaming response
        const choice = (response as any).choices?.[0];
        fullContent = choice?.message?.content || "";
        usage = (response as any).usage || usage;
        if (choice?.message?.tool_calls) {
          toolCalls.push(...choice.message.tool_calls);
        }
      }

      // Report usage
      totalUsage.input += usage.prompt_tokens || 0;
      totalUsage.output += usage.completion_tokens || 0;
      addToUsage(usage.prompt_tokens || 0, usage.completion_tokens || 0);
      yield {
        type: "usage",
        input: usage.prompt_tokens || 0,
        output: usage.completion_tokens || 0,
      } as UsageEvent;

      // If no tool calls, we're done
      if (toolCalls.length === 0) {
        const assistantMsg: ConversationMessage = {
          id: generateId(),
          role: "assistant",
          content: [{ type: "text", text: fullContent }],
          timestamp: Date.now(),
        };
        addMessage(assistantMsg);
        apiMessages.push({ role: "assistant", content: fullContent });

        yield { type: "assistant_text", content: fullContent } as AssistantTextEvent;
        stoppedBy = "end_turn";
        break;
      }

      // Save assistant message with tool_calls
      const assistantToolMsg: ConversationMessage = {
        id: generateId(),
        role: "assistant",
        content: [
          ...(fullContent
            ? [{ type: "text" as const, text: fullContent }]
            : []),
          ...toolCalls.map((tc) => ({
            type: "tool_call" as const,
            id: tc.id,
            name: tc.function.name,
            arguments: tc.function.arguments,
          })),
        ],
        timestamp: Date.now(),
      };
      addMessage(assistantToolMsg);

      apiMessages.push({
        role: "assistant",
        content: fullContent || null,
        tool_calls: toolCalls.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: {
            name: tc.function.name,
            arguments: tc.function.arguments,
          },
        })),
      } as any);

      if (fullContent) {
        yield { type: "assistant_text", content: fullContent } as AssistantTextEvent;
      }

      // Execute each tool call
      for (const tc of toolCalls) {
        totalToolCalls++;
        const toolName = tc.function.name;
        let toolArgs: Record<string, any>;
        try {
          toolArgs = JSON.parse(tc.function.arguments);
        } catch {
          toolArgs = {};
        }

        yield { type: "tool_call", name: toolName, args: tc.function.arguments } as ToolCallEvent;
        options.onToolStart?.(toolName);

        // Execute the tool
        let result: string;
        const tool = toolRegistry[toolName];
        if (tool) {
          try {
            result = await tool.execute(toolArgs);
          } catch (err: any) {
            result = `Error executing ${toolName}: ${err.message}`;
          }
        } else {
          result = `Error: Unknown tool "${toolName}"`;
        }

        yield { type: "tool_result", name: toolName, result } as ToolResultEvent;
        options.onToolEnd?.(toolName, result);

        // Save tool result
        const toolResultMsg: ConversationMessage = {
          id: generateId(),
          role: "tool",
          content: [
            { type: "tool_result", tool_call_id: tc.id, content: result },
          ],
          timestamp: Date.now(),
        };
        addMessage(toolResultMsg);

        apiMessages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: result,
        } as any);
      }

      // Max turns check
      if (turn >= maxTurns - 1) {
        stoppedBy = "max_turns";
        yield { type: "error", error: `Maximum tool rounds (${maxTurns}) reached` } as ErrorEvent;
        break;
      }
    }
  } catch (err: any) {
    stoppedBy = "error";
    yield { type: "error", error: err.message } as ErrorEvent;
  }

  return {
    content:
      getState()
        .messages.filter((m) => m.role === "assistant")
        .pop()
        ?.content.filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("") || "",
    toolCalls: totalToolCalls,
    usage: totalUsage,
    stoppedBy,
  };
}
