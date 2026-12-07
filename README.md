# Conversational Data Analyst (Banking Operations)

A full-stack TypeScript application where users ask natural-language banking questions and receive structured answers backed by a relational SQLite database, complete with KPI cards, interactive Recharts visualizations (Bar & Line charts), tabular results, SQL inspection, and 1-click copy/export controls.

* **Live Demo (Vercel):** https://conversational-data-analyst-phi.vercel.app
* **GitHub Repository:** https://github.com/shrimantasatpati/conversational-data-analyst
* **Demo Video/ Walkthrough:** https://drive.google.com/file/d/19q0I0AqliUstDNUUCFVXJw1Pmq-Qr6o4/view?usp=sharing
---

## 1. Architecture

```text
React + TypeScript (Vite, Recharts)
        │  POST /api/query { question }
        │  GET  /api/schema
        ▼
Node.js + Express + TypeScript (Zod validation, Helmet, CORS)
        │
        ├──► NL-to-SQL Planner (nl2sql.ts)
        │      • Uses OpenAI-compatible LLM when LLM_API_KEY is set
        │      • Falls back to built-in deterministic banking planner when mocked/offline
        │
        ├──► SQL Safety Guard (sqlValidator.ts)
        │      • Single SELECT / WITH...SELECT only
        │      • Blocks DDL/DML (DROP, DELETE, UPDATE, INSERT, ALTER, PRAGMA)
        │      • Blocks comments (--, /* */), stacked queries (;), and system catalogs
        │      • Enforces table whitelist & LIMIT <= 200 row cap
        │
        └──► Read-Only SQLite Execution (database.ts via sql.js)
               • Isolated in-memory session with PRAGMA query_only = ON
               • Tables: branches, customers, onboarding_applications, transactions
```

### Banking Relational Schema (`backend/src/db/schema.sql`)
1. **`branches`** — 6 regional branches (`Bengaluru MG Road`, `Mumbai BKC Hub`, `Delhi Connaught Place`, `Hyderabad Hitech City`, `Kolkata Park Street`, `Chennai Anna Salai`).
2. **`customers`** — 30 customers across `Retail`, `SME`, and `Corporate` segments with KYC statuses and home branch foreign keys.
3. **`onboarding_applications`** — 174 applications across 6 months (`2026-06` to `2026-11`) tracking status (`Approved`, `Rejected`, `Pending`), product types, and rejection reasons.
4. **`transactions`** — 220 transactions across channels (`UPI`, `NEFT`, `Wire`, `Card`, `API`) and statuses (`Completed`, `Failed`, `Reversed`).

---

## 2. Setup Instructions

### Prerequisites
* Node.js 18+ and npm

### Quick Start
1. Copy `.env.example` to `.env`.
   * **Real LLM Mode (Recommended — Free Tier via Groq):** Create a free API key at [console.groq.com](https://console.groq.com) and set `LLM_PROVIDER=groq`, `LLM_API_KEY=gsk_...`, `LLM_MODEL=openai/gpt-oss-120b`. (Also supports `gemini` with `gemini-2.5-flash`, or `openai`.)
   * **Zero-Key Deterministic Mode:** Leave `LLM_API_KEY` empty (or set `LLM_PROVIDER=mock`) to run with the built-in deterministic banking planner immediately.
   ```bash
   cp .env.example .env
   ```
2. Install dependencies for root, backend, and frontend:
   ```bash
   npm install
   npm run install:all
   ```
3. Seed the SQLite banking database (`backend/data/banking.db`):
   ```bash
   npm run seed
   ```
4. Run both backend (`http://localhost:4000`) and frontend (`http://localhost:5173`):
   ```bash
   npm run dev
   ```
5. Run automated backend unit & integration tests:
   ```bash
   npm test
   ```

---

## 3. Completed Functionality
* **Conversational UI**: Chat workspace with schema sidebar, clickable banking prompt chips, and clear loading/error states.
* **Supported Analytical Queries (including all brief examples)**:
  * *"Show monthly onboarding applications by customer segment."* (Multi-series Line Chart + KPIs + Table)
  * *"Which branches have the highest rejection rate?"* (Bar Chart + KPIs + Table)
  * *"Compare retail and SME onboarding volumes."* (Grouped Bar Chart + KPIs + Table)
  * *"Show the top five customers by transaction value."* (Bar Chart + KPIs + Table)
  * Plus additional queries on rejection reasons, monthly transaction value, payment channels, KYC status, and transaction status.
* **Copy & Export**:
  * **Copy Answer** (copies textual summary)
  * **Copy CSV** (exports tabular result as RFC-4180 CSV)
  * **Copy Chart** (rasterizes Recharts SVG to PNG and copies to clipboard or downloads)
  * **View / Copy SQL** (inspects the validated read-only SQL)
* **Strict Security Guardrails**: Rejects destructive prompts, stacked SQL injection, comments, system tables, and non-whitelisted tables.

---

## 4. Assumptions
* **Monetary Currency**: Sample transaction amounts are normalized in `USD` for consistent aggregation.
* **Completed Transactions**: Value aggregations filter on `status = 'Completed'` so failed or reversed transfers do not inflate customer spend totals.
* **SQLite via `sql.js`**: Chosen over native C++ bindings (`better-sqlite3`) so the application builds and runs out of the box across all Node versions and operating systems without requiring local C++ build toolchains.

---

## 5. Known Limitations
* **Deterministic Offline Planner Scope**: When running without `LLM_API_KEY`, the deterministic planner relies on intent matching rather than arbitrary ad-hoc SQL synthesis. Unrecognized questions return HTTP `422` with guided suggestions.
* **Single-Turn Context**: Each prompt translates independently against the schema rather than maintaining multi-turn pronoun resolution (e.g., *"filter that by Mumbai"*).
* **No User Authentication**: Built as a single-tenant screening prototype without RBAC or row-level branch access control.

---

## 6. How the Solution Would Be Productionised
1. **Managed PostgreSQL with Read Replicas & Row-Level Security (RLS)**: Migrate from SQLite to PostgreSQL using a dedicated least-privilege `analytics_readonly` role with `statement_timeout = '5s'` and tenant/branch RLS policies.
2. **AST-Level SQL Parsing**: Replace regex validation with a full SQL AST parser (e.g., `node-sql-parser`) to enforce column-level permissions and prevent subtle subquery bypasses.
3. **LLM Schema Grounding & EvalOps**: Pair the LLM planner with a curated semantic layer (metric definitions + few-shot golden SQL pairs) and run automated CI accuracy tests (execution match + faithfulness) before prompt/model updates.
4. **Observability, Caching & Rate Limiting**: Add OpenTelemetry tracing, Redis query caching for repeated KPI queries, per-user rate limiting, and structured audit logging of every prompt and generated SQL query.

---

## 7. AI Tools Disclosure & Personal Architectural Decisions
* **AI Development Tools Used**: Built with assistance from Antigravity / AI coding assistance for boilerplate scaffolding, seed generation, and CSS styling.
* **Personal Architectural Decisions**:
  * **Defense-in-Depth SQL Guard (`sqlValidator.ts`)**: Personally designed the multi-layer validation pipeline (regex + comment/multi-statement stripping + table whitelist + `LIMIT` clamping + `PRAGMA query_only = ON`) so neither user input nor an external LLM can ever mutate data or query system tables.
  * **Hybrid Deterministic + Optional LLM Planner (`nl2sql.ts`)**: Decided to make the system runnable without external API keys while keeping a clean OpenAI-compatible interface so reviewers can test immediately or plug in an LLM key.
  * **Chart & Copy Design**: Designed the structured response contract (`textualAnswer`, `kpis`, `chart`, `columns`, `rows`) so the frontend cleanly decouples presentation from SQL generation.
