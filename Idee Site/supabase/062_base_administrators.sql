-- 062: base administrators ("administrator de baza").
-- Owner's request 27.12.2026: creating administrators must be easier. An administrator can now be
-- invited for a whole sports base: they receive every court of that base, including courts added or
-- moved into it later.
--
-- Court rights still come from users_admin.terenuri, so no permission check changes. This only keeps
-- that list up to date:
--  1. baze_sportive_admini.toate_terenurile marks a full base administrator (revoking access already
--     deletes these rows, 053).
--  2. Triggers add the base's courts when the mark is set and when a court enters or leaves a base.
--  3. admin_invitations.base_id and admin_create_base_invitation(); accepting sets the mark.
--  4. guard_base_permission also allows these trusted nested writes (as guard_admin already does).
--     A direct browser write still requires the superadmin.
-- Apply as postgres, after 061. Not re-runnable (guarded). Revert: rollback/062_revert.sql.
begin;

do $guard$
begin
 if not exists(select 1 from spotivity_private.migrations where version=61) then
  raise exception 'Apply 061 before 062.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>=62) then
  raise exception 'Migration 062 is already applied or superseded.';
 end if;
end
$guard$;

alter table public.baze_sportive_admini add column toate_terenurile boolean not null default false;
alter table spotivity_private.admin_invitations
 add column base_id uuid references public.baze_sportive(id) on delete set null;
create index admin_invitations_base on spotivity_private.admin_invitations(base_id) where base_id is not null;

create or replace function spotivity_private.guard_base_permission() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and pg_trigger_depth() = 1 and not spotivity_private.is_super_admin() then
    raise exception 'Only superadmins may assign sports-base description permissions.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

-- Rebuilds one ordinary administrator's court list: the courts they have, plus every court of the
-- bases they fully administer, minus p_removed. Names of courts that no longer exist are dropped.
-- A list is never emptied (users_admin requires at least one court).
create function spotivity_private.sync_base_admin_courts(p_user uuid,p_removed text default null)
returns void language plpgsql volatile security definer set search_path='' as $$
declare admin public.users_admin%rowtype; merged text;
begin
 select * into admin from public.users_admin where user_id=p_user for update;
 if not found or admin.is_super is true then return; end if;
 select string_agg(x.name,',' order by x.name) into merged from(
   select btrim(n) name from unnest(string_to_array(coalesce(admin.terenuri,''),',')) n
    where p_removed is null or btrim(n)<>p_removed
   union
   select t.nume from public.terenuri t join public.baze_sportive_admini p on p.baza_id=t.baza_sportiva_id
    where p.user_id=p_user and p.toate_terenurile
 ) x where exists(select 1 from public.terenuri t where t.nume=x.name);
 if merged is not null and merged is distinct from admin.terenuri then
  update public.users_admin set terenuri=merged where user_id=p_user;
 end if;
end
$$;

create function spotivity_private.apply_full_base_grant() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.toate_terenurile then perform spotivity_private.sync_base_admin_courts(new.user_id); end if;
 return null;
end
$$;
create trigger spotivity_full_base_grant after insert or update of toate_terenurile on public.baze_sportive_admini
 for each row execute function spotivity_private.apply_full_base_grant();

create function spotivity_private.sync_court_base_admins() returns trigger
language plpgsql security definer set search_path='' as $$
declare item record;
begin
 if tg_op='UPDATE' then
  if new.baza_sportiva_id is not distinct from old.baza_sportiva_id then return null; end if;
  for item in select p.user_id from public.baze_sportive_admini p
    where p.baza_id=old.baza_sportiva_id and p.toate_terenurile loop
   perform spotivity_private.sync_base_admin_courts(item.user_id,new.nume);
  end loop;
 end if;
 for item in select p.user_id from public.baze_sportive_admini p
   where p.baza_id=new.baza_sportiva_id and p.toate_terenurile loop
  perform spotivity_private.sync_base_admin_courts(item.user_id);
 end loop;
 return null;
end
$$;
create trigger spotivity_court_base_admins after insert or update of baza_sportiva_id on public.terenuri
 for each row execute function spotivity_private.sync_court_base_admins();

-- Runs after spotivity_apply_admin_invitation (triggers fire in name order).
create function spotivity_private.apply_base_invitation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.accepted_at is not null or new.accepted_at is null or new.accepted_by is null or new.base_id is null then return null; end if;
 if exists(select 1 from public.users_admin where user_id=new.accepted_by and is_super is not true) then
  insert into public.baze_sportive_admini(baza_id,user_id,toate_terenurile) values(new.base_id,new.accepted_by,true)
   on conflict(baza_id,user_id) do update set toate_terenurile=true;
 end if;
 return null;
end
$$;
create trigger spotivity_apply_base_invitation after update of accepted_at on spotivity_private.admin_invitations
 for each row execute function spotivity_private.apply_base_invitation();

revoke all on function spotivity_private.sync_base_admin_courts(uuid,text),
 spotivity_private.apply_full_base_grant(),spotivity_private.sync_court_base_admins(),
 spotivity_private.apply_base_invitation() from public,anon,authenticated,service_role;

create function public.admin_create_base_invitation(p_email text,p_name text,p_base_id uuid,p_token_hash text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare base_name text; v_ids text[]; created jsonb;
begin
 perform spotivity_private.require_secure_superadmin();
 select b.nume into base_name from public.baze_sportive b where b.id=p_base_id;
 if base_name is null then raise exception 'invalid_base' using errcode='22023'; end if;
 select array_agg(t.id::text) into v_ids from public.terenuri t where t.baza_sportiva_id=p_base_id;
 if v_ids is null then raise exception 'base_without_courts' using errcode='22023'; end if;
 created:=public.admin_create_invitation(p_email,p_name,v_ids,p_token_hash);
 update spotivity_private.admin_invitations set base_id=p_base_id where id=(created->>'id')::uuid;
 return created||jsonb_build_object('base_name',base_name);
end
$$;
revoke all on function public.admin_create_base_invitation(text,text,uuid,text) from public,anon,service_role;
grant execute on function public.admin_create_base_invitation(text,text,uuid,text) to authenticated;

create or replace function public.admin_list_invitations()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform spotivity_private.require_secure_superadmin();
 return coalesce((select jsonb_agg(jsonb_build_object(
   'id',i.id,'email',i.email,'name',i.nume_admin,
   'courts',to_jsonb(spotivity_private.invitation_court_names(i.court_ids)),
   'court_ids',to_jsonb(i.court_ids),'base_id',i.base_id,
   'base_name',(select b.nume from public.baze_sportive b where b.id=i.base_id),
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
   'full_bases',coalesce((select jsonb_agg(b.nume order by b.nume) from public.baze_sportive_admini p
     join public.baze_sportive b on b.id=p.baza_id where p.user_id=a.user_id and p.toate_terenurile),'[]'::jsonb),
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
  'base_name',(select b.nume from public.baze_sportive b where b.id=v.base_id),
  'courts',to_jsonb(spotivity_private.invitation_court_names(v.court_ids)),'expires_at',v.expires_at);
end
$$;

insert into spotivity_private.migrations(version) values(62);
commit;
