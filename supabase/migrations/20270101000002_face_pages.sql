-- The wall display shows a person's page when the kitchen camera recognizes them. UniFi Protect calls an address of
-- Hearth's own; the last part of that address is made here and is all that says which household it is for. Nothing
-- about who was seen, or when, is kept: the names go straight to the household's open displays.
create table hearth_private.face_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  address text not null unique default replace(gen_random_uuid()::text, '-', '')
);
revoke all on hearth_private.face_links from public, anon, authenticated, service_role;
alter table hearth_private.face_links enable row level security;

create function hearth_private.face_link()
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := hearth_private.require_user();
  found_address text;
begin
  insert into hearth_private.face_links (user_id) values (actor) on conflict (user_id) do nothing;
  select l.address into found_address from hearth_private.face_links l where l.user_id = actor;
  return found_address;
end;
$$;
create function public.hearth_face_link()
returns text language sql set search_path = ''
  as $$ select hearth_private.face_link(); $$;

create function hearth_private.face_seen(link text, names jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  if coalesce(link, '') !~ '^[a-f0-9]{32}$' or jsonb_typeof(names) is distinct from 'array' then return false; end if;
  if jsonb_array_length(names) not between 1 and 6
      or exists (select from jsonb_array_elements(names) n where jsonb_typeof(n) <> 'string' or char_length(n #>> '{}') not between 1 and 80) then
    return false;
  end if;
  select l.user_id into target from hearth_private.face_links l where l.address = link;
  if target is null then return false; end if;
  perform realtime.send(jsonb_build_object('names', names), 'seen', 'hearth-seen:' || target::text, true);
  return true;
end;
$$;
create function public.hearth_face_seen(p_link text, p_names jsonb)
returns boolean language sql set search_path = ''
  as $$ select hearth_private.face_seen(p_link, p_names); $$;

revoke execute on function hearth_private.face_link(), public.hearth_face_link(),
  hearth_private.face_seen(text, jsonb), public.hearth_face_seen(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function hearth_private.face_link(), public.hearth_face_link() to authenticated;
-- The camera system has no account, so the address is what allows this.
grant execute on function hearth_private.face_seen(text, jsonb), public.hearth_face_seen(text, jsonb) to anon;

-- Each account can listen only to its own household's channel, and nobody signed in can send to one.
create policy hearth_seen_listen on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = 'hearth-seen:' || (select auth.uid())::text);
