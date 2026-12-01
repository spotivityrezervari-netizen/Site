-- 054: open matches ("Meciuri deschise" / "Caută jucători"), owner's request
-- 01.12.2026. Specification: Desktop\Spotivity\Modificari\Idei\meciuri-deschise.md
-- and OPEN_MATCHES.md in this folder.
--
--  * An organizer opens a match from their own confirmed, future booking. The
--    court, time, place and price come from the booking; the organizer sets
--    how many players are already there and how many are needed in total.
--  * Signed-in, email-confirmed accounts join with one action. The match row
--    is locked while joining, so the last place cannot be taken twice.
--  * Price per player = booking total / total players (shown only; paid at the court).
--  * Cancelling any hour of the booking cancels the match (trigger below) and
--    every read also re-checks the booking, as a second line of defence.
--  * Separate no-show system, independent from late cancellations, base
--    attendance and booking restrictions: 3 no-shows in 180 days -> 14 days
--    without open matches; afterwards 3 more (never expiring) -> permanent.
--    Bans are computed from valid no-shows, never stored, so an accepted
--    contest or a superadmin pardon corrects everything automatically.
--    Bookings are never affected.
--  * Emails use the existing outbox -> booking-notifications worker -> Make ->
--    Resend path with ONE new kind, 'open_match' (event inside the payload).
--
-- Tables live in spotivity_private; the browser only calls the RPCs below.
-- Existing tables, bookings and triggers are not modified; two reviewed
-- functions are extended (hash-checked): claim_booking_notifications and
-- notification_payload (wrapped, the previous version is kept as _v53).
-- Apply as postgres, after 053. Not re-runnable (guarded).
begin;

do $guard$
declare item record;
begin
 if not exists(select 1 from spotivity_private.migrations where version=53) then
  raise exception 'Apply 053 before 054.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>=54) then
  raise exception 'Migration 054 is already applied or superseded.';
 end if;
 if to_regclass('spotivity_private.open_matches') is not null
  or to_regclass('spotivity_private.open_match_players') is not null
  or to_regclass('spotivity_private.open_match_no_shows') is not null
  or to_regprocedure('spotivity_private.notification_payload_v53(uuid)') is not null then
  raise exception 'Review unregistered open match objects before migration 054.';
 end if;
 for item in select * from (values
  ('public.claim_booking_notifications(integer,integer,uuid,text[])','e980f57d80734ac4a2c2cd2b49712688'),
  ('spotivity_private.notification_payload(uuid)','3a1810205af5ae4f297307b1aec196b8')
 ) expected(signature,hash) loop
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(item.signature) and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E' \t\r\n'))=item.hash) then
   raise exception 'Review % before 054.',item.signature;
  end if;
 end loop;
 if pg_get_constraintdef((select oid from pg_constraint where conrelid='spotivity_private.notification_outbox'::regclass and conname='notification_outbox_kind_check'))
   <>'CHECK ((kind = ANY (ARRAY[''booking_created_client''::text, ''booking_created_owner''::text, ''booking_cancelled_client''::text, ''booking_cancelled_owner''::text, ''booking_attendance_client''::text, ''chat_owner''::text, ''chat_client''::text, ''account_welcome''::text])))' then
  raise exception 'Review notification_outbox_kind_check before 054.';
 end if;
end
$guard$;

-- ---------------------------------------------------------------- tables
create table spotivity_private.open_matches(
 id uuid primary key default gen_random_uuid(),
 booking_id uuid not null references spotivity_private.booking_groups(id) on delete cascade,
 organizer_id uuid not null references auth.users(id) on delete cascade,
 court_id text not null, court_name text not null, sport text not null,
 base_name text, city text,
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 total_price numeric not null check(total_price>=0),
 players_present integer not null check(players_present between 1 and 29),
 players_total integer not null check(players_total between 2 and 30),
 level text not null default 'any' check(level in ('any','beginner','intermediate','advanced')),
 note text check(note is null or char_length(note) between 1 and 300),
 status text not null default 'open' check(status in ('open','cancelled')),
 cancelled_reason text check(cancelled_reason in ('organizer','booking_cancelled')),
 cancelled_at timestamptz,
 created_at timestamptz not null default statement_timestamp(),
 updated_at timestamptz not null default statement_timestamp(),
 check(players_present<players_total),
 check((status='open' and cancelled_reason is null and cancelled_at is null)
  or (status='cancelled' and cancelled_reason is not null and cancelled_at is not null))
);
-- One open match per booking; a cancelled one may be reopened.
create unique index spotivity_open_match_booking on spotivity_private.open_matches(booking_id) where status='open';
create index spotivity_open_match_listing on spotivity_private.open_matches(starts_at) where status='open';
create index spotivity_open_match_organizer on spotivity_private.open_matches(organizer_id,ends_at);

create table spotivity_private.open_match_players(
 match_id uuid not null references spotivity_private.open_matches(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'joined' check(status in ('joined','left','removed')),
 joined_at timestamptz not null default statement_timestamp(),
 left_at timestamptz,
 late_leave boolean not null default false,
 primary key(match_id,user_id),
 check((status='joined' and left_at is null and not late_leave) or (status<>'joined' and left_at is not null)),
 check(not late_leave or status='left')
);
create index spotivity_open_match_player_user on spotivity_private.open_match_players(user_id,joined_at);

create table spotivity_private.open_match_no_shows(
 id uuid primary key default gen_random_uuid(),
 match_id uuid references spotivity_private.open_matches(id) on delete set null,
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('no_show','late_leave','organizer_no_show')),
 marked_by uuid,
 -- Snapshot, so history survives a deleted booking/match.
 court_name text not null, sport text not null, starts_at timestamptz not null,
 status text not null default 'active' check(status in ('active','contested','annulled')),
 contest_text text check(contest_text is null or char_length(contest_text) between 10 and 500),
 contested_at timestamptz,
 resolved_by uuid, resolved_at timestamptz,
 resolution_note text check(resolution_note is null or char_length(resolution_note)<=500),
 created_at timestamptz not null default statement_timestamp(),
 unique(match_id,user_id),
 check(status<>'contested' or (contest_text is not null and resolved_at is null)),
 check(status<>'annulled' or resolved_at is not null)
);
create index spotivity_open_match_no_show_user on spotivity_private.open_match_no_shows(user_id,created_at);
create index spotivity_open_match_no_show_contested on spotivity_private.open_match_no_shows(contested_at) where status='contested';

create table spotivity_private.open_match_organizer_reports(
 match_id uuid not null references spotivity_private.open_matches(id) on delete cascade,
 reporter_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default statement_timestamp(),
 primary key(match_id,reporter_id)
);

create table spotivity_private.open_match_pardons(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 granted_by uuid not null,
 note text check(note is null or char_length(note)<=500),
 granted_at timestamptz not null default statement_timestamp()
);
create index spotivity_open_match_pardon_user on spotivity_private.open_match_pardons(user_id,granted_at);

create table spotivity_private.open_match_events(
 id uuid primary key default gen_random_uuid(),
 match_id uuid not null references spotivity_private.open_matches(id) on delete cascade,
 event text not null check(event in ('match_full','player_left','match_cancelled','player_removed','no_show')),
 recipient_id uuid not null references auth.users(id) on delete cascade,
 subject_id uuid,
 no_show_id uuid references spotivity_private.open_match_no_shows(id) on delete cascade,
 created_at timestamptz not null default statement_timestamp()
);

do $lock$
declare t text;
begin
 foreach t in array array['open_matches','open_match_players','open_match_no_shows','open_match_organizer_reports','open_match_pardons','open_match_events'] loop
  execute format('alter table spotivity_private.%I enable row level security',t);
  execute format('revoke all on spotivity_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end
$lock$;

-- ---------------------------------------------------------------- helpers
create function spotivity_private.open_match_account() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null or not exists(select 1 from auth.users u where u.id=me and u.email_confirmed_at is not null) then
  raise exception 'open_match_sign_in' using errcode='42501';
 end if;
 return me;
end
$$;

-- "Andrei P." from the saved profile name; never email or phone.
create function spotivity_private.open_match_name(p_user uuid) returns text
language sql stable security definer set search_path='' as $$
 select coalesce((
  select case when cardinality(parts)>1 then left(parts[1],30)||' '||upper(left(parts[2],1))||'.' else left(parts[1],30) end
  from (select regexp_split_to_array(name,' ') parts from (
   select btrim(regexp_replace(regexp_replace(c.nume,'[[:cntrl:]]',' ','g'),'\s+',' ','g')) name
   from public.clienti c where c.user_id=p_user and nullif(btrim(c.nume),'') is not null limit 1) n) p),'Jucător')
$$;

create function spotivity_private.open_match_clean_text(p_value text) returns text
language sql immutable set search_path='' as $$
 select nullif(btrim(regexp_replace(regexp_replace(coalesce(p_value,''),'[[:cntrl:]]',' ','g'),' {2,}',' ','g')),'')
$$;

-- Valid only while every hour of the booking is still active.
create function spotivity_private.open_match_booking_active(p_booking uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.rezervari r where r.booking_group_id=p_booking)
  and not exists(select 1 from public.rezervari r where r.booking_group_id=p_booking and r.stare is distinct from 'activa')
$$;

create function spotivity_private.open_match_joined(p_match uuid) returns integer
language sql stable security definer set search_path='' as $$
 select count(*)::integer from spotivity_private.open_match_players where match_id=p_match and status='joined'
$$;

-- Ban state, computed from valid no-shows after the latest pardon.
create function spotivity_private.open_match_standing(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare item record; pardon timestamptz; recent timestamptz[]:='{}'; first_ban timestamptz; permanent_at timestamptz;
 second integer:=0; strikes integer; until timestamptz;
begin
 select max(granted_at) into pardon from spotivity_private.open_match_pardons where user_id=p_user;
 for item in select n.created_at from spotivity_private.open_match_no_shows n
  where n.user_id=p_user and n.status in ('active','contested') and (pardon is null or n.created_at>pardon)
  order by n.created_at,n.id loop
  if first_ban is null then
   recent:=array(select x from unnest(recent||item.created_at) x where x>item.created_at-interval '180 days');
   if cardinality(recent)>=3 then first_ban:=item.created_at; end if;
  elsif permanent_at is null then
   second:=second+1;
   if second>=3 then permanent_at:=item.created_at; end if;
  end if;
 end loop;
 if first_ban is null then
  select count(*)::integer into strikes from unnest(recent) x where x>statement_timestamp()-interval '180 days';
 else strikes:=second; end if;
 until:=case when permanent_at is null and first_ban+interval '14 days'>statement_timestamp() then first_ban+interval '14 days' end;
 return jsonb_build_object('strikes',strikes,'limit',3,
  'tier',case when permanent_at is not null then 2 when first_ban is not null then 1 else 0 end,
  'banned_until',until,'permanent',permanent_at is not null,
  'can_join',permanent_at is null and until is null);
end
$$;

create function spotivity_private.open_match_status(m spotivity_private.open_matches) returns text
language sql stable security definer set search_path='' as $$
 select case when m.status='cancelled' or not spotivity_private.open_match_booking_active(m.booking_id) then 'cancelled'
  when m.ends_at<=statement_timestamp() then 'finished'
  when m.starts_at<=statement_timestamp() then 'started'
  when m.players_total-m.players_present-spotivity_private.open_match_joined(m.id)<=0 then 'full'
  else 'open' end
$$;

create function spotivity_private.open_match_json(m spotivity_private.open_matches,p_me uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare joined integer:=spotivity_private.open_match_joined(m.id); state text:=spotivity_private.open_match_status(m);
 mine spotivity_private.open_match_players%rowtype; maps text;
begin
 if p_me is not null then select * into mine from spotivity_private.open_match_players where match_id=m.id and user_id=p_me; end if;
 select t.locatie into maps from public.terenuri t where t.id::text=m.court_id;
 return jsonb_build_object('id',m.id,'status',state,'sport',m.sport,'court_name',m.court_name,
  'base_name',coalesce(m.base_name,''),'city',coalesce(m.city,''),'maps_url',coalesce(maps,''),
  'court_id',m.court_id,'starts_at',m.starts_at,'ends_at',m.ends_at,
  'day',(m.starts_at at time zone 'Europe/Bucharest')::date,
  'start_time',to_char(m.starts_at at time zone 'Europe/Bucharest','HH24:MI'),
  'end_time',to_char(m.ends_at at time zone 'Europe/Bucharest','HH24:MI'),
  'players_total',m.players_total,'players_present',m.players_present,'joined',joined,
  'spots_left',greatest(0,m.players_total-m.players_present-joined),
  'total_price',m.total_price,'price_per_player',round(m.total_price/m.players_total,2),
  'level',m.level,'note',coalesce(m.note,''),
  'organizer_name',spotivity_private.open_match_name(m.organizer_id),
  'is_organizer',p_me is not null and p_me=m.organizer_id,
  'my_status',mine.status,
  'leave_is_late',mine.status='joined' and m.starts_at-statement_timestamp()<interval '2 hours');
end
$$;

-- Queue one in-app/email event; the worker renders it (kind 'open_match').
create function spotivity_private.open_match_notify(p_match uuid,p_event text,p_recipient uuid,p_subject uuid default null,p_no_show uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare event_id uuid; booking uuid;
begin
 select booking_id into booking from spotivity_private.open_matches where id=p_match;
 insert into spotivity_private.open_match_events(match_id,event,recipient_id,subject_id,no_show_id)
 values(p_match,p_event,p_recipient,p_subject,p_no_show) returning id into event_id;
 insert into spotivity_private.notification_outbox(kind,event_key,recipient_key,recipient_user_id,booking_id)
 values('open_match',event_id::text,'user:'||p_recipient::text,p_recipient,booking) on conflict do nothing;
 perform spotivity_private.wake_notification_worker();
end
$$;

create function spotivity_private.open_match_require_organizer(p_match uuid,p_me uuid) returns spotivity_private.open_matches
language plpgsql security definer set search_path='' as $$
declare m spotivity_private.open_matches%rowtype;
begin
 select * into m from spotivity_private.open_matches where id=p_match for update;
 if not found or m.organizer_id<>p_me then raise exception 'open_match_not_found' using errcode='42501'; end if;
 return m;
end
$$;

-- ---------------------------------------------------------------- public RPCs
create function public.list_open_matches(p_city text default null,p_sport text default null,p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid(); result jsonb;
begin
 if p_limit is null or p_limit not between 1 and 100 or char_length(coalesce(p_city,''))>80 or char_length(coalesce(p_sport,''))>40 then
  raise exception 'open_match_invalid' using errcode='22023';
 end if;
 select coalesce(jsonb_agg(spotivity_private.open_match_json(m,me) order by m.starts_at,m.id),'[]'::jsonb) into result
 from (select o.* from spotivity_private.open_matches o
  where o.status='open' and o.starts_at>statement_timestamp()
   and (nullif(btrim(p_city),'') is null or lower(o.city)=lower(btrim(p_city)))
   and (nullif(btrim(p_sport),'') is null or lower(o.sport)=lower(btrim(p_sport)))
   and spotivity_private.open_match_booking_active(o.booking_id)
   and o.players_total-o.players_present-spotivity_private.open_match_joined(o.id)>0
  order by o.starts_at,o.id limit p_limit) m;
 return result;
end
$$;

create function public.get_open_match(p_match_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m spotivity_private.open_matches%rowtype;
begin
 select * into m from spotivity_private.open_matches where id=p_match_id;
 if not found then return null; end if;
 return spotivity_private.open_match_json(m,auth.uid());
end
$$;

create function public.create_open_match(p_booking_id uuid,p_players_present integer,p_players_total integer,p_level text default 'any',p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); b spotivity_private.booking_groups%rowtype; t public.terenuri%rowtype;
 first_start timestamptz; last_start timestamptz; hour_count integer; base text; clean text:=spotivity_private.open_match_clean_text(p_note);
 m spotivity_private.open_matches%rowtype;
begin
 if p_players_present is null or p_players_total is null or p_players_present not between 1 and 29
  or p_players_total not between 2 and 30 or p_players_present>=p_players_total
  or coalesce(p_level,'any') not in ('any','beginner','intermediate','advanced') or char_length(coalesce(clean,''))>300 then
  raise exception 'open_match_invalid' using errcode='22023';
 end if;
 -- Serialize the organizer: the active-match limit cannot be raced.
 perform pg_advisory_xact_lock(hashtextextended('open-match-organizer:'||me::text,54054));
 select * into b from spotivity_private.booking_groups where id=p_booking_id and sealed and owner_auth_id=me for update;
 if not found or not spotivity_private.open_match_booking_active(b.id) then raise exception 'open_match_booking_unavailable' using errcode='42501'; end if;
 select min(r.starts_at),max(r.starts_at),count(*)::integer into first_start,last_start,hour_count
 from public.rezervari r where r.booking_group_id=b.id and r.stare='activa';
 if last_start-first_start<>make_interval(hours=>hour_count-1) then raise exception 'open_match_hours_not_consecutive' using errcode='22023'; end if;
 if first_start<=statement_timestamp()+interval '30 minutes' then raise exception 'open_match_too_late' using errcode='22023'; end if;
 if not (spotivity_private.open_match_standing(me)->>'can_join')::boolean then raise exception 'open_match_banned' using errcode='42501'; end if;
 if exists(select 1 from spotivity_private.open_matches where booking_id=b.id and status='open') then raise exception 'open_match_exists' using errcode='23505'; end if;
 if (select count(*) from spotivity_private.open_matches where organizer_id=me and status='open' and ends_at>statement_timestamp())>=3 then
  raise exception 'open_match_limit' using errcode='54000';
 end if;
 select * into t from public.terenuri where id::text=b.court_id;
 select bs.nume into base from public.baze_sportive bs where bs.id=t.baza_sportiva_id;
 insert into spotivity_private.open_matches(booking_id,organizer_id,court_id,court_name,sport,base_name,city,starts_at,ends_at,
  total_price,players_present,players_total,level,note)
 values(b.id,me,b.court_id,coalesce(t.nume,b.court_name),b.sport,base,t.oras,first_start,last_start+interval '1 hour',
  b.total,p_players_present,p_players_total,coalesce(p_level,'any'),clean) returning * into m;
 return spotivity_private.open_match_json(m,me);
end
$$;

create function public.update_open_match(p_match_id uuid,p_players_present integer,p_players_total integer,p_level text,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; clean text:=spotivity_private.open_match_clean_text(p_note);
begin
 m:=spotivity_private.open_match_require_organizer(p_match_id,me);
 if spotivity_private.open_match_status(m) not in ('open','full') then raise exception 'open_match_closed' using errcode='22023'; end if;
 if p_players_present is null or p_players_total is null or p_players_present not between 1 and 29
  or p_players_total not between 2 and 30 or p_players_present>=p_players_total
  or coalesce(p_level,'any') not in ('any','beginner','intermediate','advanced') or char_length(coalesce(clean,''))>300 then
  raise exception 'open_match_invalid' using errcode='22023';
 end if;
 if p_players_present+spotivity_private.open_match_joined(m.id)>p_players_total then raise exception 'open_match_total_too_small' using errcode='22023'; end if;
 update spotivity_private.open_matches set players_present=p_players_present,players_total=p_players_total,
  level=coalesce(p_level,'any'),note=clean,updated_at=statement_timestamp() where id=m.id returning * into m;
 return spotivity_private.open_match_json(m,me);
end
$$;

create function public.cancel_open_match(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; p record;
begin
 m:=spotivity_private.open_match_require_organizer(p_match_id,me);
 if m.status='cancelled' then return spotivity_private.open_match_json(m,me); end if;
 if m.starts_at<=statement_timestamp() then raise exception 'open_match_closed' using errcode='22023'; end if;
 update spotivity_private.open_matches set status='cancelled',cancelled_reason='organizer',cancelled_at=statement_timestamp(),
  updated_at=statement_timestamp() where id=m.id returning * into m;
 for p in select user_id from spotivity_private.open_match_players where match_id=m.id and status='joined' loop
  perform spotivity_private.open_match_notify(m.id,'match_cancelled',p.user_id,me);
 end loop;
 return spotivity_private.open_match_json(m,me);
end
$$;

create function public.join_open_match(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype;
 mine spotivity_private.open_match_players%rowtype;
begin
 if not (spotivity_private.open_match_standing(me)->>'can_join')::boolean then raise exception 'open_match_banned' using errcode='42501'; end if;
 -- The row lock serializes every join of this match (the last place is taken once).
 select * into m from spotivity_private.open_matches where id=p_match_id for update;
 if not found then raise exception 'open_match_not_found' using errcode='42501'; end if;
 if m.organizer_id=me then raise exception 'open_match_own' using errcode='22023'; end if;
 select * into mine from spotivity_private.open_match_players where match_id=m.id and user_id=me;
 if mine.status='joined' then return spotivity_private.open_match_json(m,me); end if;
 if spotivity_private.open_match_status(m)<>'open' then
  raise exception '%',case spotivity_private.open_match_status(m) when 'full' then 'open_match_full' else 'open_match_closed' end using errcode='22023';
 end if;
 if mine.status='removed' then raise exception 'open_match_removed' using errcode='42501'; end if;
 if mine.late_leave then raise exception 'open_match_left_late' using errcode='42501'; end if;
 if (select count(*) from spotivity_private.open_match_players where user_id=me and joined_at>statement_timestamp()-interval '24 hours')>=10 then
  raise exception 'open_match_rate_limited' using errcode='54000';
 end if;
 if exists(select 1 from spotivity_private.open_match_players p join spotivity_private.open_matches o on o.id=p.match_id
   where p.user_id=me and p.status='joined' and o.status='open' and o.starts_at<m.ends_at and o.ends_at>m.starts_at)
  or exists(select 1 from spotivity_private.open_matches o where o.organizer_id=me and o.status='open' and o.starts_at<m.ends_at and o.ends_at>m.starts_at) then
  raise exception 'open_match_overlap' using errcode='22023';
 end if;
 insert into spotivity_private.open_match_players(match_id,user_id) values(m.id,me)
 on conflict(match_id,user_id) do update set status='joined',joined_at=statement_timestamp(),left_at=null,late_leave=false;
 if spotivity_private.open_match_status(m)='full' then perform spotivity_private.open_match_notify(m.id,'match_full',m.organizer_id,me); end if;
 return spotivity_private.open_match_json(m,me);
end
$$;

create function public.leave_open_match(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; late boolean; state text; record_id uuid;
begin
 select * into m from spotivity_private.open_matches where id=p_match_id for update;
 if not found or not exists(select 1 from spotivity_private.open_match_players where match_id=m.id and user_id=me and status='joined') then
  raise exception 'open_match_not_joined' using errcode='42501';
 end if;
 state:=spotivity_private.open_match_status(m);
 if state in ('started','finished') then raise exception 'open_match_closed' using errcode='22023'; end if;
 -- Leaving a live match less than 2 hours before the start counts as a no-show.
 late:=state<>'cancelled' and m.starts_at-statement_timestamp()<interval '2 hours';
 update spotivity_private.open_match_players set status='left',left_at=statement_timestamp(),late_leave=late where match_id=m.id and user_id=me;
 if late then
  insert into spotivity_private.open_match_no_shows(match_id,user_id,kind,marked_by,court_name,sport,starts_at)
  values(m.id,me,'late_leave',me,m.court_name,m.sport,m.starts_at) on conflict(match_id,user_id) do nothing returning id into record_id;
  if record_id is not null then perform spotivity_private.open_match_notify(m.id,'no_show',me,me,record_id); end if;
 end if;
 if state<>'cancelled' then perform spotivity_private.open_match_notify(m.id,'player_left',m.organizer_id,me); end if;
 return spotivity_private.open_match_json(m,me)||jsonb_build_object('late_leave',late);
end
$$;

create function public.remove_open_match_player(p_match_id uuid,p_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype;
begin
 m:=spotivity_private.open_match_require_organizer(p_match_id,me);
 if spotivity_private.open_match_status(m) not in ('open','full') then raise exception 'open_match_closed' using errcode='22023'; end if;
 update spotivity_private.open_match_players set status='removed',left_at=statement_timestamp()
 where match_id=m.id and user_id=p_user_id and status='joined';
 if not found then raise exception 'open_match_not_joined' using errcode='22023'; end if;
 perform spotivity_private.open_match_notify(m.id,'player_removed',p_user_id,me);
 return spotivity_private.open_match_json(m,me);
end
$$;

-- Organizer marks a player absent (or retracts it) from the end of the match until 48 hours later.
create function public.set_open_match_no_show(p_match_id uuid,p_user_id uuid,p_absent boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; record_id uuid;
begin
 if p_absent is null then raise exception 'open_match_invalid' using errcode='22023'; end if;
 m:=spotivity_private.open_match_require_organizer(p_match_id,me);
 if spotivity_private.open_match_status(m)<>'finished' or m.ends_at+interval '48 hours'<statement_timestamp() then
  raise exception 'open_match_marking_closed' using errcode='22023';
 end if;
 if not exists(select 1 from spotivity_private.open_match_players where match_id=m.id and user_id=p_user_id and status='joined') then
  raise exception 'open_match_not_joined' using errcode='22023';
 end if;
 if p_absent then
  insert into spotivity_private.open_match_no_shows(match_id,user_id,kind,marked_by,court_name,sport,starts_at)
  values(m.id,p_user_id,'no_show',me,m.court_name,m.sport,m.starts_at) on conflict(match_id,user_id) do nothing returning id into record_id;
  if record_id is not null then perform spotivity_private.open_match_notify(m.id,'no_show',p_user_id,me,record_id); end if;
 else
  -- An unsent email for a retracted mark is skipped by the payload check.
  delete from spotivity_private.open_match_no_shows where match_id=m.id and user_id=p_user_id and kind='no_show' and status in ('active','contested');
 end if;
 return jsonb_build_object('match_id',m.id,'user_id',p_user_id,'absent',p_absent);
end
$$;

-- Players report an absent organizer: 2 reports (or 1 when only one player joined) record it.
create function public.report_open_match_organizer(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; reports integer; needed integer; record_id uuid;
begin
 select * into m from spotivity_private.open_matches where id=p_match_id for update;
 if not found or not exists(select 1 from spotivity_private.open_match_players where match_id=m.id and user_id=me and status='joined') then
  raise exception 'open_match_not_joined' using errcode='42501';
 end if;
 if spotivity_private.open_match_status(m)<>'finished' or m.ends_at+interval '48 hours'<statement_timestamp() then
  raise exception 'open_match_marking_closed' using errcode='22023';
 end if;
 insert into spotivity_private.open_match_organizer_reports(match_id,reporter_id) values(m.id,me) on conflict do nothing;
 select count(*)::integer into reports from spotivity_private.open_match_organizer_reports r
 where r.match_id=m.id and exists(select 1 from spotivity_private.open_match_players p where p.match_id=m.id and p.user_id=r.reporter_id and p.status='joined');
 needed:=least(2,spotivity_private.open_match_joined(m.id));
 if reports>=needed then
  insert into spotivity_private.open_match_no_shows(match_id,user_id,kind,marked_by,court_name,sport,starts_at)
  values(m.id,m.organizer_id,'organizer_no_show',null,m.court_name,m.sport,m.starts_at) on conflict(match_id,user_id) do nothing returning id into record_id;
  if record_id is not null then perform spotivity_private.open_match_notify(m.id,'no_show',m.organizer_id,null,record_id); end if;
 end if;
 return jsonb_build_object('match_id',m.id,'reports',reports,'needed',needed,'recorded',reports>=needed);
end
$$;

create function public.my_open_matches() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); organized jsonb; joined jsonb;
begin
 select coalesce(jsonb_agg(spotivity_private.open_match_json(m,me)||jsonb_build_object(
   'can_mark',spotivity_private.open_match_status(m)='finished' and m.ends_at+interval '48 hours'>=statement_timestamp(),
   'players',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'name',spotivity_private.open_match_name(p.user_id),
     'status',p.status,'late_leave',p.late_leave,
     'absent',exists(select 1 from spotivity_private.open_match_no_shows n where n.match_id=m.id and n.user_id=p.user_id and n.kind='no_show' and n.status<>'annulled'))
     order by p.joined_at),'[]'::jsonb) from spotivity_private.open_match_players p where p.match_id=m.id))
   order by m.starts_at desc),'[]'::jsonb) into organized
 from (select * from spotivity_private.open_matches where organizer_id=me and ends_at>statement_timestamp()-interval '7 days'
  order by starts_at desc limit 50) m;
 select coalesce(jsonb_agg(spotivity_private.open_match_json(m,me)||jsonb_build_object(
   'can_report',spotivity_private.open_match_status(m)='finished' and m.ends_at+interval '48 hours'>=statement_timestamp()
    and exists(select 1 from spotivity_private.open_match_players p where p.match_id=m.id and p.user_id=me and p.status='joined'),
   'reported',exists(select 1 from spotivity_private.open_match_organizer_reports r where r.match_id=m.id and r.reporter_id=me),
   'players',(select coalesce(jsonb_agg(spotivity_private.open_match_name(p.user_id) order by p.joined_at),'[]'::jsonb)
     from spotivity_private.open_match_players p where p.match_id=m.id and p.status='joined'))
   order by m.starts_at desc),'[]'::jsonb) into joined
 from (select o.* from spotivity_private.open_matches o join spotivity_private.open_match_players p on p.match_id=o.id and p.user_id=me
  where o.ends_at>statement_timestamp()-interval '7 days' order by o.starts_at desc limit 50) m;
 return jsonb_build_object('organized',organized,'joined',joined,'standing',spotivity_private.open_match_standing(me));
end
$$;

create function public.my_open_match_standing() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); items jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'status',n.status,'court_name',n.court_name,'sport',n.sport,
   'starts_at',n.starts_at,'created_at',n.created_at,'contest_text',coalesce(n.contest_text,''),'resolution_note',coalesce(n.resolution_note,''),
   'resolved',n.resolved_at is not null,
   'can_contest',n.status='active' and n.resolved_at is null and n.created_at>statement_timestamp()-interval '14 days')
   order by n.created_at desc),'[]'::jsonb) into items
 from spotivity_private.open_match_no_shows n where n.user_id=me;
 return spotivity_private.open_match_standing(me)||jsonb_build_object('no_shows',items);
end
$$;

create function public.contest_open_match_no_show(p_no_show_id uuid,p_text text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); clean text:=spotivity_private.open_match_clean_text(p_text);
begin
 if char_length(coalesce(clean,'')) not between 10 and 500 then raise exception 'open_match_contest_text' using errcode='22023'; end if;
 update spotivity_private.open_match_no_shows set status='contested',contest_text=clean,contested_at=statement_timestamp()
 where id=p_no_show_id and user_id=me and status='active' and resolved_at is null and created_at>statement_timestamp()-interval '14 days';
 if not found then raise exception 'open_match_contest_unavailable' using errcode='22023'; end if;
 return jsonb_build_object('id',p_no_show_id,'status','contested');
end
$$;

-- ---------------------------------------------------------------- superadmin
create function public.admin_list_open_match_no_shows(p_status text default 'contested') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not spotivity_private.is_super_admin() then raise exception 'Only a superadmin can review open match no-shows.' using errcode='42501'; end if;
 if p_status is null or p_status not in ('contested','active','annulled','all') then raise exception 'open_match_invalid' using errcode='22023'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'user_id',n.user_id,'email',lower(u.email),
   'name',spotivity_private.open_match_name(n.user_id),'kind',n.kind,'status',n.status,'court_name',n.court_name,'sport',n.sport,
   'starts_at',n.starts_at,'created_at',n.created_at,'contest_text',coalesce(n.contest_text,''),'contested_at',n.contested_at,
   'marked_by',case when n.marked_by is null then 'Jucătorii meciului' else spotivity_private.open_match_name(n.marked_by) end,
   'resolution_note',coalesce(n.resolution_note,''),'resolved_at',n.resolved_at,
   'standing',spotivity_private.open_match_standing(n.user_id))
   order by coalesce(n.contested_at,n.created_at) desc),'[]'::jsonb) into result
 from (select * from spotivity_private.open_match_no_shows x where p_status='all' or x.status=p_status
  order by coalesce(x.contested_at,x.created_at) desc limit 300) n left join auth.users u on u.id=n.user_id;
 return result;
end
$$;

create function public.admin_resolve_open_match_contest(p_no_show_id uuid,p_accept boolean,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare clean text:=spotivity_private.open_match_clean_text(p_note);
begin
 if not spotivity_private.is_super_admin() then raise exception 'Only a superadmin can resolve contests.' using errcode='42501'; end if;
 if p_accept is null or char_length(coalesce(clean,''))>500 then raise exception 'open_match_invalid' using errcode='22023'; end if;
 update spotivity_private.open_match_no_shows set status=case when p_accept then 'annulled' else 'active' end,
  resolved_by=auth.uid(),resolved_at=statement_timestamp(),resolution_note=clean
 where id=p_no_show_id and status='contested';
 if not found then raise exception 'open_match_contest_unavailable' using errcode='22023'; end if;
 return jsonb_build_object('id',p_no_show_id,'status',case when p_accept then 'annulled' else 'active' end);
end
$$;

create function public.admin_list_open_match_bans() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not spotivity_private.is_super_admin() then raise exception 'Only a superadmin can review open match bans.' using errcode='42501'; end if;
 select coalesce(jsonb_agg(row_data order by (row_data->'standing'->>'tier')::integer desc,row_data->>'email'),'[]'::jsonb) into result
 from (select jsonb_build_object('user_id',x.user_id,'email',lower(u.email),'name',spotivity_private.open_match_name(x.user_id),
   'standing',spotivity_private.open_match_standing(x.user_id)) row_data
  from (select distinct user_id from spotivity_private.open_match_no_shows where status<>'annulled') x
  left join auth.users u on u.id=x.user_id) rows
 where (row_data->'standing'->>'tier')::integer>0 or (row_data->'standing'->>'strikes')::integer>0;
 return result;
end
$$;

create function public.admin_pardon_open_match_ban(p_user_id uuid,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare clean text:=spotivity_private.open_match_clean_text(p_note);
begin
 if not spotivity_private.is_super_admin() then raise exception 'Only a superadmin can lift bans.' using errcode='42501'; end if;
 if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) or char_length(coalesce(clean,''))>500 then
  raise exception 'open_match_invalid' using errcode='22023';
 end if;
 insert into spotivity_private.open_match_pardons(user_id,granted_by,note) values(p_user_id,auth.uid(),clean);
 return jsonb_build_object('user_id',p_user_id,'standing',spotivity_private.open_match_standing(p_user_id));
end
$$;

-- ---------------------------------------------------------------- booking cascade
create function spotivity_private.cancel_open_match_for_booking() returns trigger
language plpgsql security definer set search_path='' as $$
declare m spotivity_private.open_matches%rowtype; p record;
begin
 for m in select * from spotivity_private.open_matches where booking_id=new.booking_group_id and status='open' for update loop
  update spotivity_private.open_matches set status='cancelled',cancelled_reason='booking_cancelled',
   cancelled_at=statement_timestamp(),updated_at=statement_timestamp() where id=m.id;
  if m.ends_at>statement_timestamp() then
   for p in select user_id from spotivity_private.open_match_players where match_id=m.id and status='joined' loop
    perform spotivity_private.open_match_notify(m.id,'match_cancelled',p.user_id,m.organizer_id);
   end loop;
  end if;
 end loop;
 return null;
end
$$;
create trigger zz_spotivity_open_match_booking after update of stare on public.rezervari
 for each row when (old.stare='activa' and new.stare is distinct from 'activa' and new.booking_group_id is not null)
 execute function spotivity_private.cancel_open_match_for_booking();

-- ---------------------------------------------------------------- notifications
alter table spotivity_private.notification_outbox drop constraint notification_outbox_kind_check;
alter table spotivity_private.notification_outbox add constraint notification_outbox_kind_check check(kind in (
 'booking_created_client','booking_created_owner','booking_cancelled_client','booking_cancelled_owner','booking_attendance_client',
 'chat_owner','chat_client','account_welcome','open_match'));
alter table spotivity_private.notification_outbox add constraint notification_outbox_open_match_check
 check(kind<>'open_match' or recipient_user_id is not null);

create function spotivity_private.open_match_notification_payload(p_notification_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare job spotivity_private.notification_outbox%rowtype; e spotivity_private.open_match_events%rowtype;
 m spotivity_private.open_matches%rowtype; email text; maps text; standing jsonb; state text;
begin
 select * into job from spotivity_private.notification_outbox where id=p_notification_id and kind='open_match';
 if not found then return null; end if;
 select * into e from spotivity_private.open_match_events where id::text=job.event_key and recipient_id=job.recipient_user_id;
 if not found then return null; end if;
 select * into m from spotivity_private.open_matches where id=e.match_id;
 if not found then return null; end if;
 select lower(btrim(u.email)) into email from auth.users u where u.id=e.recipient_id and u.email_confirmed_at is not null;
 if email is null then return null; end if;
 state:=spotivity_private.open_match_status(m);
 -- Stale events are skipped instead of sent late or after a retraction.
 if e.event in ('match_full','player_left') and (state not in ('open','full') or m.organizer_id<>e.recipient_id) then return null; end if;
 if e.event in ('match_cancelled','player_removed') and m.ends_at<=statement_timestamp() then return null; end if;
 if e.event='no_show' then
  if not exists(select 1 from spotivity_private.open_match_no_shows n where n.id=e.no_show_id and n.user_id=e.recipient_id and n.status in ('active','contested')) then return null; end if;
  standing:=spotivity_private.open_match_standing(e.recipient_id);
 end if;
 select t.locatie into maps from public.terenuri t where t.id::text=m.court_id;
 return jsonb_build_object('notification_id',job.id,'kind','open_match','booking_id',m.booking_id,
  'recipient',jsonb_build_object('email',email,'name',spotivity_private.open_match_name(e.recipient_id)),
  'open_match',jsonb_build_object('id',m.id,'event',e.event,'sport',m.sport,'courtName',m.court_name,
   'baseName',coalesce(m.base_name,''),'city',coalesce(m.city,''),'mapsURL',coalesce(maps,''),
   'dayISO',(m.starts_at at time zone 'Europe/Bucharest')::date::text,
   'startTime',to_char(m.starts_at at time zone 'Europe/Bucharest','HH24:MI'),
   'endTime',to_char(m.ends_at at time zone 'Europe/Bucharest','HH24:MI'),
   'pricePerPlayer',round(m.total_price/m.players_total,2),'playersTotal',m.players_total,
   'spotsLeft',greatest(0,m.players_total-m.players_present-spotivity_private.open_match_joined(m.id)),
   'playerName',case when e.subject_id is null then '' else spotivity_private.open_match_name(e.subject_id) end,
   'noShowKind',(select n.kind from spotivity_private.open_match_no_shows n where n.id=e.no_show_id),
   'standing',standing));
end
$$;

alter function spotivity_private.notification_payload(uuid) rename to notification_payload_v53;
create function spotivity_private.notification_payload(p_notification_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from spotivity_private.notification_outbox n where n.id=p_notification_id and n.kind='open_match') then
  return spotivity_private.open_match_notification_payload(p_notification_id);
 end if;
 return spotivity_private.notification_payload_v53(p_notification_id);
end
$$;

-- Same as 034, with 'open_match' accepted.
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

-- ---------------------------------------------------------------- grants
do $grants$
declare item record; signature text;
begin
 for item in select p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='spotivity_private' and (p.proname like 'open_match%' or p.proname in ('cancel_open_match_for_booking','notification_payload','notification_payload_v53')) loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',item.sig);
 end loop;
 foreach signature in array array[
  'public.get_open_match(uuid)','public.create_open_match(uuid,integer,integer,text,text)',
  'public.update_open_match(uuid,integer,integer,text,text)','public.cancel_open_match(uuid)',
  'public.join_open_match(uuid)','public.leave_open_match(uuid)','public.remove_open_match_player(uuid,uuid)',
  'public.set_open_match_no_show(uuid,uuid,boolean)','public.report_open_match_organizer(uuid)',
  'public.my_open_matches()','public.my_open_match_standing()','public.contest_open_match_no_show(uuid,text)',
  'public.admin_list_open_match_no_shows(text)','public.admin_resolve_open_match_contest(uuid,boolean,text)',
  'public.admin_list_open_match_bans()','public.admin_pardon_open_match_ban(uuid,text)'] loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);
  execute format('grant execute on function %s to authenticated',signature);
 end loop;
 revoke all on function public.list_open_matches(text,text,integer) from public,anon,authenticated,service_role;
 grant execute on function public.list_open_matches(text,text,integer) to anon,authenticated;
 revoke all on function public.claim_booking_notifications(integer,integer,uuid,text[]) from public,anon,authenticated;
 grant execute on function public.claim_booking_notifications(integer,integer,uuid,text[]) to service_role;
end
$grants$;

comment on table spotivity_private.open_matches is 'Open matches ("Caută jucători"), always tied to the organizer''s own booking. Valid only while every booking hour is active.';
comment on table spotivity_private.open_match_no_shows is 'Open-match no-shows only (separate from late cancellations and base attendance). Bans are computed by open_match_standing(); bookings are never restricted.';
insert into spotivity_private.migrations(version) values(54) on conflict(version) do nothing;
notify pgrst,'reload schema';
commit;
