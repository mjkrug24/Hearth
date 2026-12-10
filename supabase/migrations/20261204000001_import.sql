-- One-time migration of a selected Hearth household. Only the project administrator
-- can plan or commit an import. The file contains data, never user credentials.
begin;

create table hearth_private.imports (
  source_household text primary key,
  export_hash text not null,
  accounts jsonb not null
);
alter table hearth_private.imports enable row level security;
revoke all on hearth_private.imports from public, anon, authenticated, service_role;

create function public.hearth_import_pocketbase(
  p_export jsonb,
  p_commit boolean default false,
  p_expected_users jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_home jsonb := p_export->'household';
  source_id text := source_home->>'id';
  source_owner text := source_home->>'owner';
  source_hash text;
  mapped_users jsonb := '{}'::jsonb;
  member jsonb;
  user_id uuid;
  matching_users integer;
  earlier hearth_private.imports%rowtype;
  empty_homes text[];
begin
  if pg_catalog.jsonb_typeof(p_export) is distinct from 'object'
    or p_export->>'schema' is distinct from '1'
    or pg_catalog.jsonb_typeof(source_home) is distinct from 'object'
    or coalesce(source_id, '') !~ '^[a-zA-Z0-9_-]{1,64}$'
    or source_home->>'name' is null
    or pg_catalog.length(pg_catalog.btrim(source_home->>'name')) not between 1 and 100
    or pg_catalog.jsonb_typeof(p_export->'members') is distinct from 'array'
    or pg_catalog.jsonb_typeof(p_export->'items') is distinct from 'array'
    or pg_catalog.jsonb_typeof(p_export->'events') is distinct from 'array'
    or pg_catalog.jsonb_typeof(p_export->'settings') is distinct from 'array' then
    raise sqlstate 'PT400' using message = 'Invalid PocketBase export.';
  end if;

  if pg_catalog.jsonb_array_length(p_export->'members') not between 1 and 100 then
    raise sqlstate 'PT400' using message = 'Invalid PocketBase export membership.';
  end if;
  if p_commit is null then
    raise sqlstate 'PT400' using message = 'Choose a plan or a commit.';
  end if;

  -- Coordinate with every normal Hearth RPC. The transaction reads and changes a
  -- consistent target even if a client signs in while the import is running.
  if p_commit then
    perform pg_catalog.pg_advisory_xact_lock(581095, 1);
  else
    perform pg_catalog.pg_advisory_xact_lock_shared(581095, 1);
  end if;

  for member in select value from pg_catalog.jsonb_array_elements(p_export->'members') loop
    if pg_catalog.jsonb_typeof(member) is distinct from 'object'
      or coalesce(member->>'id','') !~ '^[a-zA-Z0-9_-]{1,64}$'
      or coalesce(member->>'email','') !~ '^[^[:space:]<>@]+@[^[:space:]<>@]+[.][^[:space:]<>@]+$'
      or pg_catalog.length(member->>'email')>254
      or mapped_users ? (member->>'id') then
      raise sqlstate 'PT400' using message = 'Invalid PocketBase export member.';
    end if;
    select pg_catalog.count(*)::integer, (pg_catalog.array_agg(id))[1]
      into matching_users, user_id
      from (
        select account.id from auth.users account
        where pg_catalog.lower(account.email)=pg_catalog.lower(member->>'email')
          and account.email_confirmed_at is not null
          and (account.banned_until is null or account.banned_until <= pg_catalog.now())
        for share
      ) verified;
    if matching_users<>1 then
      raise sqlstate 'PT409' using message = 'A migrated account must exist and have a verified email.';
    end if;
    if exists (select 1 from pg_catalog.jsonb_each_text(mapped_users) existing where existing.value=user_id::text) then
      raise sqlstate 'PT400' using message = 'Multiple source members map to one destination account.';
    end if;
    mapped_users := mapped_users || pg_catalog.jsonb_build_object(member->>'id',user_id);
  end loop;

  if source_owner is null or not (mapped_users ? source_owner) then
    raise sqlstate 'PT400' using message = 'The source household owner must be a mapped member.';
  end if;
  if p_commit and mapped_users is distinct from p_expected_users then
    raise sqlstate 'PT409' using message = 'Account mapping changed. Run the import plan again.';
  end if;

  source_hash := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_export::text,'UTF8')),'hex');
  select * into earlier from hearth_private.imports where source_household=source_id;
  if found then
    if earlier.export_hash<>source_hash or earlier.accounts<>mapped_users then
      raise sqlstate 'PT409' using message = 'The destination has a different import for this household.';
    end if;
    return pg_catalog.jsonb_build_object('accounts',mapped_users,'replayed',true,'imported',true);
  end if;

  if exists (select 1 from pg_catalog.jsonb_array_elements(p_export->'items') item
     where pg_catalog.jsonb_typeof(item) is distinct from 'object'
       or pg_catalog.jsonb_typeof(item->'id') is distinct from 'string'
       or (item->>'id') !~ '^[a-zA-Z0-9_.:-]{1,200}$'
       or coalesce(item->>'kind','') not in ('tasks','groceries','pantry','meals','recipes')
       or coalesce(pg_catalog.length(pg_catalog.btrim(item->>'name')),0) not between 1 and 200)
    or exists (select 1 from pg_catalog.jsonb_array_elements(p_export->'items') item group by item->>'id' having pg_catalog.count(*)>1)
    or exists (select 1 from pg_catalog.jsonb_array_elements(p_export->'events') event
      where pg_catalog.jsonb_typeof(event) is distinct from 'object'
        or not (mapped_users ? coalesce(event->>'user',''))
        or pg_catalog.jsonb_typeof(event->'data') is distinct from 'object'
        or pg_catalog.jsonb_typeof(event->'data'->'id') is distinct from 'string'
        or (event->'data'->>'id') !~ '^[a-zA-Z0-9_.:-]{1,200}$'
        or coalesce(pg_catalog.length(pg_catalog.btrim(event->'data'->>'title')),0) not between 1 and 500)
    or exists (select 1 from pg_catalog.jsonb_array_elements(p_export->'events') event
      group by event->>'user',event->'data'->>'id' having pg_catalog.count(*)>1)
    or exists (select 1 from pg_catalog.jsonb_array_elements(p_export->'settings') setting
      where pg_catalog.jsonb_typeof(setting) is distinct from 'object'
        or not (mapped_users ? coalesce(setting->>'user',''))
        or pg_catalog.jsonb_typeof(setting->'data') is distinct from 'object')
    or exists (select 1 from pg_catalog.jsonb_array_elements(p_export->'settings') setting
      group by setting->>'user' having pg_catalog.count(*)>1) then
    raise sqlstate 'PT400' using message = 'The export has invalid, duplicate, or unscoped records.';
  end if;

  if exists (select 1 from hearth_private.households where id=source_id) then
    raise sqlstate 'PT409' using message = 'The destination household ID overlaps a local household.';
  end if;

  -- Normal sign-ins create an empty personal household. Remove only the verified
  -- users' bare stubs. Existing lists, histories, receipts, invite codes, custom
  -- names, unrelated users' homes, and membership all block the first import.
  select coalesce(pg_catalog.array_agg(home.id),'{}'::text[]) into empty_homes
    from hearth_private.households home
    where home.name='My home'
      and exists (select 1 from pg_catalog.jsonb_each_text(mapped_users) target where target.value=home.owner::text)
      and exists (select 1 from hearth_private.members membership
        where membership.household_id=home.id and membership.user_id=home.owner)
      and (select pg_catalog.count(*) from hearth_private.members membership where membership.household_id=home.id)=1;
  if exists (select 1 from hearth_private.households where not (id=any(empty_homes)))
    or exists (select 1 from hearth_private.items)
    or exists (select 1 from hearth_private.events)
    or exists (select 1 from hearth_private.settings)
    or exists (select 1 from hearth_private.invites)
    or exists (select 1 from hearth_private.receipts)
    or exists (select 1 from hearth_private.imports) then
    raise sqlstate 'PT409' using message = 'Hearth already has data.';
  end if;

  if p_commit then
    delete from hearth_private.members where household_id=any(empty_homes);
    delete from hearth_private.households where id=any(empty_homes);
    insert into hearth_private.households (id,name,owner)
      values (source_id,source_home->>'name',(mapped_users->>source_owner)::uuid);
    insert into hearth_private.members (household_id,user_id)
      select source_id,value::uuid from pg_catalog.jsonb_each_text(mapped_users);
    insert into hearth_private.items (household_id,client_id,data)
      select source_id,item->>'id',item-'pending'-'updated_at'-'pb_id'
      from pg_catalog.jsonb_array_elements(p_export->'items') item;
    insert into hearth_private.events (user_id,client_id,data)
      select (mapped_users->>(event->>'user'))::uuid,event->'data'->>'id',(event->'data')-'pending'-'updated_at'-'pb_id'
      from pg_catalog.jsonb_array_elements(p_export->'events') event;
    insert into hearth_private.settings (user_id,data)
      select (mapped_users->>(setting->>'user'))::uuid,(setting->'data')-'destination'-'__hearthSettingsVersion'
      from pg_catalog.jsonb_array_elements(p_export->'settings') setting;
    insert into hearth_private.imports (source_household,export_hash,accounts) values (source_id,source_hash,mapped_users);
  end if;
  return pg_catalog.jsonb_build_object('accounts',mapped_users,'replayed',false,'imported',p_commit);
end;
$$;

revoke all on function public.hearth_import_pocketbase(jsonb,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.hearth_import_pocketbase(jsonb,boolean,jsonb) to service_role;

commit;
