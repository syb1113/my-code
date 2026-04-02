import { readFile, readdir } from "fs/promises";
import { existsSync } from "fs";
import { join, resolve } from "path";
import type { SkillDefinition } from "../types.js";
import { SKILL_FRONTMATTER_REGEX } from "../constants.js";

/**
 * Discover and load skills from .claude/skills/ directories
 * Walks from cwd upward to find skill directories
 */
export async function loadSkills(cwd: string): Promise<SkillDefinition[]> {
  const skills: SkillDefinition[] = [];
  const seenDirs = new Set<string>();

  // Walk up from cwd looking for .claude/skills/
  let dir = resolve(cwd);
  for (let i = 0; i < 20; i++) {
    const skillsDir = join(dir, ".claude", "skills");
    if (existsSync(skillsDir) && !seenDirs.has(skillsDir)) {
      seenDirs.add(skillsDir);
      const loaded = await loadSkillsFromDir(skillsDir);
      skills.push(...loaded);
    }
    const parent = resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }

  // Also check user-level skills
  const homeDir = process.env.HOME || process.env.USERPROFILE || "";
  if (homeDir) {
    const userSkillsDir = join(homeDir, ".claude", "skills");
    if (existsSync(userSkillsDir) && !seenDirs.has(userSkillsDir)) {
      seenDirs.add(userSkillsDir);
      const loaded = await loadSkillsFromDir(userSkillsDir);
      skills.push(...loaded);
    }
  }

  return skills;
}

async function loadSkillsFromDir(
  skillsDir: string,
): Promise<SkillDefinition[]> {
  const skills: SkillDefinition[] = [];
  let entries: string[];

  try {
    entries = await readdir(skillsDir);
  } catch {
    return [];
  }

  for (const entry of entries) {
    const skillPath = join(skillsDir, entry);
    const skillFile = join(skillPath, "SKILL.md");

    // Directory-based skill: skill-name/SKILL.md
    if (existsSync(skillFile)) {
      try {
        const content = await readFile(skillFile, "utf-8");
        const skill = parseSkillContent(content, entry, skillPath);
        if (skill) skills.push(skill);
      } catch {}
    }

    // File-based skill: skill-name.md (legacy)
    if (entry.endsWith(".md") && !entry.startsWith("_")) {
      const filePath = join(skillsDir, entry);
      try {
        const content = await readFile(filePath, "utf-8");
        const name = entry.replace(/\.md$/, "");
        const skill = parseSkillContent(content, name, skillsDir);
        if (skill) skills.push(skill);
      } catch {}
    }
  }

  return skills;
}

/**
 * Parse a skill file with optional YAML frontmatter
 */
function parseSkillContent(
  content: string,
  defaultName: string,
  skillDir: string,
): SkillDefinition | null {
  const frontmatter = parseFrontmatter(content);
  const promptContent = content.replace(SKILL_FRONTMATTER_REGEX, "").trim();

  if (!promptContent) return null;

  return {
    name: frontmatter.name || defaultName,
    description: frontmatter.description || "",
    whenToUse: frontmatter.when_to_use,
    allowedTools: frontmatter.allowed_tools,
    argumentHint: frontmatter.argument_hint,
    promptContent,
    skillDir,
    userInvocable: frontmatter.user_invocable !== false,
  };
}

interface FrontmatterFields {
  name?: string;
  description?: string;
  when_to_use?: string;
  allowed_tools?: string[];
  argument_hint?: string;
  user_invocable?: boolean;
  model?: string;
  context?: "inline" | "fork";
}

function parseFrontmatter(content: string): FrontmatterFields {
  const match = content.match(SKILL_FRONTMATTER_REGEX);
  if (!match) return {};

  const yaml = match[1];
  const fields: FrontmatterFields = {};

  for (const line of yaml.split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();

    switch (key) {
      case "name":
        fields.name = value;
        break;
      case "description":
        fields.description = value;
        break;
      case "when_to_use":
        fields.when_to_use = value;
        break;
      case "allowed_tools":
        fields.allowed_tools = value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      case "argument_hint":
        fields.argument_hint = value;
        break;
      case "user_invocable":
        fields.user_invocable = value !== "false";
        break;
      case "model":
        fields.model = value;
        break;
      case "context":
        fields.context = value as "inline" | "fork";
        break;
    }
  }

  return fields;
}
