# LabelLens AI — Deterministic-First Product & Nutrition Intelligence Platform

> **Engineering-first AI Architecture** aligned with **iSAQB® CPSA-A SWARC4AI** principles.  
> Built for zero-cost production viability across **Vercel (Next.js PWA)**, **Oracle Cloud Infrastructure (Always Free ARM + Spring Boot 4 + Redis)**, and **Supabase (PostgreSQL + `pgvector` + Auth)**.

---

## 1. Executive Summary & Architectural Philosophy

**LabelLens AI** is an engineering-grade, mobile-first web application that inspects food, supplement, and cosmetic product labels from a smartphone camera or browser upload, validates ingredients and nutritional thresholds against deterministic user rules, and provides explainable, source-backed AI analysis.

Unlike naive "LLM wrapper" demos, this system treats generative AI as a **bounded, probabilistic sub-component** inside a deterministic control plane (**Agent Runtime / Harness**):

1. **Raw Data First & Deterministic Core:** Nutritional thresholds, allergen exclusions, and dietary rules are evaluated by deterministic Java domain logic — never delegated to LLM guesswork.
2. **Multi-Layer Edge & Distributed Caching:** Client-side `IndexedDB` + server-side **Redis** with canonical payload hashing, single-flight stampede protection, and versioned invalidation prevent redundant backend pings and expensive Vision/LLM calls.
3. **Free-Tier Resilience by Design:** Engineered specifically around the memory, connection, cold-start, and pause constraints of **Vercel Hobby**, **Oracle OCI Always Free**, and **Supabase Free Tier**.
4. **Visual & Motion Language:** High-contrast brutalist-editorial UI (*Engineering-first*, zero fluff, tactile physics, kinetic marquee tickers, numbered architectural sections `01`–`06`, dark/obsidian industrial canvas with crisp typography and high-precision telemetry).

---

## 2. End-to-End System Architecture

```mermaid
flowchart TB
    subgraph Client["Vercel Edge + Mobile/Web PWA (Next.js)"]
        UI["Editorial / Engineering UI<br/>(Camera Capture, Live Telemetry, HITL Gate)"]
        L1["L1 Client Cache (IndexedDB + SW)<br/>Zero-Ping History & Rule Profile"]
        PreOCR["Client Image Compression & Perceptual Hash (dHash)"]
    end

    subgraph Edge["Network & Security Boundary"]
        CF["HTTPS / JWT Verification / Rate Limiter"]
    end

    subgraph OCI["Oracle OCI Always Free VM (Ampere A1 ARM - 4 OCPU / 24 GB RAM)"]
        subgraph SB4["Spring Boot 4 Backend (Java 21+ Virtual Threads)"]
            Harness["Agent Runtime / Policy Harness<br/>(Input Guardrails, PII Strip, Invariants)"]
            Router["AI Query Router<br/>(Fast Path vs. Deep Reasoning Path)"]
            CacheMgr["L2 Cache Coordinator<br/>(Single-Flight Lock + Canonical Keying)"]
            RuleEngine["Deterministic Rule Engine<br/>(Thresholds, Allergens, Score Math)"]
            Observability["FinOps & Drift Telemetry Recorder"]
        end
        Redis[("Redis 7 (Docker on OCI)<br/>L2 Canonical Cache + Distributed Locks + Rate Limit")]
    end

    subgraph Supa["Supabase Free Tier (Managed PostgreSQL 16)"]
        PG[("Relational Tables<br/>Users, Rules, Scans, Audit Logs, Feedback")]
        Vec[("pgvector Extension<br/>Additives, E-Numbers & Regulatory Knowledge")]
        Pool["Supavisor Transaction Pooler (Port 6543)"]
    end

    subgraph AI["External AI Providers (Swappable via Spring AI)"]
        FastLLM["Fast / Low-Cost Vision-Text Model"]
        StrongLLM["Reasoning Model (Complex Synthesis)"]
        EmbedModel["Embedding Model"]
    end

    UI --> PreOCR --> L1
    L1 -- "Cache Miss" --> CF --> Harness
    Harness --> CacheMgr
    CacheMgr <--> Redis
    CacheMgr -- "Cache Miss (Single-Flight)" --> Router
    Router --> FastLLM
    Router --> StrongLLM
    Router <--> Pool <--> PG
    Router <--> Pool <--> Vec
    FastLLM --> RuleEngine
    StrongLLM --> RuleEngine
    RuleEngine --> Observability
    Observability --> Pool
    RuleEngine -- "Structured Verdict + Confidence + Trace" --> UI
```

---

## 3. SWARC4AI Curriculum Alignment Matrix

| SWARC4AI Learning Goal | Architectural Implementation in LabelLens AI |
| :--- | :--- |
| **LG 6-14: Agent Runtime / Harness** | `AgentRuntimeHarness` encapsulates every LLM call: enforces schema contracts, blocks non-label images/prompt injections, caps token budgets, and isolates provider failures. |
| **LG 6-8: Blending Rules-Based & Generative** | LLM extracts structured ingredients/nutrition JSON; Java `DeterministicRuleEngine` computes hard compliance (`PASS` / `WARN` / `FAIL`) against user thresholds. |
| **LG 6-8: AI Query Router** | `QueryRouterService` routes simple macro lookups or cached barcode/canonical matches to the fast/cheap path and multi-ingredient interaction queries to the reasoning model. |
| **LG 6-8: Layered Caching Strategy** | 3-tier cache: `L1 IndexedDB` (browser) $\rightarrow$ `L2 Redis` (canonical hash + rule version) $\rightarrow$ `L3 Semantic/Vector lookup` (`pgvector` in Supabase). |
| **LG 3-6: Uncertainty & Human-in-the-Loop** | Field-level confidence scores (`ocrConfidence < 0.82`) trigger an inline **HITL Verification Gate** on the mobile UI before final verdict locking. |
| **LG 5-8 & 5-11: Observability, Drift & FinOps** | Every scan logs model ID, latency breakdown (`cache_ms`, `llm_ms`, `db_ms`), estimated USD cost, confidence score, and user `thumbs_up/down` feedback. |
| **LG 2-2 & 2-6: Compliance & AI Security** | Input image/MIME validation, prompt-injection sanitization on custom user questions, and full decision lineage (`prompt_version`, `rule_version`, `model_id`). |

---

## 4. Deep-Dive System Design Problems & Solutions

### Problem A: Avoiding Server Pings & Redundant AI Calls (3-Tier Caching + Canonical Keying)

**The Engineering Challenge:**
1. Users frequently re-open recent scans in a store aisle — hitting the backend for unchanged history wastes bandwidth and wakes up idle database connections.
2. Taking two photos of the same jar produces completely different binary files (`SHA-256` of raw bytes never matches).
3. If a user changes a dietary rule (e.g., lowers daily sugar threshold from `15g` to `5g`), previously cached verdicts become stale immediately.
4. Concurrent identical requests can trigger a **Cache Stampede** against the LLM API.

**The Solution:**
1. **L1 Client Cache (`IndexedDB` via TanStack Query / Dexie):**
   - Stores user profile rules, `rule_version`, and the last 50 scan verdicts locally.
   - Re-opening a scan or filtering history executes **100% offline with zero network pings**.
   - Every outgoing API request sends `If-None-Match` / `X-Rule-Version` headers.
2. **Canonical Payload Fingerprinting (Server-Side):**
   - Step 1 (Extraction Cache): Image perceptual hash (`dHash`) + normalized OCR text fingerprint maps to extracted raw label JSON (`ttl: 7 days`).
   - Step 2 (Verdict Cache): Deterministic evaluation + AI explanation is keyed by:
     ```text
     verdict:{canonical_item_hash}:rv:{rule_version}:pv:{prompt_version}
     ```
   - When a user updates their rules, `rule_version` increments atomically (`v4 -> v5`). Old keys expire naturally via TTL without expensive `KEYS *` scans.
3. **Single-Flight Stampede Protection (`Redis SET NX PX`):**
   - On cache miss, Spring Boot acquires a short distributed lock (`lock:{cache_key}`, TTL `15s`). Concurrent duplicate requests wait/poll briefly for the winner to populate Redis instead of firing duplicate LLM calls.

---

### Problem B: Free-Tier Infrastructure Constraints & Mitigations

| Platform | Free Tier Constraint | Architectural Mitigation |
| :--- | :--- | :--- |
| **Supabase Free** | Pauses after 7 days of inactivity (~30–60s cold wake-up); limited direct Postgres connections; 500 MB storage. | 1. Connect via **Supavisor Transaction Pooler (port `6543`)** with `HikariCP` `maximum-pool-size: 5`, `minimum-idle: 1`.<br>2. Keep hot operational state in **OCI Redis** so UI reads remain fast even if Supabase is waking up.<br>3. Store compressed WebP thumbnails in browser `IndexedDB` or lightweight object paths; store only structured JSON + embeddings in Postgres. |
| **Oracle OCI Always Free** | Single VM instance (no multi-AZ LB); risk of reclamation if CPU/network utilization stays near 0% for long windows. | 1. Run **Spring Boot 4 (Java 21 Virtual Threads)** + **Redis 7 (maxmemory 512mb, `allkeys-lru`)** via Docker Compose on Ampere A1 ARM.<br>2. Lightweight scheduled internal telemetry/self-eval job keeps baseline legitimate activity healthy.<br>3. Graceful degradation: if Redis restarts, Spring Boot falls back cleanly to direct execution without crashing. |
| **Vercel Hobby** | Serverless function execution limits & cold starts if API routes do heavy work. | 1. Vercel serves **pure static/edge frontend + PWA assets**.<br>2. All stateful orchestration, SSE streaming, Redis caching, and DB pooling run on **Oracle OCI Spring Boot 4**. |

---

## 5. Sequence Diagrams

### 5.1 Primary Scan Flow (Cache Check, Single-Flight, Hybrid RAG, HITL & FinOps)

```mermaid
sequenceDiagram
    autonumber
    actor User as Mobile/Web User
    participant PWA as Vercel Next.js PWA (L1 IndexedDB)
    participant API as Spring Boot 4 Harness (OCI)
    participant Redis as Redis L2 Cache (OCI)
    participant AI as Vision/LLM Provider
    participant Rules as Deterministic Rule Engine
    participant DB as Supabase (PostgreSQL + pgvector)

    User->>PWA: Captures product label + optional question
    PWA->>PWA: Compress WebP + compute client dHash
    PWA->>L1: Check L1 IndexedDB (dHash + ruleVersion)
    alt L1 Hit
        PWA-->>User: Instant render (< 15ms, 0 network pings)
    else L1 Miss
        PWA->>API: POST /api/v1/scans/analyze (image + ruleVersion)
        API->>API: Input Guardrail (MIME, size, prompt-injection sanitize)
        API->>Redis: GET extract:{dHash}
        alt L2 Extraction Hit
            Redis-->>API: Cached structured nutrition & ingredients JSON
        else L2 Extraction Miss
            API->>Redis: SET lock:extract:{dHash} NX PX 15000 (Single-Flight)
            API->>AI: Vision Extraction Call (Strict JSON Schema)
            AI-->>API: Raw ingredients, macros, field-level confidence
            API->>Redis: SETEX extract:{dHash} (TTL 7d) & DEL lock
        end

        alt Low Confidence Field (e.g., sugar_g confidence < 0.82)
            API-->>PWA: HTTP 202 PENDING_VERIFICATION (fields + confidence)
            PWA-->>User: Show HITL inline confirmation badge
            User->>PWA: Confirms/edits sugar value
            PWA->>API: POST /api/v1/scans/{id}/confirm
        end

        API->>Redis: GET verdict:{itemHash}:rv:{ruleVersion}:pv:{promptVersion}
        alt L2 Verdict Hit
            Redis-->>API: Cached Verdict + Explanation
        else L2 Verdict Miss
            API->>Rules: Evaluate hard thresholds, allergens & Nutri-delta
            Rules-->>API: Deterministic Status (PASS / WARN / FAIL) + triggered rules
            API->>DB: pgvector similarity search for flagged additives/E-numbers
            DB-->>API: Top-K regulatory & additive context chunks
            API->>AI: Query Router -> Generate concise explanation grounded in Rules + RAG
            AI-->>API: Grounded natural-language summary
            API->>Redis: SETEX verdict:{itemHash}:rv:{ruleVersion}:pv:{promptVersion} (TTL 24h)
        end

        API->>DB: Async persist Scan, Audit Trace, Token Cost & Latency
        API-->>PWA: HTTP 200 Final Verdict + Trace Telemetry
        PWA->>PWA: Save to L1 IndexedDB
        PWA-->>User: Render Verdict, Rule Breakdown & Telemetry Drawer
    end
```

### 5.2 Rule Update & Zero-Cost Cache Invalidation Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant PWA as Vercel PWA (L1)
    participant API as Spring Boot 4 (OCI)
    participant Redis as Redis (OCI)
    participant DB as Supabase PG

    User->>PWA: Updates max sugar threshold (15g -> 5g)
    PWA->>API: PUT /api/v1/profile/rules
    API->>DB: Increment user.rule_version (v4 -> v5) & save rules
    DB-->>API: Committed rule_version = 5
    API->>Redis: SET user:{id}:rule_version 5
    API-->>PWA: HTTP 200 { ruleVersion: 5, rules: [...] }
    PWA->>PWA: Update local ruleVersion = 5 (old L1 keys auto-bypassed)
    Note over PWA,Redis: Next scan automatically uses rv:5 key; old rv:4 keys expire via TTL.
```

---

## 6. Database Schema (Supabase PostgreSQL + `pgvector`)

```sql
-- Enable pgvector extension in Supabase
create extension if not exists vector;

-- 1. User Dietary & Safety Profiles
create table user_profiles (
    user_id uuid primary key references auth.users(id) on delete cascade,
    rule_version int not null default 1,
    max_sugar_per_100g numeric(6,2) default 10.00,
    max_salt_per_100g numeric(6,2) default 1.50,
    excluded_ingredients text[] default '{}',
    dietary_tags text[] default '{}',
    updated_at timestamptz not null default now()
);

-- 2. Reference Knowledge Base for Additives / E-Numbers (Hybrid RAG)
create table additive_knowledge (
    id bigserial primary key,
    code varchar(32) not null unique,          -- e.g., 'E250', 'E621', 'MALTODEXTRIN'
    canonical_name text not null,
    risk_tier varchar(16) not null,            -- 'LOW', 'MODERATE', 'HIGH'
    summary text not null,
    source_citation text not null,
    embedding vector(1536) not null,
    updated_at timestamptz not null default now()
);

create index on additive_knowledge using hnsw (embedding vector_cosine_ops);

-- 3. Scan History & Deterministic + AI Verdicts
create table label_scans (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    canonical_item_hash varchar(64) not null,
    product_name text,
    extracted_nutrition jsonb not null,
    extracted_ingredients text[] not null,
    ocr_confidence numeric(4,3) not null,
    hitl_verified boolean not null default false,
    deterministic_status varchar(16) not null, -- 'PASS', 'WARN', 'FAIL'
    triggered_rules jsonb not null default '[]',
    ai_explanation text not null,
    rule_version int not null,
    created_at timestamptz not null default now()
);

create index idx_label_scans_user_created on label_scans(user_id, created_at desc);

-- 4. SWARC4AI Observability, Audit & FinOps Telemetry
create table ai_audit_logs (
    id uuid primary key default gen_random_uuid(),
    scan_id uuid references label_scans(id) on delete set null,
    user_id uuid not null,
    route_taken varchar(32) not null,          -- 'L2_CACHE_HIT', 'FAST_PATH', 'REASONING_PATH'
    model_id varchar(64) not null,
    prompt_version varchar(32) not null,
    cache_status varchar(24) not null,         -- 'HIT_EXTRACT', 'HIT_VERDICT', 'MISS'
    latency_ms int not null,
    prompt_tokens int not null default 0,
    completion_tokens int not null default 0,
    estimated_cost_usd numeric(10,6) not null default 0,
    user_feedback smallint,                    -- 1 = thumbs up, -1 = thumbs down, null = none
    feedback_note text,
    created_at timestamptz not null default now()
);
```

---

## 7. Visual Design & Motion Specification

### 7.1 Color Palette & Surface Hierarchy

> **As built:** the shipped product uses a lime signal (`#A0F110`) instead of amber, with a light and a dark theme. The live token table is in [§9.7](#97-design-system-as-built). The palette below is the original brief.

- **Primary Canvas:** `#09090B` (Deep Obsidian) & `#111114` (Elevated Architectural Panel)
- **Structural Borders:** `1px solid rgba(255, 255, 255, 0.08)` with crisp corner tick marks (`+`) on cards
- **Primary Text:** `#FAFAFA` (High-contrast off-white)
- **Secondary / Metadata Text:** `#A1A1AA` (Technical slate)
- **Signal Accents:**
  - Engineering Electric Amber / Signal Orange: `#F97316` (CTAs, active telemetry badges, section indices)
  - Deterministic Pass: `#10B981`
  - Warning / HITL Gate: `#F59E0B`
  - Rule Violation / Fail: `#EF4444`

### 7.2 Typography & Layout Rhythm
- **Display Headings:** `Space Grotesk` or `Plus Jakarta Sans` (`font-weight: 700`, tight tracking `-0.03em`, bold editorial statements like *"Own your label data. Deterministically verified."*).
- **Body Copy:** `Inter` (`16px`–`18px`, relaxed line height, zero marketing fluff).
- **Telemetry, Hashes, Numbers & Section Indices:** `JetBrains Mono` (`01`, `02`, `03`, `L2 CACHE HIT · 11ms`, `$0.0004`, `CONFIDENCE 0.96`).
- **Numbered Architectural Sections:**
  - `01 // LIVE SCANNER` — Camera capture, drag-and-drop label upload, instant rule profile switcher.
  - `02 // DETERMINISTIC VERDICT` — Hard rule checks (`Sugar`, `Sodium`, `Excluded Additives`), HITL confidence bar, grounded AI breakdown.
  - `03 // ARCHITECTURE & TELEMETRY` — Real-time visualization of L1/L2 cache hit rate, Redis key inspector, model route, latency waterfall, and FinOps cost per scan.
  - `04 // HOW THE HARNESS WORKS` — 4 numbered engineering phases (`01 Extract & Sanitize` $\rightarrow$ `02 Canonical Cache` $\rightarrow$ `03 Rule Engine` $\rightarrow$ `04 Grounded Synthesis`).

### 7.3 Motion & Dynamic Interactions (Framer Motion)
- **Infinite Kinetic Marquee Ticker** below the hero:
  `DETERMINISTIC RULES FIRST ✦ ZERO HALLUCINATED THRESHOLDS ✦ L1/L2 CANONICAL CACHE ✦ SPRING BOOT 4 RUNTIME ✦ SUPABASE PGVECTOR ✦ FINOPS OBSERVABILITY ✦`
- **Staggered Masked Line Reveals** on hero headlines (`y: 40 -> 0`, `opacity: 0 -> 1`, cubic-bezier `[0.16, 1, 0.3, 1]`).
- **Interactive Telemetry Drawer / Pipeline Stepper:** Live step-by-step highlight as a scan passes through `Guardrail -> Redis L2 -> Rule Engine -> Hybrid RAG -> Verdict`.
- **Tactile Magnetic Buttons & Micro-Grid Hover:** Subtle radial spotlight tracking cursor across architectural cards (`1px` border illumination).

---

## 8. Monorepo Structure (Claude Code Ready)

```text
labellens-ai/
├── README.md                          # This System Design & Architecture Blueprint
├── CLAUDE.md                          # Execution rules & coding standards for Claude Code
├── docker-compose.yml                 # Local & OCI production stack (Spring Boot 4 + Redis 7)
├── frontend/                          # Vercel Next.js 15+ (App Router, Tailwind, Framer Motion, PWA)
│   ├── src/
│   │   ├── app/                       # Editorial landing + live scanner + telemetry dashboard
│   │   ├── components/
│   │   │   ├── motion/                # KineticMarquee, MaskedReveal, SpotlightCard
│   │   │   ├── scanner/               # CameraCapture, ImageCompressor, HitlVerificationModal
│   │   │   └── telemetry/             # PipelineVisualizer, CacheInspector, FinOpsMetrics
│   │   └── lib/
│   │       ├── l1-cache.ts            # IndexedDB canonical cache + offline history
│   │       └── dhash.ts               # Client-side perceptual image hashing
└── backend/                           # Oracle OCI Spring Boot 4 (Java 21+, Virtual Threads)
    ├── Dockerfile                     # Multi-stage GraalVM / JRE slim ARM64 build
    └── src/main/java/com/labellens/
        ├── runtime/                   # AgentRuntimeHarness, InputGuardrail, SchemaValidator
        ├── routing/                   # QueryRouterService (Fast vs Reasoning)
        ├── cache/                     # LayeredCacheService, SingleFlightLock, CanonicalHasher
        ├── domain/                    # DeterministicRuleEngine, NutritionProfile, Verdict
        ├── rag/                       # SupabaseVectorService, HybridAdditiveRetriever
        └── telemetry/                 # FinOpsAuditLogger, FeedbackController
```

---

## 9. As-Built Extensions (December 2026)

Sections 1–8 are the original blueprint. This section documents what is live at
**https://ll-three-tau.vercel.app**: the parts added on top of the blueprint, with
diagrams and the reasoning behind each decision.

### 9.1 Production Topology

```mermaid
flowchart LR
    subgraph Phone["Browser / Phone (Next.js 16 PWA on Vercel)"]
        Cam["Barcode camera<br/>(BarcodeDetector + ZXing WASM)"]
        OCR["Tesseract.js LSTM<br/>(on-device label reader)"]
        Eng["Rule engine (TS)<br/>allergens · avoid · fat · Nutri-Score"]
        IDB[("IndexedDB L1<br/>200 scans + rule profile")]
        LS[("localStorage<br/>report draft · categories · notes")]
    end

    subgraph Vercel["Vercel serverless routes (/api/*)"]
        Signup["/api/auth/signup · verify · resend"]
        Learn["/api/products/learn"]
    end

    subgraph OCI["OCI VM (Docker, project labellens)"]
        API["Spring Boot 4 harness<br/>AI scan · telemetry · profile"]
        Redis[("Redis 7 L2")]
    end

    subgraph Supa["Supabase (eu-central-1)"]
        Auth["Auth (ES256 JWT)"]
        DB[("Postgres + RLS<br/>app_users · categories · reports<br/>products · product_categories<br/>signup_codes · label_scans")]
    end

    OFF[("Open Food Facts<br/>4M+ products, ODbL")]
    Claude["Anthropic Claude<br/>(paid API key, optional)"]

    Cam --> OFF --> Eng
    OCR --> Eng
    Eng --> IDB
    Eng -- "after each barcode scan" --> Learn --> OFF
    Learn -- "rpc learn_product (service role)" --> DB
    Phone -- "photo, no barcode" --> API --> Claude
    API <--> Redis
    API -- "JWT verified (ES256)" --> Auth
    Phone <-- "supabase-js + RLS" --> DB
    Signup -- "admin API (service role)" --> Auth
```

**Why this split:** the barcode path never needs our servers: lookup (Open Food
Facts), evaluation (TypeScript rule engine) and history (IndexedDB) all run in the
browser, so the common case is free, fast and works with a sleeping backend.
Servers are only involved for things that need a secret: creating accounts,
writing to the shared product base and calling the paid AI model.

### 9.2 How a Recommendation Is Produced (four layers)

```mermaid
flowchart TB
    L1["L1 · Neural network on the phone<br/>Tesseract LSTM reads nutrition table + ingredients<br/>languages picked from the user's country"]
    L2["L2 · AI model (Anthropic Claude, paid key)<br/>reads hard labels, understands ingredients/E-numbers,<br/>writes the plain-language explanation"]
    L3["L3 · Knowledge base that grows<br/>every barcode scan upserts the product with category,<br/>nutrients and an 8-dim feature vector"]
    L4["L4 · Deterministic rules decide<br/>user limits, allergies, diet, avoid-list, Nutri-Score<br/>→ Preporučeno / Oprezno / Ne preporučuje se"]
    L1 --> L4
    L2 --> L4
    L3 --> L4
    L4 --> Out["Recommendation + every reason shown<br/>(measured value vs. the user's limit)"]
```

The UI wording is **"Preporuka" (recommendation)**, not "verdict": PASS = *Preporučeno*,
WARN = *Oprezno*, FAIL = *Ne preporučuje se*.

**Honest scope of "learning":** the Claude model is not retrained by scans. What grows
is the product knowledge base (L3). It gives the rules, the swap finder and future ML
models more data to work with.

### 9.3 Product Knowledge Base (ML-ready)

```mermaid
erDiagram
    product_categories ||--o{ product_categories : "parent_id (level 0 → 1)"
    product_categories ||--o{ products : "category_id"
    product_categories {
        serial id PK
        text slug UK
        int parent_id FK
        text name_sr
        text name_en
        text off_tag "matching Open Food Facts tag"
        smallint level "0 top · 1 sub"
    }
    products {
        text barcode PK
        text name
        text brand
        int category_id FK
        text_array categories_tags
        text_array countries
        jsonb nutrition "per 100 g"
        char nutriscore
        smallint nova
        text_array allergens
        text_array additives
        real_array features "8-dim normalised vector"
        text source "seed | scan"
        int scan_count
    }
```

- **Taxonomy:** 10 top categories × 38 subcategories (Dairy → Yogurts, Cheeses…; Drinks → Soft drinks, Juices…), each mapped to an Open Food Facts tag.
- **Seed:** 948 products (≈30 most popular per subcategory). Poultry and baby food returned nothing from Open Food Facts at seed time and fill up through scans.
- **Feature vector:** `[kcal/900, fat/100, sat/100, carbs/100, sugar/100, fibre/100, protein/100, salt/10]`, clipped to 0–1. It is ready for cosine-similarity swaps, clustering and supervised models (labels: category, Nutri-Score, NOVA).
- **Growth:** `POST /api/products/learn {barcode}`. The server re-fetches the product itself, so clients cannot inject data. It then calls `learn_product(jsonb)` (SECURITY DEFINER, service role only), which upserts the row, files it under the most specific matching subcategory and increments `scan_count`.
- **Access:** RLS lets everyone read; only the server writes.

### 9.4 Accounts, Roles & Row-Level Security

```mermaid
flowchart LR
    U["user<br/>scan · own reports"] --> A["analyst<br/>+ read all team reports"] --> AD["admin<br/>+ categories · roles"]
```

| Table | Read | Write |
| :--- | :--- | :--- |
| `app_users` | self; admin/analyst all | self (name); admin (role, never own) |
| `categories` | everyone | admin |
| `reports` | owner; admin/analyst all | insert own; update/delete owner or admin |
| `products`, `product_categories` | everyone | server only (`learn_product`) |
| `signup_codes` | nobody (RLS, no policy) | server only |

Roles are checked inside Postgres by `my_role()` (SECURITY DEFINER), so the UI can never grant itself rights. A trigger, `guard_role_change`, blocks self-promotion.

### 9.5 Reports (multi-product, printable)

```mermaid
flowchart LR
    Scan["Scan / recent list"] -- "Dodaj u izveštaj · Dodaj sve" --> Draft[("Draft<br/>localStorage, max 40")]
    Draft --> View["/report"]
    View --> Score["Basket score 0–100<br/>(mean of item scores)"]
    View --> Buckets["Buy · Limit · Avoid<br/>+ most frequent problems"]
    View --> Swaps["Smart swaps<br/>same category, country first,<br/>category overlap ≥ 0.4, energy sanity check"]
    View --> Out1["Print A4 (branded)"]
    View --> Out2["CSV for Excel (; + BOM)"]
    View -- "signed in" --> Saved[("public.reports")]
    Saved -- "?id=…  copy link" --> Shared["Read-only view"]
```

**Program and category:** a report belongs to the program that is open (switchable on the report page). Inside it, "By category" groups by the user's own categories from Recent scans, read live through the scan's `clientHash`, so changing a category in either place changes both. Saved reports freeze the category name and colour.

**Item score:** fits 80–100, borderline 45–75, avoid 0–40, lower inside the band for each extra problem. This keeps the number and the recommendation from ever contradicting each other.

**Swap guard:** open data is noisy (a hot sauce tagged as a sweet spread). A swap must:
- share the comparison category and ≥ 40 % of the category path;
- have at least 35 % of the original product's energy.

**Phone layout:** each product is a card, not a wide table row.

**Print:** always white, even from dark mode:
- dark header band with logo and a verdict-coloured stripe;
- traffic-light cells and a branded footer;
- options for photos, reasons, swaps and compact layout.

### 9.6 Recent Scans Workspace (device-only CRUD)

| Capability | Where it lives |
| :--- | :--- |
| Up to 200 products, one card per product (newest evaluation wins) | IndexedDB `scans` |
| Search (name, brand, barcode, note), sort (newest, oldest, A–Z, problems first), filter by recommendation or favourites | in memory |
| User categories: create, rename, recolour, delete (defaults: Doručak, Grickalice, Pića, Za decu) | localStorage `ll-collections` |
| Per product: favourite, own name, note, category, add to report, delete | localStorage meta keyed by `clientHash` |
| Bulk: select all, add to report, move to category, delete; clear whole list | both |
| Add: camera, typed barcode, label photo | scanner |
| **Programs** ("Kućna kupovina", "Za mamu"…): create, rename, recolour, delete, switch, move products between them; new scans land in the open program | localStorage `ll-collections` (`spaces`, `active`) |
| **One report per program**: Main uses `ll-report`, every other program `ll-report:<id>`; the title defaults to the program name | localStorage |

**Why device-only:** history is personal and must work offline in a shop aisle, so nothing leaves the phone. Only the anonymous product data feeds the shared knowledge base (§9.3).

> **Update:** signed in, history now also syncs to the account and to shared family programs (§9.9). Signed out it stays on the device, as described here.

### 9.7 Design System (as built)

| Token | Light | Dark | Use |
| :--- | :--- | :--- | :--- |
| `--canvas` | `#ECEEF1` | `#08090B` | page |
| `--panel` / `--panel-2` | `#F6F7F8` / `#E2E5E9` | `#0F1114` / `#15181C` | cards, inputs |
| `--ink` / `-dim` / `-faint` | `#0F1113` / `#5C626B` / `#8A8F98` | `#EDEDE4` / `#A1A1AA` / `#63636B` | text |
| `--signal` | `#A0F110` | `#A0F110` | primary action, focus, lens glow |
| `--signal-ink` | `#4F7A00` | `#A0F110` | lime text readable on the background |
| `--pass` / `--warn` / `--fail` | `#059669` / `#B45309` / `#DC2626` | `#10B981` / `#F59E0B` / `#EF4444` | Preporučeno / Oprezno / Ne preporučuje se |
| Nutri-Score A–E | `#038141` `#85BB2F` `#FECB02` `#EE8100` `#E63E11` | same | official colours |

**Type**
- Space Grotesk 500/700 for display;
- Inter for body;
- JetBrains Mono for numbers, indices and telemetry.

**Shapes**
- pills (`rounded-full`) for actions;
- `rounded-2xl` for cards;
- glass surfaces (`--glass` + `backdrop-blur`) for floating UI.

**Motion** (motion/react, ease `[0.16, 1, 0.3, 1]`)
- **Label streams:** a canvas of particle lines converging on the lens. It is configurable via `focus {x, y, mx, my}`, used full-screen on login and in the hero.
- **Masked line reveals**, a kinetic marquee and staggered menus.
- **Score ring:** animated `strokeDashoffset`.
- **One action button:** a single round lime FAB bottom-right that fans out into Scan barcode · Report · Print · Sign in, with a pulse ring and a report-count badge.

**Language:** Serbian is the primary UI, English the secondary. Copy is plain and non-technical: *"Saznaj strukturu i kvalitet proizvoda."* Every key exists in both dictionaries; this is enforced by TypeScript.

### 9.8 Migrations

| File | Adds |
| :--- | :--- |
| `001_init.sql` | profiles, additive knowledge (pgvector), scans, audit logs |
| `002_roles_reports.sql` | `app_users`, roles, `my_role()`, `categories`, `reports`, RLS |
| `003_signup_codes.sql` | hashed e-mail codes (server-only) |
| `004_products_taxonomy.sql` | `product_categories` (10 + 38), `products` with feature vector |
| `005_learn_product.sql` | `learn_product(jsonb)` upsert + categorisation, service role only |
| `006_sync_programs.sql` | account sync: `programs`, `program_items`, `program_members`, invites, `user_state`, Realtime |
| `007_receipts_community.sql` | fiscal receipts, shelf prices, `latest_prices`, community product submissions (auto-approved on a second matching label) |
| `008_analytics.sql` | `analytics_overview(weeks)` for analysts |
| `009_recalls_alerts.sql` | recalls, per-user alerts, push subscriptions, recall matching and label-change triggers |
| `010_coach.sql` | nutritionist role, consent invites, client overview, notes, assigned rules |
| `011_drop_rasff.sql` | recalls come only from analysts (no external feed) |

### 9.9 Features Added in December 2026

```mermaid
flowchart LR
    subgraph Device["Phone / browser"]
        Cat[("Offline catalog<br/>~5,500 Serbian products<br/>IndexedDB")]
        Eng["Rule engine + Nutri-Score estimate"]
        Voice["Spoken verdict<br/>(speechSynthesis)"]
        Glu["Blood-glucose curve<br/>(estimate)"]
    end
    subgraph Vercel["Vercel routes"]
        Rec["/api/receipt<br/>(suf.purs.gov.rs)"]
        Cron["/api/cron/weekly · /api/cron/alerts"]
    end
    subgraph Supa["Supabase"]
        RT["Realtime<br/>program sync · live trip presence + broadcast"]
        DB[("programs · prices · recalls · alerts · coach")]
    end
    Cat --> Eng --> Voice
    Eng --> Glu
    Rec --> DB
    Cron --> DB
    Device <--> RT <--> DB
```

| Feature | How it works | Cost |
| :--- | :--- | :--- |
| Account sync and shared programs | Scans, categories, rules and lists sync through `programs` / `program_items`; family members join a program by invite link and see changes live (Realtime). | free |
| Fiscal receipts | The QR code on a Serbian fiscal receipt opens the public `suf.purs.gov.rs` record; lines are matched to products and prices are stored per store. | free (line clean-up uses a small model) |
| Community product base | A label typed or photographed by a user becomes public once a second person submits matching values, or an analyst approves it. | free |
| Household | Profiles for each family member (diabetes, kids, pregnancy, …); every product is judged for each of them. | free |
| Shopping list | Per program, typed or dictated; scanning a product ticks off its item and warns when it fails the rules. | free |
| Live shopping | In a shared program anyone can start a trip: Realtime presence shows who is in the store, every scan appears for the others at once (broadcast), with per-member warnings and a price estimate from receipts. | free |
| Weekly overview | Share of products that fit the rules, 8-week trend, goal and streak; optional Monday e-mail. | free (the optional note uses a small model) |
| Recalls and alerts | Analysts publish recalls; they are matched to people who scanned the product and sent as in-app and Web Push alerts; label changes are detected too. | free |
| Nutritionist portal | Coach role with consent-based invites, client overview, comments and assigned rules. | free (optional brief uses a model) |
| Nutri-Score on every product | The official Open Food Facts grade, otherwise estimated on the device from the label with the 2023 formula and marked as an estimate. | free |
| Offline catalog | `scripts/build-catalog.mjs` builds `public/catalog/rs.json` (Open Food Facts, ODbL; ~0.6 MB compressed). The app stores it in IndexedDB and answers known barcodes instantly, also without signal. | free |
| Spoken verdict | Store mode: the phone says the verdict, the main reasons, the Nutri-Score, sugar per serving and the best swap. | free |
| Blood-glucose curve | Glycaemic index and load estimated from carbs, sugar, fibre, protein and fat; an animated curve for one portion next to the best swap. Illustrative, not medical advice. | free |

**Turned off to save cost:** the AI shopping assistant (the endpoint answers 410
unless `LABELLENS_ASSISTANT_ENABLED=true`) and the EU RASFF import.
