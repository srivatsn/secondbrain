import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

type Vault = "work" | "personal";

function App() {
  const sharedText = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return [params.get("title"), params.get("text"), params.get("url")]
      .filter(Boolean)
      .join("\n");
  }, []);

  const [vault, setVault] = useState<Vault>("personal");
  const [text, setText] = useState(sharedText);
  const [status, setStatus] = useState("");

  async function capture() {
    if (!text.trim()) return;

    setStatus("Capturing...");
    const response = await fetch(`${import.meta.env.VITE_API_URL ?? "http://localhost:3000"}/capture`, {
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

    if (!response.ok) {
      setStatus("Capture failed");
      return;
    }

    setText("");
    setStatus("Captured");
  }

  return (
    <main className="shell">
      <section className="capture-panel">
        <div>
          <p className="eyebrow">SecondBrain</p>
          <h1>Capture now. Remember later.</h1>
        </div>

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
          <button className="primary" onClick={capture}>
            Capture
          </button>
          <span role="status">{status}</span>
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);

