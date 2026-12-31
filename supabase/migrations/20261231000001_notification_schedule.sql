-- Wakes Hearth's server twice a minute while any device wants notifications, and once to make the signing keys.
-- Change the address here (with cron.schedule and the same name) if Hearth moves.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('hearth-notify', '30 seconds', $job$
  select net.http_post(
    url := 'https://hearth.krugcloud.com/api/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Hearth-Notify', c.secret),
    body := '{}'::jsonb, timeout_milliseconds := 20000)
  from hearth_private.notify_config c
  where c.public_key is null or exists (select from hearth_private.push_devices);
$job$);
-- The record of past runs is only useful for a few days.
select cron.schedule('hearth-notify-tidy', '17 9 * * *', $job$
  delete from cron.job_run_details where end_time < now() - interval '3 days';
$job$);
