-- Attempts at the alarm PIN, counted in one place for every copy of Hearth's server: five in five minutes.
-- The server adds an attempt under a ticket's hash before it checks the PIN, and takes back that one attempt with the
-- ticket when the PIN was right. Nobody else knows the ticket, so a signed-in account can't clear its own count.
create table hearth_private.pin_attempts (
  ticket_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default pg_catalog.now()
);
create index hearth_pin_attempts_user_idx on hearth_private.pin_attempts(user_id, at);
revoke all on hearth_private.pin_attempts from public, anon, authenticated, service_role;
alter table hearth_private.pin_attempts enable row level security;

create function hearth_private.pin_attempt(ticket_hash text, ticket text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := hearth_private.require_user();
begin
  if ticket is not null then
    delete from hearth_private.pin_attempts p
      where p.user_id = actor and p.ticket_hash = encode(pg_catalog.sha256(convert_to(ticket, 'UTF8')), 'hex');
    return found;
  end if;
  if coalesce(ticket_hash, '') !~ '^[a-f0-9]{64}$' then
    raise sqlstate 'PT400' using message = 'Unknown request.';
  end if;
  -- One at a time for each account, so attempts made together can't all see room for one more.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hearth-pin:' || actor::text, 0));
  delete from hearth_private.pin_attempts p where p.user_id = actor and p.at < pg_catalog.now() - interval '5 minutes';
  if (select count(*) from hearth_private.pin_attempts p where p.user_id = actor) >= 5 then return false; end if;
  insert into hearth_private.pin_attempts (ticket_hash, user_id) values (pin_attempt.ticket_hash, actor);
  return true;
end;
$$;
create function public.hearth_pin_attempt(p_ticket_hash text default null, p_ticket text default null)
returns boolean language sql set search_path = ''
  as $$ select hearth_private.pin_attempt(p_ticket_hash, p_ticket); $$;
revoke execute on function hearth_private.pin_attempt(text, text), public.hearth_pin_attempt(text, text)
  from public, anon, authenticated, service_role;
grant execute on function hearth_private.pin_attempt(text, text), public.hearth_pin_attempt(text, text) to authenticated;
