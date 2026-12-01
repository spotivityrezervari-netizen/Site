-- 055: chat for open matches ("Chat meci"), owner's request 01.12.2026.
-- Specification: Desktop\Spotivity\Modificari\Idei\meciuri-deschise.md and
-- OPEN_MATCHES.md in this folder.
--
--  * Only the organizer and the players whose place is still taken (status
--    'joined') belong to a match chat. A player who leaves or is removed loses
--    access at once; anonymous visitors and other accounts never see it.
--  * Writing is possible only while the match exists: open, full or started.
--    After it ends or is cancelled the chat is read-only for its members for
--    48 hours (the no-show window), then it is closed. Messages are deleted
--    30 days after the match ends (data minimisation).
--  * Text is cleaned (control characters, repeated spaces), 1-500 characters.
--    Rate limit: 6 messages in 30 seconds and 300 per match per day per person.
--  * Authors delete their own messages; the organizer can delete any message
--    in their match. Any member can report a message; the superadmin reviews
--    reports and can remove the message.
--  * Email: at most one "new messages" email per recipient and match every
--    30 minutes, sent 3 minutes after the message and skipped if the recipient
--    has read the chat meanwhile or is no longer in the match. It reuses the
--    'open_match' outbox kind (event 'chat_message'), so the Make filter does
--    not change. Deploy booking-notifications v15 BEFORE this migration.
--  * Updates reach the browser by polling (every 5 s while the chat is open):
--    the tables stay in spotivity_private and are never exposed to Realtime.
--
-- Tables live in spotivity_private; the browser only calls the RPCs below.
-- One reviewed 054 function is wrapped (hash-checked, kept as _v54) and one
-- 054 check constraint is widened. Apply as postgres, after 054. Not re-runnable.
begin;

do $guard$
begin
 if not exists(select 1 from spotivity_private.migrations where version=54) then
  raise exception 'Apply 054 before 055.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>=55) then
  raise exception 'Migration 055 is already applied or superseded.';
 end if;
 if to_regclass('spotivity_private.open_match_messages') is not null
  or to_regclass('spotivity_private.open_match_chat_reads') is not null
  or to_regprocedure('spotivity_private.open_match_notification_payload_v54(uuid)') is not null then
  raise exception 'Review unregistered open match chat objects before migration 055.';
 end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('spotivity_private.open_match_notification_payload(uuid)') and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E' \t\r\n'))='253e3906e4c801e4f687309966e2dcac') then
  raise exception 'Review spotivity_private.open_match_notification_payload(uuid) before 055.';
 end if;
 if pg_get_constraintdef((select oid from pg_constraint where conrelid='spotivity_private.open_match_events'::regclass and conname='open_match_events_event_check'))
   <>'CHECK ((event = ANY (ARRAY[''match_full''::text, ''player_left''::text, ''match_cancelled''::text, ''player_removed''::text, ''no_show''::text])))' then
  raise exception 'Review open_match_events_event_check before 055.';
 end if;
end
$guard$;

-- ---------------------------------------------------------------- tables
create table spotivity_private.open_match_messages(
 id uuid primary key default gen_random_uuid(),
 match_id uuid not null references spotivity_private.open_matches(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text check(body is null or char_length(body) between 1 and 500),
 created_at timestamptz not null default statement_timestamp(),
 deleted_at timestamptz,
 deleted_by uuid references auth.users(id) on delete set null,
 check((deleted_at is null and body is not null) or (deleted_at is not null and body is null))
);
create index spotivity_open_match_message_match on spotivity_private.open_match_messages(match_id,created_at,id);
create index spotivity_open_match_message_author on spotivity_private.open_match_messages(author_id,created_at);

create table spotivity_private.open_match_chat_reads(
 match_id uuid not null references spotivity_private.open_matches(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 last_read_at timestamptz not null default statement_timestamp(),
 primary key(match_id,user_id)
);

create table spotivity_private.open_match_message_reports(
 id uuid primary key default gen_random_uuid(),
 message_id uuid not null references spotivity_private.open_match_messages(id) on delete cascade,
 reporter_id uuid not null references auth.users(id) on delete cascade,
 reason text check(reason is null or char_length(reason)<=300),
 created_at timestamptz not null default statement_timestamp(),
 resolved_at timestamptz,
 resolved_by uuid references auth.users(id) on delete set null,
 resolution text check(resolution is null or resolution in ('removed','kept')),
 unique(message_id,reporter_id),
 check((resolved_at is null and resolution is null) or (resolved_at is not null and resolution is not null))
);
create index spotivity_open_match_report_open on spotivity_private.open_match_message_reports(created_at) where resolved_at is null;

-- Chat emails point to the message that triggered them (deleted message -> no email).
alter table spotivity_private.open_match_events drop constraint open_match_events_event_check;
alter table spotivity_private.open_match_events add constraint open_match_events_event_check
 check(event in ('match_full','player_left','match_cancelled','player_removed','no_show','chat_message'));
alter table spotivity_private.open_match_events add column message_id uuid references spotivity_private.open_match_messages(id) on delete cascade;
alter table spotivity_private.open_match_events add constraint open_match_events_message_check check((event='chat_message')=(message_id is not null));
create index spotivity_open_match_event_chat on spotivity_private.open_match_events(match_id,recipient_id,created_at) where event='chat_message';

do $lock$
declare t text;
begin
 foreach t in array array['open_match_messages','open_match_chat_reads','open_match_message_reports'] loop
  execute format('alter table spotivity_private.%I enable row level security',t);
  execute format('revoke all on spotivity_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end
$lock$;

-- ---------------------------------------------------------------- helpers
-- Organizer, or a player whose place is still taken.
create function spotivity_private.open_match_chat_member(p_match spotivity_private.open_matches,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select p_user is not null and (p_match.organizer_id=p_user or exists(select 1 from spotivity_private.open_match_players p
  where p.match_id=p_match.id and p.user_id=p_user and p.status='joined'))
$$;

-- Writable while the match exists (open, full, started).
create function spotivity_private.open_match_chat_writable(p_match spotivity_private.open_matches) returns boolean
language sql stable security definer set search_path='' as $$
 select spotivity_private.open_match_status(p_match) in ('open','full','started')
$$;

-- Readable by members until 48 hours after the end (cancelled: after the cancellation or the planned end, whichever is first).
create function spotivity_private.open_match_chat_readable(p_match spotivity_private.open_matches) returns boolean
language sql stable security definer set search_path='' as $$
 select least(p_match.ends_at,coalesce(p_match.cancelled_at,p_match.ends_at))+interval '48 hours'>statement_timestamp()
$$;

create function spotivity_private.open_match_chat_require(p_match_id uuid,p_me uuid) returns spotivity_private.open_matches
language plpgsql stable security definer set search_path='' as $$
declare m spotivity_private.open_matches%rowtype;
begin
 select * into m from spotivity_private.open_matches where id=p_match_id;
 if not found or not spotivity_private.open_match_chat_member(m,p_me) then raise exception 'open_match_chat_forbidden' using errcode='42501'; end if;
 if not spotivity_private.open_match_chat_readable(m) then raise exception 'open_match_chat_closed' using errcode='22023'; end if;
 return m;
end
$$;

create function spotivity_private.open_match_message_json(p_message spotivity_private.open_match_messages,p_match spotivity_private.open_matches,p_me uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p_message.id,'created_at',p_message.created_at,
  'author_name',spotivity_private.open_match_name(p_message.author_id),
  'is_me',p_message.author_id=p_me,'is_organizer',p_message.author_id=p_match.organizer_id,
  'deleted',p_message.deleted_at is not null,'body',coalesce(p_message.body,''),
  'can_delete',p_message.deleted_at is null and (p_message.author_id=p_me or p_match.organizer_id=p_me),
  'can_report',p_message.deleted_at is null and p_message.author_id<>p_me
   and not exists(select 1 from spotivity_private.open_match_message_reports r where r.message_id=p_message.id and r.reporter_id=p_me))
$$;

-- ---------------------------------------------------------------- public RPCs
-- The latest 100 messages (oldest first) and what the caller may do. Read-only (GET).
create function public.open_match_chat(p_match_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; items jsonb; seen timestamptz;
begin
 m:=spotivity_private.open_match_chat_require(p_match_id,me);
 select last_read_at into seen from spotivity_private.open_match_chat_reads where match_id=m.id and user_id=me;
 select coalesce(jsonb_agg(spotivity_private.open_match_message_json(x,m,me) order by x.created_at,x.id),'[]'::jsonb) into items
 from (select * from spotivity_private.open_match_messages where match_id=m.id order by created_at desc,id desc limit 100) x;
 return jsonb_build_object('match_id',m.id,'status',spotivity_private.open_match_status(m),
  'can_write',spotivity_private.open_match_chat_writable(m),'is_organizer',m.organizer_id=me,
  'last_read_at',seen,'messages',items,
  'members',(select jsonb_agg(name order by first desc, joined) from (
    select spotivity_private.open_match_name(m.organizer_id) name,true first,m.created_at joined
    union all select spotivity_private.open_match_name(p.user_id),false,p.joined_at from spotivity_private.open_match_players p
     where p.match_id=m.id and p.status='joined') members));
end
$$;

-- Unread counts for the caller's chats (for "Meciurile mele" and the cards). Read-only (GET).
create function public.my_open_match_chats() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); result jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('match_id',m.id,'can_write',spotivity_private.open_match_chat_writable(m),
   'unread',(select count(*)::integer from spotivity_private.open_match_messages x where x.match_id=m.id and x.author_id<>me and x.deleted_at is null
     and x.created_at>coalesce((select r.last_read_at from spotivity_private.open_match_chat_reads r where r.match_id=m.id and r.user_id=me),'-infinity'::timestamptz)))
   order by m.starts_at),'[]'::jsonb) into result
 from spotivity_private.open_matches m
 where spotivity_private.open_match_chat_member(m,me) and spotivity_private.open_match_chat_readable(m);
 return result;
end
$$;

create function public.send_open_match_message(p_match_id uuid,p_body text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype;
 clean text:=spotivity_private.open_match_clean_text(p_body); msg spotivity_private.open_match_messages%rowtype;
 member uuid; event_id uuid;
begin
 if clean is null or char_length(clean)>500 then raise exception 'open_match_chat_text' using errcode='22023'; end if;
 -- Serialize one author: the rate limit cannot be raced.
 perform pg_advisory_xact_lock(hashtextextended('open-match-chat:'||me::text,55055));
 m:=spotivity_private.open_match_chat_require(p_match_id,me);
 if not spotivity_private.open_match_chat_writable(m) then raise exception 'open_match_chat_closed' using errcode='22023'; end if;
 if (select count(*) from spotivity_private.open_match_messages where author_id=me and created_at>statement_timestamp()-interval '30 seconds')>=6
  or (select count(*) from spotivity_private.open_match_messages where author_id=me and match_id=m.id and created_at>statement_timestamp()-interval '24 hours')>=300 then
  raise exception 'open_match_chat_rate_limited' using errcode='54000';
 end if;
 insert into spotivity_private.open_match_messages(match_id,author_id,body) values(m.id,me,clean) returning * into msg;
 insert into spotivity_private.open_match_chat_reads(match_id,user_id,last_read_at) values(m.id,me,msg.created_at)
 on conflict(match_id,user_id) do update set last_read_at=greatest(spotivity_private.open_match_chat_reads.last_read_at,excluded.last_read_at);
 -- At most one email per recipient and match every 30 minutes, 3 minutes after the message.
 for member in select m.organizer_id union select p.user_id from spotivity_private.open_match_players p where p.match_id=m.id and p.status='joined' loop
  continue when member=me;
  continue when exists(select 1 from spotivity_private.open_match_events e where e.match_id=m.id and e.recipient_id=member
   and e.event='chat_message' and e.created_at>statement_timestamp()-interval '30 minutes');
  insert into spotivity_private.open_match_events(match_id,event,recipient_id,subject_id,message_id)
  values(m.id,'chat_message',member,me,msg.id) returning id into event_id;
  insert into spotivity_private.notification_outbox(kind,event_key,recipient_key,recipient_user_id,booking_id,available_at)
  values('open_match',event_id::text,'user:'||member::text,member,m.booking_id,statement_timestamp()+interval '3 minutes') on conflict do nothing;
 end loop;
 return spotivity_private.open_match_message_json(msg,m,me);
end
$$;

create function public.mark_open_match_chat_read(p_match_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype;
begin
 m:=spotivity_private.open_match_chat_require(p_match_id,me);
 insert into spotivity_private.open_match_chat_reads(match_id,user_id,last_read_at) values(m.id,me,statement_timestamp())
 on conflict(match_id,user_id) do update set last_read_at=excluded.last_read_at;
 return jsonb_build_object('match_id',m.id,'last_read_at',statement_timestamp());
end
$$;

create function public.delete_open_match_message(p_message_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; msg spotivity_private.open_match_messages%rowtype;
begin
 select * into msg from spotivity_private.open_match_messages where id=p_message_id for update;
 if not found then raise exception 'open_match_chat_forbidden' using errcode='42501'; end if;
 m:=spotivity_private.open_match_chat_require(msg.match_id,me);
 if msg.author_id<>me and m.organizer_id<>me then raise exception 'open_match_chat_forbidden' using errcode='42501'; end if;
 if msg.deleted_at is null then
  update spotivity_private.open_match_messages set body=null,deleted_at=statement_timestamp(),deleted_by=me where id=msg.id returning * into msg;
 end if;
 return spotivity_private.open_match_message_json(msg,m,me);
end
$$;

create function public.report_open_match_message(p_message_id uuid,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; msg spotivity_private.open_match_messages%rowtype;
 clean text:=spotivity_private.open_match_clean_text(p_reason);
begin
 if char_length(coalesce(clean,''))>300 then raise exception 'open_match_chat_text' using errcode='22023'; end if;
 select * into msg from spotivity_private.open_match_messages where id=p_message_id;
 if not found then raise exception 'open_match_chat_forbidden' using errcode='42501'; end if;
 m:=spotivity_private.open_match_chat_require(msg.match_id,me);
 if msg.author_id=me or msg.deleted_at is not null then raise exception 'open_match_chat_forbidden' using errcode='42501'; end if;
 if (select count(*) from spotivity_private.open_match_message_reports where reporter_id=me and created_at>statement_timestamp()-interval '24 hours')>=20 then
  raise exception 'open_match_chat_rate_limited' using errcode='54000';
 end if;
 insert into spotivity_private.open_match_message_reports(message_id,reporter_id,reason) values(msg.id,me,clean) on conflict(message_id,reporter_id) do nothing;
 return spotivity_private.open_match_message_json(msg,m,me);
end
$$;

-- ---------------------------------------------------------------- superadmin
create function public.admin_list_open_match_message_reports() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not spotivity_private.is_super_admin() then raise exception 'Only a superadmin can review chat reports.' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(item order by item->>'reported_at'),'[]'::jsonb) from (
  select jsonb_build_object('message_id',x.id,'body',coalesce(x.body,''),'deleted',x.deleted_at is not null,'created_at',x.created_at,
   'author_id',x.author_id,'author_name',spotivity_private.open_match_name(x.author_id),
   'author_email',(select u.email from auth.users u where u.id=x.author_id),
   'match_id',m.id,'sport',m.sport,'court_name',m.court_name,'starts_at',m.starts_at,
   'reported_at',min(r.created_at),'reports',count(*),
   'reasons',coalesce(jsonb_agg(r.reason) filter (where r.reason is not null),'[]'::jsonb)) item
  from spotivity_private.open_match_message_reports r
  join spotivity_private.open_match_messages x on x.id=r.message_id
  join spotivity_private.open_matches m on m.id=x.match_id
  where r.resolved_at is null group by x.id,m.id) reports);
end
$$;

create function public.admin_resolve_open_match_message_report(p_message_id uuid,p_remove boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
 if not spotivity_private.is_super_admin() then raise exception 'Only a superadmin can review chat reports.' using errcode='42501'; end if;
 if p_remove is null then raise exception 'open_match_invalid' using errcode='22023'; end if;
 if p_remove then
  update spotivity_private.open_match_messages set body=null,deleted_at=statement_timestamp(),deleted_by=auth.uid()
  where id=p_message_id and deleted_at is null;
 end if;
 update spotivity_private.open_match_message_reports set resolved_at=statement_timestamp(),resolved_by=auth.uid(),
  resolution=case when p_remove then 'removed' else 'kept' end
 where message_id=p_message_id and resolved_at is null;
 get diagnostics changed=row_count;
 if changed=0 then raise exception 'open_match_not_found' using errcode='22023'; end if;
 return jsonb_build_object('message_id',p_message_id,'removed',p_remove,'reports',changed);
end
$$;

-- ---------------------------------------------------------------- email (event 'chat_message')
alter function spotivity_private.open_match_notification_payload(uuid) rename to open_match_notification_payload_v54;

create function spotivity_private.open_match_notification_payload(p_notification_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare job spotivity_private.notification_outbox%rowtype; e spotivity_private.open_match_events%rowtype;
 m spotivity_private.open_matches%rowtype; email text; maps text; unread integer; preview text; seen timestamptz;
begin
 select * into job from spotivity_private.notification_outbox where id=p_notification_id and kind='open_match';
 if not found then return null; end if;
 select * into e from spotivity_private.open_match_events where id::text=job.event_key and recipient_id=job.recipient_user_id;
 if not found then return null; end if;
 if e.event<>'chat_message' then return spotivity_private.open_match_notification_payload_v54(p_notification_id); end if;
 select * into m from spotivity_private.open_matches where id=e.match_id;
 if not found or not spotivity_private.open_match_chat_writable(m) or not spotivity_private.open_match_chat_member(m,e.recipient_id) then return null; end if;
 select lower(btrim(u.email)) into email from auth.users u where u.id=e.recipient_id and u.email_confirmed_at is not null;
 if email is null then return null; end if;
 -- Read since the event -> nothing to tell.
 select r.last_read_at into seen from spotivity_private.open_match_chat_reads r where r.match_id=m.id and r.user_id=e.recipient_id;
 select count(*)::integer into unread from spotivity_private.open_match_messages x where x.match_id=m.id and x.author_id<>e.recipient_id
  and x.deleted_at is null and x.created_at>coalesce(seen,'-infinity'::timestamptz);
 if unread=0 then return null; end if;
 select left(x.body,200) into preview from spotivity_private.open_match_messages x where x.id=e.message_id and x.deleted_at is null;
 if preview is null then return null; end if;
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
   'playerName',spotivity_private.open_match_name(e.subject_id),
   'noShowKind',null,'standing',null,
   'unreadCount',least(unread,99),'messagePreview',preview));
end
$$;

-- ---------------------------------------------------------------- maintenance (every 2 minutes, if pg_cron exists)
-- Wakes the worker for delayed chat emails and deletes chat messages 30 days after the match.
create function spotivity_private.open_match_chat_maintenance() returns void
language plpgsql security definer set search_path='' as $$
begin
 delete from spotivity_private.open_match_messages x using spotivity_private.open_matches m
 where m.id=x.match_id and m.ends_at<statement_timestamp()-interval '30 days';
 if exists(select 1 from spotivity_private.notification_outbox n where n.kind='open_match' and n.status in ('queued','retry')
   and n.available_at<=statement_timestamp() and n.available_at>statement_timestamp()-interval '1 day') then
  perform spotivity_private.wake_notification_worker();
 end if;
end
$$;

do $cron$
begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
  execute 'select cron.schedule($1,$2,$3)' using 'spotivity-open-match-chat','*/2 * * * *','select spotivity_private.open_match_chat_maintenance()';
 end if;
end
$cron$;

-- ---------------------------------------------------------------- grants
do $grants$
declare item record; signature text;
begin
 for item in select p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='spotivity_private' and p.proname like 'open_match%' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',item.sig);
 end loop;
 foreach signature in array array[
  'public.open_match_chat(uuid)','public.my_open_match_chats()','public.send_open_match_message(uuid,text)',
  'public.mark_open_match_chat_read(uuid)','public.delete_open_match_message(uuid)','public.report_open_match_message(uuid,text)',
  'public.admin_list_open_match_message_reports()','public.admin_resolve_open_match_message_report(uuid,boolean)'] loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);
  execute format('grant execute on function %s to authenticated',signature);
 end loop;
end
$grants$;

comment on table spotivity_private.open_match_messages is 'Open-match chat (055). Only the organizer and joined players read it (until 48 h after the match) and write it (while the match is open, full or started). Deleted 30 days after the match.';
comment on table spotivity_private.open_match_message_reports is 'Chat message reports for the superadmin (055).';
insert into spotivity_private.migrations(version) values(55) on conflict(version) do nothing;
notify pgrst,'reload schema';
commit;
