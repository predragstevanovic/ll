-- ════════════════════════════════════════════════════════════════════
-- LabelLens — 007_receipts_community.sql
-- Fiscal receipts (QR on every Serbian receipt), shelf prices, and the
-- community product base: labels typed or read by users, confirmed by
-- other users or approved by an analyst, then served before Open Food Facts.
-- ════════════════════════════════════════════════════════════════════

-- ─── 1. Receipts and prices ─────────────────────────────────────────
create table if not exists public.receipts (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
    program_id      uuid references public.programs(id) on delete set null,
    invoice_number  text not null check (length(invoice_number) <= 80),
    store           text,
    store_tax_id    text,
    address         text,
    issued_at       timestamptz,
    total           numeric(12,2),
    items           jsonb not null default '[]'::jsonb,
    summary         jsonb,
    created_at      timestamptz not null default now(),
    unique (user_id, invoice_number)
);
create index if not exists receipts_user on public.receipts (user_id, issued_at desc);

alter table public.receipts enable row level security;
drop policy if exists "receipts own" on public.receipts;
create policy "receipts own" on public.receipts for all
    using (user_id = auth.uid() or (program_id is not null and public.is_member(program_id)))
    with check (user_id = auth.uid());
grant select, insert, update, delete on public.receipts to authenticated;

-- One observed shelf price. Written by the server from verified receipts only.
create table if not exists public.prices (
    id            bigint generated always as identity primary key,
    barcode       text,
    name          text not null,
    store         text,
    store_tax_id  text,
    unit_price    numeric(12,2) not null check (unit_price >= 0),
    seen_at       timestamptz not null,
    invoice_number text,
    created_at    timestamptz not null default now(),
    unique (invoice_number, name)
);
create index if not exists prices_barcode on public.prices (barcode, seen_at desc) where barcode is not null;
create index if not exists prices_name on public.prices using gin (to_tsvector('simple', name));
alter table public.prices enable row level security;
drop policy if exists "prices read" on public.prices;
create policy "prices read" on public.prices for select using (true);
grant select on public.prices to anon, authenticated;

-- Latest price per product and store (for the shopping list and the assistant).
create or replace view public.latest_prices with (security_invoker = true) as
select distinct on (coalesce(barcode, lower(name)), store)
       barcode, name, store, unit_price, seen_at
from public.prices
order by coalesce(barcode, lower(name)), store, seen_at desc;
grant select on public.latest_prices to anon, authenticated;

-- ─── 2. Community product base ──────────────────────────────────────
alter table public.products drop constraint if exists products_source_check;
alter table public.products add constraint products_source_check check (source in ('seed', 'scan', 'community'));

create table if not exists public.product_submissions (
    id             uuid primary key default gen_random_uuid(),
    barcode        text not null check (barcode ~ '^[0-9]{8,14}$'),
    name           text not null check (length(name) between 1 and 200),
    brand          text check (length(brand) <= 120),
    nutrition      jsonb not null,
    ingredients    text check (length(ingredients) <= 4000),
    image          text check (length(image) <= 200000),
    submitted_by   uuid not null default auth.uid() references auth.users(id) on delete cascade,
    confirmed_by   uuid[] not null default '{}',
    status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    reviewed_by    uuid references auth.users(id) on delete set null,
    reviewed_at    timestamptz,
    created_at     timestamptz not null default now()
);
create index if not exists submissions_barcode on public.product_submissions (barcode, status);
create index if not exists submissions_pending on public.product_submissions (created_at) where status = 'pending';

alter table public.product_submissions enable row level security;
drop policy if exists "submissions read" on public.product_submissions;
create policy "submissions read" on public.product_submissions for select
    using (submitted_by = auth.uid() or auth.uid() = any (confirmed_by) or public.my_role() in ('admin', 'analyst'));
grant select on public.product_submissions to authenticated;

-- Publishes a submission into the product base (source = community).
create or replace function public.publish_submission(s public.product_submissions)
returns void language plpgsql security definer set search_path = public as $$
declare n jsonb := s.nutrition;
        f real[];
begin
    f := array[
        least(1, greatest(0, coalesce((n->>'energyKcal')::real, 0) / 900)), least(1, greatest(0, coalesce((n->>'fatG')::real, 0) / 100)),
        least(1, greatest(0, coalesce((n->>'saturatedFatG')::real, 0) / 100)), least(1, greatest(0, coalesce((n->>'carbohydrateG')::real, 0) / 100)),
        least(1, greatest(0, coalesce((n->>'sugarG')::real, 0) / 100)), least(1, greatest(0, coalesce((n->>'fiberG')::real, 0) / 100)),
        least(1, greatest(0, coalesce((n->>'proteinG')::real, 0) / 100)), least(1, greatest(0, coalesce((n->>'saltG')::real, 0) / 10))];
    insert into public.products as t (barcode, name, brand, nutrition, ingredients, image_url, features, source, scan_count)
    values (s.barcode, s.name, s.brand, n, s.ingredients, s.image, f, 'community', 1 + coalesce(array_length(s.confirmed_by, 1), 0))
    on conflict (barcode) do update set
        name = excluded.name, brand = coalesce(excluded.brand, t.brand), nutrition = excluded.nutrition,
        ingredients = coalesce(excluded.ingredients, t.ingredients), image_url = coalesce(excluded.image_url, t.image_url),
        features = excluded.features, source = 'community', updated_at = now();
end $$;
revoke all on function public.publish_submission(public.product_submissions) from public, anon, authenticated;

-- Two labels agree when sugar, salt, fat and energy are within 10 % (or 0.3 g / 5 kcal).
create or replace function public.labels_agree(a jsonb, b jsonb)
returns boolean language sql immutable as $$
    select bool_and(
        (a->>k) is null or (b->>k) is null
        or abs((a->>k)::numeric - (b->>k)::numeric) <= greatest(case when k = 'energyKcal' then 5 else 0.3 end, abs((a->>k)::numeric) * 0.10))
    from unnest(array['sugarG', 'saltG', 'fatG', 'saturatedFatG', 'energyKcal']) k
$$;

-- A user sends a label for a barcode the databases don't know (or know wrong).
-- The same values from a second user publish it; otherwise an analyst decides.
create or replace function public.submit_product(p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare existing public.product_submissions;
        code text := regexp_replace(coalesce(p->>'barcode', ''), '\D', '', 'g');
begin
    if auth.uid() is null then raise exception 'not signed in'; end if;
    if code !~ '^[0-9]{8,14}$' then raise exception 'invalid barcode'; end if;
    if (select count(*) from public.product_submissions where submitted_by = auth.uid() and created_at > now() - interval '1 day') >= 50 then
        raise exception 'daily limit reached';
    end if;
    select * into existing from public.product_submissions
     where barcode = code and status = 'pending' and labels_agree(nutrition, p->'nutrition')
     order by created_at limit 1;
    if existing.id is not null then
        if existing.submitted_by = auth.uid() or auth.uid() = any (existing.confirmed_by) then return 'pending'; end if;
        update public.product_submissions set confirmed_by = confirmed_by || auth.uid() where id = existing.id
        returning * into existing;
        if array_length(existing.confirmed_by, 1) >= 1 then
            update public.product_submissions set status = 'approved', reviewed_at = now() where id = existing.id returning * into existing;
            perform public.publish_submission(existing);
            return 'approved';
        end if;
        return 'pending';
    end if;
    insert into public.product_submissions (barcode, name, brand, nutrition, ingredients, image)
    values (code, left(coalesce(nullif(p->>'name', ''), 'Product ' || code), 200), nullif(left(p->>'brand', 120), ''),
            coalesce(p->'nutrition', '{}'::jsonb), nullif(left(p->>'ingredients', 4000), ''), nullif(p->>'image', ''));
    return 'pending';
end $$;
grant execute on function public.submit_product(jsonb) to authenticated;

-- Analyst / admin decision (optionally with corrected values).
create or replace function public.review_submission(p_id uuid, p_approve boolean, p_patch jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare s public.product_submissions;
begin
    if public.my_role() not in ('admin', 'analyst') then raise exception 'not allowed'; end if;
    update public.product_submissions set
        status = case when p_approve then 'approved' else 'rejected' end,
        name = coalesce(nullif(p_patch->>'name', ''), name),
        brand = coalesce(p_patch->>'brand', brand),
        nutrition = coalesce(p_patch->'nutrition', nutrition),
        ingredients = coalesce(p_patch->>'ingredients', ingredients),
        reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_id returning * into s;
    if s.id is null then raise exception 'not found'; end if;
    if p_approve then perform public.publish_submission(s); end if;
end $$;
grant execute on function public.review_submission(uuid, boolean, jsonb) to authenticated;
