export type VaultKind = "work" | "personal";

export type MemoryItemType =
  | "task"
  | "reminder"
  | "commitment"
  | "note"
  | "waiting_on"
  | "someday";

export type MemoryItemStatus =
  | "inbox"
  | "active"
  | "waiting"
  | "snoozed"
  | "done"
  | "archived";

export type ContextTrigger =
  | {
      kind: "time";
      at: string;
    }
  | {
      kind: "app";
      appId: string;
      windowTitleHint?: string;
    }
  | {
      kind: "url";
      urlPattern: string;
    }
  | {
      kind: "person";
      personId: string;
      channel?: string;
    }
  | {
      kind: "location";
      label: string;
      latitude: number;
      longitude: number;
      radiusMeters: number;
    };

export interface SourceRef {
  app: string;
  title?: string;
  url?: string;
  excerpt?: string;
  capturedAt: string;
  deviceId?: string;
}

export interface MemoryLink {
  title: string;
  url: string;
}

export interface MemoryItem {
  id: string;
  vault: VaultKind;
  type: MemoryItemType;
  status: MemoryItemStatus;
  title: string;
  notes?: string;
  nextAction?: string;
  source?: SourceRef;
  people: string[];
  project?: string;
  tags: string[];
  dueAt?: string;
  remindAt?: string;
  locationHint?: string;
  links?: MemoryLink[];
  confidence?: number;
  snoozedUntil?: string;
  contextTriggers: ContextTrigger[];
  createdAt: string;
  updatedAt: string;
}

export interface CaptureRequest {
  vault?: VaultKind;
  rawText: string;
  source?: SourceRef;
  preferredType?: MemoryItemType;
}

export interface CaptureResponse {
  item: MemoryItem;
  inferred: {
    vault: boolean;
    title: boolean;
    triggers: boolean;
  };
}
