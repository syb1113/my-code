import { appendFile, readFile, mkdir } from "fs/promises";
import { existsSync } from "fs";
import { join, resolve } from "path";
import type { ConversationMessage } from "../types.js";

/**
 * Simple JSONL-based session storage.
 * Each line is a JSON object representing a conversation message.
 */
export class SessionStorage {
  private filePath: string;
  private writeQueue: Promise<void> = Promise.resolve();
  private writtenIds = new Set<string>();

  constructor(projectDir: string, sessionId: string) {
    const dir = join(
      resolve(projectDir),
      ".claude",
      "sessions",
    );
    this.filePath = join(dir, `${sessionId}.jsonl`);
  }

  async init(): Promise<void> {
    const dir = join(this.filePath, "..");
    if (!existsSync(dir)) {
      await mkdir(dir, { recursive: true });
    }
    // If file exists, load existing IDs to avoid duplicates
    if (existsSync(this.filePath)) {
      const content = await readFile(this.filePath, "utf-8").catch(() => "");
      for (const line of content.split("\n")) {
        if (!line.trim()) continue;
        try {
          const entry = JSON.parse(line);
          if (entry.id) this.writtenIds.add(entry.id);
        } catch {}
      }
    }
  }

  async record(msg: ConversationMessage): Promise<void> {
    if (this.writtenIds.has(msg.id)) return;
    this.writtenIds.add(msg.id);
    // Serialize writes to avoid corruption
    this.writeQueue = this.writeQueue.then(async () => {
      const line = JSON.stringify(msg) + "\n";
      await appendFile(this.filePath, line, "utf-8");
    });
  }

  async recordBatch(messages: ConversationMessage[]): Promise<void> {
    for (const msg of messages) {
      await this.record(msg);
    }
  }

  async loadAll(): Promise<ConversationMessage[]> {
    if (!existsSync(this.filePath)) return [];
    const content = await readFile(this.filePath, "utf-8").catch(() => "");
    const messages: ConversationMessage[] = [];
    for (const line of content.split("\n")) {
      if (!line.trim()) continue;
      try {
        messages.push(JSON.parse(line));
      } catch {}
    }
    return messages;
  }

  getFilePath(): string {
    return this.filePath;
  }
}
