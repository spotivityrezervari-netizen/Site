-- Reverts 062. Court lists already granted stay as they are (remove them from the Administratori panel).
-- Publish the previous site and redeploy the previous admin-invitations function first.
begin;
drop trigger spotivity_apply_base_invitation on spotivity_private.admin_invitations;
drop trigger spotivity_court_base_admins on public.terenuri;
drop trigger spotivity_full_base_grant on public.baze_sportive_admini;
drop function public.admin_create_base_invitation(text,text,uuid,text);
drop function spotivity_private.apply_base_invitation();
drop function spotivity_private.sync_court_base_admins();
drop function spotivity_private.apply_full_base_grant();
drop function spotivity_private.sync_base_admin_courts(uuid,text);
create or replace function spotivity_private.guard_base_permission() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not spotivity_private.is_super_admin() then
    raise exception 'Only superadmins may assign sports-base description permissions.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
create or replace function public.admin_list_invitations()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform spotivity_private.require_secure_superadmin();
 return coalesce((select jsonb_agg(jsonb_build_object(
   'id',i.id,'email',i.email,'name',i.nume_admin,
   'courts',to_jsonb(spotivity_private.invitation_court_names(i.court_ids)),
   'created_at',i.created_at,'expires_at',i.expires_at,'accepted_at',i.accepted_at,'revoked_at',i.revoked_at,
   'created_by',(select lower(u.email) from auth.users u where u.id=i.created_by),
   'status',case when i.accepted_at is not null then 'accepted' when i.revoked_at is not null then 'revoked'
     when i.expires_at<=statement_timestamp() then 'expired' else 'pending' end
  ) order by i.created_at desc)
  from spotivity_private.admin_invitations i
  where i.created_at>statement_timestamp()-interval '60 days'),'[]'::jsonb);
end
$$;
create or replace function public.admin_list_admins()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform spotivity_private.require_secure_superadmin();
 return coalesce((select jsonb_agg(jsonb_build_object(
   'user_id',a.user_id,'email',lower(u.email),'name',a.nume_admin,'is_super',a.is_super is true,
   'courts',case when a.is_super then '[]'::jsonb else coalesce((select jsonb_agg(btrim(x) order by btrim(x))
     from unnest(string_to_array(coalesce(a.terenuri,''),',')) x where btrim(x)<>''),'[]'::jsonb) end,
   'mfa_enrolled',spotivity_private.has_verified_mfa(a.user_id),'mfa_required',a.mfa_required,
   'created_at',a.created_at,'last_sign_in_at',u.last_sign_in_at,
   'is_me',a.user_id=(select auth.uid())
  ) order by a.is_super desc,lower(u.email))
  from public.users_admin a join auth.users u on u.id=a.user_id),'[]'::jsonb);
end
$$;
create or replace function public.preview_admin_invitation(p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v spotivity_private.admin_invitations%rowtype;
begin
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then return jsonb_build_object('status','invalid'); end if;
 select * into v from spotivity_private.admin_invitations
  where token_hash=encode(pg_catalog.sha256(convert_to(p_token,'UTF8')),'hex');
 if not found or v.revoked_at is not null then return jsonb_build_object('status','invalid'); end if;
 if v.accepted_at is not null then return jsonb_build_object('status','accepted'); end if;
 if v.expires_at<=statement_timestamp() then return jsonb_build_object('status','expired'); end if;
 return jsonb_build_object('status','pending','email_hint',spotivity_private.mask_email(v.email),
  'courts',to_jsonb(spotivity_private.invitation_court_names(v.court_ids)),'expires_at',v.expires_at);
end
$$;
alter table spotivity_private.admin_invitations drop column base_id;
alter table public.baze_sportive_admini drop column toate_terenurile;
delete from spotivity_private.migrations where version=62;
commit;
