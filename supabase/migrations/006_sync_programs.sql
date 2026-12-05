-- ════════════════════════════════════════════════════════════════════
-- LabelLens — 006_sync_programs.sql
-- Account sync and shared (family) programs. Everything a signed-in user
-- keeps on the device is mirrored here; a program can have several members
-- who all see and edit the same products, notes and report draft.
-- Idempotent: safe to re-run. All access is enforced by RLS.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ─── 1. Programs (lists of products) ────────────────────────────────
create table if not exists public.programs (
    id          uuid primary key default gen_random_uuid(),
    owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
    name        text not null check (length(name) between 1 and 40),
    color       text not null default '#a0f110' check (color ~ '^#[0-9a-fA-F]{6}$'),
    -- The owner's "Main" program: exactly one per user, never shared.
    personal    boolean not null default false,
    report      jsonb,
    list        jsonb not null default '[]'::jsonb check (jsonb_typeof(list) = 'array'),
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
create unique index if not exists programs_one_personal on public.programs (owner_id) where personal;

create table if not exists public.program_members (
    program_id  uuid not null references public.programs(id) on delete cascade,
    user_id     uuid not null references auth.users(id) on delete cascade,
    role        text not null default 'member' check (role in ('owner', 'member')),
    joined_at   timestamptz not null default now(),
    primary key (program_id, user_id)
);
create index if not exists program_members_user on public.program_members (user_id);

-- One product in one program: the verdict snapshot plus the user's own notes.
create table if not exists public.program_items (
    program_id  uuid not null references public.programs(id) on delete cascade,
    hash        text not null check (length(hash) between 1 and 200),
    scan        jsonb not null check (pg_column_size(scan) < 400000),
    rv          int  not null default 0,
    meta        jsonb not null default '{}'::jsonb,
    added_by    uuid default auth.uid() references auth.users(id) on delete set null,
    status      text generated always as (scan->>'status') stored,
    barcode     text generated always as (scan->'product'->>'barcode') stored,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    primary key (program_id, hash)
);
create index if not exists program_items_barcode on public.program_items (barcode) where barcode is not null;
create index if not exists program_items_created on public.program_items (created_at desc);

create table if not exists public.program_invites (
    token       text primary key default encode(gen_random_bytes(16), 'hex'),
    program_id  uuid not null references public.programs(id) on delete cascade,
    created_by  uuid not null default auth.uid() references auth.users(id) on delete cascade,
    expires_at  timestamptz not null default now() + interval '7 days',
    created_at  timestamptz not null default now()
);

-- Per-user settings that follow the account: categories, rules, family profiles, goals.
create table if not exists public.user_state (
    user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
    categories  jsonb,
    rules       jsonb,
    members     jsonb,
    settings    jsonb not null default '{}'::jsonb,
    updated_at  timestamptz not null default now()
);

-- ─── 2. Helpers ─────────────────────────────────────────────────────
create or replace function public.is_member(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.program_members where program_id = pid and user_id = auth.uid())
$$;
grant execute on function public.is_member(uuid) to authenticated;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists trg_programs_touch on public.programs;
create trigger trg_programs_touch before update on public.programs for each row execute function public.touch_updated_at();
drop trigger if exists trg_items_touch on public.program_items;
create trigger trg_items_touch before update on public.program_items for each row execute function public.touch_updated_at();
drop trigger if exists trg_state_touch on public.user_state;
create trigger trg_state_touch before update on public.user_state for each row execute function public.touch_updated_at();

-- The creator is the owner and first member.
create or replace function public.program_owner_member()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    insert into public.program_members (program_id, user_id, role) values (new.id, new.owner_id, 'owner')
    on conflict (program_id, user_id) do update set role = 'owner';
    return new;
end $$;
drop trigger if exists trg_program_owner on public.programs;
create trigger trg_program_owner after insert on public.programs for each row execute function public.program_owner_member();

-- Members may rename a program or edit its report and list, never its owner or kind.
create or replace function public.guard_program()
returns trigger language plpgsql as $$
begin
    if new.owner_id is distinct from old.owner_id or new.personal is distinct from old.personal then
        raise exception 'owner and kind of a program cannot change';
    end if;
    return new;
end $$;
drop trigger if exists trg_guard_program on public.programs;
create trigger trg_guard_program before update on public.programs for each row execute function public.guard_program();

-- The signed-in user's Main program, created on first use.
create or replace function public.ensure_personal_program(p_name text default 'Main')
returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
    if auth.uid() is null then raise exception 'not signed in'; end if;
    select id into pid from public.programs where owner_id = auth.uid() and personal;
    if pid is null then
        insert into public.programs (owner_id, name, personal) values (auth.uid(), left(coalesce(nullif(p_name, ''), 'Main'), 40), true)
        on conflict do nothing returning id into pid;
        if pid is null then select id into pid from public.programs where owner_id = auth.uid() and personal; end if;
    end if;
    return pid;
end $$;
grant execute on function public.ensure_personal_program(text) to authenticated;

-- Join screen: what the link invites to (readable before signing in).
create or replace function public.invite_info(p_token text)
returns table (program_id uuid, program_name text, color text, inviter text, members int, expired boolean)
language sql stable security definer set search_path = public as $$
    select p.id, p.name, p.color,
           coalesce(u.display_name, split_part(u.email, '@', 1)),
           (select count(*)::int from public.program_members m where m.program_id = p.id),
           i.expires_at < now()
    from public.program_invites i
    join public.programs p on p.id = i.program_id
    left join public.app_users u on u.id = i.created_by
    where i.token = p_token
$$;
grant execute on function public.invite_info(text) to anon, authenticated;

create or replace function public.accept_invite(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
    if auth.uid() is null then raise exception 'not signed in'; end if;
    select program_id into pid from public.program_invites where token = p_token and expires_at > now();
    if pid is null then raise exception 'invite expired or invalid' using errcode = 'P0002'; end if;
    insert into public.program_members (program_id, user_id, role) values (pid, auth.uid(), 'member')
    on conflict (program_id, user_id) do nothing;
    return pid;
end $$;
grant execute on function public.accept_invite(text) to authenticated;

-- Who is in a program (names only for fellow members).
create or replace function public.program_people(pid uuid)
returns table (user_id uuid, name text, email text, role text, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
    select m.user_id, coalesce(u.display_name, split_part(u.email, '@', 1)), u.email, m.role, m.joined_at
    from public.program_members m
    left join public.app_users u on u.id = m.user_id
    where m.program_id = pid and public.is_member(pid)
    order by m.role desc, m.joined_at
$$;
grant execute on function public.program_people(uuid) to authenticated;

-- ─── 3. Row Level Security ──────────────────────────────────────────
alter table public.programs        enable row level security;
alter table public.program_members enable row level security;
alter table public.program_items   enable row level security;
alter table public.program_invites enable row level security;
alter table public.user_state      enable row level security;

drop policy if exists "programs read"   on public.programs;
drop policy if exists "programs insert" on public.programs;
drop policy if exists "programs update" on public.programs;
drop policy if exists "programs delete" on public.programs;
create policy "programs read"   on public.programs for select using (owner_id = auth.uid() or public.is_member(id));
create policy "programs insert" on public.programs for insert with check (owner_id = auth.uid());
create policy "programs update" on public.programs for update using (public.is_member(id)) with check (public.is_member(id));
create policy "programs delete" on public.programs for delete using (owner_id = auth.uid() and not personal);

drop policy if exists "members read"   on public.program_members;
drop policy if exists "members delete" on public.program_members;
create policy "members read"   on public.program_members for select using (public.is_member(program_id));
-- Leave a program (not your own), or the owner removes someone.
create policy "members delete" on public.program_members for delete using (
    (user_id = auth.uid() and role <> 'owner')
    or exists (select 1 from public.programs p where p.id = program_id and p.owner_id = auth.uid() and program_members.user_id <> auth.uid())
);

drop policy if exists "items all" on public.program_items;
create policy "items all" on public.program_items for all
    using (public.is_member(program_id)) with check (public.is_member(program_id));

drop policy if exists "invites read"   on public.program_invites;
drop policy if exists "invites insert" on public.program_invites;
drop policy if exists "invites delete" on public.program_invites;
create policy "invites read"   on public.program_invites for select using (public.is_member(program_id));
create policy "invites insert" on public.program_invites for insert
    with check (created_by = auth.uid() and public.is_member(program_id)
                and not exists (select 1 from public.programs p where p.id = program_id and p.personal));
create policy "invites delete" on public.program_invites for delete using (public.is_member(program_id));

drop policy if exists "state own" on public.user_state;
create policy "state own" on public.user_state for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.programs, public.program_items, public.program_invites, public.user_state to authenticated;
grant select, delete on public.program_members to authenticated;

-- ─── 4. Realtime: family members see each other's scans live ─────────
do $$
declare t text;
begin
    foreach t in array array['programs', 'program_items', 'program_members'] loop
        if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
            execute format('alter publication supabase_realtime add table public.%I', t);
        end if;
    end loop;
end $$;
