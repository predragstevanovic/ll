<p align="center"><img src="assets/logo.jpg" width="120" alt="LabelLens"></p>

# LabelLens AI

Deterministic-first product and nutrition intelligence. You photograph a label, and **your rules decide the verdict**. Claude only reads the label and explains the result.

Full architecture blueprint: [`labellens_ai_system_design_claude_code_readme.md`](labellens_ai_system_design_claude_code_readme.md)
What is live today (diagrams, product knowledge base, roles, reports, design tokens): [§10 As-Built Extensions](labellens_ai_system_design_claude_code_readme.md#10-as-built-extensions-december-2026)

Live: https://ll-three-tau.vercel.app

| Layer | Stack | Hosting |
| --- | --- | --- |
| `frontend/` | Next.js 16 · React 19 · Tailwind 4 · Motion · IndexedDB (L1) · PWA | Vercel (`ll`) |
| `backend/` | Spring Boot 4.1 · Java 21 virtual threads · Anthropic Java SDK | Oracle OCI Always Free (Docker) |
| cache | Redis 7 (L2, single-flight locks) | OCI, same compose stack |
| `supabase/` | PostgreSQL 16 · pgvector · Auth · RLS | Supabase free tier |

## Scan pipeline

`L1 IndexedDB → input guardrail → L2 extract cache → vision extraction (Claude Haiku 5.5, structured JSON) → HITL gate (<0.82) → hybrid RAG (additive KB) → deterministic rule engine → query router (Haiku 5.5 fast / Opus 5.5 reasoning) → output invariants → L2 verdict cache → async audit + FinOps log`

## Run locally

```bash
# 1. Database: run supabase/migrations/001_init.sql in the Supabase SQL editor (idempotent)

# 2. Backend + Redis (reads ./.env)
docker compose up -d --build          # http://localhost:8080/actuator/health

# 3. Frontend
cd frontend
NEXT_PUBLIC_API_URL=http://localhost:8080 npm run dev   # http://localhost:3000
```

Without `NEXT_PUBLIC_API_URL` the frontend runs in **demo mode**, with sample data clearly labelled as demo.
Without `ANTHROPIC_API_KEY` the backend still starts, but scans return `503 AI_UNAVAILABLE`.

## Tests

```bash
docker run --rm -v "$PWD/backend:/src" -w /src maven:3.9-eclipse-temurin-21 mvn -B test
```

The tests cover the three blueprint guarantees:

- Deterministic rules override LLM text.
- A rule-version bump bypasses the old verdict cache.
- Concurrent duplicate scans trigger exactly one LLM call.

They also cover the HITL gate, the input guardrails and the rule engine.

## API

| Method | Path | Auth |
| --- | --- | --- |
| `POST` | `/api/v1/scans/analyze` (multipart: `image`, `rules?`, `question?`) | optional (guest OK) |
| `POST` | `/api/v1/scans/{id}/confirm` | optional |
| `POST` | `/api/v1/scans/{id}/feedback` | stored only for signed-in users |
| `GET/PUT` | `/api/v1/profile/rules` | Supabase JWT |
| `GET` | `/api/v1/telemetry/summary` | public |

Secrets live in `.env`, which is gitignored. `.env.example` lists every variable.
