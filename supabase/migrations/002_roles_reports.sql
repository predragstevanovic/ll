-- ════════════════════════════════════════════════════════════════════
-- LabelLens — 002_roles_reports.sql
-- Roles (admin / analyst / user), product categories, saved reports.
-- Idempotent: safe to re-run. Every permission is enforced here by RLS,
-- so the browser can talk to PostgREST directly with the user's JWT.
--
--   user     scans, prints, saves and reads OWN reports
--   analyst  + reads every report, sees the team list
--   admin    + manages categories and roles, deletes any report
-- ════════════════════════════════════════════════════════════════════

-- ─── 1. Accounts and roles ──────────────────────────────────────────
create table if not exists public.app_users (
    id           uuid primary key references auth.users(id) on delete cascade,
    email        text        not null,
    display_name text,
    role         text        not null default 'user' check (role in ('admin', 'analyst', 'user')),
    created_at   timestamptz not null default now()
);

-- Role of the caller. SECURITY DEFINER so policies on app_users itself
-- can call it without recursing into RLS.
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
    select coalesce((select role from public.app_users where id = auth.uid()), 'guest')
$$;
revoke all on function public.my_role() from public;
grant execute on function public.my_role() to anon, authenticated;

-- Signup creates the rule profile (001) and the account row (role = user).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    insert into public.user_profiles (user_id) values (new.id) on conflict do nothing;
    insert into public.app_users (id, email, display_name)
    values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data->>'name', ''), split_part(new.email, '@', 1)))
    on conflict (id) do nothing;
    return new;
end $$;

insert into public.app_users (id, email, display_name)
select id, email, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- Nobody may change their own role; only an admin changes someone else's.
create or replace function public.guard_role_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
    if new.role is distinct from old.role then
        if public.my_role() <> 'admin' and current_user not in ('postgres', 'service_role', 'supabase_admin') then
            raise exception 'only an admin can change roles';
        end if;
        if new.id = auth.uid() then
            raise exception 'you cannot change your own role';
        end if;
    end if;
    if new.email is distinct from old.email and current_user not in ('postgres', 'service_role', 'supabase_admin') then
        raise exception 'email is managed by auth';
    end if;
    return new;
end $$;

drop trigger if exists trg_guard_role_change on public.app_users;
create trigger trg_guard_role_change
    before update on public.app_users
    for each row execute function public.guard_role_change();

alter table public.app_users enable row level security;
drop policy if exists "users read"   on public.app_users;
drop policy if exists "users update" on public.app_users;
create policy "users read" on public.app_users for select
    using (id = auth.uid() or public.my_role() in ('admin', 'analyst'));
create policy "users update" on public.app_users for update
    using (id = auth.uid() or public.my_role() = 'admin');

-- ─── 2. Product categories (admin-managed) ──────────────────────────
create table if not exists public.categories (
    id          bigint generated always as identity primary key,
    name        text        not null unique check (length(name) between 1 and 60),
    description text        check (length(description) <= 240),
    color       text        not null default '#a0f110' check (color ~ '^#[0-9a-fA-F]{6}$'),
    preset_id   text,
    created_by  uuid        default auth.uid() references auth.users(id) on delete set null,
    created_at  timestamptz not null default now()
);

alter table public.categories enable row level security;
drop policy if exists "categories read"  on public.categories;
drop policy if exists "categories write" on public.categories;
create policy "categories read"  on public.categories for select using (true);
create policy "categories write" on public.categories for all
    using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

insert into public.categories (name, description, color, preset_id) values
    ('Mlečni proizvodi', 'Mleko, jogurt, sirevi, namazi', '#7dd3fc', null),
    ('Pekarski proizvodi', 'Hleb, peciva, testo', '#fbbf24', null),
    ('Grickalice i slatkiši', 'Čips, keks, čokolade, bombone', '#f472b6', 'low-sugar'),
    ('Meso i riba', 'Sveže, suvo i konzervirano', '#f87171', 'heart'),
    ('Pića', 'Sokovi, gazirana i energetska pića', '#a78bfa', 'low-sugar'),
    ('Zimnica i konzerve', 'Turšija, ajvar, konzervirano povrće', '#34d399', 'blood-pressure')
on conflict (name) do nothing;

-- ─── 3. Saved reports ───────────────────────────────────────────────
create table if not exists public.reports (
    id          uuid primary key default gen_random_uuid(),
    owner_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
    title       text        not null check (length(title) between 1 and 120),
    note        text        check (length(note) <= 4000),
    conclusion  text        check (length(conclusion) <= 8000),
    items       jsonb       not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 40),
    rules       jsonb,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);
create index if not exists reports_owner_created on public.reports (owner_id, created_at desc);

alter table public.reports enable row level security;
drop policy if exists "reports read"   on public.reports;
drop policy if exists "reports insert" on public.reports;
drop policy if exists "reports update" on public.reports;
drop policy if exists "reports delete" on public.reports;
create policy "reports read" on public.reports for select
    using (owner_id = auth.uid() or public.my_role() in ('admin', 'analyst'));
create policy "reports insert" on public.reports for insert
    with check (owner_id = auth.uid() and public.my_role() in ('admin', 'analyst', 'user'));
create policy "reports update" on public.reports for update
    using (owner_id = auth.uid() or public.my_role() = 'admin');
create policy "reports delete" on public.reports for delete
    using (owner_id = auth.uid() or public.my_role() = 'admin');

grant select, update on public.app_users to authenticated;
grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.reports to authenticated;
