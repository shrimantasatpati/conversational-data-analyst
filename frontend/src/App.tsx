import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Crown,
  Layers,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Send,
  ShieldCheck,
  Sun,
  TrendingUp
} from "lucide-react";
import { ApiRequestError, fetchSchema, submitAnalystQuery } from "./api/client";
import { ChatMessage } from "./components/ChatMessage";
import { SchemaPanel } from "./components/SchemaPanel";
import type { ChatTurn, TableSchemaInfo } from "./types/analyst";

type ThemeMode = "dark" | "light";

const THEME_STORAGE_KEY = "cda-theme-mode";

interface StarterCard {
  category: string;
  question: string;
  description: string;
  icon: "trend" | "risk" | "segment" | "customers";
}

const STARTER_CARDS: StarterCard[] = [
  {
    category: "Onboarding Trends",
    question: "Show monthly onboarding applications by customer segment.",
    description:
      "Track monthly Retail, SME, and Corporate application velocity across reporting periods.",
    icon: "trend"
  },
  {
    category: "Branch Risk",
    question: "Which branches have the highest rejection rate?",
    description:
      "Surface branches with elevated KYC or underwriting rejections and compare approval ratios.",
    icon: "risk"
  },
  {
    category: "Segment Mix",
    question: "Compare retail and SME onboarding volumes.",
    description:
      "Benchmark approved, rejected, and pending onboarding volumes across core business lines.",
    icon: "segment"
  },
  {
    category: "Top Customers",
    question: "Show the top five customers by transaction value.",
    description:
      "Rank highest-value completed transaction accounts alongside branch and segment attribution.",
    icon: "customers"
  }
];

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return "dark";
}

function renderStarterIcon(icon: StarterCard["icon"]) {
  switch (icon) {
    case "trend":
      return <TrendingUp size={15} />;
    case "risk":
      return <Building2 size={15} />;
    case "segment":
      return <Layers size={15} />;
    case "customers":
      return <Crown size={15} />;
  }
}

export function App() {
  const [tables, setTables] = useState<TableSchemaInfo[]>([]);
  const [schemaLoading, setSchemaLoading] = useState(true);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showSchema, setShowSchema] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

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
              message:
                err instanceof Error ? err.message : "Network error connecting to backend."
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

  const handleClearSession = () => {
    if (submitting) return;
    setTurns([]);
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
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

        <div className="header-controls">
          {turns.length > 0 && (
            <button
              type="button"
              className="header-btn header-btn-danger"
              onClick={handleClearSession}
              disabled={submitting}
              title="Clear current analysis session"
            >
              <RotateCcw size={14} />
              <span>Clear Session</span>
            </button>
          )}

          <button
            type="button"
            className="header-btn"
            onClick={() => setShowSchema((prev) => !prev)}
            aria-expanded={showSchema}
            title={showSchema ? "Hide schema explorer" : "Show schema explorer"}
          >
            {showSchema ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
            <span>{showSchema ? "Hide Schema" : "Show Schema"}</span>
          </button>

          <button
            type="button"
            className="header-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            <span>{theme === "dark" ? "Light" : "Dark"}</span>
          </button>

          <div className="security-badge">
            <ShieldCheck size={15} />
            <span>Read-Only SQL Guard Active</span>
          </div>
        </div>
      </header>

      <div className={`workspace-grid ${showSchema ? "" : "schema-hidden"}`}>
        {showSchema && (
          <SchemaPanel
            tables={tables}
            loading={schemaLoading}
            onQueryTable={(q) => void askQuestion(q)}
            disabled={submitting}
          />
        )}

        <main className="chat-main">
          <div className="chat-feed">
            {turns.length === 0 && (
              <section className="welcome-panel">
                <div className="welcome-eyebrow">Executive Banking Intelligence</div>
                <h2>Ask questions across your banking datasets</h2>
                <p className="welcome-subtitle">
                  Ask in plain English to generate validated read-only SQL, executive KPI cards, interactive charts, and sortable exportable tables.
                </p>

                <div className="example-grid">
                  {STARTER_CARDS.map((card) => (
                    <button
                      key={card.question}
                      type="button"
                      className="example-btn"
                      onClick={() => void askQuestion(card.question)}
                    >
                      <div className="starter-card-top">
                        <span className="starter-category">
                          {renderStarterIcon(card.icon)}
                          <span>{card.category}</span>
                        </span>
                        <ArrowUpRight size={15} className="starter-arrow" />
                      </div>
                      <strong className="starter-question">{card.question}</strong>
                      <span className="starter-desc">{card.description}</span>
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
                theme={theme}
              />
            ))}

            {submitting && (
              <div className="msg-row msg-row-bot">
                <div className="loading-bubble" role="status" aria-live="polite">
                  <span className="loading-dot" />
                  <span>
                    Validating intent, generating read-only SQL, and querying banking data...
                  </span>
                </div>
              </div>
            )}
            <div ref={feedEndRef} />
          </div>

          <div className="composer-wrap">
            {turns.length > 0 && (
              <div className="quick-prompts">
                {STARTER_CARDS.map((card) => (
                  <button
                    key={card.question}
                    type="button"
                    className="prompt-chip"
                    onClick={() => void askQuestion(card.question)}
                    disabled={submitting}
                  >
                    {card.question}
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
                aria-label="Ask a banking analytics question"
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
