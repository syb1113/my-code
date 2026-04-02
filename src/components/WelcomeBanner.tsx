import React, { useState, useEffect } from "react";
import { Box, Text } from "ink";
import Spinner from "ink-spinner";

// GLM icon - small pixel-art version of the GLM/Zhipu AI logo

// GLM text logo
export const GLM_TEXT = [
  "  ██████╗ ██╗     ███╗   ███╗",
  " ██╔════╝ ██║     ████╗ ████║",
  " ██║  ███╗██║     ██╔████╔██║",
  " ██║   ██║██║     ██║╚██╔╝██║",
  " ╚██████╔╝███████╗██║ ╚═╝ ██║",
  "  ╚═════╝ ╚══════╝╚═╝     ╚═╝",
];

export const TAGLINES = [
  " Welcome back! ",
  "Think Deeper, Code Smarter",
  "Intelligent Code, Delivered by GLM",
];

interface WelcomeBannerProps {
  model: string;
  ready: boolean;
  statusText: string;
}

export function WelcomeBanner({
  model,
  ready,
  statusText,
}: WelcomeBannerProps) {
  const [taglineIdx] = useState(() =>
    Math.floor(Math.random() * TAGLINES.length),
  );
  const [dots, setDots] = useState(0);

  useEffect(() => {
    if (ready) return;
    const timer = setInterval(() => setDots((d) => (d + 1) % 4), 400);
    return () => clearInterval(timer);
  }, [ready]);

  return (
    <Box flexDirection="column" alignItems="center" paddingY={1}>
      {/* Icon + Text side by side */}
      <Box flexDirection="row">
        {/* GLM Text */}
        <Box flexDirection="column" justifyContent="center">
          {GLM_TEXT.map((line, i) => (
            <Text key={i} bold color="cyan">
              {line}
            </Text>
          ))}
        </Box>
      </Box>

      {/* Brand line */}
      <Box marginTop={1}>
        <Text bold color="cyan">
          GLM Code
        </Text>
        <Text dimColor> v1.0.0</Text>
      </Box>

      {/* Tagline */}
      <Text italic color="gray">
        {TAGLINES[taglineIdx]}
      </Text>

      {/* Model info */}
      <Box marginTop={1}>
        <Text color="green">{model}</Text>
      </Box>

      {/* Status / Loading */}
      <Box marginTop={1}>
        {!ready ? (
          <>
            <Text color="yellow">
              <Spinner type="dots" />
            </Text>
            <Text dimColor>
              {" "}
              {statusText}
              {".".repeat(dots)}
            </Text>
          </>
        ) : (
          <Text color="green">Ready</Text>
        )}
      </Box>
    </Box>
  );
}

/**
 * Compact thinking animation used while the model is processing.
 */
export function ThinkingIndicator() {
  const [frame, setFrame] = useState(0);
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

  useEffect(() => {
    const timer = setInterval(
      () => setFrame((f) => (f + 1) % frames.length),
      80,
    );
    return () => clearInterval(timer);
  }, []);

  return (
    <Box>
      <Text color="cyan">{frames[frame]}</Text>
      <Text dimColor> Thinking...</Text>
    </Box>
  );
}
