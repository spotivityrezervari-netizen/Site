-- Revert of 055 (open match chat). Only for the owner's decision to undo 055;
-- it is NOT a migration and must not be numbered.
-- Deletes every chat message, read marker, report and queued chat email;
-- restores the 054 email payload function and event constraint; unregisters 55.
-- The booking-notifications worker v15 can stay: it still accepts every 054 event.
-- Apply as postgres: supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/rollback/055_revert.sql"
begin;
do $guard$ begin
 if not exists(select 1 from spotivity_private.migrations where version=55) then raise exception '055 is not applied.'; end if;
 if exists(select 1 from spotivity_private.migrations where version>55) then raise exception 'A later migration depends on 055; review before reverting.'; end if;
end $guard$;

do $cron$
begin
 if to_regclass('cron.job') is not null then
  execute 'select cron.unschedule(jobid) from cron.job where jobname=$1' using 'spotivity-open-match-chat';
 end if;
end
$cron$;

delete from spotivity_private.notification_outbox o using spotivity_private.open_match_events e
 where o.kind='open_match' and o.event_key=e.id::text and e.event='chat_message';
delete from spotivity_private.open_match_events where event='chat_message';
alter table spotivity_private.open_match_events drop constraint open_match_events_message_check;
drop index spotivity_private.spotivity_open_match_event_chat;
alter table spotivity_private.open_match_events drop column message_id;
alter table spotivity_private.open_match_events drop constraint open_match_events_event_check;
alter table spotivity_private.open_match_events add constraint open_match_events_event_check
 check(event in ('match_full','player_left','match_cancelled','player_removed','no_show'));

drop function spotivity_private.open_match_notification_payload(uuid);
alter function spotivity_private.open_match_notification_payload_v54(uuid) rename to open_match_notification_payload;
revoke all on function spotivity_private.open_match_notification_payload(uuid) from public,anon,authenticated,service_role;

drop function public.open_match_chat(uuid);
drop function public.my_open_match_chats();
drop function public.send_open_match_message(uuid,text);
drop function public.mark_open_match_chat_read(uuid);
drop function public.delete_open_match_message(uuid);
drop function public.report_open_match_message(uuid,text);
drop function public.admin_list_open_match_message_reports();
drop function public.admin_resolve_open_match_message_report(uuid,boolean);
drop function spotivity_private.open_match_chat_maintenance();
drop function spotivity_private.open_match_message_json(spotivity_private.open_match_messages,spotivity_private.open_matches,uuid);
drop function spotivity_private.open_match_chat_require(uuid,uuid);
drop function spotivity_private.open_match_chat_readable(spotivity_private.open_matches);
drop function spotivity_private.open_match_chat_writable(spotivity_private.open_matches);
drop function spotivity_private.open_match_chat_member(spotivity_private.open_matches,uuid);
drop table spotivity_private.open_match_message_reports;
drop table spotivity_private.open_match_chat_reads;
drop table spotivity_private.open_match_messages;

delete from spotivity_private.migrations where version=55;
notify pgrst,'reload schema';
commit;
