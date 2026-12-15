-- Revert of 059 (waiting list for booked hours). Only for the owner's decision to undo 059;
-- it is NOT a migration and must not be numbered.
-- FIRST redeploy the previous booking-notifications worker (v15, without 'booking_waitlist'),
-- otherwise the restored claim function rejects its requests and emails stop.
-- Deletes every waiting-list entry and queued waiting-list email; restores the exact 054
-- claim_booking_notifications and the 058 notification_payload, the previous outbox
-- constraints, removes the triggers and the cron job; unregisters 59.
-- Apply as postgres: supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/rollback/059_revert.sql"
begin;
do $guard$ begin
 if not exists(select 1 from spotivity_private.migrations where version=59) then raise exception '059 is not applied.'; end if;
 if exists(select 1 from spotivity_private.migrations where version>59) then raise exception 'A later migration depends on 059; review before reverting.'; end if;
end $guard$;

drop trigger if exists zz_spotivity_waitlist_freed on public.rezervari;
drop trigger if exists zz_spotivity_waitlist_deleted on public.rezervari;
drop trigger if exists zz_spotivity_waitlist_booked on public.rezervari;
do $cron$ declare found_job boolean:=false; begin
 if to_regclass('cron.job') is not null then
  execute 'select exists(select 1 from cron.job where jobname=$1)' into found_job using 'spotivity-booking-waitlist';
  if found_job then execute 'select cron.unschedule($1)' using 'spotivity-booking-waitlist'; end if;
 end if;
end $cron$;

delete from spotivity_private.notification_outbox where kind='booking_waitlist';
alter table spotivity_private.notification_outbox drop constraint notification_outbox_kind_check;
alter table spotivity_private.notification_outbox add constraint notification_outbox_kind_check check(kind in (
 'booking_created_client','booking_created_owner','booking_cancelled_client','booking_cancelled_owner','booking_attendance_client',
 'chat_owner','chat_client','account_welcome','open_match'));
alter table spotivity_private.notification_outbox drop constraint notification_outbox_check;
alter table spotivity_private.notification_outbox add constraint notification_outbox_check check(
 (kind in ('chat_owner','chat_client') and chat_id is not null and booking_id is null)
 or (kind='account_welcome' and booking_id is null and chat_id is null and recipient_user_id is not null)
 or (kind not in ('chat_owner','chat_client','account_welcome') and booking_id is not null and chat_id is null));

drop function spotivity_private.notification_payload(uuid);
alter function spotivity_private.notification_payload_v58(uuid) rename to notification_payload;
revoke all on function spotivity_private.notification_payload(uuid) from public,anon,authenticated,service_role;

-- Exact 054 body (as before 059).
create or replace function public.claim_booking_notifications(
  p_limit integer default 10,p_lease_seconds integer default 120,p_booking_id uuid default null,
  p_kinds text[] default null
)
returns setof jsonb language plpgsql security definer set search_path='' as $$
declare candidate spotivity_private.notification_outbox%rowtype; payload jsonb; lease uuid;
begin
  if p_limit is null or p_limit not between 1 and 20 or p_lease_seconds is null
    or p_lease_seconds not between 30 and 300 or (p_kinds is not null and
      (cardinality(p_kinds)<1 or exists(select 1 from unnest(p_kinds) k
        where k is null or k not in ('booking_created_client','booking_created_owner',
          'booking_cancelled_client','booking_cancelled_owner','chat_owner','chat_client','account_welcome','booking_attendance_client','open_match')))) then
    raise exception 'Invalid notification lease parameters.' using errcode='22023';
  end if;
  for candidate in select * from spotivity_private.notification_outbox n
    where ((n.status in ('queued','retry') and n.available_at<=statement_timestamp())
      or (n.status='leased' and n.leased_until<=statement_timestamp()))
      and (p_booking_id is null or n.booking_id=p_booking_id)
      and (p_kinds is null or n.kind=any(p_kinds))
    order by n.created_at,n.id for update skip locked limit p_limit loop
    if candidate.attempts>=8 then
      update spotivity_private.notification_outbox set status='blocked',last_error_code='attempt_limit',
        lease_token=null,leased_until=null,updated_at=statement_timestamp() where id=candidate.id;
      continue;
    end if;
    payload:=spotivity_private.notification_payload(candidate.id);
    if payload is null then
      update spotivity_private.notification_outbox set status='skipped',last_error_code='recipient_or_event_unavailable',
        lease_token=null,leased_until=null,updated_at=statement_timestamp() where id=candidate.id;
      continue;
    end if;
    lease:=gen_random_uuid();
    update spotivity_private.notification_outbox set status='leased',attempts=attempts+1,
      lease_token=lease,leased_until=statement_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=statement_timestamp() where id=candidate.id;
    return next payload||jsonb_build_object('lease_token',lease,'attempt',candidate.attempts+1);
  end loop;
end
$$;
revoke all on function public.claim_booking_notifications(integer,integer,uuid,text[]) from public,anon,authenticated;
grant execute on function public.claim_booking_notifications(integer,integer,uuid,text[]) to service_role;

drop function public.join_booking_waitlist(text,date,text);
drop function public.leave_booking_waitlist(uuid);
drop function public.my_booking_waitlist();
drop function spotivity_private.notify_booking_waitlist();
drop function spotivity_private.close_booking_waitlist();
drop function spotivity_private.booking_waitlist_notification_payload(uuid);
drop function spotivity_private.booking_waitlist_maintenance();
drop function spotivity_private.waitlist_entry_json(spotivity_private.booking_waitlist);
drop function spotivity_private.waitlist_restricted(uuid,text);
drop function spotivity_private.waitlist_has_day_booking(uuid,text,date);
drop function spotivity_private.waitlist_slot_bookable(public.terenuri,date,text);
drop function spotivity_private.waitlist_slot_taken(text,timestamptz);
drop function spotivity_private.waitlist_court_of(text);
drop table spotivity_private.booking_waitlist_alerts;
drop table spotivity_private.booking_waitlist;

delete from spotivity_private.migrations where version=59;
notify pgrst,'reload schema';
commit;
