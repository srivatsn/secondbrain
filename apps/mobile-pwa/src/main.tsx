import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { MemoryItem, VaultKind } from "@secondbrain/shared";
import "./styles.css";

type View = "capture" | "briefing";
type Priority = "now" | "soon" | "important" | "later";

interface BriefingItem {
  id: string;
  title: string;
  notes?: string;
  vault: VaultKind;
  priority: Priority;
  reason: string;
  suggestedAction: string;
  score: number;
  createdAt: string;
}

interface Briefing {
  summary: string;
  generatedAt: string;
  mode?: "llm" | "local";
  items: BriefingItem[];
}

interface ChatMessage {
  role: "assistant" | "user";
  text: string;
  mode?: "llm" | "local";
  citations?: Array<{ title: string; url: string }>;
}

const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3000";
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit"
});

const priorityLabels: Record<Priority, string> = {
  now: "Care About Now",
  soon: "Soon",
  important: "Important",
  later: "Later"
};

const starterMessages: ChatMessage[] = [
  {
    role: "assistant",
    text: "Ask me what matters next, what you should do before leaving, or anything around a selected item."
  }
];

function App() {
  const sharedText = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return [params.get("title"), params.get("text"), params.get("url")]
      .filter(Boolean)
      .join("\n");
  }, []);

  const [view, setView] = useState<View>("capture");
  const [vault, setVault] = useState<VaultKind>("personal");
  const [text, setText] = useState(sharedText);
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [briefing, setBriefing] = useState<Briefing>({
    summary: "Loading your briefing...",
    generatedAt: new Date().toISOString(),
    mode: "local",
    items: []
  });
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>();
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>(starterMessages);
  const [status, setStatus] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isEditingItem, setIsEditingItem] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");

  useEffect(() => {
    void loadIntelligence();
  }, []);

  const selectedItem = briefing.items.find((item) => item.id === selectedItemId);
  const selectedMemoryItem = items.find((item) => item.id === selectedItemId);
  const groupedItems = groupBriefingItems(briefing.items);

  useEffect(() => {
    setEditTitle(selectedMemoryItem?.title ?? "");
    setEditNotes(selectedMemoryItem?.notes ?? "");
    setIsEditingItem(false);
    setQuestion("");
    setMessages(starterMessages);
  }, [selectedMemoryItem?.id]);

  async function loadIntelligence() {
    setIsLoading(true);

    try {
      const [memoryResponse, briefingResponse] = await Promise.all([
        fetch(`${apiUrl}/memory?status=inbox`),
        fetch(`${apiUrl}/briefing`)
      ]);

      if (!memoryResponse.ok || !briefingResponse.ok) throw new Error("Briefing request failed");
      const [memoryItems, nextBriefing] = await Promise.all([
        memoryResponse.json() as Promise<MemoryItem[]>,
        briefingResponse.json() as Promise<Briefing>
      ]);

      setItems(memoryItems);
      setBriefing(nextBriefing);
      setSelectedItemId((current) => current ?? nextBriefing.items[0]?.id);
    } catch {
      setStatus("Briefing unavailable");
    } finally {
      setIsLoading(false);
    }
  }

  async function capture() {
    if (!text.trim()) return;

    setIsCapturing(true);
    setStatus("Capturing...");

    try {
      const response = await fetch(`${apiUrl}/capture`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vault,
          rawText: text,
          source: {
            app: "mobile-pwa",
            capturedAt: new Date().toISOString()
          }
        })
      });

      if (!response.ok) throw new Error("Capture failed");
      const result = await response.json();

      setItems((current) => [result.item, ...current]);
      setText("");
      setStatus("Captured");
      setView("briefing");
      await loadIntelligence();
    } catch {
      setStatus("Capture failed");
    } finally {
      setIsCapturing(false);
    }
  }

  async function updateItem(id: string, changes: Partial<Pick<MemoryItem, "status" | "vault">>) {
    setStatus("Updating...");

    try {
      const response = await fetch(`${apiUrl}/memory/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes)
      });

      if (!response.ok) throw new Error("Update failed");
      const updated = (await response.json()) as MemoryItem;

      if (changes.status && changes.status !== "inbox") {
        setItems((current) => current.filter((item) => item.id !== id));
        setBriefing((current) => ({
          ...current,
          items: current.items.filter((item) => item.id !== id)
        }));
        setSelectedItemId((current) => (current === id ? undefined : current));
        setStatus(changes.status === "done" ? "Marked done" : "Archived");
        await loadIntelligence();
        return;
      }

      setItems((current) => current.map((item) => (item.id === id ? updated : item)));
      setStatus("Moved");
      await loadIntelligence();
    } catch {
      setStatus("Update failed");
    }
  }

  async function askAssistant(event: React.FormEvent) {
    event.preventDefault();
    if (!question.trim() || isThinking) return;

    const nextQuestion = question.trim();
    setQuestion("");
    setIsThinking(true);
    setMessages((current) => [...current, { role: "user", text: nextQuestion }]);

    try {
      if (isMemoryUpdateRequest(nextQuestion) && selectedMemoryItem) {
        await updateSelectedItemFromChat(nextQuestion);
        return;
      }

      const response = await fetch(`${apiUrl}/assistant/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: nextQuestion,
          itemId: selectedItemId
        })
      });

      if (!response.ok) throw new Error("Assistant request failed");
      const answer = (await response.json()) as {
        answer: string;
        mode?: "llm" | "local";
        citations?: Array<{ title: string; url: string }>;
      };
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: answer.answer,
          mode: answer.mode,
          citations: answer.citations
        }
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: "I could not reach the assistant endpoint. The briefing still works locally."
        }
      ]);
    } finally {
      setIsThinking(false);
    }
  }

  async function updateSelectedItemFromChat(instruction: string) {
    if (!selectedMemoryItem) return;

    setStatus("Updating memory...");

    try {
      const response = await fetch(`${apiUrl}/assistant/update-memory`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: selectedMemoryItem.id,
          instruction,
          messages
        })
      });

      if (!response.ok) throw new Error("Save failed");
      const result = (await response.json()) as { item?: MemoryItem; note?: string };
      if (!result.item) throw new Error("Missing updated item");

      setItems((current) => current.map((item) => (item.id === result.item?.id ? result.item : item)));
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: `Updated the selected memory item with:\n\n${result.note ?? "the requested details."}`
        }
      ]);
      setStatus("Saved to memory");
      await loadIntelligence();
    } catch {
      setStatus("Save failed");
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: "I could not update the selected memory item."
        }
      ]);
    }
  }

  async function saveManualEdits() {
    if (!selectedMemoryItem || !editTitle.trim()) return;

    setStatus("Saving item...");

    try {
      const response = await fetch(`${apiUrl}/memory/${selectedMemoryItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          notes: editNotes
        })
      });

      if (!response.ok) throw new Error("Item save failed");
      const updated = (await response.json()) as MemoryItem;

      setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setIsEditingItem(false);
      setStatus("Item saved");
      await loadIntelligence();
    } catch {
      setStatus("Item save failed");
    }
  }

  return (
    <main className="shell">
      <section className="app-header">
        <div className="brand-block">
          <p className="eyebrow">SecondBrain</p>
          <h1>Capture now. Get briefed.</h1>
        </div>

        <div className="view-tabs" aria-label="View">
          <button className={view === "capture" ? "active" : ""} onClick={() => setView("capture")}>
            Capture
          </button>
          <button className={view === "briefing" ? "active" : ""} onClick={() => setView("briefing")}>
            Briefing <span>{items.length}</span>
          </button>
        </div>
      </section>

      <div className="workspace">
        <section className={view === "capture" ? "capture-panel active-view" : "capture-panel"} aria-label="Capture">
          <div className="segmented" aria-label="Vault">
            <button className={vault === "personal" ? "active" : ""} onClick={() => setVault("personal")}>
              Personal
            </button>
            <button className={vault === "work" ? "active" : ""} onClick={() => setVault("work")}>
              Work
            </button>
          </div>

          <textarea
            aria-label="Capture"
            placeholder="Drop a thought, commitment, link, or reminder..."
            value={text}
            onChange={(event) => setText(event.target.value)}
          />

          <div className="actions">
            <button className="primary" onClick={capture} disabled={isCapturing || !text.trim()}>
              Capture
            </button>
            <span role="status">{status}</span>
          </div>
        </section>

        <section className={view === "briefing" ? "briefing-panel active-view" : "briefing-panel"} aria-label="Briefing">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Briefing</p>
              <h2>{briefing.summary}</h2>
              <span className="mode-chip">{briefing.mode === "llm" ? "LLM briefing" : "Local briefing"}</span>
            </div>
            <button className="ghost" onClick={loadIntelligence} disabled={isLoading}>
              Refresh
            </button>
          </div>

          {isLoading ? (
            <p className="empty-state">Reading the inbox...</p>
          ) : briefing.items.length === 0 ? (
            <p className="empty-state">Nothing waiting.</p>
          ) : (
            <div className="briefing-stack">
              {(Object.keys(priorityLabels) as Priority[]).map((priority) =>
                groupedItems[priority].length > 0 ? (
                  <section key={priority} className="priority-group">
                    <h3>{priorityLabels[priority]}</h3>
                    <ul className="memory-list">
                      {groupedItems[priority].map((item) => (
                        <li
                          key={item.id}
                          className={selectedItemId === item.id ? "memory-item selected" : "memory-item"}
                          onClick={() => setSelectedItemId(item.id)}
                        >
                          <div className="item-main">
                            <div className="item-title-row">
                              <h4>{item.title}</h4>
                              <span className={item.vault === "work" ? "vault work" : "vault"}>{item.vault}</span>
                            </div>
                            <p className="secretary-note">{item.reason}. {item.suggestedAction}</p>
                            <span className="timestamp">{dateFormatter.format(new Date(item.createdAt))}</span>
                          </div>

                          <div className="item-actions">
                            <button onClick={(event) => preventCardClick(event, () => updateItem(item.id, { status: "done" }))}>
                              Done
                            </button>
                            <button
                              onClick={(event) => preventCardClick(event, () => updateItem(item.id, { status: "archived" }))}
                            >
                              Archive
                            </button>
                            <button
                              onClick={(event) =>
                                preventCardClick(event, () =>
                                  updateItem(item.id, {
                                    vault: item.vault === "personal" ? "work" : "personal"
                                  })
                                )
                              }
                            >
                              Move
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null
              )}
            </div>
          )}
        </section>

        <aside className="assistant-panel" aria-label="Assistant">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Ask</p>
              <h2>{selectedItem ? selectedItem.title : "Your inbox"}</h2>
            </div>
          </div>

          {selectedMemoryItem ? (
            <section className="memory-editor" aria-label="Selected memory">
              <div className="memory-editor-heading">
                <p className="eyebrow">Memory</p>
                {!isEditingItem ? (
                  <button className="inline-action" onClick={() => setIsEditingItem(true)}>
                    Edit
                  </button>
                ) : null}
              </div>

              {isEditingItem ? (
                <div className="edit-fields">
                  <input
                    aria-label="Memory title"
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                  />
                  <textarea
                    aria-label="Memory notes markdown"
                    value={editNotes}
                    onChange={(event) => setEditNotes(event.target.value)}
                  />
                  <div className="editor-actions">
                    <button className="primary" onClick={saveManualEdits} disabled={!editTitle.trim()}>
                      Save
                    </button>
                    <button className="ghost" onClick={() => setIsEditingItem(false)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="memory-preview">
                  <MarkdownText text={selectedMemoryItem.notes || "No notes yet."} />
                </div>
              )}
            </section>
          ) : null}

          <div className="chat-log">
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={message.role === "user" ? "message user" : "message"}>
                <MarkdownText text={message.text} />
                {message.mode === "local" ? <span className="mode-chip">Local</span> : null}
                {message.citations && message.citations.length > 0 ? (
                  <div className="citations">
                    {message.citations.map((citation) => (
                      <a key={citation.url} href={citation.url} target="_blank" rel="noreferrer">
                        {citation.title}
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {isThinking ? <div className="message">Thinking...</div> : null}
          </div>

          <form className="chat-form" onSubmit={askAssistant}>
            <input
              aria-label="Ask the assistant"
              placeholder="Ask about timing, priority, route, context..."
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
            />
            <button className="primary" disabled={!question.trim() || isThinking}>
              Ask
            </button>
          </form>
        </aside>
      </div>
    </main>
  );
}

function groupBriefingItems(items: BriefingItem[]): Record<Priority, BriefingItem[]> {
  return {
    now: items.filter((item) => item.priority === "now"),
    soon: items.filter((item) => item.priority === "soon"),
    important: items.filter((item) => item.priority === "important"),
    later: items.filter((item) => item.priority === "later")
  };
}

function preventCardClick(event: React.MouseEvent, action: () => Promise<void> | void) {
  event.stopPropagation();
  void action();
}

function MarkdownText({ text }: { text: string }) {
  return (
    <p>
      {parseMarkdownLinks(text).map((part, index) =>
        typeof part === "string" ? (
          <React.Fragment key={`text-${index}`}>{part}</React.Fragment>
        ) : (
          <a key={`${part.href}-${index}`} href={part.href} target="_blank" rel="noreferrer">
            {part.label}
          </a>
        )
      )}
    </p>
  );
}

function parseMarkdownLinks(text: string): Array<string | { label: string; href: string }> {
  const parts: Array<string | { label: string; href: string }> = [];
  const linkPattern = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = linkPattern.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    parts.push({ label: match[1], href: match[2] });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

function isMemoryUpdateRequest(text: string) {
  return /\b(update|save|remember|persist|add)\b/i.test(text) && /\b(item|memory|note|this|that)\b/i.test(text);
}

createRoot(document.getElementById("root")!).render(<App />);
