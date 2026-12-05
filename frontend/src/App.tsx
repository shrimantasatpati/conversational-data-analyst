import { useEffect, useRef, useState, type FormEvent } from "react";
import { Send, ShieldCheck, BarChart3 } from "lucide-react";
import { ApiRequestError, fetchSchema, submitAnalystQuery } from "./api/client";
import { ChatMessage } from "./components/ChatMessage";
import { SchemaPanel } from "./components/SchemaPanel";
import type { ChatTurn, TableSchemaInfo } from "./types/analyst";

const EXAMPLE_QUESTIONS = [
  "Show monthly onboarding applications by customer segment.",
  "Which branches have the highest rejection rate?",
  "Compare retail and SME onboarding volumes.",
  "Show the top five customers by transaction value."
];

export function App() {
  const [tables, setTables] = useState<TableSchemaInfo[]>([]);
  const [schemaLoading, setSchemaLoading] = useState(true);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchSchema()
      .then(setTables)
      .catch(() => setTables([]))
      .finally(() => setSchemaLoading(false));
  }, []);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, submitting]);

  const askQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || submitting) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      question,
      timestamp: new Date().toISOString()
    };

    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    setSubmitting(true);

    try {
      const result = await submitAnalystQuery(question);
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          result,
          timestamp: new Date().toISOString()
        }
      ]);
    } catch (err) {
      const payload =
        err instanceof ApiRequestError
          ? err.payload
          : {
              code: "EXECUTION_ERROR" as const,
              message: err instanceof Error ? err.message : "Network error connecting to backend."
            };
      setTurns((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "error",
          error: payload,
          timestamp: new Date().toISOString()
        }
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void askQuestion(input);
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-icon">
            <BarChart3 size={20} />
          </div>
          <div>
            <h1>Conversational Data Analyst</h1>
            <p>Banking Operations &middot; Natural Language to Validated SQL</p>
          </div>
        </div>
        <div className="security-badge">
          <ShieldCheck size={16} />
          <span>Read-Only SQL Guard Active</span>
        </div>
      </header>

      <div className="workspace-grid">
        <SchemaPanel tables={tables} loading={schemaLoading} />

        <main className="chat-main">
          <div className="chat-feed">
            {turns.length === 0 && (
              <section className="welcome-panel">
                <h2>Ask questions across your banking datasets</h2>
                <p>
                  Ask in plain English to generate validated read-only SQL, KPI cards, interactive charts, and exportable tables.
                </p>
                <div className="example-grid">
                  {EXAMPLE_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="example-btn"
                      onClick={() => void askQuestion(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {turns.map((turn) => (
              <ChatMessage
                key={turn.id}
                turn={turn}
                onSelectSuggestion={(q) => void askQuestion(q)}
              />
            ))}

            {submitting && (
              <div className="msg-row msg-row-bot">
                <div className="loading-bubble">
                  Validating intent, generating read-only SQL, and querying banking data...
                </div>
              </div>
            )}
            <div ref={feedEndRef} />
          </div>

          <div className="composer-wrap">
            {turns.length > 0 && (
              <div className="quick-prompts">
                {EXAMPLE_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="prompt-chip"
                    onClick={() => void askQuestion(q)}
                    disabled={submitting}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            <form className="composer-form" onSubmit={handleSubmit}>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a banking analytics question (e.g., Which branches have the highest rejection rate?)"
                disabled={submitting}
              />
              <button type="submit" disabled={submitting || input.trim().length < 3}>
                <Send size={16} />
                <span>Analyze</span>
              </button>
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
