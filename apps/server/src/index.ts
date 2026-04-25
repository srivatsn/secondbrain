import cors from "@fastify/cors";
import Fastify from "fastify";
import { z } from "zod";
import type { CaptureRequest, CaptureResponse, MemoryItem, VaultKind } from "@secondbrain/shared";
import { createMemoryRepository } from "./memoryRepository.js";

const server = Fastify({ logger: true });
const repository = createMemoryRepository();

const captureSchema = z.object({
  vault: z.enum(["work", "personal"]).optional(),
  rawText: z.string().min(1),
  preferredType: z
    .enum(["task", "reminder", "commitment", "note", "waiting_on", "someday"])
    .optional(),
  source: z
    .object({
      app: z.string(),
      title: z.string().optional(),
      url: z.string().url().optional(),
      excerpt: z.string().optional(),
      capturedAt: z.string(),
      deviceId: z.string().optional()
    })
    .optional()
});

await server.register(cors, {
  origin: true
});

server.get("/health", async () => ({ ok: true, service: "secondbrain-server" }));

server.get("/memory", async (request) => {
  const query = request.query as { vault?: VaultKind; status?: MemoryItem["status"] };
  return repository.list(query);
});

server.post("/capture", async (request, reply): Promise<CaptureResponse> => {
  const capture = captureSchema.parse(request.body) satisfies CaptureRequest;
  const item = repository.create(inferMemoryItem(capture));
  reply.code(201);

  return {
    item,
    inferred: {
      vault: !capture.vault,
      title: true,
      triggers: item.contextTriggers.length > 0
    }
  };
});

function inferMemoryItem(capture: CaptureRequest): Omit<MemoryItem, "id" | "createdAt" | "updatedAt"> {
  const rawText = capture.rawText.trim();
  const title = rawText.split("\n")[0].slice(0, 120);

  return {
    vault: capture.vault ?? inferVault(rawText),
    type: capture.preferredType ?? "task",
    status: "inbox",
    title,
    notes: rawText.length > title.length ? rawText : undefined,
    source: capture.source,
    people: inferPeople(rawText),
    tags: [],
    contextTriggers: capture.source?.url ? [{ kind: "url", urlPattern: capture.source.url }] : []
  };
}

function inferVault(rawText: string): VaultKind {
  const workHints = ["client", "meeting", "pr", "ticket", "outlook", "teams", "deadline"];
  const normalized = rawText.toLowerCase();
  return workHints.some((hint) => normalized.includes(hint)) ? "work" : "personal";
}

function inferPeople(rawText: string): string[] {
  const matches = rawText.matchAll(/@([a-zA-Z0-9_.-]+)/g);
  return Array.from(matches, (match) => match[1]);
}

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";

await server.listen({ port, host });

