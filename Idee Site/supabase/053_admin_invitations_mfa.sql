-- 053: administrator invitations, audit log and two-step verification (MFA)
-- (owner's request, 30.11.2026: "the most professional way to create
-- administrators, easy and secure").
--
-- Invitations
--  * The superadmin invites an email address to manage chosen courts. The
--    Edge function `admin-invitations` generates a random 256-bit token, sends
--    it only to that mailbox and stores nothing but its SHA-256 here.
--  * The invitee opens the link and signs in or creates an account with the
--    SAME, confirmed email. Token + confirmed email are both required.
--    Invitations expire after 72 hours, work once and can be revoked.
--  * Superadmins are never created through the browser: only from SQL.
--
-- Two-step verification (TOTP, Supabase Auth MFA)
--  * New administrators (invited or approved after this migration) must use
--    MFA: without an `aal2` session they have no administration rights.
--  * Existing administrators keep working until they enroll; from the moment
--    an administrator has a verified factor, an `aal2` session is required.
--    The site asks every administrator to enroll before opening the panel.
--  * Enforced in spotivity_private.is_super_admin(), manages_court() and
--    manages_base(), i.e. every RLS policy and RPC that uses them, plus
--    get_admin_access() and the seven older RPCs that read the superadmin
--    flag directly. Managing administrators always requires `aal2`.
--  * `mfa_required` can be lowered only from SQL, never through the API.
--
-- Audit
--  * Every change to users_admin (from the panel, a club approval, an
--    invitation or SQL) and every invitation/MFA action is recorded in
--    spotivity_private.admin_audit_log. The superadmin can read it.
--
-- Existing roles, allocations, bookings and accounts are not rewritten.
-- Apply as postgres, after 052. Not re-runnable (guarded).
begin;

do $guard$
declare item record;
begin
 if not exists(select 1 from spotivity_private.migrations where version=52) then
  raise exception 'Apply 052 before 053.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>=53) then
  raise exception 'Migration 053 is already applied or superseded.';
 end if;
 if to_regclass('spotivity_private.admin_invitations') is not null
  or to_regclass('spotivity_private.admin_audit_log') is not null
  or exists(select 1 from information_schema.columns where table_schema='public' and table_name='users_admin' and column_name='mfa_required') then
  raise exception 'Review unregistered administrator invitation objects before migration 053.';
 end if;
 if to_regclass('auth.mfa_factors') is null then
  raise exception 'Supabase Auth MFA tables are missing.';
 end if;
 -- Only the reviewed role helpers are replaced (same hashes as production on 30.11.2026).
 for item in select * from (values
  ('spotivity_private.is_super_admin()','6703c71bfd9f1f3de9f17c1b55f187af'),
  ('spotivity_private.manages_court(text)','5fe193c115f3a62b6f463d2e82321060'),
  ('spotivity_private.manages_base(uuid)','6d26a4813702ff21a1cc37ba8008d446'),
  ('public.get_admin_access()','b2971a1e1c5449fd82ac96ad1fce4d04'),
  ('spotivity_private.guard_admin()','42c55071887a3987a31fa66d038c9d7e')
 ) expected(signature,body_hash) loop
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(item.signature)
   and p.prosecdef and p.proconfig=array['search_path=""']::text[]
   and md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E' \t\r\n'))=item.body_hash) then
   raise exception 'Review % before migration 053; its definition differs.',item.signature;
  end if;
 end loop;
 -- Older RPCs that read the superadmin flag directly (attendance 034/035/040,
 -- client restrictions 037/041). Each contains the reviewed phrase once.
 for item in select * from (values
  ('public.get_booking_attendance(uuid[])','03e9cce6e18a8d414d0648485cdb2286'),
  ('public.get_legacy_booking_attendance(text[])','142d58e36a59d97640a3b1180ee8d95c'),
  ('public.list_customer_booking_restrictions()','70a96ae1f82a5fb3b50c5a5b172ebe94'),
  ('public.revoke_customer_booking_restriction(uuid,text)','bc2e2c7e4d16a0d6fb6e96e91f2962fa'),
  ('public.set_booking_attendance(uuid,text,integer)','bed1536300e36d274c560f775f763960'),
  ('public.set_customer_booking_restriction(uuid,integer,boolean,boolean,text)','f4699b61173dfd23105e27085c657a69'),
  ('public.set_legacy_booking_attendance(text,text,integer,text)','dc35c2c8e6ed04c8805983eb41f2d8fa')
 ) expected(signature,body_hash) loop
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(item.signature)
   and p.prosecdef and md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E' \t\r\n'))=item.body_hash
   and array_length(string_to_array(p.prosrc,'is_super is true into super'),1)=2) then
   raise exception 'Review % before migration 053; its definition differs.',item.signature;
  end if;
 end loop;
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in('public','spotivity_private') and p.prosrc ~* 'into\s+super'
   and p.oid not in(to_regprocedure('public.get_booking_attendance(uuid[])'),to_regprocedure('public.get_legacy_booking_attendance(text[])'),
    to_regprocedure('public.list_customer_booking_restrictions()'),to_regprocedure('public.revoke_customer_booking_restriction(uuid,text)'),
    to_regprocedure('public.set_booking_attendance(uuid,text,integer)'),to_regprocedure('public.set_customer_booking_restriction(uuid,integer,boolean,boolean,text)'),
    to_regprocedure('public.set_legacy_booking_attendance(text,text,integer,text)'))) then
  raise exception 'Review unlisted functions that read the superadmin flag directly before migration 053.';
 end if;
 -- Late cancellations (025) and new-sport court requests (045).
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.list_late_cancellations(integer)')
   and md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E' \t\r\n'))='61e2a36f8d7f9bc7cbcc03d0b660da88'
   and array_length(string_to_array(p.prosrc,'is_super is true into can_review_all'),1)=2)
  or not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.request_new_sport_court(uuid,text,text,integer,text[],text,text)')
   and md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E' \t\r\n'))='b19a7b659f2e414d4c4e36063f74b821'
   and array_length(string_to_array(p.prosrc,'if actor.is_super is true then'),1)=2) then
  raise exception 'Review list_late_cancellations / request_new_sport_court before migration 053.';
 end if;
end
$guard$;

-- ---------------------------------------------------------------------------
-- MFA requirement per administrator. Existing rows: false (they keep working
-- until they enroll). Every row added from now on: true.
alter table public.users_admin add column mfa_required boolean not null default false;
alter table public.users_admin alter column mfa_required set default true;
comment on column public.users_admin.mfa_required is
 'True: administration rights need an aal2 (MFA) session. Only SQL can lower it. An administrator with a verified MFA factor always needs aal2.';

-- The caller's JWT claims. Supabase provides auth.jwt(); keep one reader.
create or replace function spotivity_private.session_aal() returns text
language sql stable security definer set search_path='' as $$
 select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal','')
$$;

create or replace function spotivity_private.has_verified_mfa(p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.mfa_factors f where f.user_id=p_user_id and f.status::text='verified')
$$;

-- True when the current session may use administration rights: an aal2
-- session, or (transition) an administrator who has not enrolled yet and was
-- not created with mfa_required.
create or replace function spotivity_private.admin_mfa_ok() returns boolean
language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and (
  spotivity_private.session_aal()='aal2'
  or (not spotivity_private.has_verified_mfa((select auth.uid()))
      and exists(select 1 from public.users_admin a where a.user_id=(select auth.uid()) and a.mfa_required is false))
 )
$$;

create or replace function spotivity_private.is_super_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.users_admin
   where user_id=(select auth.uid()) and is_super is true)
  and spotivity_private.admin_mfa_ok()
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
  and spotivity_private.admin_mfa_ok()
$$;

create or replace function spotivity_private.manages_base(base_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
   select 1 from public.users_admin a
   where a.user_id=(select auth.uid()) and (
     a.is_super is true or exists(
       select 1 from public.baze_sportive_admini p
       where p.user_id=a.user_id and p.baza_id=base_id
     )
   )
 ) and spotivity_private.admin_mfa_ok()
$$;

-- The seven older RPCs: the superadmin flag now also needs a sufficient MFA
-- session. Their bodies are otherwise unchanged (same text, grants, owner).
do $direct_super$
declare signature text; definition text;
begin
 foreach signature in array array[
  'public.get_booking_attendance(uuid[])','public.get_legacy_booking_attendance(text[])',
  'public.list_customer_booking_restrictions()','public.revoke_customer_booking_restriction(uuid,text)',
  'public.set_booking_attendance(uuid,text,integer)','public.set_customer_booking_restriction(uuid,integer,boolean,boolean,text)',
  'public.set_legacy_booking_attendance(text,text,integer,text)'] loop
  definition:=pg_get_functiondef(to_regprocedure(signature));
  if array_length(string_to_array(definition,'is_super is true into super'),1)<>2 then
   raise exception 'Unexpected definition of %.',signature;
  end if;
  execute replace(definition,'is_super is true into super','is_super is true and spotivity_private.admin_mfa_ok() into super');
 end loop;
 definition:=pg_get_functiondef(to_regprocedure('public.list_late_cancellations(integer)'));
 execute replace(definition,'is_super is true into can_review_all','is_super is true and spotivity_private.admin_mfa_ok() into can_review_all');
 -- Ordinary scope of late cancellations already goes through manages_court().
 definition:=pg_get_functiondef(to_regprocedure('public.request_new_sport_court(uuid,text,text,integer,text[],text,text)'));
 execute replace(definition,'if actor.is_super is true then',
  'if not spotivity_private.admin_mfa_ok() then raise exception ''mfa_required'' using errcode=''42501''; end if;'||E'\n  '||'if actor.is_super is true then');
end
$direct_super$;

-- Same scope as 017, plus the MFA state. Without a sufficient session an
-- administrator receives no courts, bases or superadmin flag.
create or replace function public.get_admin_access()
returns jsonb language sql stable security definer set search_path='' as $$
  with administrator as (
    select a.nume_admin,a.is_super is true as is_super,a.mfa_required
    from public.users_admin a where a.user_id=(select auth.uid())
  ), mfa as (
    select spotivity_private.admin_mfa_ok() as ok,
      coalesce(nullif(spotivity_private.session_aal(),''),'aal1') as aal,
      spotivity_private.has_verified_mfa((select auth.uid())) as enrolled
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
    'is_super',coalesce((select a.is_super from administrator a),false) and (select ok from mfa),
    'nume_admin',(select a.nume_admin from administrator a),
    'can_manage',(coalesce((select a.is_super from administrator a),false) and (select ok from mfa))
      or exists(select 1 from courts) or exists(select 1 from bases),
    'courts',coalesce((select jsonb_agg(to_jsonb(c) order by c.nume,c.id) from courts c),'[]'::jsonb),
    'bases',coalesce((select jsonb_agg(to_jsonb(b) order by b.nume,b.id) from bases b),'[]'::jsonb),
    'mfa',case when exists(select 1 from administrator) then jsonb_build_object(
      'ok',(select ok from mfa),
      'level',(select aal from mfa),
      'enrolled',(select enrolled from mfa),
      'required',(select a.mfa_required from administrator a) or (select enrolled from mfa)
    ) end
  )
$$;
comment on function public.get_admin_access() is
  'Current Auth UUID administration scope and MFA state. Without an aal2 session (when MFA applies) no scope is returned.';

-- ---------------------------------------------------------------------------
-- Audit log: append-only, written only by trusted functions/triggers.
create table spotivity_private.admin_audit_log(
 id bigint generated always as identity primary key,
 created_at timestamptz not null default statement_timestamp(),
 actor_user_id uuid,
 action text not null check(action in(
  'admin_added','admin_updated','admin_removed',
  'invitation_created','invitation_revoked','invitation_accepted','mfa_reset')),
 subject_email text,
 subject_user_id uuid,
 details jsonb not null default '{}'::jsonb
);
create index admin_audit_log_created on spotivity_private.admin_audit_log(created_at desc);
alter table spotivity_private.admin_audit_log enable row level security;
revoke all on spotivity_private.admin_audit_log from public,anon,authenticated,service_role;

create or replace function spotivity_private.admin_audit(p_action text,p_email text,p_user uuid,p_details jsonb)
returns void language sql volatile security definer set search_path='' as $$
 insert into spotivity_private.admin_audit_log(actor_user_id,action,subject_email,subject_user_id,details)
 values((select auth.uid()),p_action,lower(btrim(p_email)),p_user,coalesce(p_details,'{}'::jsonb))
$$;
revoke all on function spotivity_private.admin_audit(text,text,uuid,jsonb) from public,anon,authenticated,service_role;

create or replace function spotivity_private.audit_users_admin() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
  perform spotivity_private.admin_audit('admin_added',new.email,new.user_id,
   jsonb_build_object('is_super',new.is_super,'terenuri',new.terenuri,'mfa_required',new.mfa_required));
 elsif tg_op='UPDATE' then
  if (to_jsonb(new)-'created_at') is distinct from (to_jsonb(old)-'created_at') then
   perform spotivity_private.admin_audit('admin_updated',new.email,new.user_id,jsonb_build_object(
    'is_super',jsonb_build_array(old.is_super,new.is_super),
    'terenuri',jsonb_build_array(old.terenuri,new.terenuri),
    'mfa_required',jsonb_build_array(old.mfa_required,new.mfa_required)));
  end if;
 else
  perform spotivity_private.admin_audit('admin_removed',old.email,old.user_id,
   jsonb_build_object('is_super',old.is_super,'terenuri',old.terenuri));
 end if;
 return null;
end
$$;
revoke all on function spotivity_private.audit_users_admin() from public,anon,authenticated,service_role;
create trigger spotivity_admin_audit after insert or update or delete on public.users_admin
 for each row execute function spotivity_private.audit_users_admin();

-- Browser sessions (any API caller) can neither create superadmins nor lower
-- an MFA requirement. SQL run by the owner (no Auth user) is unrestricted.
create or replace function spotivity_private.guard_admin_security() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is null then return new; end if;
 if tg_op='INSERT' then
  if new.is_super is true then
   raise exception 'Superadmins are created only from SQL.' using errcode='42501';
  end if;
  new.mfa_required:=true;
 else
  if new.is_super is true and old.is_super is not true then
   raise exception 'Superadmins are created only from SQL.' using errcode='42501';
  end if;
  if old.mfa_required is true and new.mfa_required is not true then
   raise exception 'The MFA requirement can be lowered only from SQL.' using errcode='42501';
  end if;
 end if;
 return new;
end
$$;
revoke all on function spotivity_private.guard_admin_security() from public,anon,authenticated,service_role;
create trigger spotivity_admin_security_guard before insert or update on public.users_admin
 for each row execute function spotivity_private.guard_admin_security();

-- ---------------------------------------------------------------------------
-- Invitations. Only hashes are stored; no browser role has table access.
create table spotivity_private.admin_invitations(
 id uuid primary key default gen_random_uuid(),
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 email text not null check(email=lower(btrim(email)) and char_length(email) between 3 and 254),
 nume_admin text not null check(char_length(nume_admin) between 2 and 120),
 court_ids text[] not null check(cardinality(court_ids) between 1 and 50),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default statement_timestamp(),
 expires_at timestamptz not null,
 accepted_at timestamptz,
 accepted_by uuid references auth.users(id) on delete set null,
 revoked_at timestamptz,
 revoked_by uuid references auth.users(id) on delete set null,
 check(expires_at>created_at),
 check(not(accepted_at is not null and revoked_at is not null))
);
create unique index admin_invitations_one_pending on spotivity_private.admin_invitations(email)
 where accepted_at is null and revoked_at is null;
create index admin_invitations_created on spotivity_private.admin_invitations(created_by,created_at desc);
alter table spotivity_private.admin_invitations enable row level security;
revoke all on spotivity_private.admin_invitations from public,anon,authenticated,service_role;

create or replace function spotivity_private.invitation_court_names(p_ids text[]) returns text[]
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(t.nume order by t.nume),'{}') from public.terenuri t where t.id::text=any(p_ids)
$$;
revoke all on function spotivity_private.invitation_court_names(text[]) from public,anon,authenticated,service_role;

create or replace function spotivity_private.mask_email(p_email text) returns text
language sql immutable set search_path='' as $$
 select case when position('@' in coalesce(p_email,''))<2 then '***'
  else left(p_email,1)||repeat('*',greatest(least(position('@' in p_email)-2,6),1))||substr(p_email,position('@' in p_email)) end
$$;
revoke all on function spotivity_private.mask_email(text) from public,anon,authenticated,service_role;

-- Accepting an invitation is the only way it gains rights: a trusted trigger
-- runs when accept_admin_invitation() marks it accepted. guard_admin() still
-- validates the confirmed Auth identity and the exact court names.
create or replace function spotivity_private.apply_admin_invitation() returns trigger
language plpgsql security definer set search_path='' as $$
declare names text[]; admin public.users_admin%rowtype; merged text;
begin
 if old.accepted_at is not null or new.accepted_at is null or new.accepted_by is null then return null; end if;
 names:=spotivity_private.invitation_court_names(new.court_ids);
 if cardinality(names)=0 then
  raise exception 'invitation_courts_missing' using errcode='P0002',hint='The invited courts no longer exist. Ask for a new invitation.';
 end if;
 select * into admin from public.users_admin where user_id=new.accepted_by for update;
 if found then
  if admin.is_super is not true then
   select string_agg(name,',' order by name) into merged from(
    select distinct btrim(name) name from unnest(string_to_array(coalesce(admin.terenuri,''),',')||names) n(name)
    where btrim(name)<>'') x;
   update public.users_admin set terenuri=merged where user_id=new.accepted_by;
  end if;
 else
  insert into public.users_admin(nume_admin,email,user_id,is_super,terenuri,mfa_required)
  values(new.nume_admin,new.email,new.accepted_by,false,array_to_string(names,','),true);
 end if;
 perform spotivity_private.admin_audit('invitation_accepted',new.email,new.accepted_by,
  jsonb_build_object('invitation_id',new.id,'terenuri',to_jsonb(names)));
 return null;
end
$$;
revoke all on function spotivity_private.apply_admin_invitation() from public,anon,authenticated,service_role;
create trigger spotivity_apply_admin_invitation after update of accepted_at on spotivity_private.admin_invitations
 for each row execute function spotivity_private.apply_admin_invitation();

-- Superadmin with a verified aal2 session: required for every administrator change below.
create or replace function spotivity_private.require_secure_superadmin() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or not exists(select 1 from public.users_admin a join auth.users u on u.id=a.user_id
   where a.user_id=(select auth.uid()) and a.is_super is true and u.email_confirmed_at is not null) then
  raise exception 'Superadmin only.' using errcode='42501';
 end if;
 if spotivity_private.session_aal()<>'aal2' then
  raise exception 'mfa_required' using errcode='42501',hint='Confirm the two-step verification code first.';
 end if;
end
$$;
revoke all on function spotivity_private.require_secure_superadmin() from public,anon,authenticated,service_role;

create or replace function public.admin_create_invitation(p_email text,p_name text,p_court_ids text[],p_token_hash text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_email text:=lower(btrim(coalesce(p_email,''))); v_name text:=btrim(coalesce(p_name,''));
 v_ids text[]; names text[]; created spotivity_private.admin_invitations%rowtype;
begin
 perform spotivity_private.require_secure_superadmin();
 if char_length(v_email) not between 3 and 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
  raise exception 'invalid_email' using errcode='22023';
 end if;
 if char_length(v_name) not between 2 and 120 or v_name ~ '[[:cntrl:]]' then
  raise exception 'invalid_name' using errcode='22023';
 end if;
 if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
  raise exception 'invalid_token' using errcode='22023';
 end if;
 select array_agg(distinct btrim(x)) into v_ids from unnest(coalesce(p_court_ids,'{}')) x where btrim(coalesce(x,''))<>'';
 if v_ids is null or cardinality(v_ids) not between 1 and 50 then
  raise exception 'invalid_courts' using errcode='22023';
 end if;
 names:=spotivity_private.invitation_court_names(v_ids);
 if cardinality(names)<>cardinality(v_ids) then
  raise exception 'invalid_courts' using errcode='22023';
 end if;
 if exists(select 1 from public.users_admin where lower(btrim(email))=v_email and is_super is true) then
  raise exception 'already_superadmin' using errcode='22023';
 end if;
 if (select count(*) from spotivity_private.admin_invitations
   where created_by=(select auth.uid()) and created_at>statement_timestamp()-interval '24 hours')>=30 then
  raise exception 'rate_limited' using errcode='54000';
 end if;
 -- One pending invitation per address: a new one replaces the previous link.
 update spotivity_private.admin_invitations set revoked_at=statement_timestamp(),revoked_by=(select auth.uid())
  where email=v_email and accepted_at is null and revoked_at is null;
 insert into spotivity_private.admin_invitations(token_hash,email,nume_admin,court_ids,created_by,expires_at)
  values(p_token_hash,v_email,v_name,v_ids,(select auth.uid()),statement_timestamp()+interval '72 hours')
  returning * into created;
 perform spotivity_private.admin_audit('invitation_created',v_email,null,
  jsonb_build_object('invitation_id',created.id,'terenuri',to_jsonb(names),'expires_at',created.expires_at));
 return jsonb_build_object('id',created.id,'email',created.email,'name',created.nume_admin,
  'courts',to_jsonb(names),'expires_at',created.expires_at);
end
$$;

create or replace function public.admin_revoke_invitation(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v spotivity_private.admin_invitations%rowtype;
begin
 perform spotivity_private.require_secure_superadmin();
 update spotivity_private.admin_invitations set revoked_at=statement_timestamp(),revoked_by=(select auth.uid())
  where id=p_id and accepted_at is null and revoked_at is null returning * into v;
 if not found then raise exception 'invitation_not_pending' using errcode='P0002'; end if;
 perform spotivity_private.admin_audit('invitation_revoked',v.email,null,jsonb_build_object('invitation_id',v.id));
 return jsonb_build_object('revoked',true,'id',v.id);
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

create or replace function public.admin_revoke_admin(p_user_id uuid,p_confirm_email text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare target public.users_admin%rowtype;
begin
 perform spotivity_private.require_secure_superadmin();
 if p_user_id is null or p_user_id=(select auth.uid()) then raise exception 'own_account' using errcode='42501'; end if;
 select * into target from public.users_admin where user_id=p_user_id for update;
 if not found then raise exception 'admin_not_found' using errcode='P0002'; end if;
 if target.is_super is true then raise exception 'superadmin_account' using errcode='42501'; end if;
 if lower(btrim(target.email))<>lower(btrim(coalesce(p_confirm_email,''))) then
  raise exception 'confirmation' using errcode='22023';
 end if;
 update spotivity_private.admin_invitations set revoked_at=statement_timestamp(),revoked_by=(select auth.uid())
  where email=lower(btrim(target.email)) and accepted_at is null and revoked_at is null;
 delete from public.baze_sportive_admini where user_id=p_user_id;
 delete from public.users_admin where user_id=p_user_id;  -- audited by trigger
 return jsonb_build_object('revoked',true,'email',lower(btrim(target.email)));
end
$$;

-- For an administrator who lost their phone. They must enroll again before
-- regaining access (mfa_required becomes true).
create or replace function public.admin_reset_mfa(p_user_id uuid,p_confirm_email text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare target public.users_admin%rowtype; removed integer;
begin
 perform spotivity_private.require_secure_superadmin();
 if p_user_id is null or p_user_id=(select auth.uid()) then raise exception 'own_account' using errcode='42501'; end if;
 select * into target from public.users_admin where user_id=p_user_id for update;
 if not found then raise exception 'admin_not_found' using errcode='P0002'; end if;
 if target.is_super is true then raise exception 'superadmin_account' using errcode='42501'; end if;
 if lower(btrim(target.email))<>lower(btrim(coalesce(p_confirm_email,''))) then
  raise exception 'confirmation' using errcode='22023';
 end if;
 delete from auth.mfa_factors where user_id=p_user_id;
 get diagnostics removed=row_count;
 if target.mfa_required is not true then
  update public.users_admin set mfa_required=true where user_id=p_user_id;
 end if;
 perform spotivity_private.admin_audit('mfa_reset',target.email,p_user_id,jsonb_build_object('factors_removed',removed));
 return jsonb_build_object('reset',true,'factors_removed',removed);
end
$$;

create or replace function public.admin_list_audit(p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform spotivity_private.require_secure_superadmin();
 return coalesce((select jsonb_agg(jsonb_build_object(
   'at',l.created_at,'action',l.action,'email',l.subject_email,'details',l.details,
   'actor',coalesce((select lower(u.email) from auth.users u where u.id=l.actor_user_id),case when l.actor_user_id is null then 'SQL / sistem' end)
  ) order by l.id desc)
  from (select * from spotivity_private.admin_audit_log order by id desc limit least(greatest(coalesce(p_limit,50),1),200)) l),'[]'::jsonb);
end
$$;

-- Read by the invitation link before signing in. Reveals only the masked
-- address, the court names and the expiry, to whoever holds the token.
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

create or replace function public.accept_admin_invitation(p_token text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v spotivity_private.admin_invitations%rowtype; my_email text;
begin
 if (select auth.uid()) is null then raise exception 'sign_in_required' using errcode='42501'; end if;
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then raise exception 'invitation_invalid' using errcode='P0002'; end if;
 select * into v from spotivity_private.admin_invitations
  where token_hash=encode(pg_catalog.sha256(convert_to(p_token,'UTF8')),'hex') for update;
 if not found or v.revoked_at is not null or v.accepted_at is not null then
  raise exception 'invitation_invalid' using errcode='P0002';
 end if;
 if v.expires_at<=statement_timestamp() then raise exception 'invitation_expired' using errcode='P0002'; end if;
 my_email:=spotivity_private.current_email();  -- null unless the email is confirmed
 if my_email is null then raise exception 'email_unconfirmed' using errcode='42501'; end if;
 if my_email<>v.email then
  raise exception 'email_mismatch' using errcode='42501',detail=spotivity_private.mask_email(v.email);
 end if;
 update spotivity_private.admin_invitations set accepted_at=statement_timestamp(),accepted_by=(select auth.uid())
  where id=v.id;  -- the trigger grants the role
 return jsonb_build_object('accepted',true,'courts',to_jsonb(spotivity_private.invitation_court_names(v.court_ids)));
end
$$;

do $grants$
declare signature text;
begin
 foreach signature in array array[
  'spotivity_private.session_aal()','spotivity_private.has_verified_mfa(uuid)','spotivity_private.admin_mfa_ok()'] loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);
 end loop;
 -- Only called from the SECURITY DEFINER role helpers (which keep the grants
 -- that 001/006 gave), so no browser role needs them directly.
 foreach signature in array array[
  'public.admin_create_invitation(text,text,text[],text)','public.admin_revoke_invitation(uuid)',
  'public.admin_list_invitations()','public.admin_list_admins()','public.admin_revoke_admin(uuid,text)',
  'public.admin_reset_mfa(uuid,text)','public.admin_list_audit(integer)',
  'public.accept_admin_invitation(text)','public.get_admin_access()'] loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);
  execute format('grant execute on function %s to authenticated',signature);
 end loop;
 revoke all on function public.preview_admin_invitation(text) from public,anon,authenticated,service_role;
 grant execute on function public.preview_admin_invitation(text) to anon,authenticated;
end
$grants$;

insert into spotivity_private.migrations(version) values(53) on conflict(version) do nothing;
commit;
