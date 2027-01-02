-- Takes back 20270101000002_face_pages.sql and touches nothing else. Not run automatically.
-- It deletes only the camera addresses, so turning personal pages on again later makes a new address for UniFi Protect.
begin;
drop policy if exists hearth_seen_listen on realtime.messages;
drop function if exists public.hearth_face_seen(text, jsonb);
drop function if exists hearth_private.face_seen(text, jsonb);
drop function if exists public.hearth_face_link();
drop function if exists hearth_private.face_link();
drop table if exists hearth_private.face_links;
commit;
