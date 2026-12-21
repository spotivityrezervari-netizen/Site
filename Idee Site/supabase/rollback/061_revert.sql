-- Revert 061 (announcement unsubscribe). Restores announcement_audience from 029 and announcement_claim
-- from 030 exactly, and drops what 061 added. The list of unsubscribed accounts is lost: export it first
-- (select user_id from spotivity_private.announcement_optouts) if it may be needed again.
-- Before running it, take List-Unsubscribe / List-Unsubscribe-Post out of the Make announcement modules
-- (they would be empty) and remove the announcement-unsubscribe edge function.
begin;
do $guard$ begin
 if not exists(select 1 from spotivity_private.migrations where version=61) then raise exception '061 is not applied.'; end if;
 if exists(select 1 from spotivity_private.migrations where version>61) then raise exception 'Revert later migrations first.'; end if;
end $guard$;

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
          where lower(btrim(admin_user.email))=lower(btrim(u.email))))
      or (p_audience='admins' and exists(select 1 from public.users_admin a where a.user_id=u.id))
    )
  order by lower(btrim(u.email)),u.id
$$;

create or replace function public.announcement_claim(
  p_audience text,p_campaign_id uuid,p_recipient_id uuid
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare campaign spotivity_private.announcement_campaigns%rowtype;
  recipient spotivity_private.announcement_recipients%rowtype; lease uuid; html text; plain_text text;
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
  return jsonb_build_object('send',true,'recipient_id',recipient.id,'lease_token',lease,
    'to_email',recipient.to_email)||spotivity_private.announcement_mail(campaign.subject,campaign.message,campaign.image_path);
end
$$;

drop function public.set_my_announcement_subscription(boolean);
drop function public.my_announcement_subscription();
drop function public.announcement_unsubscribe(text,boolean);
drop function spotivity_private.announcement_mail(text,text,text,text);
drop function spotivity_private.announcement_unsubscribe_token(uuid);
drop function spotivity_private.announcement_unsubscribe_signature(uuid);
drop table spotivity_private.announcement_unsubscribe_secret;
drop table spotivity_private.announcement_optouts;
delete from spotivity_private.migrations where version=61;
notify pgrst,'reload schema';
commit;
