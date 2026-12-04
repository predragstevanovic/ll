-- ════════════════════════════════════════════════════════════════════
-- LabelLens AI — 001_init.sql
-- Supabase PostgreSQL 16 + pgvector. Idempotent: safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ─── 1. User dietary & safety profiles ──────────────────────────────
create table if not exists public.user_profiles (
    user_id              uuid primary key references auth.users(id) on delete cascade,
    rule_version         int          not null default 1,
    max_sugar_per_100g   numeric(6,2) default 10.00,
    max_salt_per_100g    numeric(6,2) default 1.50,
    max_sat_fat_per_100g numeric(6,2) default 5.00,
    excluded_ingredients text[]       not null default '{}',
    dietary_tags         text[]       not null default '{}',
    updated_at           timestamptz  not null default now()
);

-- Any change to a rule column bumps rule_version atomically → old verdict
-- cache keys (verdict:{hash}:rv:{n}:pv:{p}) are bypassed and expire via TTL.
create or replace function public.bump_rule_version()
returns trigger language plpgsql as $$
begin
    if (new.max_sugar_per_100g,   new.max_salt_per_100g, new.max_sat_fat_per_100g,
        new.excluded_ingredients, new.dietary_tags)
       is distinct from
       (old.max_sugar_per_100g,   old.max_salt_per_100g, old.max_sat_fat_per_100g,
        old.excluded_ingredients, old.dietary_tags)
    then
        new.rule_version := old.rule_version + 1;
    end if;
    new.updated_at := now();
    return new;
end $$;

drop trigger if exists trg_bump_rule_version on public.user_profiles;
create trigger trg_bump_rule_version
    before update on public.user_profiles
    for each row execute function public.bump_rule_version();

-- Auto-create a profile with defaults on signup.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    insert into public.user_profiles (user_id) values (new.id) on conflict do nothing;
    return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- ─── 2. Additive / E-number knowledge base (Hybrid RAG) ─────────────
-- embedding is nullable: rows are seeded as text, the backend embedding
-- job fills vectors. HNSW ignores NULLs.
create table if not exists public.additive_knowledge (
    id              bigserial primary key,
    code            varchar(32) not null unique,
    canonical_name  text        not null,
    risk_tier       varchar(16) not null check (risk_tier in ('LOW','MODERATE','HIGH')),
    summary         text        not null,
    source_citation text        not null,
    embedding       vector(1536),
    updated_at      timestamptz not null default now()
);

create index if not exists idx_additive_embedding
    on public.additive_knowledge using hnsw (embedding vector_cosine_ops);

create or replace function public.match_additives(
    query_embedding vector(1536),
    match_count     int   default 5,
    min_similarity  float default 0.75
)
returns table (code varchar, canonical_name text, risk_tier varchar,
               summary text, source_citation text, similarity float)
language sql stable as $$
    select a.code, a.canonical_name, a.risk_tier, a.summary, a.source_citation,
           1 - (a.embedding <=> query_embedding) as similarity
    from public.additive_knowledge a
    where a.embedding is not null
      and 1 - (a.embedding <=> query_embedding) >= min_similarity
    order by a.embedding <=> query_embedding
    limit match_count;
$$;

-- ─── 3. Scan history & verdicts ─────────────────────────────────────
create table if not exists public.label_scans (
    id                    uuid primary key default gen_random_uuid(),
    user_id               uuid not null references auth.users(id) on delete cascade,
    canonical_item_hash   varchar(64)  not null,
    product_name          text,
    extracted_nutrition   jsonb        not null,
    extracted_ingredients text[]       not null,
    ocr_confidence        numeric(4,3) not null,
    hitl_verified         boolean      not null default false,
    deterministic_status  varchar(16)  not null check (deterministic_status in ('PASS','WARN','FAIL')),
    triggered_rules       jsonb        not null default '[]',
    ai_explanation        text         not null,
    rule_version          int          not null,
    created_at            timestamptz  not null default now()
);

create index if not exists idx_label_scans_user_created
    on public.label_scans (user_id, created_at desc);

-- ─── 4. Observability, audit & FinOps telemetry ─────────────────────
create table if not exists public.ai_audit_logs (
    id                 uuid primary key default gen_random_uuid(),
    scan_id            uuid references public.label_scans(id) on delete set null,
    user_id            uuid not null,
    route_taken        varchar(32)   not null,  -- L2_CACHE_HIT | FAST_PATH | REASONING_PATH
    model_id           varchar(64)   not null,
    prompt_version     varchar(32)   not null,
    rule_version       int           not null,
    cache_status       varchar(24)   not null,  -- HIT_EXTRACT | HIT_VERDICT | MISS
    latency_ms         int           not null,
    cache_ms           int           not null default 0,
    llm_ms             int           not null default 0,
    db_ms              int           not null default 0,
    prompt_tokens      int           not null default 0,
    completion_tokens  int           not null default 0,
    estimated_cost_usd numeric(10,6) not null default 0,
    user_feedback      smallint check (user_feedback in (-1, 1)),
    feedback_note      text,
    created_at         timestamptz   not null default now()
);

create index if not exists idx_audit_user_created on public.ai_audit_logs (user_id, created_at desc);

-- ─── 5. Row Level Security ──────────────────────────────────────────
-- The Spring Boot backend uses the service role (bypasses RLS).
-- Browser clients with the publishable key see only their own rows.
alter table public.user_profiles      enable row level security;
alter table public.label_scans        enable row level security;
alter table public.ai_audit_logs      enable row level security;
alter table public.additive_knowledge enable row level security;

drop policy if exists "own profile read"   on public.user_profiles;
drop policy if exists "own profile update" on public.user_profiles;
drop policy if exists "own scans read"     on public.label_scans;
drop policy if exists "own audit read"     on public.ai_audit_logs;
drop policy if exists "additives public"   on public.additive_knowledge;

create policy "own profile read"   on public.user_profiles for select using (auth.uid() = user_id);
create policy "own profile update" on public.user_profiles for update using (auth.uid() = user_id);
create policy "own scans read"     on public.label_scans   for select using (auth.uid() = user_id);
create policy "own audit read"     on public.ai_audit_logs for select using (auth.uid() = user_id);
create policy "additives public"   on public.additive_knowledge for select using (true);

-- ─── 6. Seed: common additives / E-numbers ──────────────────────────
insert into public.additive_knowledge (code, canonical_name, risk_tier, summary, source_citation) values
 ('E102',  'Tartrazine',            'MODERATE', 'Synthetic azo dye (yellow). One of the "Southampton six"; EU products must carry the warning "may have an adverse effect on activity and attention in children".', 'Regulation (EC) No 1333/2008, Annex V'),
 ('E104',  'Quinoline Yellow',      'MODERATE', 'Synthetic dye (yellow). Southampton-six colour with mandatory EU hyperactivity warning label.', 'Regulation (EC) No 1333/2008, Annex V'),
 ('E110',  'Sunset Yellow FCF',     'MODERATE', 'Synthetic azo dye (orange). Southampton-six colour with mandatory EU hyperactivity warning label.', 'Regulation (EC) No 1333/2008, Annex V'),
 ('E122',  'Carmoisine',            'MODERATE', 'Synthetic azo dye (red). Southampton-six colour with mandatory EU hyperactivity warning label.', 'Regulation (EC) No 1333/2008, Annex V'),
 ('E124',  'Ponceau 4R',            'MODERATE', 'Synthetic azo dye (red). Southampton-six colour with mandatory EU hyperactivity warning label.', 'Regulation (EC) No 1333/2008, Annex V'),
 ('E129',  'Allura Red AC',         'MODERATE', 'Synthetic azo dye (red). Southampton-six colour with mandatory EU hyperactivity warning label.', 'Regulation (EC) No 1333/2008, Annex V'),
 ('E150D', 'Sulphite Ammonia Caramel', 'MODERATE', 'Class IV caramel colour; can contain 4-methylimidazole (4-MEI) formed during manufacture.', 'EFSA Journal 2011;9(3):2004'),
 ('E171',  'Titanium Dioxide',      'HIGH',     'White pigment. No longer authorised as a food additive in the EU since 2022 after EFSA could not rule out genotoxicity.', 'Commission Regulation (EU) 2022/63; EFSA Journal 2021;19(5):6585'),
 ('E202',  'Potassium Sorbate',     'LOW',      'Preservative (mould and yeast inhibitor). Generally well tolerated at permitted levels.', 'EFSA Journal 2015;13(6):4144'),
 ('E211',  'Sodium Benzoate',       'MODERATE', 'Preservative. In acidic drinks with ascorbic acid (E300) it can form trace benzene under heat/light.', 'EFSA Journal 2016;14(3):4433'),
 ('E220',  'Sulphur Dioxide',       'MODERATE', 'Preservative/antioxidant. Sulphites above 10 mg/kg must be declared as an allergen; can trigger asthma in sensitive people.', 'Regulation (EU) No 1169/2011, Annex II'),
 ('E250',  'Sodium Nitrite',        'HIGH',     'Curing salt for processed meat. Can form nitrosamines; processed meat is classified by IARC as Group 1 carcinogen.', 'EFSA Journal 2017;15(6):4786; IARC Monographs Vol. 114'),
 ('E300',  'Ascorbic Acid',         'LOW',      'Vitamin C, used as an antioxidant.', 'EFSA Journal 2015;13(5):4087'),
 ('E320',  'Butylated Hydroxyanisole (BHA)', 'HIGH', 'Synthetic antioxidant. Classified by IARC as Group 2B (possibly carcinogenic to humans).', 'IARC Monographs Vol. 40; EFSA Journal 2011;9(10):2392'),
 ('E321',  'Butylated Hydroxytoluene (BHT)', 'MODERATE', 'Synthetic antioxidant used in fats and oils; EFSA ADI 0.25 mg/kg bw/day.', 'EFSA Journal 2012;10(3):2588'),
 ('E322',  'Lecithins',             'LOW',      'Emulsifier, usually from soy or sunflower. Soy-derived lecithin is relevant for soy allergy.', 'EFSA Journal 2017;15(4):4742'),
 ('E330',  'Citric Acid',           'LOW',      'Acidity regulator naturally present in citrus fruit.', 'Regulation (EC) No 1333/2008'),
 ('E407',  'Carrageenan',           'MODERATE', 'Seaweed-derived thickener. EFSA asked for more data, notably for infant formula use.', 'EFSA Journal 2018;16(4):5238'),
 ('E412',  'Guar Gum',              'LOW',      'Plant-based thickener; may cause bloating at high intake.', 'EFSA Journal 2017;15(2):4669'),
 ('E415',  'Xanthan Gum',           'LOW',      'Fermentation-derived thickener and stabiliser.', 'EFSA Journal 2017;15(7):4909'),
 ('E433',  'Polysorbate 80',        'MODERATE', 'Synthetic emulsifier. Animal studies link dietary emulsifiers to gut microbiota changes.', 'EFSA Journal 2015;13(7):4152'),
 ('E466',  'Carboxymethyl Cellulose', 'MODERATE', 'Cellulose-derived thickener. Animal and early human studies suggest effects on gut microbiota.', 'EFSA Journal 2018;16(1):5047'),
 ('E471',  'Mono- and Diglycerides of Fatty Acids', 'LOW', 'Emulsifier; may be derived from animal fat, relevant for vegan/halal diets.', 'EFSA Journal 2017;15(11):5045'),
 ('E621',  'Monosodium Glutamate',  'LOW',      'Flavour enhancer. EFSA set a group ADI of 30 mg/kg bw/day for glutamates.', 'EFSA Journal 2017;15(7):4910'),
 ('E950',  'Acesulfame K',          'LOW',      'Non-nutritive sweetener; EFSA ADI 15 mg/kg bw/day.', 'EFSA Journal 2025 re-evaluation; SCF 2000'),
 ('E951',  'Aspartame',             'MODERATE', 'Sweetener. IARC Group 2B (2023); JECFA kept ADI 40 mg/kg bw. Contains phenylalanine — must be avoided with PKU.', 'IARC Monographs Vol. 134; JECFA 2023; EFSA Journal 2013;11(12):3496'),
 ('E955',  'Sucralose',             'LOW',      'Non-nutritive sweetener; heating at high temperatures is under study.', 'SCF 2000; EFSA ADI 15 mg/kg bw/day'),
 ('MALTODEXTRIN', 'Maltodextrin',   'LOW',      'Starch-derived carbohydrate with a high glycaemic index; relevant for blood-sugar-focused diets.', 'Codex Alimentarius STAN 175-1991')
on conflict (code) do update set
    canonical_name  = excluded.canonical_name,
    risk_tier       = excluded.risk_tier,
    summary         = excluded.summary,
    source_citation = excluded.source_citation,
    updated_at      = now();
