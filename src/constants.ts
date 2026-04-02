export const VERSION = "1.0.0";

export const MAX_TOOL_ROUNDS = 30;
export const MAX_BUDGET_USD = 5.0;
export const CONTEXT_WINDOW_TOKENS = 128000;
export const AUTOCOMPACT_THRESHOLD = CONTEXT_WINDOW_TOKENS - 16000;
export const AUTOCOMPACT_BUFFER = 13000;
export const MIN_MESSAGES_TO_KEEP = 6;
export const MAX_COMPACT_FAILURES = 3;

export const SYSTEM_PROMPT_BASE = `You are GLM Code, an AI coding assistant powered by GLM (Zhipu AI). You help users with software engineering tasks.

## Core Capabilities
- Execute shell commands via the bash tool
- Read, write, and edit files
- Search files by name patterns (glob) and content (grep)
- Invoke skills for specialized tasks
- Connect to external MCP servers for extended capabilities

## Guidelines
- Be concise and direct in your responses
- Use tools when needed to accomplish tasks
- Always read files before modifying them
- Provide clear explanations of your changes
- Follow best practices for the language/framework being used
- When faced with complex tasks, break them down into steps
- Prefer editing existing files over creating new ones
- Never hardcode secrets or sensitive data`;

export const COMPACT_SUMMARY_PROMPT = `Analyze the conversation below and create a structured summary with these sections:

## Primary Request
What the user originally asked for

## Key Technical Decisions
Important decisions made during the conversation

## Files Modified
List of files that were created, modified, or read

## Current State
Where things stand now, what's been completed and what's pending

## Important Context
Any critical information needed to continue (variable values, error states, etc.)

Keep the summary concise but comprehensive. Focus on information needed to continue the task.`;

export const SKILL_FRONTMATTER_REGEX = /^---\s*\n([\s\S]*?)\n---\s*\n/;
