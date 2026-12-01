-- Revert of 054 (open matches). Only for the owner's decision to undo 054;
-- it is NOT a migration and must not be numbered.
-- FIRST redeploy the previous booking-notifications worker (without 'open_match'),
-- otherwise the restored claim function rejects its requests and emails stop.
-- Deletes every open match, player, no-show, contest, pardon and queued
-- open_match email; restores the exact pre-054 claim_booking_notifications and
-- notification_payload and the previous outbox constraint; unregisters 54.
-- Apply as postgres: supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/rollback/054_revert.sql"
begin;
do $guard$ begin
 if not exists(select 1 from spotivity_private.migrations where version=54) then raise exception '054 is not applied.'; end if;
 if exists(select 1 from spotivity_private.migrations where version>54) then raise exception 'A later migration depends on 054; review before reverting.'; end if;
end $guard$;

drop trigger if exists zz_spotivity_open_match_booking on public.rezervari;
delete from spotivity_private.notification_outbox where kind='open_match';
alter table spotivity_private.notification_outbox drop constraint notification_outbox_open_match_check;
alter table spotivity_private.notification_outbox drop constraint notification_outbox_kind_check;
alter table spotivity_private.notification_outbox add constraint notification_outbox_kind_check check(kind in (
 'booking_created_client','booking_created_owner','booking_cancelled_client','booking_cancelled_owner','booking_attendance_client','chat_owner','chat_client','account_welcome'));

drop function spotivity_private.notification_payload(uuid);
alter function spotivity_private.notification_payload_v53(uuid) rename to notification_payload;
revoke all on function spotivity_private.notification_payload(uuid) from public,anon,authenticated,service_role;

-- Exact 034 body (as before 054).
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
          'booking_cancelled_client','booking_cancelled_owner','chat_owner','chat_client','account_welcome','booking_attendance_client')))) then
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

do $drop$
declare item record;
begin
 for item in select p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='public' and p.proname in ('list_open_matches','get_open_match','create_open_match','update_open_match','cancel_open_match',
    'join_open_match','leave_open_match','remove_open_match_player','set_open_match_no_show','report_open_match_organizer','my_open_matches',
    'my_open_match_standing','contest_open_match_no_show','admin_list_open_match_no_shows','admin_resolve_open_match_contest',
    'admin_list_open_match_bans','admin_pardon_open_match_ban'))
   or (n.nspname='spotivity_private' and p.proname in ('cancel_open_match_for_booking','open_match_notification_payload','open_match_notify',
    'open_match_require_organizer','open_match_json','open_match_status','open_match_standing','open_match_joined','open_match_booking_active',
    'open_match_clean_text','open_match_name','open_match_account'))
  order by n.nspname desc loop
  execute format('drop function %s',item.sig);
 end loop;
end
$drop$;
drop table spotivity_private.open_match_events,spotivity_private.open_match_pardons,spotivity_private.open_match_organizer_reports,
 spotivity_private.open_match_no_shows,spotivity_private.open_match_players,spotivity_private.open_matches;
delete from spotivity_private.migrations where version=54;
notify pgrst,'reload schema';
commit;
