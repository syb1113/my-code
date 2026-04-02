import React, { useState, useCallback, useRef } from "react";
import { Box, Text, useApp } from "ink";
import TextInput from "ink-text-input";
import type OpenAI from "openai";
import { chat } from "./api.js";
import { getToolDefinitions, executeTool } from "./tools/index.js";
import { Message } from "./components/Message.js";
import { ToolStatus } from "./components/ToolStatus.js";

interface MessageItem {
  role: "user" | "assistant" | "tool";
  content: string;
  toolName?: string;
}

interface AppProps {
  client: OpenAI;
  model: string;
  enableTools: boolean;
}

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
- Provide clear explanations of your changes
- Follow best practices for the language/framework`;

const MAX_TOOL_ROUNDS = 20;

export function App({ client, model, enableTools }: AppProps) {
  const { exit } = useApp();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentTool, setCurrentTool] = useState<string | null>(null);
  const [streamContent, setStreamContent] = useState("");
  const conversationRef = useRef<any[]>([
    { role: "system", content: SYSTEM_PROMPT },
  ]);

  const processQuery = useCallback(
    async (userMessage: string) => {
      const newMessages: MessageItem[] = [
        ...messages,
        { role: "user", content: userMessage },
      ];
      setMessages(newMessages);
      setLoading(true);
      setStreamContent("");

      const conv = [
        ...conversationRef.current,
        { role: "user", content: userMessage },
      ];

      try {
        const tools = enableTools ? getToolDefinitions() : undefined;

        let response = await chat(client, model, conv, tools, (chunk) => {
          setStreamContent((prev) => prev + chunk);
        });

        // Agentic tool loop
        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const msg = response.choices[0]?.message;
          if (!msg?.tool_calls?.length) break;

          conv.push(msg);
          setCurrentTool(msg.tool_calls[0].function.name);

          for (const tc of msg.tool_calls) {
            const args = JSON.parse(tc.function.arguments);
            newMessages.push({
              role: "tool",
              content: `Running ${tc.function.name}...`,
              toolName: tc.function.name,
            });
            setMessages([...newMessages]);

            const result = await executeTool(tc.function.name, args);
            conv.push({
              role: "tool",
              tool_call_id: tc.id,
              content: result,
            });

            newMessages[newMessages.length - 1] = {
              role: "tool",
              content: result,
              toolName: tc.function.name,
            };
            setMessages([...newMessages]);
          }

          setCurrentTool(null);
          setStreamContent("");
          response = await chat(client, model, conv, tools, (chunk) => {
            setStreamContent((prev) => prev + chunk);
          });
        }

        const finalContent =
          response.choices[0]?.message?.content || streamContent || "";
        newMessages.push({ role: "assistant", content: finalContent });
        setMessages([...newMessages]);
        conv.push({ role: "assistant", content: finalContent });
        conversationRef.current = conv;
      } catch (error: any) {
        newMessages.push({
          role: "assistant",
          content: `Error: ${error.message}`,
        });
        setMessages([...newMessages]);
      } finally {
        setLoading(false);
        setCurrentTool(null);
        setStreamContent("");
      }
    },
    [client, model, enableTools, messages],
  );

  const handleSubmit = useCallback(
    (value: string) => {
      if (!value.trim() || loading) return;
      setInput("");
      processQuery(value.trim());
    },
    [loading, processQuery],
  );

  return (
    <Box flexDirection="column" padding={1}>
      <Box marginBottom={1} borderStyle="round" paddingX={1}>
        <Text bold color="cyan">
          GLM Code
        </Text>
        <Text> v1.0.0 | Model: </Text>
        <Text color="green">{model}</Text>
        <Text> | </Text>
        <Text dimColor>Ctrl+C to exit</Text>
      </Box>

      <Box flexDirection="column">
        {messages.map((msg, i) => (
          <Message
            key={i}
            role={msg.role}
            content={msg.content}
            toolName={msg.toolName}
          />
        ))}
      </Box>

      {loading && streamContent && (
        <Box flexDirection="column" marginBottom={1}>
          <Text bold color="cyan">
            GLM
          </Text>
          <Text>{streamContent}</Text>
        </Box>
      )}

      {loading && !streamContent && !currentTool && (
        <Box marginBottom={1}>
          <Text color="yellow">Thinking...</Text>
        </Box>
      )}

      {currentTool && <ToolStatus name={currentTool} running={true} />}

      {!loading && (
        <Box>
          <Text color="green">{" > "}</Text>
          <TextInput value={input} onChange={setInput} onSubmit={handleSubmit} />
        </Box>
      )}
    </Box>
  );
}
