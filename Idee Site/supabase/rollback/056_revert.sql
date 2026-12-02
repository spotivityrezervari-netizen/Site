-- Revert of 056. Only for the owner's decision to undo 056; it is NOT a migration.
-- Puts back the three 055 functions (the organizer can delete any message again;
-- skipped chat emails count again for the 30-minute limit) and unregisters 56.
-- No data is touched.
-- Apply as postgres: supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/rollback/056_revert.sql"
begin;

do $guard$
begin
 if not exists(select 1 from spotivity_private.migrations where version=56) then
  raise exception '056 is not applied.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>56) then
  raise exception 'A later migration depends on 056; review before reverting.';
 end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.send_open_match_message(uuid,text)') and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'
',E'
'),E' 	
'))='098c3ad8c12cc5d6ae0d497989c67b4d') then
  raise exception 'Review public.send_open_match_message(uuid,text) before reverting 056.';
 end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('spotivity_private.open_match_message_json(spotivity_private.open_match_messages,spotivity_private.open_matches,uuid)') and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'
',E'
'),E' 	
'))='d2cc66df5c46e17631aaeb16caafb4f6') then
  raise exception 'Review spotivity_private.open_match_message_json(spotivity_private.open_match_messages,spotivity_private.open_matches,uuid) before reverting 056.';
 end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.delete_open_match_message(uuid)') and p.prosecdef
   and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'
',E'
'),E' 	
'))='c0adf8c43f986f33e6a9e533f8524680') then
  raise exception 'Review public.delete_open_match_message(uuid) before reverting 056.';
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

create or replace function spotivity_private.open_match_message_json(p_message spotivity_private.open_match_messages,p_match spotivity_private.open_matches,p_me uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p_message.id,'created_at',p_message.created_at,
  'author_name',spotivity_private.open_match_name(p_message.author_id),
  'is_me',p_message.author_id=p_me,'is_organizer',p_message.author_id=p_match.organizer_id,
  'deleted',p_message.deleted_at is not null,'body',coalesce(p_message.body,''),
  'can_delete',p_message.deleted_at is null and (p_message.author_id=p_me or p_match.organizer_id=p_me),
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
 if msg.author_id<>me and m.organizer_id<>me then raise exception 'open_match_chat_forbidden' using errcode='42501'; end if;
 if msg.deleted_at is null then
  update spotivity_private.open_match_messages set body=null,deleted_at=statement_timestamp(),deleted_by=me where id=msg.id returning * into msg;
 end if;
 return spotivity_private.open_match_message_json(msg,m,me);
end
$$;

delete from spotivity_private.migrations where version=56;
notify pgrst,'reload schema';
commit;
