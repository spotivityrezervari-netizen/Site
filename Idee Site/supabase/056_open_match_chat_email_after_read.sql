-- 056: chat emails are no longer lost after a skipped one (owner's request 02.12.2026:
-- "industry standard, sa functioneze absolut perfect").
--
-- In 055 any chat email event in the last 30 minutes stopped new ones for the same
-- recipient and match, even when that email was skipped because the recipient had
-- already read the chat. Example: B reads at 18:01, the organizer writes "we move to
-- 18:00" at 18:05 and B was never emailed. Now only an email that is still waiting
-- (queued, leased, retry) or was sent (submitted, blocked) counts for the 30 minutes.
-- The 3-minute delay and the "skip if read meanwhile" rule are unchanged, so a reader
-- with the chat open still receives nothing.
--
-- Replaces one function (hash-checked; grants are kept by create or replace).
-- Apply as postgres, after 055. Not re-runnable. Revert: rollback/056_revert.sql.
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

insert into spotivity_private.migrations(version) values(56) on conflict(version) do nothing;
notify pgrst,'reload schema';
commit;
