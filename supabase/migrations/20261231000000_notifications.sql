-- Notifications to phones that asked for them. Hearth's server sends them; pg_cron wakes it (see the next migration).
-- The key that proves the caller is the schedule, and the push signing keys, are made here and on first use, and never
-- leave the private schema except to a caller that already holds the first one.
create table hearth_private.notify_config (
  one boolean primary key default true check (one),
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  public_key text,
  private_key text
);
insert into hearth_private.notify_config default values;

create table hearth_private.push_devices (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  alarm boolean not null,
  daily boolean not null,
  daily_hour smallint not null check (daily_hour between 4 and 21),
  zone text not null,
  daily_sent date,
  greeted boolean not null default false,
  created_at timestamptz not null default pg_catalog.now()
);
create index hearth_push_devices_user_idx on hearth_private.push_devices(user_id);

create table hearth_private.alarm_states (
  owner text not null,
  name text not null,
  state text not null,
  primary key (owner, name)
);

revoke all on hearth_private.notify_config, hearth_private.push_devices, hearth_private.alarm_states
  from public, anon, authenticated, service_role;
alter table hearth_private.notify_config enable row level security;
alter table hearth_private.push_devices enable row level security;
alter table hearth_private.alarm_states enable row level security;

-- What a signed-in device asks for itself: its settings, a change to them, or to be forgotten.
create function hearth_private.push_device(request jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := hearth_private.require_user();
  action text := request->>'action';
  target text := request->>'endpoint';
  hour_of_day integer;
begin
  if action = 'remove' then
    delete from hearth_private.push_devices d where d.endpoint = target and d.user_id = actor;
  elsif action = 'save' then
    -- Only the browsers' own push services, so this can't be used to send requests anywhere else.
    if coalesce(target, '') !~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/[!-~]+$' or char_length(target) > 1200
        or coalesce(request->>'p256dh', '') !~ '^[A-Za-z0-9_-]{80,100}$'
        or coalesce(request->>'auth', '') !~ '^[A-Za-z0-9_-]{16,40}$'
        or jsonb_typeof(request->'alarm') is distinct from 'boolean'
        or jsonb_typeof(request->'daily') is distinct from 'boolean'
        or coalesce(request->>'hour', '') !~ '^[0-9]{1,2}$'
        or not exists (select from pg_catalog.pg_timezone_names z where z.name = request->>'zone') then
      raise sqlstate 'PT400' using message = 'This device''s notifications could not be set up.';
    end if;
    hour_of_day := (request->>'hour')::integer;
    if hour_of_day not between 4 and 21 then
      raise sqlstate 'PT400' using message = 'Choose a time between 4 AM and 9 PM.';
    end if;
    if (select count(*) from hearth_private.push_devices d where d.user_id = actor and d.endpoint <> target) >= 20 then
      raise sqlstate 'PT409' using message = 'Too many devices get notifications. Turn some off first.';
    end if;
    insert into hearth_private.push_devices as d (endpoint, user_id, p256dh, auth, alarm, daily, daily_hour, zone)
    values (target, actor, request->>'p256dh', request->>'auth', (request->>'alarm')::boolean,
      (request->>'daily')::boolean, hour_of_day, request->>'zone')
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
      alarm = excluded.alarm, daily = excluded.daily, daily_hour = excluded.daily_hour, zone = excluded.zone;
  elsif action is distinct from 'status' then
    raise sqlstate 'PT400' using message = 'Unknown request.';
  end if;
  return jsonb_build_object(
    'key', (select c.public_key from hearth_private.notify_config c),
    'device', (select jsonb_build_object('alarm', d.alarm, 'daily', d.daily, 'hour', d.daily_hour)
      from hearth_private.push_devices d where d.endpoint = target and d.user_id = actor)
  );
end;
$$;

-- What Hearth's server asks when the schedule wakes it. Whatever is handed out is marked as sent in the same step, so
-- two overlapping runs never send the same thing twice.
create function hearth_private.notify(given text, request jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  action text := request->>'action';
  main text := lower(request->>'owner');
  greetings jsonb;
  mornings jsonb;
  started jsonb;
begin
  if given is null or not exists (select from hearth_private.notify_config c where c.secret = given) then
    raise sqlstate 'PT403' using message = 'Not allowed.';
  end if;
  if action = 'keys' then
    update hearth_private.notify_config c set public_key = request->>'publicKey', private_key = request->>'privateKey'
      where c.public_key is null and request->>'publicKey' is not null and request->>'privateKey' is not null;
  elsif action = 'gone' then
    delete from hearth_private.push_devices d
      where d.endpoint in (select jsonb_array_elements_text(request->'endpoints'));
  elsif action = 'alarms' then
    with seen as (
      select row->>'name' as name, row->>'state' as state from jsonb_array_elements(request->'alarms') as rows(row)
      where row->>'state' <> 'unknown'
    ), changed as (
      insert into hearth_private.alarm_states as a (owner, name, state) select main, seen.name, seen.state from seen
      on conflict (owner, name) do update set state = excluded.state where a.state is distinct from excluded.state
      returning a.name, a.state
    )
    select jsonb_agg(changed.name order by changed.name) into started from changed where changed.state = 'triggered';
    return jsonb_build_object('started', coalesce(started, '[]'::jsonb), 'devices', case when started is null then '[]'::jsonb
      else coalesce((select jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth))
        from hearth_private.push_devices d join auth.users u on u.id = d.user_id
        where d.alarm and lower(u.email) = main), '[]'::jsonb) end);
  elsif action = 'work' then
    with claimed as (
      update hearth_private.push_devices d set greeted = true where not d.greeted returning d.endpoint, d.p256dh, d.auth
    )
    select jsonb_agg(to_jsonb(claimed)) into greetings from claimed;
    with claimed as (
      update hearth_private.push_devices d set daily_sent = (pg_catalog.now() at time zone d.zone)::date
      where d.daily and d.daily_sent is distinct from (pg_catalog.now() at time zone d.zone)::date
        -- A morning missed by more than three hours is left alone rather than arriving in the evening.
        and extract(hour from pg_catalog.now() at time zone d.zone) between d.daily_hour and d.daily_hour + 2
      returning d.endpoint, d.p256dh, d.auth, d.user_id, d.daily_sent as today
    )
    select jsonb_agg(jsonb_build_object('endpoint', c.endpoint, 'p256dh', c.p256dh, 'auth', c.auth, 'today', c.today,
      'tasks', coalesce((select jsonb_agg(jsonb_build_object('name', i.data->>'name', 'due', i.data->>'due', 'person', i.data->>'person') order by i.data->>'due', i.data->>'name')
        from hearth_private.items i where i.household_id = m.household_id and i.data->>'kind' = 'tasks'
        and i.data->'done' is distinct from 'true'::jsonb and coalesce(i.data->>'due', '') <> '' and i.data->>'due' <= c.today::text), '[]'::jsonb),
      'food', coalesce((select jsonb_agg(jsonb_build_object('name', i.data->>'name', 'expires', i.data->>'expires') order by i.data->>'expires', i.data->>'name')
        from hearth_private.items i where i.household_id = m.household_id and i.data->>'kind' = 'pantry'
        and i.data->>'expires' between c.today::text and (c.today + 1)::text
        and coalesce(i.data->>'amount', '0') !~ '^[0.]*$'), '[]'::jsonb)))
      into mornings from claimed c join hearth_private.members m on m.user_id = c.user_id;
  else
    raise sqlstate 'PT400' using message = 'Unknown request.';
  end if;
  return jsonb_build_object(
    'keys', (select jsonb_build_object('publicKey', c.public_key, 'privateKey', c.private_key) from hearth_private.notify_config c),
    'greetings', coalesce(greetings, '[]'::jsonb), 'mornings', coalesce(mornings, '[]'::jsonb),
    'watchAlarm', exists (select from hearth_private.push_devices d join auth.users u on u.id = d.user_id where d.alarm and lower(u.email) = main)
  );
end;
$$;

revoke execute on function hearth_private.push_device(jsonb), hearth_private.notify(text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function hearth_private.push_device(jsonb) to authenticated;
grant usage on schema hearth_private to anon;
grant execute on function hearth_private.notify(text, jsonb) to anon;

create function public.hearth_push_device(p_request jsonb) returns jsonb language sql set search_path = ''
  as $$ select hearth_private.push_device(p_request); $$;
create function public.hearth_notify(p_secret text, p_request jsonb) returns jsonb language sql set search_path = ''
  as $$ select hearth_private.notify(p_secret, p_request); $$;
revoke execute on function public.hearth_push_device(jsonb), public.hearth_notify(text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.hearth_push_device(jsonb) to authenticated;
grant execute on function public.hearth_notify(text, jsonb) to anon;
