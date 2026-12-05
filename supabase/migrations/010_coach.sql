-- ════════════════════════════════════════════════════════════════════
-- LabelLens — 010_coach.sql
-- Nutritionist portal. An admin gives someone the "coach" role; the coach
-- makes an invite link; a client who accepts gives consent to share their
-- scanned products and rules with that coach (revocable at any time).
-- The coach sees an overview, comments on products and assigns rules,
-- which the client applies with one tap.
-- ════════════════════════════════════════════════════════════════════

alter table public.app_users drop constraint if exists app_users_role_check;
alter table public.app_users add constraint app_users_role_check check (role in ('admin', 'analyst', 'coach', 'user'));

create table if not exists public.coach_invites (
    token       text primary key default encode(gen_random_bytes(12), 'hex'),
    coach_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
    expires_at  timestamptz not null default now() + interval '14 days',
    created_at  timestamptz not null default now()
);
alter table public.coach_invites enable row level security;
drop policy if exists "coach invites own" on public.coach_invites;
create policy "coach invites own" on public.coach_invites for all
    using (coach_id = auth.uid()) with check (coach_id = auth.uid() and public.my_role() in ('coach', 'admin'));
grant select, insert, delete on public.coach_invites to authenticated;

create table if not exists public.coach_clients (
    coach_id    uuid not null references auth.users(id) on delete cascade,
    client_id   uuid not null references auth.users(id) on delete cascade,
    consent_at  timestamptz not null default now(),
    primary key (coach_id, client_id)
);
alter table public.coach_clients enable row level security;
drop policy if exists "coach link read" on public.coach_clients;
create policy "coach link read" on public.coach_clients for select using (coach_id = auth.uid() or client_id = auth.uid());
drop policy if exists "coach link end" on public.coach_clients;
create policy "coach link end" on public.coach_clients for delete using (coach_id = auth.uid() or client_id = auth.uid());
grant select, delete on public.coach_clients to authenticated;

create or replace function public.is_coach_of(p_client uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.coach_clients where coach_id = auth.uid() and client_id = p_client)
$$;

-- Comments on a client's products, and rules the coach assigns.
create table if not exists public.coach_notes (
    id          uuid primary key default gen_random_uuid(),
    coach_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
    client_id   uuid not null references auth.users(id) on delete cascade,
    hash        text,
    product     text,
    body        text not null check (length(body) between 1 and 2000),
    created_at  timestamptz not null default now()
);
alter table public.coach_notes enable row level security;
drop policy if exists "coach notes read" on public.coach_notes;
create policy "coach notes read" on public.coach_notes for select using (client_id = auth.uid() or coach_id = auth.uid());
drop policy if exists "coach notes write" on public.coach_notes;
create policy "coach notes write" on public.coach_notes for insert with check (coach_id = auth.uid() and public.is_coach_of(client_id));
drop policy if exists "coach notes delete" on public.coach_notes;
create policy "coach notes delete" on public.coach_notes for delete using (coach_id = auth.uid());
grant select, insert, delete on public.coach_notes to authenticated;

create table if not exists public.coach_assignments (
    id          uuid primary key default gen_random_uuid(),
    coach_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
    client_id   uuid not null references auth.users(id) on delete cascade,
    rules       jsonb not null,
    message     text check (length(message) <= 1000),
    applied_at  timestamptz,
    created_at  timestamptz not null default now()
);
alter table public.coach_assignments enable row level security;
drop policy if exists "assign read" on public.coach_assignments;
create policy "assign read" on public.coach_assignments for select using (client_id = auth.uid() or coach_id = auth.uid());
drop policy if exists "assign write" on public.coach_assignments;
create policy "assign write" on public.coach_assignments for insert with check (coach_id = auth.uid() and public.is_coach_of(client_id));
drop policy if exists "assign apply" on public.coach_assignments;
create policy "assign apply" on public.coach_assignments for update using (client_id = auth.uid()) with check (client_id = auth.uid());
grant select, insert, update on public.coach_assignments to authenticated;

do $$ begin
    alter publication supabase_realtime add table public.coach_notes;
    alter publication supabase_realtime add table public.coach_assignments;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- Client side of the invite.
create or replace function public.coach_invite_info(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
    select jsonb_build_object('coach', coalesce(nullif(u.display_name, ''), split_part(u.email, '@', 1)), 'expired', i.expires_at < now())
    from public.coach_invites i join public.app_users u on u.id = i.coach_id where i.token = p_token
$$;
grant execute on function public.coach_invite_info(text) to anon, authenticated;

create or replace function public.accept_coach(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare i public.coach_invites;
begin
    if auth.uid() is null then raise exception 'not signed in'; end if;
    select * into i from public.coach_invites where token = p_token and expires_at > now();
    if i.token is null then raise exception 'invite expired'; end if;
    if i.coach_id = auth.uid() then raise exception 'own invite'; end if;
    insert into public.coach_clients (coach_id, client_id) values (i.coach_id, auth.uid()) on conflict do nothing;
    return i.coach_id;
end $$;
grant execute on function public.accept_coach(text) to authenticated;

-- Coach side: clients with a summary of the last 30 days.
create or replace function public.coach_clients_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
    if public.my_role() not in ('coach', 'admin') then raise exception 'not allowed'; end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', c.client_id,
            'name', coalesce(nullif(u.display_name, ''), split_part(u.email, '@', 1)),
            'email', u.email,
            'since', c.consent_at,
            'scans', s.n, 'pass', s.pass, 'fail', s.fail, 'last', s.last
        ) order by s.last desc nulls last)
        from public.coach_clients c
        join public.app_users u on u.id = c.client_id
        left join lateral (
            select count(*) n, count(*) filter (where i.status = 'PASS') pass, count(*) filter (where i.status = 'FAIL') fail, max(i.created_at) last
            from public.program_items i
            where i.added_by = c.client_id and i.created_at > now() - interval '30 days'
        ) s on true
        where c.coach_id = auth.uid()), '[]'::jsonb);
end $$;
grant execute on function public.coach_clients_overview() to authenticated;

-- Coach side: one client's products (what they added, last 60 days) and rules.
create or replace function public.coach_client_detail(p_client uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
    if not public.is_coach_of(p_client) then raise exception 'not allowed'; end if;
    return jsonb_build_object(
        'rules', (select rules from public.user_state where user_id = p_client),
        'members', (select members from public.user_state where user_id = p_client),
        'items', coalesce((
            select jsonb_agg(jsonb_build_object(
                'hash', i.hash, 'name', coalesce(i.meta->>'name', i.scan->>'productName'), 'brand', i.scan->'product'->>'brand',
                'status', i.status, 'barcode', i.barcode, 'at', i.created_at,
                'nutrition', i.scan->'nutrition', 'rules', (select jsonb_agg(r->>'ruleId') from jsonb_array_elements(coalesce(i.scan->'triggeredRules', '[]'::jsonb)) r where r->>'severity' <> 'PASS'))
                order by i.created_at desc)
            from (select distinct on (hash) * from public.program_items where added_by = p_client and created_at > now() - interval '60 days' order by hash, created_at desc) i), '[]'::jsonb));
end $$;
grant execute on function public.coach_client_detail(uuid) to authenticated;

-- Client side: names of the client's own coaches (app_users is otherwise private).
create or replace function public.coach_names(p_ids uuid[])
returns table (id uuid, name text) language sql stable security definer set search_path = public as $$
    select u.id, coalesce(nullif(u.display_name, ''), split_part(u.email, '@', 1))
    from public.app_users u join public.coach_clients c on c.coach_id = u.id and c.client_id = auth.uid()
    where u.id = any (p_ids)
$$;
grant execute on function public.coach_names(uuid[]) to authenticated;
