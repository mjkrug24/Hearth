-- Lets a task repeat every other week. Only the list of allowed repeats changes; calendar events keep theirs.
do $do$
declare
  before text := pg_get_functiondef('hearth_private.validate_row(jsonb, boolean, text[])'::regprocedure);
  old_rule text := '''weekdays'', ''weekly'', ''monthly'') then';
  new_rule text := '''weekdays'', ''weekly'', ''monthly'')
      and (is_event or item->>''repeat'' <> ''biweekly'') then';
begin
  if position(old_rule in before) = 0 then raise exception 'The repeat rule is not where it was expected.'; end if;
  execute replace(before, old_rule, new_rule);
end;
$do$;
