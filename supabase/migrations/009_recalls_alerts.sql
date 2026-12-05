-- ════════════════════════════════════════════════════════════════════
-- LabelLens — 009_recalls_alerts.sql
-- Recalls (entered by analysts from national notices, or imported daily
-- from the EU RASFF Window), personal alerts for people who have the
-- product in their programs, reformulation alerts when a product's label
-- changes, and Web Push subscriptions.
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.recalls (
    id            uuid primary key default gen_random_uuid(),
    source        text not null default 'manual' check (source in ('manual', 'rasff')),
    external_ref  text unique,
    title         text not null check (length(title) between 3 and 300),
    product_name  text,
    brand         text,
    barcodes      text[] not null default '{}',
    reason        text,
    risk          text,
    country       text,
    url           text,
    published_at  timestamptz not null default now(),
    created_by    uuid references auth.users(id) on delete set null,
    created_at    timestamptz not null default now()
);
create index if not exists recalls_published on public.recalls (published_at desc);
alter table public.recalls enable row level security;
drop policy if exists "recalls read" on public.recalls;
create policy "recalls read" on public.recalls for select using (true);
drop policy if exists "recalls write" on public.recalls;
create policy "recalls write" on public.recalls for all
    using (public.my_role() in ('admin', 'analyst')) with check (public.my_role() in ('admin', 'analyst'));
grant select on public.recalls to anon, authenticated;
grant insert, update, delete on public.recalls to authenticated;

create table if not exists public.alerts (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references auth.users(id) on delete cascade,
    kind        text not null check (kind in ('recall', 'reformulation')),
    recall_id   uuid references public.recalls(id) on delete cascade,
    barcode     text,
    program_id  uuid references public.programs(id) on delete set null,
    title       text not null,
    body        text,
    read_at     timestamptz,
    pushed_at   timestamptz,
    created_at  timestamptz not null default now(),
    unique (user_id, kind, recall_id, barcode)
);
create index if not exists alerts_user on public.alerts (user_id, created_at desc);
alter table public.alerts enable row level security;
drop policy if exists "alerts own" on public.alerts;
create policy "alerts own" on public.alerts for select using (user_id = auth.uid());
drop policy if exists "alerts mark read" on public.alerts;
create policy "alerts mark read" on public.alerts for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "alerts delete" on public.alerts;
create policy "alerts delete" on public.alerts for delete using (user_id = auth.uid());
grant select, update, delete on public.alerts to authenticated;

do $$ begin
    alter publication supabase_realtime add table public.alerts;
exception when duplicate_object then null; when undefined_object then null; end $$;

create table if not exists public.push_subscriptions (
    endpoint    text primary key,
    user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
    p256dh      text not null,
    auth        text not null,
    lang        text,
    created_at  timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push own" on public.push_subscriptions;
create policy "push own" on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Everyone who has a recalled product in a program they belong to gets an alert.
-- Barcode match first; without barcodes, the brand and the product name must both match.
create or replace function public.match_recall(p_recall uuid)
returns int language plpgsql security definer set search_path = public as $$
declare r public.recalls; n int;
begin
    select * into r from public.recalls where id = p_recall;
    if r.id is null then return 0; end if;
    with hits as (
        select distinct i.program_id, i.barcode
        from public.program_items i
        where (cardinality(r.barcodes) > 0 and i.barcode = any (r.barcodes))
           or (cardinality(r.barcodes) = 0 and r.brand is not null and r.product_name is not null
               and coalesce(i.scan->'product'->>'brand', '') ilike '%' || r.brand || '%'
               and coalesce(i.scan->>'productName', '') ilike '%' || r.product_name || '%')
    )
    insert into public.alerts (user_id, kind, recall_id, barcode, program_id, title, body)
    select distinct on (m.user_id, h.barcode) m.user_id, 'recall', r.id, h.barcode, h.program_id, r.title, r.reason
    from hits h join public.program_members m on m.program_id = h.program_id
    on conflict do nothing;
    get diagnostics n = row_count;
    return n;
end $$;
revoke all on function public.match_recall(uuid) from public, anon;
grant execute on function public.match_recall(uuid) to authenticated, service_role;

create or replace function public.recall_inserted()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    perform public.match_recall(new.id);
    return new;
end $$;
drop trigger if exists recalls_match on public.recalls;
create trigger recalls_match after insert or update of barcodes, brand, product_name on public.recalls
    for each row execute function public.recall_inserted();

-- A product's label changed (new sugar/salt/fat values): tell the people who have it.
create or replace function public.product_reformulated()
returns trigger language plpgsql security definer set search_path = public as $$
declare had boolean := (old.nutrition->>'sugarG') is not null or (old.nutrition->>'saltG') is not null;
begin
    if not had or public.labels_agree(old.nutrition, new.nutrition) then return new; end if;
    insert into public.alerts (user_id, kind, barcode, program_id, title, body)
    select distinct on (m.user_id) m.user_id, 'reformulation', new.barcode, i.program_id, new.name,
           format('sugar %s → %s g, salt %s → %s g, sat. fat %s → %s g (per 100 g)',
                  coalesce(old.nutrition->>'sugarG', '?'), coalesce(new.nutrition->>'sugarG', '?'),
                  coalesce(old.nutrition->>'saltG', '?'), coalesce(new.nutrition->>'saltG', '?'),
                  coalesce(old.nutrition->>'saturatedFatG', '?'), coalesce(new.nutrition->>'saturatedFatG', '?'))
    from public.program_items i join public.program_members m on m.program_id = i.program_id
    where i.barcode = new.barcode
    on conflict do nothing;
    return new;
end $$;
drop trigger if exists products_reformulated on public.products;
create trigger products_reformulated after update of nutrition on public.products
    for each row when (old.nutrition is distinct from new.nutrition) execute function public.product_reformulated();
