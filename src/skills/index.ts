import type { SkillDefinition, ToolDefinition } from "../types.js";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { loadSkills } from "./loader.js";

let skillRegistry: SkillDefinition[] = [];

/**
 * Initialize the skill system - discover and load all skills
 */
export async function initSkills(cwd: string): Promise<SkillDefinition[]> {
  skillRegistry = await loadSkills(cwd);
  return skillRegistry;
}

/**
 * Get all loaded skills
 */
export function getSkills(): SkillDefinition[] {
  return skillRegistry;
}

/**
 * Find a skill by name
 */
export function getSkill(name: string): SkillDefinition | undefined {
  return skillRegistry.find(
    (s) => s.name === name || s.name === name.replace(/^\//, ""),
  );
}

/**
 * Execute a skill and return its prompt content
 */
export function executeSkill(
  name: string,
  args?: string,
): string | null {
  const skill = getSkill(name);
  if (!skill) return null;

  let content = skill.promptContent;

  // Replace argument placeholders
  if (args && skill.argumentHint) {
    const argNames = skill.argumentHint.split(",").map((a) => a.trim());
    const argValues = args.split(/\s+/);

    for (let i = 0; i < argNames.length; i++) {
      const placeholder = `$${argNames[i]}`;
      const value = argValues[i] || "";
      content = content.replace(new RegExp(`\\$${argNames[i]}`, "g"), value);
    }
  } else if (args) {
    // Single $ARG replacement
    content = content.replace(/\$ARG/g, args);
    content = content.replace(/\$arg/g, args);
  }

  // Replace session variables
  content = content.replace(
    /\$\{CLAUDE_SESSION_ID\}/g,
    process.env.GLM_SESSION_ID || "unknown",
  );
  content = content.replace(
    /\$\{CLAUDE_SKILL_DIR\}/g,
    skill.skillDir,
  );

  return content;
}

/**
 * Convert a skill to a ToolDefinition for the LLM to invoke
 */
export function skillToToolDefinition(
  skill: SkillDefinition,
): ToolDefinition {
  const definition: ChatCompletionTool = {
    type: "function",
    function: {
      name: skill.name,
      description:
        skill.description || skill.whenToUse || `Invoke the ${skill.name} skill`,
      parameters: {
        type: "object",
        properties: {
          args: {
            type: "string",
            description: skill.argumentHint || "Arguments for the skill",
          },
        },
      },
    },
  };

  return {
    definition,
    source: "skill",
    execute: async (callArgs) => {
      const result = executeSkill(skill.name, callArgs.args);
      return result || `Skill "${skill.name}" returned no content`;
    },
  };
}

/**
 * Get skill tool definitions for all user-invocable skills
 */
export function getSkillToolDefinitions(): ToolDefinition[] {
  return skillRegistry
    .filter((s) => s.userInvocable)
    .map(skillToToolDefinition);
}
