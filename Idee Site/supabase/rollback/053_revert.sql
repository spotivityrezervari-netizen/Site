-- Revert of 053 (administrator invitations + MFA). Only for the owner's
-- decision to undo 053; it is NOT a migration and must not be numbered.
-- Restores the exact pre-053 function bodies (001/006/017/026 and the nine
-- older RPCs), removes the new tables, triggers, functions and the
-- users_admin.mfa_required column, and unregisters version 53.
-- Invitations and the audit log are deleted with their tables.
-- Apply as postgres: supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/rollback/053_revert.sql"
begin;
do $guard$ begin
 if not exists(select 1 from spotivity_private.migrations where version=53) then raise exception '053 is not applied.'; end if;
 if exists(select 1 from spotivity_private.migrations where version>53) then raise exception 'A later migration depends on 053; review before reverting.'; end if;
end $guard$;

create or replace function spotivity_private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users_admin
    where user_id = (select auth.uid()) and is_super is true)
$$;

create or replace function spotivity_private.manages_court(court_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.users_admin a
    where a.user_id=(select auth.uid()) and (
      a.is_super is true or exists(select 1 from public.terenuri t
        join spotivity_private.court_name_registry n on n.court_id=t.id::text
        where n.court_name=$1 and exists(
          select 1 from unnest(string_to_array(a.terenuri,',')) allocated
          where btrim(allocated)=t.nume
        ))
    ))
$$;

create or replace function spotivity_private.manages_base(base_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.users_admin a
    where a.user_id = (select auth.uid()) and (
      a.is_super is true or exists (
        select 1 from public.baze_sportive_admini p
        where p.user_id = a.user_id and p.baza_id = base_id
      )
    )
  )
$$;

create or replace function public.get_admin_access()
returns jsonb language sql stable security definer set search_path='' as $$
  with administrator as (
    select a.nume_admin,a.is_super is true as is_super
    from public.users_admin a where a.user_id=(select auth.uid())
  ), courts as (
    select t.id::text as id,t.nume,t.baza_sportiva_id
    from public.terenuri t where spotivity_private.manages_court(t.nume)
  ), bases as (
    select b.id,b.nume,b.oras,b.descriere,b.poza,b.poza_profil,b.este_activa,
      spotivity_private.manages_base(b.id) as can_edit_details
    from public.baze_sportive b
    where spotivity_private.manages_base(b.id)
      or exists(select 1 from courts c where c.baza_sportiva_id=b.id)
  )
  select jsonb_build_object(
    'is_super',coalesce((select a.is_super from administrator a),false),
    'nume_admin',(select a.nume_admin from administrator a),
    'can_manage',coalesce((select a.is_super from administrator a),false)
      or exists(select 1 from courts) or exists(select 1 from bases),
    'courts',coalesce((select jsonb_agg(to_jsonb(c) order by c.nume,c.id) from courts c),'[]'::jsonb),
    'bases',coalesce((select jsonb_agg(to_jsonb(b) order by b.nume,b.id) from bases b),'[]'::jsonb)
  )
$$;
comment on function public.get_admin_access() is
  'Current Auth UUID administration scope. Base description/cover/avatar grants do not grant court, booking, client or chat access.';

do $older$
declare signature text; definition text;
begin
 foreach signature in array array[
  'public.get_booking_attendance(uuid[])','public.get_legacy_booking_attendance(text[])',
  'public.list_customer_booking_restrictions()','public.revoke_customer_booking_restriction(uuid,text)',
  'public.set_booking_attendance(uuid,text,integer)','public.set_customer_booking_restriction(uuid,integer,boolean,boolean,text)',
  'public.set_legacy_booking_attendance(text,text,integer,text)'] loop
  definition:=pg_get_functiondef(to_regprocedure(signature));
  execute replace(definition,'is_super is true and spotivity_private.admin_mfa_ok() into super','is_super is true into super');
 end loop;
 definition:=pg_get_functiondef(to_regprocedure('public.list_late_cancellations(integer)'));
 execute replace(definition,'is_super is true and spotivity_private.admin_mfa_ok() into can_review_all','is_super is true into can_review_all');
 definition:=pg_get_functiondef(to_regprocedure('public.request_new_sport_court(uuid,text,text,integer,text[],text,text)'));
 execute replace(definition,'if not spotivity_private.admin_mfa_ok() then raise exception ''mfa_required'' using errcode=''42501''; end if;'||E'\n  ','');
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in('public','spotivity_private') and p.prosrc like '%admin_mfa_ok%') then
  raise exception 'A function still uses admin_mfa_ok(); review before reverting.';
 end if;
end
$older$;

drop trigger if exists spotivity_admin_audit on public.users_admin;
drop trigger if exists spotivity_admin_security_guard on public.users_admin;
drop function public.admin_create_invitation(text,text,text[],text);
drop function public.admin_revoke_invitation(uuid);
drop function public.admin_list_invitations();
drop function public.admin_list_admins();
drop function public.admin_revoke_admin(uuid,text);
drop function public.admin_reset_mfa(uuid,text);
drop function public.admin_list_audit(integer);
drop function public.preview_admin_invitation(text);
drop function public.accept_admin_invitation(text);
drop table spotivity_private.admin_invitations;
drop table spotivity_private.admin_audit_log;
drop function spotivity_private.apply_admin_invitation();
drop function spotivity_private.require_secure_superadmin();
drop function spotivity_private.invitation_court_names(text[]);
drop function spotivity_private.mask_email(text);
drop function spotivity_private.audit_users_admin();
drop function spotivity_private.admin_audit(text,text,uuid,jsonb);
drop function spotivity_private.guard_admin_security();
drop function spotivity_private.admin_mfa_ok();
drop function spotivity_private.has_verified_mfa(uuid);
drop function spotivity_private.session_aal();
alter table public.users_admin drop column mfa_required;
delete from spotivity_private.migrations where version=53;
commit;
