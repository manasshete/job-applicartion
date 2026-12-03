-- Migration 016: Email verification event logging
--
-- Records every custom email verification event (sent, resent, send_failed,
-- verified, already_verified, expired_token, invalid_token) in Postgres so
-- admins and developers have a full audit trail inside Supabase and /admin.

create table if not exists public.email_verification_logs (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        references public.app_users(id) on delete set null,
  email       text,
  event       text        not null check (
    event in (
      'sent',
      'resent',
      'send_failed',
      'verified',
      'already_verified',
      'expired_token',
      'invalid_token'
    )
  ),
  ip_address  text,
  user_agent  text,
  details     jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_email_verification_logs_created_at
  on public.email_verification_logs (created_at desc);

create index if not exists idx_email_verification_logs_user_id
  on public.email_verification_logs (user_id, created_at desc);

create index if not exists idx_email_verification_logs_event
  on public.email_verification_logs (event, created_at desc);

alter table public.email_verification_logs enable row level security;

revoke all on public.email_verification_logs from anon, authenticated;
grant select on public.email_verification_logs to authenticated;

drop policy if exists "Admins can view email verification logs" on public.email_verification_logs;
create policy "Admins can view email verification logs"
  on public.email_verification_logs
  for select
  using (public.is_admin());
