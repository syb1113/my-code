import React from "react";
import { Box, Text } from "ink";
import Spinner from "ink-spinner";

interface ToolStatusProps {
  name: string;
  running: boolean;
}

export function ToolStatus({ name, running }: ToolStatusProps) {
  if (running) {
    return (
      <Box marginBottom={0}>
        <Text color="yellow">
          <Spinner type="dots" />
        </Text>
        <Text>
          {" "}
          Running <Text bold>{name}</Text>...
        </Text>
      </Box>
    );
  }
  return null;
}
