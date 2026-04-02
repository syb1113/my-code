import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

export interface ApiConfig {
  apiKey: string;
  baseURL: string;
  model: string;
  timeout: number;
}

export function createClient(config: ApiConfig): OpenAI {
  return new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: config.timeout,
  });
}

export function loadConfigFromEnv(): ApiConfig {
  return {
    apiKey: process.env.GLM_API_KEY || "",
    baseURL:
      process.env.GLM_BASE_URL || "https://open.bigmodel.cn/api/paas/v4",
    model: process.env.GLM_MODEL || "glm-4-flash",
    timeout: parseInt(process.env.API_TIMEOUT_MS || "300000", 10),
  };
}

/**
 * Chat with streaming support. Returns the full completion but calls
 * onChunk for each content delta as it arrives.
 */
export async function chat(
  client: OpenAI,
  model: string,
  messages: ChatCompletionMessageParam[],
  tools?: ChatCompletionTool[],
  onChunk?: (chunk: string) => void,
): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  if (onChunk) {
    return streamChat(client, model, messages, tools, onChunk);
  }
  return client.chat.completions.create({
    model,
    messages,
    tools: tools?.length ? tools : undefined,
  });
}

async function streamChat(
  client: OpenAI,
  model: string,
  messages: ChatCompletionMessageParam[],
  tools: ChatCompletionTool[] | undefined,
  onChunk: (chunk: string) => void,
): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  const stream = await client.chat.completions.create({
    model,
    messages,
    tools: tools?.length ? tools : undefined,
    stream: true,
  });

  let fullContent = "";
  const toolCalls: OpenAI.Chat.Completions.ChatCompletionMessageToolCall[] = [];
  let usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta;
    const chunkUsage = (chunk as any).usage;
    if (chunkUsage) {
      usage = chunkUsage;
    }
    if (delta?.content) {
      fullContent += delta.content;
      onChunk(delta.content);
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

  return {
    id: `glm-${Date.now()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: fullContent || null,
          tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
        } as any,
        finish_reason: toolCalls.length > 0 ? "tool_calls" : "stop",
      },
    ],
    usage,
  } as OpenAI.Chat.Completions.ChatCompletion;
}

/**
 * One-shot summarization call (no tools, used for compaction)
 */
export async function summarize(
  client: OpenAI,
  model: string,
  content: string,
  systemPrompt: string,
): Promise<string> {
  const response = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content },
    ],
    temperature: 0.3,
    max_tokens: 4000,
  });
  return response.choices[0]?.message?.content || "";
}
