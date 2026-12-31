-- Cramberry sync: setup for Supabase, in the same project as GYST.
-- Paste this whole file into the Supabase SQL Editor and press Run. Running it again is harmless.
--
-- It only adds things of its own, all named "cramberry". It does not read or change anything of GYST's.
--   cramberry_files   one row per sync file. Everything in it was encrypted on the device first.
--   cramberry         a private storage bucket for pictures and sounds, encrypted the same way.
-- A signed-in user can read and add their own files. Nobody can change or delete one through the app,
-- so a mistake on a device cannot damage what is already saved. Signed-out visitors can do nothing.

create table if not exists public.cramberry_files (
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  path     text not null check (path ~ '^(vault\.json|batches/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.bin|media/[A-Za-z0-9_-]+\.bin)$' and length(path) < 200),
  seq      bigint generated always as identity,
  data     text not null check (length(data) < 12000000),
  bytes    integer not null check (bytes >= 0),
  added_at timestamptz not null default now(),
  primary key (user_id, path)
);
create index if not exists cramberry_files_order on public.cramberry_files (user_id, seq);

alter table public.cramberry_files enable row level security;
drop policy if exists "cramberry: read own files" on public.cramberry_files;
create policy "cramberry: read own files" on public.cramberry_files for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "cramberry: add own files" on public.cramberry_files;
create policy "cramberry: add own files" on public.cramberry_files for insert to authenticated
  with check (user_id = (select auth.uid()));
revoke all on public.cramberry_files from anon, authenticated, public;
grant select, insert on public.cramberry_files to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
  values ('cramberry', 'cramberry', false, 12000000) on conflict (id) do nothing;
drop policy if exists "cramberry: read own pictures and sounds" on storage.objects;
create policy "cramberry: read own pictures and sounds" on storage.objects for select to authenticated
  using (bucket_id = 'cramberry' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "cramberry: add own pictures and sounds" on storage.objects;
create policy "cramberry: add own pictures and sounds" on storage.objects for insert to authenticated
  with check (bucket_id = 'cramberry' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Check: the result shown after Run. Every row should say "ok".
select 'table: only signed-in users, only read and add' as what,
  case when (select string_agg(grantee || ' ' || privilege_type, ', ' order by grantee, privilege_type) from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'cramberry_files' and grantee in ('anon', 'authenticated', 'PUBLIC')) = 'authenticated INSERT, authenticated SELECT' then 'ok' else 'PROBLEM' end as result
union all select 'table: each user sees only their own rows',
  case when (select relrowsecurity from pg_class where oid = 'public.cramberry_files'::regclass) and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'cramberry_files') = 2 then 'ok' else 'PROBLEM' end
union all select 'pictures and sounds: private',
  case when (select not public from storage.buckets where id = 'cramberry') and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'cramberry: %') = 2 then 'ok' else 'PROBLEM' end;
