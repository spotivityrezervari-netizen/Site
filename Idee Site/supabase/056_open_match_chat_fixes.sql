-- 056: open match chat corrections (owner's requests 02.12.2026).
--
-- 1. Only the author deletes a message. In 055 the organizer could erase any
--    message of the match for everyone; the owner did not want that ("nu-mi place,
--    scoate funcția"). The organizer now reports an unwanted message like any member
--    and the superadmin decides (admin_resolve_open_match_message_report, unchanged).
-- 2. Chat emails are no longer lost after a skipped one. In 055 any chat email event in
--    the last 30 minutes stopped new ones, even one skipped because the recipient had
--    already read the chat (B reads at 18:01, the organizer writes "we move to 18:00"
--    at 18:05, B was never emailed). Now only an email still waiting (queued, leased,
--    retry) or sent (submitted, blocked) counts. The 3-minute delay and the "skip if
--    read meanwhile" rule are unchanged.
--
-- Replaces three functions (hash-checked against production; create or replace keeps
-- the grants). Apply as postgres, after 055. Not re-runnable. Revert: rollback/056_revert.sql.
begin;

do $guard$
begin
 if not exists(select 1 from spotivity_private.migrations where version=55) then
  raise exception 'Apply 055 before 056.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>55) then
  raise exception 'Migration 056 is already applied or superseded.';
 end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.send_open_match_message(uuid,text)') and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'
',E'
'),E' 	
'))='3677600a131c9026a0c52c7b0a0047e7') then
  raise exception 'Review public.send_open_match_message(uuid,text) before 056.';
 end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('spotivity_private.open_match_message_json(spotivity_private.open_match_messages,spotivity_private.open_matches,uuid)') and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'
',E'
'),E' 	
'))='224cd14d69f486e9e903e0aaace23d6b') then
  raise exception 'Review spotivity_private.open_match_message_json(spotivity_private.open_match_messages,spotivity_private.open_matches,uuid) before 056.';
 end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.delete_open_match_message(uuid)') and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'
',E'
'),E' 	
'))='5ec3ededc182ed6342db0f3fb7e68407') then
  raise exception 'Review public.delete_open_match_message(uuid) before 056.';
 end if;
end
$guard$;

create or replace function public.send_open_match_message(p_match_id uuid,p_body text) returns jsonb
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
 -- (056) Only an email still waiting or actually sent counts for the 30 minutes: one skipped
 -- because the recipient had read the chat does not hide the messages written after it.
 for member in select m.organizer_id union select p.user_id from spotivity_private.open_match_players p where p.match_id=m.id and p.status='joined' loop
  continue when member=me;
  continue when exists(select 1 from spotivity_private.open_match_events e
   join spotivity_private.notification_outbox o on o.kind='open_match' and o.event_key=e.id::text
   where e.match_id=m.id and e.recipient_id=member and e.event='chat_message'
   and e.created_at>statement_timestamp()-interval '30 minutes' and o.status<>'skipped');
  insert into spotivity_private.open_match_events(match_id,event,recipient_id,subject_id,message_id)
  values(m.id,'chat_message',member,me,msg.id) returning id into event_id;
  insert into spotivity_private.notification_outbox(kind,event_key,recipient_key,recipient_user_id,booking_id,available_at)
  values('open_match',event_id::text,'user:'||member::text,member,m.booking_id,statement_timestamp()+interval '3 minutes') on conflict do nothing;
 end loop;
 return spotivity_private.open_match_message_json(msg,m,me);
end
$$;

create or replace function spotivity_private.open_match_message_json(p_message spotivity_private.open_match_messages,p_match spotivity_private.open_matches,p_me uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p_message.id,'created_at',p_message.created_at,
  'author_name',spotivity_private.open_match_name(p_message.author_id),
  'is_me',p_message.author_id=p_me,'is_organizer',p_message.author_id=p_match.organizer_id,
  'deleted',p_message.deleted_at is not null,'body',coalesce(p_message.body,''),
  'can_delete',p_message.deleted_at is null and p_message.author_id=p_me,
  'can_report',p_message.deleted_at is null and p_message.author_id<>p_me
   and not exists(select 1 from spotivity_private.open_match_message_reports r where r.message_id=p_message.id and r.reporter_id=p_me))
$$;

create or replace function public.delete_open_match_message(p_message_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=spotivity_private.open_match_account(); m spotivity_private.open_matches%rowtype; msg spotivity_private.open_match_messages%rowtype;
begin
 select * into msg from spotivity_private.open_match_messages where id=p_message_id for update;
 if not found then raise exception 'open_match_chat_forbidden' using errcode='42501'; end if;
 m:=spotivity_private.open_match_chat_require(msg.match_id,me);
 -- (056) Only the author deletes a message; the organizer reports it like any member.
 if msg.author_id<>me then raise exception 'open_match_chat_forbidden' using errcode='42501'; end if;
 if msg.deleted_at is null then
  update spotivity_private.open_match_messages set body=null,deleted_at=statement_timestamp(),deleted_by=me where id=msg.id returning * into msg;
 end if;
 return spotivity_private.open_match_message_json(msg,m,me);
end
$$;

insert into spotivity_private.migrations(version) values(56) on conflict(version) do nothing;
notify pgrst,'reload schema';
commit;
