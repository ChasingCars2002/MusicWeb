create table public.offshuffle_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 profile jsonb not null check(jsonb_typeof(profile)='object'),
 updated_at timestamptz not null default now()
);
alter table public.offshuffle_profiles enable row level security;
revoke all on public.offshuffle_profiles from public, anon, authenticated;
grant select, insert, update on public.offshuffle_profiles to authenticated;
create policy "own music profile" on public.offshuffle_profiles for all to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Private JSON snapshots. No public object access or overwriting previous backups.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('offshuffle-crates', 'offshuffle-crates', false, 2097152, array['application/json']);

create policy "offshuffle backups insert" on storage.objects for insert to authenticated
with check (bucket_id = 'offshuffle-crates' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "offshuffle backups read" on storage.objects for select to authenticated
using (bucket_id = 'offshuffle-crates' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- A room code grants authenticated participants access to suggestions.
create policy "offshuffle broadcast read" on realtime.messages for select to authenticated
using (extension = 'broadcast' and (select realtime.topic()) ~ '^offshuffle:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');
create policy "offshuffle broadcast write" on realtime.messages for insert to authenticated
with check (extension = 'broadcast' and (select realtime.topic()) ~ '^offshuffle:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');
