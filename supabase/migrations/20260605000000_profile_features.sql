-- Profile menu features: ID-verification submission, Contact Us messages, and the
-- user's chosen *service* payment provider (Stripe/PayPal) for real-world crew
-- payments. Digital goods stay on store billing (Google Play / Apple) per policy.

-- ---------------------------------------------------------------------------
-- 1. ID verification: let a user submit and attach an uploaded ID document.
--    (Table already exists from init; it only had a select-own policy.)
-- ---------------------------------------------------------------------------
alter table public.verifications
  add column if not exists doc_path text;

drop policy if exists verif_insert_own on public.verifications;
create policy verif_insert_own on public.verifications
  for insert with check (user_id = auth.uid());

drop policy if exists verif_update_own on public.verifications;
create policy verif_update_own on public.verifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 2. Support / Contact Us messages.
-- ---------------------------------------------------------------------------
create table if not exists public.support_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users (id) on delete cascade,
  subject    text,
  body       text not null,
  status     text not null default 'open',
  created_at timestamptz not null default now()
);
create index if not exists support_messages_user_idx on public.support_messages (user_id);

alter table public.support_messages enable row level security;
drop policy if exists support_insert_own on public.support_messages;
create policy support_insert_own on public.support_messages
  for insert with check (user_id = auth.uid());
drop policy if exists support_select_own on public.support_messages;
create policy support_select_own on public.support_messages
  for select using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 3. Service-payment provider preference (real-world services only).
-- ---------------------------------------------------------------------------
create table if not exists public.payment_preferences (
  user_id          uuid primary key references public.users (id) on delete cascade,
  service_provider text check (service_provider in ('stripe', 'paypal')),
  updated_at       timestamptz not null default now()
);

alter table public.payment_preferences enable row level security;
drop policy if exists payprefs_select_own on public.payment_preferences;
create policy payprefs_select_own on public.payment_preferences
  for select using (user_id = auth.uid());
drop policy if exists payprefs_write_own on public.payment_preferences;
create policy payprefs_write_own on public.payment_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop trigger if exists t_payprefs_updated on public.payment_preferences;
create trigger t_payprefs_updated before update on public.payment_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Private storage bucket for ID documents; users manage only their own
--    <uid>/ prefix.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('id-docs', 'id-docs', false)
on conflict (id) do nothing;

drop policy if exists "id docs read own" on storage.objects;
create policy "id docs read own" on storage.objects
  for select using (
    bucket_id = 'id-docs' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "id docs insert own" on storage.objects;
create policy "id docs insert own" on storage.objects
  for insert with check (
    bucket_id = 'id-docs' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "id docs update own" on storage.objects;
create policy "id docs update own" on storage.objects
  for update using (
    bucket_id = 'id-docs' and (storage.foldername(name))[1] = auth.uid()::text
  );
