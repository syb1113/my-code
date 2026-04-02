import React, {
  useState,
  useCallback,
  useRef,
  useEffect,
  useMemo,
} from "react";
import { Box, Text, useApp } from "ink";
import TextInput from "ink-text-input";
import type OpenAI from "openai";
import type { ConversationMessage, QueryResult } from "./types.js";
import { runQueryLoop } from "./queryEngine.js";
import {
  assembleToolPool,
  getToolDefinitions,
  builtinTools,
} from "./tools/index.js";
import { initSkills, getSkillToolDefinitions } from "./skills/index.js";
import { connectToServer, mcpToolToDefinition } from "./services/mcp/client.js";
import { loadMcpConfigs } from "./services/mcp/config.js";
import { SessionStorage } from "./services/session/storage.js";
import { microCompact } from "./services/compact/index.js";
import { getUsagePercent } from "./services/compact/tokenEstimate.js";
import { assembleSystemPrompt } from "./context.js";
import {
  initState,
  getState,
  updateState,
  addMessage,
  replaceMessages,
  generateId,
} from "./state.js";
import { Message } from "./components/Message.js";
import { ToolStatus } from "./components/ToolStatus.js";
import {
  WelcomeBanner,
  ThinkingIndicator,
  GLM_TEXT,
  TAGLINES,
} from "./components/WelcomeBanner.js";

interface AppProps {
  client: OpenAI;
  model: string;
  cwd: string;
  enableTools: boolean;
}

export function App({ client, model, cwd, enableTools }: AppProps) {
  const { exit } = useApp();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const [currentTool, setCurrentTool] = useState<string | null>(null);
  const [toolResults, setToolResults] = useState<
    { name: string; result: string }[]
  >([]);
  const [usagePercent, setUsagePercent] = useState(0);
  const [statusText, setStatusText] = useState("Initializing...");
  const [totalCost, setTotalCost] = useState(0);
  const [ready, setReady] = useState(false);
  const [totalInputTokens, setTotalInputTokens] = useState(0);
  const [totalOutputTokens, setTotalOutputTokens] = useState(0);
  const [lastQueryTokens, setLastQueryTokens] = useState<{
    input: number;
    output: number;
  } | null>(null);

  const storageRef = useRef<SessionStorage | null>(null);
  const toolPoolRef = useRef<Record<string, any>>({});
  const systemPromptRef = useRef<string>("");
  const streamBufferRef = useRef("");
  const streamFlushRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [taglineIdx] = useState(() =>
    Math.floor(Math.random() * TAGLINES.length),
  );

  // Flush stream buffer to state at ~15fps to reduce re-renders
  const flushStream = useCallback(() => {
    if (streamBufferRef.current) {
      setStreamContent((prev) => prev + streamBufferRef.current);
      streamBufferRef.current = "";
    }
  }, []);

  useEffect(() => {
    streamFlushRef.current = setInterval(flushStream, 66);
    return () => {
      if (streamFlushRef.current) clearInterval(streamFlushRef.current);
    };
  }, [flushStream]);

  // Initialize everything on mount
  useEffect(() => {
    (async () => {
      try {
        // 1. Initialize state
        initState({ cwd, model });
        setStatusText("Loading skills...");

        // 2. Load skills
        const skills = await initSkills(cwd);
        updateState((s) => ({ skills }));

        // 3. Load and connect MCP servers
        setStatusText("Connecting MCP servers...");
        const mcpConfigs = await loadMcpConfigs(cwd);
        const mcpTools: any[] = [];
        for (const config of mcpConfigs) {
          const serverState = await connectToServer(config);
          updateState((s) => {
            const servers = new Map(s.mcpServers);
            servers.set(config.name, serverState);
            return { mcpServers: servers };
          });
          if (serverState.state === "connected") {
            for (const toolInfo of serverState.tools) {
              mcpTools.push(mcpToolToDefinition(toolInfo));
            }
          }
        }

        // 4. Assemble tool pool
        const skillTools = getSkillToolDefinitions();
        const pool = enableTools ? assembleToolPool(mcpTools, skillTools) : {};
        toolPoolRef.current = pool;
        updateState((s) => ({ tools: pool }));

        // 5. Assemble system prompt
        setStatusText("Assembling context...");
        const sysPrompt = await assembleSystemPrompt();
        systemPromptRef.current = sysPrompt;

        // 6. Initialize session storage
        const state = getState();
        const storage = new SessionStorage(cwd, state.sessionId);
        await storage.init();
        storageRef.current = storage;

        // 7. Load existing session
        const existing = await storage.loadAll();
        if (existing.length > 0) {
          setMessages(existing);
          replaceMessages(existing);
          updateState((s) => ({ messages: existing }));
        }

        const pct = getUsagePercent(existing);
        setUsagePercent(pct);
        setStatusText(
          `Ready | ${skills.length} skills | ${mcpConfigs.filter((c) => !c.disabled).length} MCP servers`,
        );
        setReady(true);
      } catch (err: any) {
        setStatusText(`Init error: ${err.message}`);
      }
    })();
  }, []);

  const processQuery = useCallback(
    async (userMessage: string) => {
      const userMsg: ConversationMessage = {
        id: generateId(),
        role: "user",
        content: [{ type: "text", text: userMessage }],
        timestamp: Date.now(),
      };
      addMessage(userMsg);
      storageRef.current?.record(userMsg);
      setMessages((prev) => [...prev, userMsg]);
      setLoading(true);
      setStreamContent("");
      setToolResults([]);
      setCurrentTool(null);
      setLastQueryTokens(null);

      // Micro-compact before sending
      const state = getState();
      const compacted = microCompact(state.messages);
      replaceMessages(compacted);
      const pct = getUsagePercent(compacted);
      setUsagePercent(pct);

      try {
        const pool = toolPoolRef.current;
        const toolDefs = getToolDefinitions(pool);
        const state2 = getState();
        const messagesForApi = state2.messages;

        const generator = runQueryLoop(
          client,
          model,
          systemPromptRef.current,
          messagesForApi,
          toolDefs,
          pool,
          {
            maxTurns: 30,
            onChunk: (chunk) => {
              streamBufferRef.current += chunk;
            },
            onToolStart: (name) => {
              setCurrentTool(name);
              setStreamContent("");
            },
            onToolEnd: (name, result) => {
              setToolResults((prev) => [...prev, { name, result }]);
              setCurrentTool(null);
            },
          },
        );

        let finalResult: QueryResult | undefined;
        while (true) {
          const { value, done } = await generator.next();
          if (done) {
            finalResult = value as QueryResult;
            break;
          }

          // Handle yielded events
          if (value.type === "compact") {
            // Reload messages from state after compact
            setMessages([...getState().messages]);
            const newPct = getUsagePercent(getState().messages);
            setUsagePercent(newPct);
          }
          if (value.type === "usage") {
            const cost = estimateCost(value.input, value.output);
            setTotalCost((prev) => prev + cost);
            setTotalInputTokens((prev) => prev + value.input);
            setTotalOutputTokens((prev) => prev + value.output);
            setLastQueryTokens((prev) => ({
              input: (prev?.input ?? 0) + value.input,
              output: (prev?.output ?? 0) + value.output,
            }));
          }
          if (value.type === "error") {
            setMessages((prev) => [
              ...prev,
              {
                id: generateId(),
                role: "assistant",
                content: [{ type: "text", text: `Error: ${value.error}` }],
                timestamp: Date.now(),
              },
            ]);
          }
        }

        // Persist all new messages
        const stateAfter = getState();
        for (const msg of stateAfter.messages) {
          await storageRef.current?.record(msg);
        }
        setMessages([...stateAfter.messages]);
        setUsagePercent(getUsagePercent(stateAfter.messages));
      } catch (err: any) {
        const errorMsg: ConversationMessage = {
          id: generateId(),
          role: "assistant",
          content: [{ type: "text", text: `Fatal error: ${err.message}` }],
          timestamp: Date.now(),
        };
        addMessage(errorMsg);
        setMessages((prev) => [...prev, errorMsg]);
      } finally {
        // Final flush of any remaining buffered stream content
        flushStream();
        setLoading(false);
        setCurrentTool(null);
        setStreamContent("");
      }
    },
    [client, model, flushStream],
  );

  const handleSubmit = useCallback(
    (value: string) => {
      const trimmed = value.trim();
      if (!trimmed || loading) return;

      // Handle special commands
      if (trimmed === "/exit" || trimmed === "/quit") {
        exit();
        return;
      }
      if (trimmed === "/clear") {
        replaceMessages([]);
        setMessages([]);
        setStreamContent("");
        return;
      }
      if (trimmed === "/compact") {
        // Manual compact trigger
        setStatusText("Compacting...");
        return;
      }
      if (trimmed.startsWith("/")) {
        // Slash command - treat as skill invocation
        const parts = trimmed.slice(1).split(/\s+/);
        const skillName = parts[0];
        const args = parts.slice(1).join(" ");

        // Check if it's a known skill
        const pool = toolPoolRef.current;
        if (pool[skillName]) {
          // Execute skill as a tool call through the query engine
          processQuery(
            `Use the ${skillName} skill${args ? ` with args: ${args}` : ""}.`,
          );
          setInput("");
          return;
        }

        // Otherwise just pass to the model
        processQuery(trimmed);
        setInput("");
        return;
      }

      setInput("");
      processQuery(trimmed);
    },
    [loading, processQuery, exit],
  );

  // Count displayed messages (limit rendering for performance)
  const displayMessages = messages.slice(-50);

  // Show welcome banner during initialization
  if (!ready) {
    return (
      <WelcomeBanner model={model} ready={false} statusText={statusText} />
    );
  }

  return (
    <Box flexDirection="column" paddingX={1}>
      <StaticHeader model={model} taglineIdx={taglineIdx} />

      <Box flexDirection="column" marginTop={1}>
        {displayMessages.map((msg) => {
          if (msg.isCompactBoundary) {
            return (
              <Box key={msg.id} marginBottom={0}>
                <Text dimColor italic>
                  --- Context compacted ---
                </Text>
              </Box>
            );
          }
          if (msg.isCompactSummary) {
            const text = msg.content
              .filter((b) => b.type === "text")
              .map((b) => b.text)
              .join("\n");
            return (
              <Box key={msg.id} marginBottom={1}>
                <Text color="yellow" italic>
                  {text.slice(0, 200)}
                  {text.length > 200 ? "..." : ""}
                </Text>
              </Box>
            );
          }
          const text = msg.content
            .filter((b) => b.type === "text")
            .map((b) => b.text)
            .join("\n");
          const toolBlocks = msg.content.filter((b) => b.type === "tool_call");
          const toolResultBlocks = msg.content.filter(
            (b) => b.type === "tool_result",
          );

          return (
            <Box key={msg.id} flexDirection="column" marginBottom={1}>
              {msg.role === "user" ? (
                <>
                  <Text bold color="green">
                    {">"} You
                  </Text>
                  <Text>{text}</Text>
                </>
              ) : msg.role === "assistant" ? (
                <>
                  {text && (
                    <>
                      <Text bold color="cyan">
                        GLM
                      </Text>
                      <Text>{text}</Text>
                    </>
                  )}
                  {toolBlocks.map((tb, i) => (
                    <Text key={i} color="yellow" dimColor>
                      {"  "}Tool: {(tb as any).name}
                    </Text>
                  ))}
                </>
              ) : (
                toolResultBlocks.map((tr, i) => (
                  <Text key={i} dimColor>
                    {"  "}
                    {(tr as any).content.slice(0, 200)}
                    {(tr as any).content.length > 200 ? "..." : ""}
                  </Text>
                ))
              )}
            </Box>
          );
        })}
      </Box>

      {loading && streamContent && (
        <Box flexDirection="column" marginBottom={1}>
          <Text bold color="cyan">
            GLM
          </Text>
          <Text>{streamContent}</Text>
          <Text color="gray">▌</Text>
        </Box>
      )}

      {loading && !streamContent && !currentTool && (
        <Box marginBottom={1}>
          <ThinkingIndicator />
        </Box>
      )}

      {currentTool && <ToolStatus name={currentTool} running={true} />}

      {!loading && (
        <Box marginTop={1}>
          <Text color="green">{" > "}</Text>
          <TextInput
            value={input}
            onChange={setInput}
            onSubmit={handleSubmit}
            placeholder="Type a message or /command..."
          />
        </Box>
      )}

      {totalInputTokens + totalOutputTokens > 0 && (
        <Box marginTop={1} borderStyle="single" borderColor="gray" paddingX={1}>
          {lastQueryTokens && (
            <>
              <Text dimColor>Last: </Text>
              <Text color="cyan">
                +{lastQueryTokens.input + lastQueryTokens.output}
              </Text>
              <Text dimColor>
                {" "}
                (in:{lastQueryTokens.input} out:{lastQueryTokens.output})
              </Text>
              <Text dimColor>{" | "}</Text>
            </>
          )}
          <Text dimColor>Total: </Text>
          <Text color="yellow">{totalInputTokens + totalOutputTokens}</Text>
          <Text dimColor>
            {" "}
            (in:{totalInputTokens} out:{totalOutputTokens})
          </Text>
          <Text dimColor>{" | Cost: "}</Text>
          <Text color="magenta">¥{totalCost.toFixed(4)}</Text>
        </Box>
      )}
    </Box>
  );
}

function estimateCost(inputTokens: number, outputTokens: number): number {
  // GLM-4 pricing (approximate, CNY per 1M tokens)
  return (inputTokens * 0.1 + outputTokens * 0.1) / 1000000;
}

const StaticHeader = React.memo(
  ({ model, taglineIdx }: { model: string; taglineIdx: number }) => (
    <Box
      marginBottom={1}
      borderStyle="round"
      flexDirection="column"
      alignItems="center"
      paddingY={1}
      width={80}
    >
      <Box flexDirection="row">
        <Box flexDirection="column" justifyContent="center">
          {GLM_TEXT.map((line, i) => (
            <Text key={i} bold color="cyan">
              {line}
            </Text>
          ))}
        </Box>
      </Box>

      <Box marginTop={1}>
        <Text bold color="cyan">
          GLM Code
        </Text>
        <Text dimColor> v1.0.0</Text>
      </Box>

      <Text italic color="gray">
        {TAGLINES[taglineIdx]}
      </Text>

      <Box marginTop={1}>
        <Text color="green">{model}</Text>
      </Box>
    </Box>
  ),
);
