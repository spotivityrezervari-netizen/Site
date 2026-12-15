-- 059: waiting list for booked hours ("Listă de așteptare"), owner's request 15.12.2026:
-- „dacă o oră este rezervată deja, să poți să intri într-un waiting list pe aceeași oră și
-- dacă cel care a rezervat anulează, să primești mail și să poți rezerva tu”.
-- Documentation: LISTA_ASTEPTARE.md in this folder.
--
--  * A signed-in, email-confirmed account joins the list of one booked hour on one court
--    (court + start instant). Only hours that are booked by someone else, still bookable
--    (inside the 7-day window, at least 1 hour ahead, in the court's hours) can be joined.
--  * When that hour is freed (cancelled by the client or the staff, deleted, or moved), every
--    person waiting for it gets ONE email through the existing outbox -> booking-notifications
--    worker -> Make -> Resend path, with a new kind 'booking_waitlist'. The hour is NOT held:
--    the first person to book it gets it (the "notify me" model). Nothing in the booking path
--    changes: creation, prices, limits, restrictions and cancellations stay exactly as they are.
--  * The email content is computed when it is sent, so it lists only hours that are still free;
--    if the hour was booked again before sending, the email is skipped (never sent late).
--  * Booking the hour (or any booking for the same sport and day, because the existing rule
--    allows one booking per sport and day) closes that person's entries for that day.
--  * Limits: 10 waiting hours per person, 30 joins per 24 hours, 15 people per hour,
--    10 waiting-list emails per person per 24 hours. Old entries are deleted after 30 days.
--  * A failure in the waiting-list side effects never blocks a cancellation (logged, skipped).
--
-- Tables live in spotivity_private; the browser only calls the RPCs below.
-- Two reviewed functions are replaced/wrapped (hash-checked): claim_booking_notifications
-- (same as 054 + the new kind) and notification_payload (wrapped, previous kept as _v58).
-- Apply as postgres, after 058. Not re-runnable (guarded).
begin;

do $guard$
declare item record;
begin
 if not exists(select 1 from spotivity_private.migrations where version=58) then
  raise exception 'Apply 058 before 059.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>=59) then
  raise exception 'Migration 059 is already applied or superseded.';
 end if;
 if to_regclass('spotivity_private.booking_waitlist') is not null
  or to_regclass('spotivity_private.booking_waitlist_alerts') is not null
  or to_regprocedure('spotivity_private.notification_payload_v58(uuid)') is not null then
  raise exception 'Review unregistered waiting list objects before migration 059.';
 end if;
 for item in select * from (values
  ('public.claim_booking_notifications(integer,integer,uuid,text[])','3494653f4932a42e89538765431873a8'),
  ('spotivity_private.notification_payload(uuid)','0fac6514f6e5a23334a9de756539213b')
 ) expected(signature,hash) loop
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(item.signature) and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E' \t\r\n'))=item.hash) then
   raise exception 'Review % before 059.',item.signature;
  end if;
 end loop;
 if pg_get_constraintdef((select oid from pg_constraint where conrelid='spotivity_private.notification_outbox'::regclass and conname='notification_outbox_kind_check'))
   <>'CHECK ((kind = ANY (ARRAY[''booking_created_client''::text, ''booking_created_owner''::text, ''booking_cancelled_client''::text, ''booking_cancelled_owner''::text, ''booking_attendance_client''::text, ''chat_owner''::text, ''chat_client''::text, ''account_welcome''::text, ''open_match''::text])))' then
  raise exception 'Review notification_outbox_kind_check before 059.';
 end if;
 if pg_get_constraintdef((select oid from pg_constraint where conrelid='spotivity_private.notification_outbox'::regclass and conname='notification_outbox_check'))
   <>'CHECK ((((kind = ANY (ARRAY[''chat_owner''::text, ''chat_client''::text])) AND (chat_id IS NOT NULL) AND (booking_id IS NULL)) OR ((kind = ''account_welcome''::text) AND (booking_id IS NULL) AND (chat_id IS NULL) AND (recipient_user_id IS NOT NULL)) OR ((kind <> ALL (ARRAY[''chat_owner''::text, ''chat_client''::text, ''account_welcome''::text])) AND (booking_id IS NOT NULL) AND (chat_id IS NULL))))' then
  raise exception 'Review notification_outbox_check before 059.';
 end if;
end
$guard$;

-- ---------------------------------------------------------------- tables
create table spotivity_private.booking_waitlist(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 court_id text not null check(char_length(court_id) between 1 and 80),
 court_name text not null,
 sport text not null,
 booking_day date not null,
 hour text not null check(hour ~ '^(0[0-9]|1[0-9]|2[0-3]):00$'),
 starts_at timestamptz not null,
 status text not null default 'waiting' check(status in ('waiting','left','booked','closed')),
 notified_count integer not null default 0 check(notified_count>=0),
 last_notified_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index spotivity_waitlist_one_entry on spotivity_private.booking_waitlist(user_id,court_id,starts_at) where status='waiting';
create index spotivity_waitlist_slot on spotivity_private.booking_waitlist(court_id,starts_at) where status='waiting';
create index spotivity_waitlist_user on spotivity_private.booking_waitlist(user_id,created_at);

-- One row per waiting-list email; the outbox job points to it (event_key).
create table spotivity_private.booking_waitlist_alerts(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 court_id text not null,
 booking_day date not null,
 created_at timestamptz not null default now()
);
create index spotivity_waitlist_alert_user on spotivity_private.booking_waitlist_alerts(user_id,created_at);

alter table spotivity_private.booking_waitlist enable row level security;
alter table spotivity_private.booking_waitlist_alerts enable row level security;
revoke all on spotivity_private.booking_waitlist,spotivity_private.booking_waitlist_alerts from public,anon,authenticated,service_role;

-- ---------------------------------------------------------------- helpers
-- Court identity of a booking row: the permanent name registry (026), as the restriction guard does.
create function spotivity_private.waitlist_court_of(p_court_name text) returns text
language sql stable security definer set search_path='' as $$
 select n.court_id from spotivity_private.court_name_registry n where n.court_name=p_court_name
$$;

-- An active booking holds this hour on this court (any of the court's names).
create function spotivity_private.waitlist_slot_taken(p_court_id text,p_starts_at timestamptz) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.rezervari r
  join spotivity_private.court_name_registry n on n.court_name=r.teren and n.court_id=p_court_id
  where r.stare='activa' and r.starts_at=p_starts_at)
$$;

-- The hour could be booked right now by a client (same rules as create_booking_group_internal).
create function spotivity_private.waitlist_slot_bookable(p_court public.terenuri,p_day date,p_hour text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 return p_court.id is not null and p_court.este_activ is not false
  and p_court.sport in ('Fotbal','Baschet','Tenis','Volei','Tenis Picior')
  and p_court.pret is not null and p_court.pret>=0
  and p_hour=any(p_court.ore_rezervabile)
  and p_day>=(statement_timestamp() at time zone 'Europe/Bucharest')::date
  and p_day<=(statement_timestamp() at time zone 'Europe/Bucharest')::date+6
  and spotivity_private.booking_instant(p_day::text,p_hour)>=statement_timestamp()+interval '1 hour';
exception when others then return false;
end
$$;

-- The existing one-booking-per-sport-and-day rule (027): such a person could not book the hour.
create function spotivity_private.waitlist_has_day_booking(p_user uuid,p_sport text,p_day date) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.rezervari r where r.stare='activa' and r.client_user_id=p_user
  and r.data_str=p_day::text and r.sport=p_sport)
$$;

create function spotivity_private.waitlist_restricted(p_user uuid,p_court_id text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from spotivity_private.booking_restrictions r
  where r.revoked_at is null and (r.expires_at is null or r.expires_at>statement_timestamp())
   and (r.court_id is null or r.court_id=p_court_id) and r.customer_user_id=p_user)
$$;

create function spotivity_private.waitlist_entry_json(e spotivity_private.booking_waitlist) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t public.terenuri%rowtype; base text;
begin
 select * into t from public.terenuri where id::text=e.court_id;
 if found then select bs.nume into base from public.baze_sportive bs where bs.id=t.baza_sportiva_id; end if;
 return jsonb_build_object('id',e.id,'court_id',e.court_id,'court_name',coalesce(t.nume,e.court_name),
  'sport',e.sport,'base_name',coalesce(base,''),'city',coalesce(t.oras,''),
  'day',e.booking_day::text,'hour',e.hour,'starts_at',e.starts_at,'status',e.status,'created_at',e.created_at,
  'waiting',(select count(*) from spotivity_private.booking_waitlist w where w.court_id=e.court_id and w.starts_at=e.starts_at and w.status='waiting'),
  'available',e.status='waiting' and t.id is not null
   and spotivity_private.waitlist_slot_bookable(t,e.booking_day,e.hour)
   and not spotivity_private.waitlist_slot_taken(e.court_id,e.starts_at));
end
$$;

-- ---------------------------------------------------------------- RPCs (signed-in clients)
create function public.join_booking_waitlist(p_court_id text,p_day date,p_hour text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); t public.terenuri%rowtype; slot_at timestamptz; e spotivity_private.booking_waitlist%rowtype;
begin
 if me is null or not exists(select 1 from auth.users u where u.id=me and u.email_confirmed_at is not null) then
  raise exception 'waitlist_sign_in' using errcode='42501';
 end if;
 if p_court_id is null or char_length(p_court_id)>80 or p_day is null or p_hour is null or p_hour !~ '^(0[0-9]|1[0-9]|2[0-3]):00$' then
  raise exception 'waitlist_invalid' using errcode='22023';
 end if;
 select * into t from public.terenuri where id::text=p_court_id;
 if not found or not spotivity_private.waitlist_slot_bookable(t,p_day,p_hour) then
  raise exception 'waitlist_slot_unavailable' using errcode='22023';
 end if;
 slot_at:=spotivity_private.booking_instant(p_day::text,p_hour);
 -- Serialize this person's limits and the hour's capacity.
 perform pg_advisory_xact_lock(hashtextextended('spotivity-waitlist-user:'||me::text,59));
 perform pg_advisory_xact_lock(hashtextextended('spotivity-waitlist-slot:'||t.id::text||':'||slot_at::text,59));
 select * into e from spotivity_private.booking_waitlist w where w.user_id=me and w.court_id=t.id::text and w.starts_at=slot_at and w.status='waiting';
 if found then return spotivity_private.waitlist_entry_json(e); end if;
 if not spotivity_private.waitlist_slot_taken(t.id::text,slot_at) then
  raise exception 'waitlist_slot_free' using errcode='22023';
 end if;
 if exists(select 1 from public.rezervari r join spotivity_private.court_name_registry n on n.court_name=r.teren and n.court_id=t.id::text
   where r.stare='activa' and r.starts_at=slot_at and r.client_user_id=me) then
  raise exception 'waitlist_own_booking' using errcode='22023';
 end if;
 if spotivity_private.waitlist_has_day_booking(me,t.sport,p_day) then
  raise exception 'waitlist_has_booking' using errcode='22023';
 end if;
 if spotivity_private.waitlist_restricted(me,t.id::text) then
  raise exception 'waitlist_restricted' using errcode='42501';
 end if;
 if (select count(*) from spotivity_private.booking_waitlist w where w.user_id=me and w.status='waiting' and w.starts_at>statement_timestamp())>=10 then
  raise exception 'waitlist_limit' using errcode='P0001';
 end if;
 if (select count(*) from spotivity_private.booking_waitlist w where w.user_id=me and w.created_at>statement_timestamp()-interval '24 hours')>=30 then
  raise exception 'waitlist_rate_limited' using errcode='P0001';
 end if;
 if (select count(*) from spotivity_private.booking_waitlist w where w.court_id=t.id::text and w.starts_at=slot_at and w.status='waiting')>=15 then
  raise exception 'waitlist_full' using errcode='P0001';
 end if;
 insert into spotivity_private.booking_waitlist(user_id,court_id,court_name,sport,booking_day,hour,starts_at)
 values(me,t.id::text,t.nume,t.sport,p_day,p_hour,slot_at) returning * into e;
 return spotivity_private.waitlist_entry_json(e);
end
$$;

create function public.leave_booking_waitlist(p_entry_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'waitlist_sign_in' using errcode='42501'; end if;
 update spotivity_private.booking_waitlist set status='left',updated_at=statement_timestamp()
 where id=p_entry_id and user_id=me and status='waiting';
 if not found then raise exception 'waitlist_not_found' using errcode='22023'; end if;
 return jsonb_build_object('id',p_entry_id,'status','left');
end
$$;

-- The person's future waiting hours, with "available" when the hour is free and bookable now.
create function public.my_booking_waitlist() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'waitlist_sign_in' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(spotivity_private.waitlist_entry_json(w) order by w.starts_at,w.court_name)
  from spotivity_private.booking_waitlist w where w.user_id=me and w.status='waiting' and w.starts_at>statement_timestamp()),'[]'::jsonb);
end
$$;

-- ---------------------------------------------------------------- triggers on bookings
-- A booked hour became free: one email per waiting person (pending emails for the same court and
-- day are merged, because their content is computed when sent). Never blocks the cancellation.
create function spotivity_private.notify_booking_waitlist() returns trigger
language plpgsql security definer set search_path='' as $$
declare court text; w record; alert uuid; queued boolean:=false;
begin
 begin
  court:=spotivity_private.waitlist_court_of(old.teren);
  if court is null or old.starts_at<statement_timestamp()+interval '1 hour' then return null; end if;
  for w in select distinct x.user_id from spotivity_private.booking_waitlist x
   where x.court_id=court and x.starts_at=old.starts_at and x.status='waiting'
    and x.user_id is distinct from old.client_user_id loop
   if exists(select 1 from spotivity_private.booking_waitlist_alerts a
     join spotivity_private.notification_outbox o on o.kind='booking_waitlist' and o.event_key=a.id::text
     where a.user_id=w.user_id and a.court_id=court and a.booking_day=old.data_str::date and o.status in ('queued','retry','leased')) then
    continue;
   end if;
   if (select count(*) from spotivity_private.booking_waitlist_alerts a where a.user_id=w.user_id and a.created_at>statement_timestamp()-interval '24 hours')>=10 then
    continue;
   end if;
   insert into spotivity_private.booking_waitlist_alerts(user_id,court_id,booking_day) values(w.user_id,court,old.data_str::date) returning id into alert;
   insert into spotivity_private.notification_outbox(kind,event_key,recipient_key,recipient_user_id)
   values('booking_waitlist',alert::text,'user:'||w.user_id::text,w.user_id) on conflict do nothing;
   queued:=true;
  end loop;
  if queued then perform spotivity_private.wake_notification_worker(); end if;
 exception when others then
  raise warning 'booking waitlist notification skipped: %',sqlerrm;
 end;
 return null;
end
$$;
-- ora/data_str are listed because a BEFORE trigger recomputes starts_at from them.
create trigger zz_spotivity_waitlist_freed after update of stare,starts_at,teren,ora,data_str on public.rezervari
 for each row when (old.stare='activa' and (new.stare is distinct from 'activa' or new.starts_at is distinct from old.starts_at or new.teren is distinct from old.teren))
 execute function spotivity_private.notify_booking_waitlist();
create trigger zz_spotivity_waitlist_deleted after delete on public.rezervari
 for each row when (old.stare='activa')
 execute function spotivity_private.notify_booking_waitlist();

-- A new active booking of a waiting person closes their entries for that sport and day.
create function spotivity_private.close_booking_waitlist() returns trigger
language plpgsql security definer set search_path='' as $$
declare court text;
begin
 begin
  court:=spotivity_private.waitlist_court_of(new.teren);
  update spotivity_private.booking_waitlist set status=case when court_id=court and starts_at=new.starts_at then 'booked' else 'closed' end,
   updated_at=statement_timestamp()
  where user_id=new.client_user_id and status='waiting' and booking_day::text=new.data_str and sport=new.sport;
 exception when others then
  raise warning 'booking waitlist close skipped: %',sqlerrm;
 end;
 return null;
end
$$;
create trigger zz_spotivity_waitlist_booked after insert or update of stare on public.rezervari
 for each row when (new.stare='activa' and new.client_user_id is not null)
 execute function spotivity_private.close_booking_waitlist();

-- ---------------------------------------------------------------- notifications
alter table spotivity_private.notification_outbox drop constraint notification_outbox_kind_check;
alter table spotivity_private.notification_outbox add constraint notification_outbox_kind_check check(kind in (
 'booking_created_client','booking_created_owner','booking_cancelled_client','booking_cancelled_owner','booking_attendance_client',
 'chat_owner','chat_client','account_welcome','open_match','booking_waitlist'));
-- Same three cases as before; the waiting-list email belongs to a person, not to a booking.
alter table spotivity_private.notification_outbox drop constraint notification_outbox_check;
alter table spotivity_private.notification_outbox add constraint notification_outbox_check check(
 (kind in ('chat_owner','chat_client') and chat_id is not null and booking_id is null)
 or (kind in ('account_welcome','booking_waitlist') and booking_id is null and chat_id is null and recipient_user_id is not null)
 or (kind not in ('chat_owner','chat_client','account_welcome','booking_waitlist') and booking_id is not null and chat_id is null));

create function spotivity_private.booking_waitlist_notification_payload(p_notification_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare job spotivity_private.notification_outbox%rowtype; a spotivity_private.booking_waitlist_alerts%rowtype;
 t public.terenuri%rowtype; email text; person text; base text; hours text[]; first_entry uuid; sport text;
begin
 select * into job from spotivity_private.notification_outbox where id=p_notification_id and kind='booking_waitlist';
 if not found then return null; end if;
 select * into a from spotivity_private.booking_waitlist_alerts where id::text=job.event_key and user_id=job.recipient_user_id;
 if not found then return null; end if;
 select lower(btrim(u.email)),nullif(btrim(c.nume),'') into email,person from auth.users u left join public.clienti c on c.user_id=u.id
  where u.id=a.user_id and u.email_confirmed_at is not null;
 if email is null then return null; end if;
 select * into t from public.terenuri where id::text=a.court_id;
 if not found then return null; end if;
 -- Only the hours that are still free and bookable now; otherwise the email is skipped.
 select array_agg(w.hour order by w.starts_at),(array_agg(w.id order by w.starts_at))[1],min(w.sport) into hours,first_entry,sport
 from spotivity_private.booking_waitlist w
 where w.user_id=a.user_id and w.court_id=a.court_id and w.booking_day=a.booking_day and w.status='waiting'
  and spotivity_private.waitlist_slot_bookable(t,w.booking_day,w.hour)
  and not spotivity_private.waitlist_slot_taken(w.court_id,w.starts_at);
 if hours is null or spotivity_private.waitlist_has_day_booking(a.user_id,sport,a.booking_day)
  or spotivity_private.waitlist_restricted(a.user_id,a.court_id) then return null; end if;
 select bs.nume into base from public.baze_sportive bs where bs.id=t.baza_sportiva_id;
 return jsonb_build_object('notification_id',job.id,'kind','booking_waitlist','booking_id',null,
  'recipient',jsonb_build_object('email',email,'name',coalesce(person,'')),
  'waitlist',jsonb_build_object('entryId',first_entry,'courtId',t.id::text,'courtName',t.nume,'sport',t.sport,
   'baseName',coalesce(base,''),'city',coalesce(t.oras,''),'mapsURL',coalesce(t.locatie,''),
   'dayISO',a.booking_day::text,'hours',to_jsonb(hours),'pricePerHour',t.pret));
end
$$;

alter function spotivity_private.notification_payload(uuid) rename to notification_payload_v58;
create function spotivity_private.notification_payload(p_notification_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from spotivity_private.notification_outbox n where n.id=p_notification_id and n.kind='booking_waitlist') then
  return spotivity_private.booking_waitlist_notification_payload(p_notification_id);
 end if;
 return spotivity_private.notification_payload_v58(p_notification_id);
end
$$;

-- Same as 054, with 'booking_waitlist' accepted, and a claimed waiting-list email counted on its entries.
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
          'booking_cancelled_client','booking_cancelled_owner','chat_owner','chat_client','account_welcome','booking_attendance_client','open_match','booking_waitlist')))) then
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
    if candidate.kind='booking_waitlist' and candidate.attempts=0 then
      update spotivity_private.booking_waitlist w set notified_count=notified_count+1,last_notified_at=statement_timestamp()
      from spotivity_private.booking_waitlist_alerts a
      where a.id::text=candidate.event_key and w.user_id=a.user_id and w.court_id=a.court_id and w.booking_day=a.booking_day and w.status='waiting';
    end if;
    return next payload||jsonb_build_object('lease_token',lease,'attempt',candidate.attempts+1);
  end loop;
end
$$;

-- ---------------------------------------------------------------- maintenance
create function spotivity_private.booking_waitlist_maintenance() returns void
language plpgsql security definer set search_path='' as $$
begin
 delete from spotivity_private.booking_waitlist where starts_at<statement_timestamp()-interval '30 days';
 delete from spotivity_private.booking_waitlist_alerts a where a.created_at<statement_timestamp()-interval '30 days'
  and not exists(select 1 from spotivity_private.notification_outbox o where o.kind='booking_waitlist' and o.event_key=a.id::text and o.status in ('queued','retry','leased'));
end
$$;
do $cron$
begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
  execute 'select cron.schedule($1,$2,$3)' using 'spotivity-booking-waitlist','17 3 * * *','select spotivity_private.booking_waitlist_maintenance()';
 end if;
end
$cron$;

-- ---------------------------------------------------------------- grants
do $grants$
declare item record; signature text;
begin
 for item in select p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='spotivity_private' and (p.proname like 'waitlist%' or p.proname like '%booking_waitlist%'
   or p.proname in ('notification_payload','notification_payload_v58')) loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',item.sig);
 end loop;
 foreach signature in array array['public.join_booking_waitlist(text,date,text)','public.leave_booking_waitlist(uuid)','public.my_booking_waitlist()'] loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);
  execute format('grant execute on function %s to authenticated',signature);
 end loop;
 revoke all on function public.claim_booking_notifications(integer,integer,uuid,text[]) from public,anon,authenticated;
 grant execute on function public.claim_booking_notifications(integer,integer,uuid,text[]) to service_role;
end
$grants$;

comment on table spotivity_private.booking_waitlist is 'Waiting list for booked hours (059). Freed hours email every waiting person; the first to book gets the hour. Never holds or changes bookings.';
comment on table spotivity_private.booking_waitlist_alerts is 'One row per waiting-list email (outbox event_key). Content is computed when sent: only hours still free.';
insert into spotivity_private.migrations(version) values(59) on conflict(version) do nothing;
notify pgrst,'reload schema';
commit;
