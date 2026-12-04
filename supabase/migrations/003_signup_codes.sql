-- E-mail verification codes for new accounts (6 digits, 10 min, 5 attempts).
-- Only the server (service role) touches this table: RLS on, no policies.
create table if not exists public.signup_codes (
  email       text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  code_hash   text not null,
  expires_at  timestamptz not null,
  attempts    int not null default 0,
  sent_at     timestamptz not null default now()
);
alter table public.signup_codes enable row level security;
revoke all on public.signup_codes from anon, authenticated;
