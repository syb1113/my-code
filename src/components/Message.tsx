import React from "react";
import { Box, Text } from "ink";

interface MessageProps {
  role: "user" | "assistant" | "tool";
  content: string;
  toolName?: string;
}

export function Message({ role, content, toolName }: MessageProps) {
  if (role === "user") {
    return (
      <Box flexDirection="column" marginBottom={1}>
        <Text bold color="green">
          {">"} You
        </Text>
        <Text>{content}</Text>
      </Box>
    );
  }

  if (role === "tool") {
    const lines = content.split("\n");
    const preview = lines.slice(0, 5).join("\n");
    return (
      <Box flexDirection="column" marginBottom={0}>
        <Text dimColor>[{toolName || "tool"}]</Text>
        <Text dimColor>{preview}</Text>
        {lines.length > 5 && (
          <Text dimColor>... ({lines.length - 5} more lines)</Text>
        )}
      </Box>
    );
  }

  // assistant
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text bold color="cyan">
        GLM
      </Text>
      <Text>{content}</Text>
    </Box>
  );
}
