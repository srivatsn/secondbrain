import cors from "@fastify/cors";
import { config } from "dotenv";
import Fastify from "fastify";
import { z } from "zod";
import type { CaptureRequest, CaptureResponse, MemoryItem, VaultKind } from "@secondbrain/shared";
import { createMemoryRepository } from "./memoryRepository.js";

config();
config({ path: new URL("../.env", import.meta.url), override: true });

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

const memoryUpdateSchema = z.object({
  status: z.enum(["inbox", "active", "waiting", "snoozed", "done", "archived"]).optional(),
  vault: z.enum(["work", "personal"]).optional(),
  title: z.string().min(1).optional(),
  notes: z.string().optional()
});

const assistantChatSchema = z.object({
  question: z.string().min(1),
  itemId: z.string().optional()
});

const assistantUpdateMemorySchema = z.object({
  instruction: z.string().min(1),
  itemId: z.string().min(1),
  messages: z
    .array(
      z.object({
        role: z.enum(["assistant", "user"]),
        text: z.string()
      })
    )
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

server.get("/briefing", async () => createBriefing(repository.list({ status: "inbox" })));

server.patch("/memory/:id", async (request, reply) => {
  const { id } = request.params as { id: string };
  const changes = memoryUpdateSchema.parse(request.body);
  const item = repository.update(id, changes);

  if (!item) {
    reply.code(404);
    return { error: "Memory item not found" };
  }

  return item;
});

server.post("/assistant/chat", async (request) => {
  const { question, itemId } = assistantChatSchema.parse(request.body);
  const items = repository.list({ status: "inbox" });
  const selectedItem = itemId ? items.find((item) => item.id === itemId) : undefined;

  return answerInboxQuestion({
    question,
    items,
    selectedItem,
    briefing: await createBriefing(items)
  });
});

server.post("/assistant/update-memory", async (request, reply) => {
  const { instruction, itemId, messages } = assistantUpdateMemorySchema.parse(request.body);
  const items = repository.list({ status: "inbox" });
  const selectedItem = items.find((item) => item.id === itemId);

  if (!selectedItem) {
    reply.code(404);
    return { error: "Memory item not found" };
  }

  const note = await summarizeMemoryUpdate({
    instruction,
    selectedItem,
    messages: messages ?? []
  });
  const nextNotes = [selectedItem.notes, note].filter(Boolean).join("\n\n");
  const item = repository.update(selectedItem.id, { notes: nextNotes });

  return {
    item,
    note
  };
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

type BriefingPriority = "now" | "soon" | "important" | "later";

interface BriefingItem {
  id: string;
  title: string;
  notes?: string;
  vault: VaultKind;
  priority: BriefingPriority;
  reason: string;
  suggestedAction: string;
  score: number;
  createdAt: string;
}

interface Briefing {
  summary: string;
  generatedAt: string;
  mode: "llm" | "local";
  items: BriefingItem[];
}

async function createBriefing(items: MemoryItem[]): Promise<Briefing> {
  const briefingItems = items.map(scoreBriefingItem).sort((a, b) => b.score - a.score);
  const fallback = {
    generatedAt: new Date().toISOString(),
    mode: "local" as const,
    summary: summarizeBriefing(briefingItems),
    items: briefingItems
  };

  if (!process.env.OPENAI_API_KEY || items.length === 0) return fallback;

  const llmBriefing = await createLlmBriefing(items, briefingItems);
  if (!llmBriefing) return fallback;

  return {
    generatedAt: new Date().toISOString(),
    mode: "llm",
    summary: llmBriefing.summary || fallback.summary,
    items: mergeBriefingItems(briefingItems, llmBriefing.items)
  };
}

function scoreBriefingItem(item: MemoryItem): BriefingItem {
  const text = `${item.title}\n${item.notes ?? ""}`.toLowerCase();
  let score = 10;
  const reasons: string[] = [];

  if (/\b(tonight|tonigh|tonite|today|now|asap|urgent|before|by \d{1,2})\b/.test(text)) {
    score += 50;
    reasons.push("time-sensitive");
  }

  if (/\b(tomorrow|morning|afternoon|evening|soon|deadline|due)\b/.test(text)) {
    score += 34;
    reasons.push("coming up soon");
  }

  if (/\b(client|meeting|call|email|reply|waiting|pickup|pick up|food|dinner|appointment)\b/.test(text)) {
    score += 22;
    reasons.push("likely needs coordination");
  }

  if (item.people.length > 0 || item.vault === "work") {
    score += 12;
    reasons.push(item.vault === "work" ? "work context" : "mentions a person");
  }

  const ageHours = Math.max(0, (Date.now() - Date.parse(item.createdAt)) / 36e5);
  score += Math.max(0, 10 - ageHours);

  const priority: BriefingPriority = score >= 65 ? "now" : score >= 50 ? "soon" : score >= 34 ? "important" : "later";

  return {
    id: item.id,
    title: item.title,
    notes: item.notes,
    vault: item.vault,
    priority,
    reason: reasons.length > 0 ? reasons.join(", ") : "captured for later review",
    suggestedAction: suggestAction(item, text),
    score,
    createdAt: item.createdAt
  };
}

function suggestAction(item: MemoryItem, text: string): string {
  if (/\b(pickup|pick up|food|dinner)\b/.test(text)) return "Check timing and route before you leave.";
  if (/\b(call|appointment)\b/.test(text)) return "Decide the time window and make the call.";
  if (/\b(reply|email)\b/.test(text)) return "Draft or send the response.";
  if (/\b(meeting|client)\b/.test(text)) return "Review context before the next work block.";
  if (item.vault === "work") return "Clarify the next concrete work step.";
  return "Turn this into a next action or dismiss it.";
}

function summarizeBriefing(items: BriefingItem[]): string {
  const nowCount = items.filter((item) => item.priority === "now").length;
  const soonCount = items.filter((item) => item.priority === "soon").length;

  if (items.length === 0) return "Your inbox is clear.";
  if (nowCount > 0) return `${nowCount} item${nowCount === 1 ? "" : "s"} look time-sensitive. Start there.`;
  if (soonCount > 0) return `${soonCount} item${soonCount === 1 ? "" : "s"} may matter soon.`;
  return "Nothing looks urgent, but these are still waiting for review.";
}

async function answerInboxQuestion(input: {
  question: string;
  items: MemoryItem[];
  selectedItem?: MemoryItem;
  briefing: Briefing;
}) {
  if (!process.env.OPENAI_API_KEY) {
    return {
      mode: "local",
      answer: answerLocally(input),
      citations: []
    };
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL ?? "gpt-5",
      instructions:
        "You are a sharp personal secretary inside SecondBrain. Answer from the user's inbox context. Use web search for live facts like routes, travel time, weather, store hours, or current local information. Be concise, practical, and cite web sources when used.",
      tools: [{ type: "web_search" }],
      tool_choice: "auto",
      include: ["web_search_call.action.sources"],
      input: JSON.stringify({
        question: input.question,
        selectedItem: input.selectedItem,
        inbox: input.items,
        briefing: input.briefing,
        currentTime: new Date().toISOString()
      })
    })
  });

  if (!response.ok) {
    return {
      mode: "local",
      answer: `${answerLocally(input)}\n\nOpenAI request failed with ${response.status}. Check OPENAI_API_KEY, OPENAI_MODEL, and server logs.`,
      citations: []
    };
  }

  const data = (await response.json()) as OpenAIResponse;
  return {
    mode: "llm",
    answer: extractOutputText(data) || answerLocally(input),
    citations: extractCitations(data)
  };
}

function answerLocally(input: { question: string; items: MemoryItem[]; selectedItem?: MemoryItem; briefing: Briefing }) {
  const question = input.question.toLowerCase();
  const focus =
    input.selectedItem ??
    input.items.find((item) => question.split(/\W+/).some((word) => word.length > 3 && item.title.toLowerCase().includes(word))) ??
    input.items[0];

  if (!focus) return "Your inbox is clear, so I do not have anything to reason over yet.";

  const top = input.briefing.items[0];
  const liveLookupHint =
    /\b(time|traffic|route|weather|open|hours|get there|how long|internet|lookup|look up)\b/.test(question)
      ? " I need OPENAI_API_KEY on the server to do live web lookup from here."
      : "";

  return `I would start with "${top?.title ?? focus.title}" because ${top?.reason ?? "it is the clearest next item"}. For "${focus.title}", ${scoreBriefingItem(focus).suggestedAction}${liveLookupHint}`;
}

async function createLlmBriefing(items: MemoryItem[], heuristicItems: BriefingItem[]) {
  try {
    const response = await callOpenAI({
      instructions:
        "You are SecondBrain's personal secretary. Convert the raw inbox into a short ranked briefing. Think about urgency, hidden prep work, dependencies, ambiguity, errands, deadlines, and what the user is likely to care about soon. Return only JSON: {\"summary\":\"...\",\"items\":[{\"id\":\"...\",\"priority\":\"now|soon|important|later\",\"reason\":\"...\",\"suggestedAction\":\"...\"}]}",
      input: JSON.stringify({
        inbox: items,
        heuristicRanking: heuristicItems,
        currentTime: new Date().toISOString()
      })
    });

    if (!response.ok) return undefined;
    const data = (await response.json()) as OpenAIResponse;
    return parseJsonOutput<{
      summary?: string;
      items?: Array<{
        id?: string;
        priority?: BriefingPriority;
        reason?: string;
        suggestedAction?: string;
      }>;
    }>(extractOutputText(data));
  } catch {
    return undefined;
  }
}

async function summarizeMemoryUpdate(input: {
  instruction: string;
  selectedItem: MemoryItem;
  messages: Array<{ role: "assistant" | "user"; text: string }>;
}) {
  if (!process.env.OPENAI_API_KEY) {
    return `Saved note ${new Date().toLocaleString()}:\n${localMemoryUpdate(input.instruction, input.messages)}`;
  }

  try {
    const response = await callOpenAI({
      instructions:
        "You update a selected SecondBrain memory item. Given the user's save/update instruction, the selected item, and recent chat, extract only the durable details worth appending to the memory. Do not dump the whole chat. Preserve useful markdown links. Return only JSON: {\"note\":\"...\"}.",
      input: JSON.stringify({
        instruction: input.instruction,
        selectedItem: input.selectedItem,
        messages: input.messages.slice(-8),
        currentTime: new Date().toISOString()
      })
    });

    if (!response.ok) return `Saved note ${new Date().toLocaleString()}:\n${localMemoryUpdate(input.instruction, input.messages)}`;

    const data = (await response.json()) as OpenAIResponse;
    const parsed = parseJsonOutput<{ note?: string }>(extractOutputText(data));
    const note = parsed?.note?.trim() || localMemoryUpdate(input.instruction, input.messages);
    return `Saved note ${new Date().toLocaleString()}:\n${note}`;
  } catch {
    return `Saved note ${new Date().toLocaleString()}:\n${localMemoryUpdate(input.instruction, input.messages)}`;
  }
}

function mergeBriefingItems(fallback: BriefingItem[], llmItems?: Array<Partial<BriefingItem> & { id?: string }>): BriefingItem[] {
  if (!llmItems || llmItems.length === 0) return fallback;
  const byId = new Map(fallback.map((item) => [item.id, item]));
  const merged = llmItems
    .map((item) => {
      if (!item.id) return undefined;
      const base = byId.get(item.id);
      if (!base) return undefined;
      return {
        ...base,
        priority: isBriefingPriority(item.priority) ? item.priority : base.priority,
        reason: item.reason || base.reason,
        suggestedAction: item.suggestedAction || base.suggestedAction,
        score: base.score + 100
      };
    })
    .filter((item): item is BriefingItem => Boolean(item));

  const seen = new Set(merged.map((item) => item.id));
  return [...merged, ...fallback.filter((item) => !seen.has(item.id))];
}

function isBriefingPriority(value: unknown): value is BriefingPriority {
  return value === "now" || value === "soon" || value === "important" || value === "later";
}

async function callOpenAI(input: { instructions: string; input: string; tools?: Array<{ type: string }> }) {
  return fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL ?? "gpt-5",
      instructions: input.instructions,
      tools: input.tools,
      tool_choice: input.tools ? "auto" : undefined,
      include: input.tools ? ["web_search_call.action.sources"] : undefined,
      input: input.input
    })
  });
}

function localMemoryUpdate(instruction: string, messages: Array<{ role: "assistant" | "user"; text: string }>) {
  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant" && message.text.trim());
  const cleaned = instruction
    .replace(/\b(please\s+)?(update|save|remember|persist|add)\b/i, "")
    .replace(/\b(the\s+)?(item|memory|note)\b/i, "")
    .replace(/\b(with|to|that|this)\b/i, "")
    .trim();

  if (/\b(that|this|summarize)\b/i.test(instruction) && lastAssistant) return lastAssistant.text;
  return cleaned || lastAssistant?.text || instruction;
}

function parseJsonOutput<T>(text: string): T | undefined {
  const trimmed = text.trim();
  const unfenced = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const json = unfenced.match(/\{[\s\S]*\}/)?.[0] ?? unfenced;

  try {
    return JSON.parse(json) as T;
  } catch {
    return undefined;
  }
}

interface OpenAIResponse {
  output?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
      annotations?: Array<{
        type?: string;
        url?: string;
        title?: string;
      }>;
    }>;
  }>;
}

function extractOutputText(response: OpenAIResponse): string {
  return (
    response.output
      ?.flatMap((item) => item.content ?? [])
      .filter((content) => content.type === "output_text" && content.text)
      .map((content) => content.text)
      .join("\n")
      .trim() ?? ""
  );
}

function extractCitations(response: OpenAIResponse) {
  const citations =
    response.output
      ?.flatMap((item) => item.content ?? [])
      .flatMap((content) => content.annotations ?? [])
      .filter((annotation) => annotation.type === "url_citation" && annotation.url)
      .map((annotation) => ({
        title: annotation.title ?? annotation.url ?? "Source",
        url: annotation.url ?? ""
      })) ?? [];

  return Array.from(new Map(citations.map((citation) => [citation.url, citation])).values());
}

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";

await server.listen({ port, host });
