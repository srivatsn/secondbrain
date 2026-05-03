import { nanoid } from "nanoid";
import { dirname, resolve } from "node:path";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { MemoryItem, VaultKind } from "@secondbrain/shared";

interface MemoryListFilter {
  vault?: VaultKind;
  status?: MemoryItem["status"];
}

export function createMemoryRepository() {
  const storePath = resolve(process.env.MEMORY_STORE_PATH ?? ".data/memory.json");
  const items = new Map<string, MemoryItem>(loadItems(storePath).map((item) => [item.id, item]));

  function persist() {
    mkdirSync(dirname(storePath), { recursive: true });
    writeFileSync(storePath, JSON.stringify(Array.from(items.values()), null, 2));
  }

  return {
    create(input: Omit<MemoryItem, "id" | "createdAt" | "updatedAt">): MemoryItem {
      const now = new Date().toISOString();
      const item: MemoryItem = {
        ...input,
        id: nanoid(),
        createdAt: now,
        updatedAt: now
      };

      items.set(item.id, item);
      persist();
      return item;
    },

    list(filter: MemoryListFilter = {}): MemoryItem[] {
      return Array.from(items.values())
        .filter((item) => {
          if (filter.vault && item.vault !== filter.vault) return false;
          if (filter.status && item.status !== filter.status) return false;
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    update(
      id: string,
      changes: Partial<
        Pick<MemoryItem, "status" | "vault" | "title" | "notes" | "nextAction" | "remindAt" | "locationHint" | "links" | "confidence">
      >
    ): MemoryItem | undefined {
      const item = items.get(id);
      if (!item) return undefined;

      const updated: MemoryItem = {
        ...item,
        ...changes,
        updatedAt: new Date().toISOString()
      };

      items.set(id, updated);
      persist();
      return updated;
    }
  };
}

function loadItems(storePath: string): MemoryItem[] {
  if (!existsSync(storePath)) return [];

  try {
    const parsed = JSON.parse(readFileSync(storePath, "utf8")) as MemoryItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
