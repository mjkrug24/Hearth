-- The Data API exposes only the RPC wrappers below. Hearth data stays in a private schema.
create schema hearth_private;
revoke all on schema hearth_private from public, anon, authenticated, service_role;

create table hearth_private.households (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  owner uuid not null references auth.users(id)
);

create table hearth_private.members (
  user_id uuid primary key references auth.users(id),
  household_id text not null references hearth_private.households(id)
);
create index hearth_members_household_idx on hearth_private.members(household_id);

create table hearth_private.items (
  household_id text not null references hearth_private.households(id),
  client_id text not null,
  data jsonb not null,
  version text not null default gen_random_uuid()::text,
  primary key (household_id, client_id)
);

create table hearth_private.events (
  user_id uuid not null references auth.users(id),
  client_id text not null,
  data jsonb not null,
  version text not null default gen_random_uuid()::text,
  primary key (user_id, client_id)
);

create table hearth_private.settings (
  user_id uuid primary key references auth.users(id),
  data jsonb not null,
  version text not null default gen_random_uuid()::text
);

create table hearth_private.invites (
  code text primary key,
  household_id text not null references hearth_private.households(id) on delete cascade,
  expires_at timestamptz not null
);
create index hearth_invites_household_idx on hearth_private.invites(household_id);

create table hearth_private.receipts (
  user_id uuid not null references auth.users(id),
  scope text not null,
  operation_id text not null,
  result jsonb not null,
  primary key (user_id, scope, operation_id)
);

revoke all on all tables in schema hearth_private from public, anon, authenticated, service_role;
alter table hearth_private.households enable row level security;
alter table hearth_private.members enable row level security;
alter table hearth_private.items enable row level security;
alter table hearth_private.events enable row level security;
alter table hearth_private.settings enable row level security;
alter table hearth_private.invites enable row level security;
alter table hearth_private.receipts enable row level security;

create function hearth_private.require_user()
returns uuid language plpgsql set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select from auth.users u
    where u.id = actor and nullif(u.email, '') is not null and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until <= pg_catalog.now())
  ) then
    raise sqlstate 'PT403' using message = 'Sign in with a verified email to use Hearth sync.';
  end if;
  -- A migration takes the exclusive form of this lock before importing any data.
  perform pg_catalog.pg_advisory_xact_lock_shared(581095, 1);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 581095));
  return actor;
end;
$$;

create function hearth_private.home_for(actor uuid)
returns text language plpgsql set search_path = '' as $$
declare
  home_id text;
begin
  select m.household_id into home_id from hearth_private.members m where m.user_id = actor;
  if home_id is null then
    insert into hearth_private.households (name, owner) values ('My home', actor) returning id into home_id;
    insert into hearth_private.members (household_id, user_id) values (home_id, actor);
  end if;
  return home_id;
end;
$$;

create function hearth_private.date_valid(value text)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  return value ~ '^\d{4}-\d{2}-\d{2}$' and value::date is not null;
exception when invalid_datetime_format or datetime_field_overflow then
  return false;
end;
$$;

create function hearth_private.number_valid(value jsonb, minimum numeric, maximum numeric)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(value) not in ('number', 'string') or value is null or
      (value #>> '{}') !~ '^[+-]?[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?$' then
    return false;
  end if;
  return (value #>> '{}')::numeric between minimum and maximum;
exception when numeric_value_out_of_range or invalid_text_representation then
  return false;
end;
$$;

create function hearth_private.validate_recipe(recipe jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(recipe->'portions') is distinct from 'array' or
      jsonb_typeof(recipe->'ingredients') is distinct from 'array' or
      jsonb_typeof(recipe->'steps') is distinct from 'array' or
      not hearth_private.number_valid(recipe->'servings', 1, 20) or
      not hearth_private.number_valid(recipe->'minutes', 1, 720) then
    raise sqlstate 'PT400' using message = 'Recipe ingredients, portions, steps, servings, and minutes are required.';
  end if;
  if jsonb_array_length(recipe->'portions') = 0 or jsonb_array_length(recipe->'steps') = 0 or
      jsonb_array_length(recipe->'ingredients') = 0 or exists (
        select from jsonb_array_elements(recipe->'portions') as parts(part)
        where nullif(btrim(part->>'name'), '') is null or nullif(btrim(part->>'unit'), '') is null
          or jsonb_typeof(part->'name') is distinct from 'string'
          or jsonb_typeof(part->'unit') is distinct from 'string'
          or jsonb_typeof(part->'amount') is distinct from 'number'
          or not hearth_private.number_valid(part->'amount', 0.000001, 100000)
      ) or exists (
        select from jsonb_array_elements((recipe->'ingredients') || (recipe->'steps')) as values_list(value)
        where jsonb_typeof(value) is distinct from 'string'
      ) then
    raise sqlstate 'PT400' using message = 'Invalid recipe ingredients or steps.';
  end if;
  if coalesce(recipe->>'imagePage', '') <> '' and
      (recipe->>'imagePage') not like 'https://commons.wikimedia.org/wiki/%' then
    raise sqlstate 'PT400' using message = 'Invalid recipe image source.';
  end if;
end;
$$;

create function hearth_private.validate_row(item jsonb, is_event boolean, allowed text[])
returns void language plpgsql set search_path = '' as $$
declare
  label text := item->>(case when is_event then 'title' else 'name' end);
  kind text := item->>'kind';
  field text;
  event_start timestamp;
  event_end timestamp;
begin
  if jsonb_typeof(item->(case when is_event then 'title' else 'name' end)) is distinct from 'string'
      or nullif(btrim(label), '') is null or char_length(label) > (case when is_event then 500 else 200 end) then
    raise sqlstate 'PT400' using message = 'A name is required.';
  end if;
  if coalesce(item->>'repeat', '') not in ('', 'none', 'daily', 'weekdays', 'weekly', 'monthly') then
    raise sqlstate 'PT400' using message = 'Invalid repeat.';
  end if;
  if is_event then
    if not coalesce(hearth_private.date_valid(item->>'date'), false) or
        not coalesce(hearth_private.date_valid(item->>'endDate'), false) then
      raise sqlstate 'PT400' using message = 'Choose valid event dates.';
    end if;
    if item->'allDay' = 'true'::jsonb then
      event_start := (item->>'date')::date;
      event_end := (item->>'endDate')::date;
    else
      if coalesce(item->>'time','') !~ '^([01]\d|2[0-3]):[0-5]\d$' or
          coalesce(item->>'end','') !~ '^([01]\d|2[0-3]):[0-5]\d$' then
        raise sqlstate 'PT400' using message = 'Choose valid event times.';
      end if;
      event_start := (item->>'date')::date + (item->>'time')::time;
      event_end := (item->>'endDate')::date + (item->>'end')::time;
    end if;
    if event_end <= event_start then
      raise sqlstate 'PT400' using message = 'Event end must be after start.';
    end if;
    return;
  end if;

  if coalesce(kind, '') not in ('tasks', 'groceries', 'pantry', 'meals', 'recipes') then
    raise sqlstate 'PT400' using message = 'Invalid household item kind.';
  end if;
  foreach field in array array['due', 'expires', 'scheduledDue', 'seriesAnchor'] loop
    if coalesce(item->>field, '') <> '' and not hearth_private.date_valid(item->>field) then
      raise sqlstate 'PT400' using message = 'Invalid household item date.';
    end if;
  end loop;
  foreach field in array array['amount', 'servings'] loop
    if item->>field is not null and not hearth_private.number_valid(item->field, 0, 100000) then
      raise sqlstate 'PT400' using message = 'Invalid quantity.';
    end if;
  end loop;
  if kind = 'tasks' and coalesce(item->>'repeat', '') not in ('', 'none') and coalesce(item->>'due', '') = '' then
    raise sqlstate 'PT400' using message = 'A recurring chore needs a due date.';
  end if;
  if kind = 'meals' and not hearth_private.number_valid(item->'servings', 1, 20) then
    raise sqlstate 'PT400' using message = 'Choose 1 to 20 servings.';
  end if;
  if kind = 'recipes' then perform hearth_private.validate_recipe(item); end if;
  if item->>'recipeSnapshot' is not null then perform hearth_private.validate_recipe(item->'recipeSnapshot'); end if;
  if coalesce(item->>'assignedTo', '') <> '' and not (item->>'assignedTo' = any(allowed)) then
    raise sqlstate 'PT400' using message = 'Choose a household member.';
  end if;
  if item->>'rotation' is not null then
    if jsonb_typeof(item->'rotation') is distinct from 'array' then
      raise sqlstate 'PT400' using message = 'Choose current household members for the chore rotation.';
    end if;
    if exists (
      select from jsonb_array_elements_text(item->'rotation') as rotated(email)
      where email is null or not (email = any(allowed))
    ) then
      raise sqlstate 'PT400' using message = 'Choose current household members for the chore rotation.';
    end if;
  end if;
end;
$$;

create function hearth_private.snapshot()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := hearth_private.require_user();
  home_id text := hearth_private.home_for(actor);
begin
  perform from hearth_private.households h where h.id = home_id for share;
  return (
    select jsonb_build_object(
      'household', jsonb_build_object('id', h.id, 'name', h.name, 'owner', h.owner),
      'members', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) order by u.email)
        from hearth_private.members m join auth.users u on u.id = m.user_id where m.household_id = home_id), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(i.data || jsonb_build_object('id', i.client_id, 'updated_at', i.version) order by i.client_id)
        from hearth_private.items i where i.household_id = home_id), '[]'::jsonb),
      'events', coalesce((select jsonb_agg(e.data || jsonb_build_object('id', e.client_id, 'updated_at', e.version) order by e.client_id)
        from hearth_private.events e where e.user_id = actor), '[]'::jsonb),
      'settings', coalesce(s.data, '{}'::jsonb), 'settingsVersion', s.version
    )
    from hearth_private.households h left join hearth_private.settings s on s.user_id = actor
    where h.id = home_id
  );
end;
$$;

create function hearth_private.apply(operation jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := hearth_private.require_user();
  home_id text := hearth_private.home_for(actor);
  collection text := operation->>'collection';
  op_id text := operation->>'operationId';
  receipt_scope text := collection || ':' || home_id;
  result jsonb;
  previous_versions jsonb;
  current_versions jsonb;
  changed jsonb;
  item jsonb;
  item_id text;
  next_version text;
  allowed text[];
  seen text[] := '{}';
  saved jsonb := '[]';
  removed jsonb := '[]';
begin
  if collection is null or collection not in ('events', 'items') or (operation->>'household') is distinct from home_id or
      jsonb_typeof(operation->'operationId') is distinct from 'string' or
      coalesce(op_id, '') !~ '^[a-zA-Z0-9-]{15,60}$' then
    raise sqlstate 'PT400' using message = 'Invalid operation or household.';
  end if;
  perform from hearth_private.households h where h.id = home_id for update;
  select r.result into result from hearth_private.receipts r
    where r.user_id = actor and r.scope = receipt_scope and r.operation_id = op_id;
  if found then return result; end if;

  if jsonb_typeof(operation->'changes') is distinct from 'array' or
      jsonb_typeof(operation->'expected') is distinct from 'array' then
    raise sqlstate 'PT400' using message = 'An operation needs changes and a snapshot.';
  end if;
  if jsonb_array_length(operation->'changes') not between 1 and 200 then
    raise sqlstate 'PT400' using message = 'Choose 1 to 200 changes.';
  end if;
  if exists (
    select from jsonb_array_elements(operation->'expected') as rows(row)
    where jsonb_typeof(row->'id') is distinct from 'string'
      or coalesce(jsonb_typeof(row->'updated_at'), 'null') not in ('string', 'null')
  ) then
    raise sqlstate 'PT400' using message = 'Invalid snapshot versions.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_array(row->>'id', row->>'updated_at') order by row->>'id'), '[]'::jsonb)
    into previous_versions from jsonb_array_elements(operation->'expected') as rows(row);

  select coalesce(jsonb_agg(jsonb_build_array(existing.client_id, existing.version) order by existing.client_id), '[]'::jsonb)
    into current_versions from (
      select i.client_id, i.version from hearth_private.items i where collection = 'items' and i.household_id = home_id
      union all
      select e.client_id, e.version from hearth_private.events e where collection = 'events' and e.user_id = actor
    ) existing;
  if current_versions is distinct from previous_versions then
    raise sqlstate 'PT409' using message = 'Your household changed. Refresh and review these changes.';
  end if;

  select coalesce(array_agg(u.email), '{}') into allowed
    from hearth_private.members m join auth.users u on u.id = m.user_id where m.household_id = home_id;
  for changed in select value from jsonb_array_elements(operation->'changes') loop
    item := changed->'item';
    item_id := item->>'id';
    if jsonb_typeof(item->'id') is distinct from 'string' or coalesce(item_id,'') !~ '^[A-Za-z0-9_.:-]{1,200}$' or item_id = any(seen) then
      raise sqlstate 'PT400' using message = 'Duplicate or invalid item ID.';
    end if;
    seen := array_append(seen, item_id);
    if changed->'remove' = 'true'::jsonb then
      if collection = 'events' then
        delete from hearth_private.events e where e.user_id = actor and e.client_id = item_id;
      else
        delete from hearth_private.items i where i.household_id = home_id and i.client_id = item_id;
      end if;
      removed := removed || jsonb_build_array(item_id);
      continue;
    end if;

    perform hearth_private.validate_row(item, collection = 'events', allowed);
    item := item - array['pending', 'pb_id', 'updated_at'];
    if collection = 'events' then
      insert into hearth_private.events (user_id, client_id, data) values (actor, item_id, item)
      on conflict (user_id, client_id) do update set data = excluded.data, version = excluded.version returning version into next_version;
    else
      insert into hearth_private.items (household_id, client_id, data) values (home_id, item_id, item)
      on conflict (household_id, client_id) do update set data = excluded.data, version = excluded.version returning version into next_version;
    end if;
    saved := saved || jsonb_build_array(item || jsonb_build_object('updated_at', next_version));
  end loop;
  result := jsonb_build_object('items', saved, 'removed', removed);
  insert into hearth_private.receipts values (actor, receipt_scope, op_id, result);
  return result;
end;
$$;

create function hearth_private.save_settings(request jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := hearth_private.require_user();
  op_id text := request->>'operationId';
  expected_version text := request->>'expectedVersion';
  next_data jsonb := request->'settings';
  current_data jsonb;
  current_version text;
begin
  if request->'protocol' is distinct from '1'::jsonb or
      jsonb_typeof(next_data) is distinct from 'object' or not (request ? 'expectedVersion') or
      jsonb_typeof(request->'expectedVersion') not in ('string','null') or
      (expected_version is not null and char_length(expected_version) not between 1 and 128) or
      jsonb_typeof(request->'operationId') is distinct from 'string' or
      coalesce(op_id,'') !~ '^[A-Za-z0-9-]{15,60}$' then
    raise sqlstate 'PT400' using message = 'A settings object, operation ID, and version are required.';
  end if;
  if octet_length(next_data::text) > 2000000 then
    raise sqlstate 'PT413' using message = 'Personal settings exceed the supported size.';
  end if;
  select s.data, s.version into current_data, current_version from hearth_private.settings s where s.user_id = actor;
  if exists (select from hearth_private.receipts r where r.user_id = actor and r.scope = 'settings' and r.operation_id = op_id) then
    return jsonb_build_object('settings', coalesce(current_data,'{}'::jsonb), 'settingsVersion', current_version);
  end if;
  if expected_version is distinct from current_version then
    raise sqlstate 'PT409' using message = 'Personal settings changed on another device. Refresh and review your changes.';
  end if;
  next_data := next_data - array['destination', '__hearthSettingsVersion'];
  insert into hearth_private.settings (user_id, data) values (actor, next_data)
  on conflict (user_id) do update set data = excluded.data, version = excluded.version returning version into current_version;
  insert into hearth_private.receipts values (actor, 'settings', op_id, '{}'::jsonb);
  return jsonb_build_object('settings', next_data, 'settingsVersion', current_version);
end;
$$;

create function hearth_private.invite()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := hearth_private.require_user();
  home_id text := hearth_private.home_for(actor);
  home_owner uuid;
  invitation text := replace(gen_random_uuid()::text, '-', '');
begin
  select h.owner into home_owner from hearth_private.households h where h.id = home_id for update;
  if home_owner is distinct from actor then
    raise sqlstate 'PT403' using message = 'Only the household owner can invite members.';
  end if;
  delete from hearth_private.invites i where i.household_id = home_id and i.expires_at <= clock_timestamp();
  insert into hearth_private.invites values (invitation, home_id, clock_timestamp() + interval '24 hours');
  return jsonb_build_object('code', invitation, 'expiresInHours', 24);
end;
$$;

create function hearth_private.join_household(invitation text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := hearth_private.require_user();
  old_home text := hearth_private.home_for(actor);
  target text;
  expires timestamptz;
begin
  if coalesce(invitation, '') !~ '^[A-Za-z0-9]{32}$' then
    raise sqlstate 'PT400' using message = 'Enter a valid invitation code.';
  end if;
  select i.household_id into target from hearth_private.invites i where i.code = invitation;
  -- Every membership move locks both households in the same order.
  perform from hearth_private.households h where h.id in (old_home, target) order by h.id for update;
  select i.expires_at into expires from hearth_private.invites i where i.code = invitation and i.household_id = target;
  if expires is null or expires <= clock_timestamp() then
    raise sqlstate 'PT400' using message = 'This invitation is invalid or expired.';
  end if;
  if old_home = target then return jsonb_build_object('joined', true); end if;
  if (select count(*) from hearth_private.members m where m.household_id = old_home) > 1 then
    raise sqlstate 'PT409' using message = 'Ask your household owner to review the move from your existing shared household.';
  end if;
  if exists (
    select from hearth_private.items old_item join hearth_private.items target_item using (client_id)
    where old_item.household_id = old_home and target_item.household_id = target
      and old_item.data is distinct from target_item.data
  ) then
    raise sqlstate 'PT409' using message = 'Both households have different versions of an item. Resolve the duplicate before joining.';
  end if;

  delete from hearth_private.items old_item using hearth_private.items target_item
    where old_item.household_id = old_home and target_item.household_id = target and old_item.client_id = target_item.client_id;
  update hearth_private.items i set household_id = target, version = gen_random_uuid()::text where i.household_id = old_home;
  update hearth_private.members m set household_id = target where m.user_id = actor;
  delete from hearth_private.invites i where i.code = invitation;
  delete from hearth_private.households h where h.id = old_home;
  return jsonb_build_object('joined', true);
end;
$$;

-- Keep privileged implementations outside exposed schemas and grant callers only the scoped entry points.
revoke execute on all functions in schema hearth_private from public, anon, authenticated, service_role;
grant usage on schema hearth_private to authenticated;
grant execute on function hearth_private.snapshot(), hearth_private.apply(jsonb), hearth_private.save_settings(jsonb),
  hearth_private.invite(), hearth_private.join_household(text) to authenticated;

create function public.hearth_snapshot() returns jsonb language sql set search_path = ''
  as $$ select hearth_private.snapshot(); $$;
create function public.hearth_apply(p_operation jsonb) returns jsonb language sql set search_path = ''
  as $$ select hearth_private.apply(p_operation); $$;
create function public.hearth_save_settings(p_request jsonb) returns jsonb language sql set search_path = ''
  as $$ select hearth_private.save_settings(p_request); $$;
create function public.hearth_invite() returns jsonb language sql set search_path = ''
  as $$ select hearth_private.invite(); $$;
create function public.hearth_join(p_code text) returns jsonb language sql set search_path = ''
  as $$ select hearth_private.join_household(p_code); $$;

revoke execute on function public.hearth_snapshot(), public.hearth_apply(jsonb), public.hearth_save_settings(jsonb),
  public.hearth_invite(), public.hearth_join(text) from public, anon, authenticated, service_role;
grant execute on function public.hearth_snapshot(), public.hearth_apply(jsonb), public.hearth_save_settings(jsonb),
  public.hearth_invite(), public.hearth_join(text) to authenticated;
