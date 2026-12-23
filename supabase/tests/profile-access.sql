-- Run on a disposable local database after the migration. All fixtures roll back.
begin;
insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222');

set local role anon;
do $$
begin
  begin
    perform 1 from public.offshuffle_profiles;
    raise exception 'Anonymous profile query was permitted';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
insert into public.offshuffle_profiles(user_id, profile) values (auth.uid(), '{}');
insert into public.offshuffle_profiles(user_id, profile) values (auth.uid(), '{"crate":[]}')
  on conflict (user_id) do update set profile = excluded.profile;
insert into storage.objects(bucket_id, name)
  values ('offshuffle-crates', auth.uid()::text || '/1.json');

do $$
begin
  if not exists (select from public.offshuffle_profiles where profile = '{"crate":[]}'::jsonb)
    or not exists (select from storage.objects where bucket_id = 'offshuffle-crates') then
    raise exception 'Owner cannot restore data';
  end if;
  if has_table_privilege(current_user, 'public.offshuffle_profiles', 'truncate')
    or has_table_privilege(current_user, 'public.offshuffle_profiles', 'delete') then
    raise exception 'Unexpected destructive privileges';
  end if;
end $$;

set local request.jwt.claims = '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
do $$
begin
  if exists (select from public.offshuffle_profiles)
    or exists (select from storage.objects where bucket_id = 'offshuffle-crates') then
    raise exception 'Another user can see private data';
  end if;
  update public.offshuffle_profiles set profile = '{}';
  if found then raise exception 'Another user updated a profile'; end if;
  begin
    insert into storage.objects(bucket_id, name)
      values ('offshuffle-crates', '11111111-1111-4111-8111-111111111111/2.json');
    raise exception 'Another user uploaded a snapshot to the owner folder';
  exception when insufficient_privilege then null;
  end;
end $$;

set local realtime.topic = 'offshuffle:11111111-1111-4111-8111-111111111111';
insert into realtime.messages(extension, topic) values ('broadcast', realtime.topic());
do $$
begin
  if not exists (select from realtime.messages where topic = realtime.topic()) then
    raise exception 'Valid room rejected';
  end if;
  perform set_config('realtime.topic', 'offshuffle:' || repeat('-', 36), true);
  begin
    insert into realtime.messages(extension, topic) values ('broadcast', realtime.topic());
    raise exception 'Malformed room accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
