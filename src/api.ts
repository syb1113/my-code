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

export async function chat(
  client: OpenAI,
  model: string,
  messages: ChatCompletionMessageParam[],
  tools?: ChatCompletionTool[],
  onChunk?: (chunk: string) => void,
): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  if (onChunk) {
    const stream = await client.chat.completions.create({
      model,
      messages,
      tools: tools?.length ? tools : undefined,
      stream: true,
    });

    let fullContent = "";
    const toolCalls: OpenAI.Chat.Completions.ChatCompletionMessageToolCall[] =
      [];

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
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
          if (tc.function?.name)
            toolCalls[idx].function.name += tc.function.name;
          if (tc.function?.arguments)
            toolCalls[idx].function.arguments += tc.function.arguments;
        }
      }
    }

    return {
      id: "stream",
      object: "chat.completion",
      created: Date.now(),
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
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    } as OpenAI.Chat.Completions.ChatCompletion;
  }

  return client.chat.completions.create({
    model,
    messages,
    tools: tools?.length ? tools : undefined,
  });
}
