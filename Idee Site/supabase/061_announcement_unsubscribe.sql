-- 061: unsubscribing from client announcements.
-- Owner's request 21.12.2026 („lucrăm și la ce mai aveam de făcut înainte”; DE-FACUT „AMÂNAT”, item 1:
-- „Dezabonare de la anunțuri (cel mai important)”). GDPR and Law 506/2004 ask for an easy way out of
-- promotional email, and Gmail/Yahoo ask bulk senders for one-click unsubscribe (RFC 8058).
--
--  1. spotivity_private.announcement_optouts: the accounts that do not want client announcements.
--  2. A personal link per account: https://spotivity.ro/dezabonare/?t=<account id>.<signature>. The
--     signature is sha256 over a random secret kept in the database (never sent anywhere) and the
--     account id, so nobody can unsubscribe someone else by guessing. The link does not expire.
--  3. announcement_audience('clients') leaves out unsubscribed accounts, so the panel's count, the
--     approval and the claim (which re-checks the audience before each email) all respect it.
--     Administrator announcements are operational and are not affected.
--  4. announcement_claim adds, for client announcements only, the footer link in the email and the
--     values for the List-Unsubscribe and List-Unsubscribe-Post headers (set by the Make module).
--  5. public.announcement_unsubscribe(token, subscribed): for the page and the one-click function,
--     callable without an account; public.my_announcement_subscription / set_my_announcement_subscription
--     for a signed-in client.
-- Transactional emails (bookings, cancellations, chat, waiting list, welcome) are not touched.
-- Apply as postgres, after 060. Not re-runnable (guarded). Revert: rollback/061_revert.sql.
begin;

do $guard$
begin
 if not exists(select 1 from spotivity_private.migrations where version=60) then
  raise exception 'Apply 060 before 061.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>=61) then
  raise exception 'Migration 061 is already applied or superseded.';
 end if;
 if to_regprocedure('public.announcement_claim(text,uuid,uuid)') is null
  or to_regprocedure('spotivity_private.announcement_audience(text)') is null
  or to_regprocedure('spotivity_private.announcement_mail(text,text,text)') is null then
  raise exception 'The announcement functions 061 replaces are missing.';
 end if;
end
$guard$;

create table spotivity_private.announcement_optouts(
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default statement_timestamp()
);
create table spotivity_private.announcement_unsubscribe_secret(
 id boolean primary key default true check(id),
 secret text not null check(char_length(secret)>=64)
);
insert into spotivity_private.announcement_unsubscribe_secret(secret)
 values(replace(gen_random_uuid()::text||gen_random_uuid()::text||gen_random_uuid()::text,'-',''));
alter table spotivity_private.announcement_optouts enable row level security;
alter table spotivity_private.announcement_unsubscribe_secret enable row level security;
revoke all on spotivity_private.announcement_optouts,spotivity_private.announcement_unsubscribe_secret
 from public,anon,authenticated,service_role;

create function spotivity_private.announcement_unsubscribe_signature(p_user uuid)
returns text language sql stable security definer set search_path='' as $$
 select left(encode(pg_catalog.sha256(convert_to(s.secret||':'||p_user::text,'UTF8')),'hex'),32)
 from spotivity_private.announcement_unsubscribe_secret s
$$;
create function spotivity_private.announcement_unsubscribe_token(p_user uuid)
returns text language sql stable security definer set search_path='' as $$
 select p_user::text||'.'||spotivity_private.announcement_unsubscribe_signature(p_user)
$$;

-- Same audience as 029, with unsubscribed accounts left out of the client audience.
create or replace function spotivity_private.announcement_audience(p_audience text)
returns table(user_id uuid,to_email text)
language sql stable security definer set search_path='' as $$
  select distinct on (lower(btrim(u.email))) u.id,lower(btrim(u.email))
  from auth.users u
  where u.email is not null and btrim(u.email)<>''
    and u.email_confirmed_at is not null
    and coalesce(to_jsonb(u)->>'deleted_at','')=''
    and coalesce(nullif(to_jsonb(u)->>'banned_until','')::timestamptz,'-infinity'::timestamptz)<=statement_timestamp()
    and coalesce((to_jsonb(u)->>'is_anonymous')::boolean,false) is false
    and (
      (p_audience='clients'
        and exists(select 1 from public.clienti c where c.user_id=u.id)
        and not exists(select 1 from public.users_admin a where a.user_id=u.id)
        and not exists(select 1 from public.users_admin a join auth.users admin_user on admin_user.id=a.user_id
          where lower(btrim(admin_user.email))=lower(btrim(u.email)))
        and not exists(select 1 from spotivity_private.announcement_optouts o where o.user_id=u.id))
      or (p_audience='admins' and exists(select 1 from public.users_admin a where a.user_id=u.id))
    )
  order by lower(btrim(u.email)),u.id
$$;

-- The 052 email with an unsubscribe line at the bottom (html and text).
create function spotivity_private.announcement_mail(p_subject text,p_message text,p_image_path text,p_unsubscribe_url text)
returns jsonb language sql immutable set search_path='' as $$
 select case when p_unsubscribe_url is null then m else jsonb_build_object(
  'subject',m->>'subject',
  'text',(m->>'text')||E'\n\nNu mai vrei anunțuri de la Spotivity? Dezabonează-te: '||p_unsubscribe_url,
  'html',replace(m->>'html','</td></tr></table></td></tr></table></body></html>',
   '<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #dfe6dc;font-size:12px;line-height:1.6;color:#6b776b">'
   ||'Primești acest email pentru că ai cont pe Spotivity. Nu mai vrei anunțuri? '
   ||'<a href="'||spotivity_private.announcement_escape(p_unsubscribe_url)||'" style="color:#526052">Dezabonează-te</a>. '
   ||'Emailurile despre rezervările tale vin în continuare.</p>'
   ||'</td></tr></table></td></tr></table></body></html>')) end
 from (select spotivity_private.announcement_mail(p_subject,p_message,p_image_path) m) x
$$;

-- Same as 030, plus the unsubscribe link and header values for client announcements.
create or replace function public.announcement_claim(
  p_audience text,p_campaign_id uuid,p_recipient_id uuid
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare campaign spotivity_private.announcement_campaigns%rowtype;
  recipient spotivity_private.announcement_recipients%rowtype; lease uuid; token text; page text; one_click text;
begin
  perform spotivity_private.authorize_announcement(p_audience);
  select * into campaign from spotivity_private.announcement_campaigns where id=p_campaign_id for share;
  if not found or campaign.audience is distinct from p_audience then
    raise exception 'Announcement campaign unavailable.' using errcode='42501';
  end if;
  select * into recipient from spotivity_private.announcement_recipients
    where id=p_recipient_id and campaign_id=campaign.id for update;
  if not found then raise exception 'Announcement recipient unavailable.' using errcode='42501'; end if;
  if recipient.status<>'pending' then
    return jsonb_build_object('send',false,'recipient_id',recipient.id,'status',recipient.status);
  end if;
  if campaign.status<>'approved' then
    return jsonb_build_object('send',false,'recipient_id',recipient.id,'status','not_approved');
  end if;
  if campaign.approved_until<=statement_timestamp() then
    update spotivity_private.announcement_recipients set status='skipped',skip_reason='approval_expired' where id=recipient.id;
    return jsonb_build_object('send',false,'recipient_id',recipient.id,'status','approval_expired');
  end if;
  if not exists(select 1 from spotivity_private.announcement_audience(p_audience) a
    where a.user_id=recipient.user_id and a.to_email=recipient.to_email) then
    update spotivity_private.announcement_recipients set status='skipped',skip_reason='audience_changed' where id=recipient.id;
    return jsonb_build_object('send',false,'recipient_id',recipient.id,'status','audience_changed');
  end if;
  lease:=gen_random_uuid();
  update spotivity_private.announcement_recipients set status='sending',lease_token=lease,claimed_at=statement_timestamp()
    where id=recipient.id;
  if p_audience='clients' then
    token:=spotivity_private.announcement_unsubscribe_token(recipient.user_id);
    page:='https://spotivity.ro/dezabonare/?t='||token;
    one_click:='https://ndubcdwohqzgxpuiowye.supabase.co/functions/v1/announcement-unsubscribe?t='||token;
  end if;
  return jsonb_build_object('send',true,'recipient_id',recipient.id,'lease_token',lease,'to_email',recipient.to_email,
    'unsubscribe_url',page,
    'list_unsubscribe',case when one_click is null then null else '<'||one_click||'>' end,
    'list_unsubscribe_post',case when one_click is null then null else 'List-Unsubscribe=One-Click' end)
    ||spotivity_private.announcement_mail(campaign.subject,campaign.message,campaign.image_path,page);
end
$$;

-- The unsubscribe page and the one-click function: no account needed, the signed link is the proof.
create function public.announcement_unsubscribe(p_token text,p_subscribed boolean default false)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare person uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{32}$' then
    raise exception 'Linkul de dezabonare nu este valid.' using errcode='22023';
  end if;
  person:=split_part(p_token,'.',1)::uuid;
  if split_part(p_token,'.',2) is distinct from spotivity_private.announcement_unsubscribe_signature(person) then
    raise exception 'Linkul de dezabonare nu este valid.' using errcode='22023';
  end if;
  if not exists(select 1 from auth.users u where u.id=person) then
    return jsonb_build_object('ok',true,'subscribed',false);  -- the account was deleted: nothing is sent to it
  end if;
  if coalesce(p_subscribed,false) then
    delete from spotivity_private.announcement_optouts where user_id=person;
  else
    insert into spotivity_private.announcement_optouts(user_id) values(person) on conflict(user_id) do nothing;
  end if;
  return jsonb_build_object('ok',true,'subscribed',coalesce(p_subscribed,false));
end
$$;

create function public.my_announcement_subscription()
returns boolean language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then null
  else not exists(select 1 from spotivity_private.announcement_optouts o where o.user_id=auth.uid()) end
$$;
create function public.set_my_announcement_subscription(p_subscribed boolean)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Conectează-te.' using errcode='42501'; end if;
  if coalesce(p_subscribed,true) then
    delete from spotivity_private.announcement_optouts where user_id=auth.uid();
  else
    insert into spotivity_private.announcement_optouts(user_id) values(auth.uid()) on conflict(user_id) do nothing;
  end if;
  return coalesce(p_subscribed,true);
end
$$;

revoke all on function spotivity_private.announcement_unsubscribe_signature(uuid),
 spotivity_private.announcement_unsubscribe_token(uuid),spotivity_private.announcement_mail(text,text,text,text),
 public.announcement_unsubscribe(text,boolean),public.my_announcement_subscription(),
 public.set_my_announcement_subscription(boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.announcement_unsubscribe(text,boolean) to anon,authenticated;
grant execute on function public.my_announcement_subscription(),public.set_my_announcement_subscription(boolean) to authenticated;

insert into spotivity_private.migrations(version) values(61);
notify pgrst,'reload schema';
commit;
