import { nanoid } from "nanoid";
import type { MemoryItem, VaultKind } from "@secondbrain/shared";

interface MemoryListFilter {
  vault?: VaultKind;
  status?: MemoryItem["status"];
}

export function createMemoryRepository() {
  const items = new Map<string, MemoryItem>();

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
      return item;
    },

    list(filter: MemoryListFilter = {}): MemoryItem[] {
      return Array.from(items.values()).filter((item) => {
        if (filter.vault && item.vault !== filter.vault) return false;
        if (filter.status && item.status !== filter.status) return false;
        return true;
      });
    }
  };
}

