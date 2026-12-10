-- Run after both Hearth migrations in an isolated database with Supabase auth roles.
begin;

insert into auth.users (id,email,email_confirmed_at) values
  ('4e359b95-b65f-4b78-92be-2888abb4640e','owner@example.test',now()),
  ('2d6d4d72-dfb7-4713-bff6-9e015fe97e90','partner@example.test',now()),
  ('4c300e6c-8b3d-4d3a-b29b-f0f5869d70fc','unverified@example.test',null);

do $$
declare
  source jsonb := '{
    "schema":1,
    "household":{"id":"pb-household","name":"Family","owner":"pb-owner"},
    "members":[{"id":"pb-owner","email":"owner@example.test"},{"id":"pb-partner","email":"partner@example.test"}],
    "items":[{"id":"meal","kind":"meals","name":"Rice bowl","done":true,"servings":2,"recipeSnapshot":{"id":"recipe","name":"Rice bowl"},"pending":true}],
    "events":[{"user":"pb-partner","data":{"id":"walk","title":"Private Walk","date":"2026-12-03"}}],
    "settings":[{"user":"pb-owner","data":{"macroLogs":[{"id":"breakfast"}],"workouts":{"sessions":[{"id":"squat-log"}]},"destination":"meals"}}]
  }';
  owner_id uuid := '4e359b95-b65f-4b78-92be-2888abb4640e';
  partner_id uuid := '2d6d4d72-dfb7-4713-bff6-9e015fe97e90';
  result jsonb;
  mapping jsonb;
begin
  assert not has_function_privilege('anon','public.hearth_import_pocketbase(jsonb,boolean,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.hearth_import_pocketbase(jsonb,boolean,jsonb)','execute');
  assert has_function_privilege('service_role','public.hearth_import_pocketbase(jsonb,boolean,jsonb)','execute');

  begin
    perform public.hearth_import_pocketbase(jsonb_set(source,'{members,0,email}','"unverified@example.test"'));
    raise exception 'Unverified account unexpectedly passed.';
  exception when sqlstate 'PT409' then null;
  end;

  insert into hearth_private.households(id,name,owner) values ('blank-stub','My home',owner_id);
  insert into hearth_private.members(household_id,user_id) values ('blank-stub',owner_id);
  insert into hearth_private.items (household_id,client_id,data)
    values ('blank-stub','existing','{"id":"existing","kind":"tasks","name":"Keep me"}');
  begin
    perform public.hearth_import_pocketbase(source);
    raise exception 'Existing destination item unexpectedly passed.';
  exception when sqlstate 'PT409' then null;
  end;
  assert exists (select from hearth_private.items where client_id='existing');
  delete from hearth_private.items where client_id='existing';

  result := public.hearth_import_pocketbase(source);
  mapping := jsonb_build_object('pb-owner',owner_id,'pb-partner',partner_id);
  assert result->'accounts'=mapping;
  assert not (result->>'imported')::boolean;
  assert (select count(*) from hearth_private.households)=1;
  begin
    perform public.hearth_import_pocketbase(source,true,jsonb_build_object('pb-owner',partner_id,'pb-partner',owner_id));
    raise exception 'Swapped target identity unexpectedly passed.';
  exception when sqlstate 'PT409' then null;
  end;

  result := public.hearth_import_pocketbase(source,true,mapping);
  assert (result->>'imported')::boolean and not (result->>'replayed')::boolean;
  assert not exists (select from hearth_private.households where id='blank-stub');
  assert exists (select from hearth_private.households where id='pb-household' and owner=owner_id and name='Family');
  assert (select count(*) from hearth_private.members where household_id='pb-household')=2;
  assert exists (select from hearth_private.items where client_id='meal' and data->'recipeSnapshot'->>'id'='recipe' and not (data ? 'pending'));
  assert exists (select from hearth_private.settings where user_id=owner_id and data->'workouts'->'sessions'->0->>'id'='squat-log' and not (data ? 'destination'));
  assert exists (select from hearth_private.events where user_id=partner_id and client_id='walk');
  assert not exists (select from hearth_private.events where user_id=owner_id);
  assert (public.hearth_import_pocketbase(source,true,mapping)->>'replayed')::boolean;
  begin
    perform public.hearth_import_pocketbase(jsonb_set(source,'{household,name}','"New name"'),true,mapping);
    raise exception 'Modified replay unexpectedly passed.';
  exception when sqlstate 'PT409' then null;
  end;
  assert exists (select from hearth_private.households where id='pb-household' and name='Family');
end;
$$;

rollback;
