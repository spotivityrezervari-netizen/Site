-- Spotivity 058: facilities and a photo gallery on the public sports-base profile.
--
-- What it does
--  * baze_sportive.facilitati: a list of reviewed facility keys (changing rooms,
--    showers, parking, floodlights, ...), shown on the base page and in its
--    structured data. Only the keys below are accepted, each once.
--  * baze_sportive.galerie: up to 8 extra photos, stored like the cover in the
--    existing public bucket poze_baze_sportive as "<base uuid>/<uuid>.<ext>".
--    A photo must already be uploaded and must belong to the same base.
--  * The base guard lets the people who may already edit a base's description
--    and photos (superadmins and baze_sportive_admini) edit these two fields
--    too. Nothing else changes: no court, booking, client or chat access.
--
-- Nothing existing is rewritten: both columns start empty. Apply as postgres
-- after 057. Not re-runnable (guarded).
begin;

do $guard$
begin
  if not exists(select 1 from spotivity_private.migrations where version=57) then
    raise exception 'Apply 057 before 058.';
  end if;
  if exists(select 1 from spotivity_private.migrations where version>=58) then
    raise exception 'Migration 058 is already applied or superseded.';
  end if;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='baze_sportive' and column_name in ('facilitati','galerie')) then
    raise exception 'Review the existing unregistered sports-base facilities or gallery column before migration 058.';
  end if;
  -- Only the reviewed base guard from 017 is replaced.
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('spotivity_private.guard_base()')
    and p.prosecdef and p.proconfig=array['search_path=""']::text[]
    and position('poza_profil' in p.prosrc)>0 and position('facilitati' in p.prosrc)=0
    and position('Authorized admins may edit only a sports-base description, cover and profile photo.' in p.prosrc)>0) then
    raise exception 'Review spotivity_private.guard_base() before migration 058; its definition differs from 017.';
  end if;
end
$guard$;

-- The facility keys the site knows how to name in Romanian, Hungarian and English
-- (scripts/seo-content.mjs FACILITIES and js/base-facilities.js).
-- Both checks run with the editor's rights, so they are executable by signed-in
-- users and the server; they read no table and reveal nothing.
create function spotivity_private.base_facilities_valid(items text[])
returns boolean language sql immutable security definer set search_path='' as $$
  select items is not null
    and cardinality(items)<=12
    and items <@ array['vestiare','dusuri','toalete','parcare','nocturna','acoperit','echipament','bar','wifi','tribuna','accesibil','card']::text[]
    and cardinality(items)=(select count(distinct item) from unnest(items) item)
$$;
create function spotivity_private.base_gallery_valid(base uuid, items text[])
returns boolean language sql immutable security definer set search_path='' as $$
  select items is not null
    and cardinality(items)<=8
    and cardinality(items)=(select count(distinct item) from unnest(items) item)
    and not exists(select 1 from unnest(items) item where item is null or spotivity_private.base_image_base(item) is distinct from base)
$$;

alter table public.baze_sportive
  add column facilitati text[] not null default '{}'::text[],
  add column galerie text[] not null default '{}'::text[];
alter table public.baze_sportive
  add constraint spotivity_base_facilities_valid check (spotivity_private.base_facilities_valid(facilitati)),
  add constraint spotivity_base_gallery_valid check (spotivity_private.base_gallery_valid(id, galerie));
comment on column public.baze_sportive.facilitati is
  'Public facilities of the base: reviewed keys only (vestiare, dusuri, toalete, parcare, nocturna, acoperit, echipament, bar, wifi, tribuna, accesibil, card), each once.';
comment on column public.baze_sportive.galerie is
  'Up to 8 public gallery photos in poze_baze_sportive: own base UUID/random UUID.raster extension, uploaded before they are assigned.';

-- Same rules as 017, with the two new presentation fields.
create or replace function spotivity_private.guard_base() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and not spotivity_private.is_super_admin() then
    if tg_op<>'UPDATE' then
      raise exception 'Only superadmins may create or delete sports bases.';
    end if;
    if not spotivity_private.manages_base(old.id)
      or (to_jsonb(new)-array['descriere','poza','poza_profil','facilitati','galerie','updated_at'])
        is distinct from (to_jsonb(old)-array['descriere','poza','poza_profil','facilitati','galerie','updated_at']) then
      raise exception 'Authorized admins may edit only a sports-base description, photos and facilities.';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  if new.poza is not null and (tg_op='INSERT' or new.poza is distinct from old.poza) then
    if spotivity_private.base_image_base(new.poza) is distinct from new.id then
      raise exception 'Sports-base photo must use its own base UUID and an allowed raster extension.';
    end if;
    if not exists(select 1 from storage.objects o where o.bucket_id='poze_baze_sportive' and o.name=new.poza) then
      raise exception 'Upload the sports-base photo before assigning it.';
    end if;
  end if;
  if new.poza_profil is not null and (tg_op='INSERT' or new.poza_profil is distinct from old.poza_profil) then
    if spotivity_private.base_image_base(new.poza_profil) is distinct from new.id then
      raise exception 'Sports-base profile photo must use its own base UUID and an allowed raster extension.';
    end if;
    if not exists(select 1 from storage.objects o where o.bucket_id='poze_baze_sportive' and o.name=new.poza_profil) then
      raise exception 'Upload the sports-base profile photo before assigning it.';
    end if;
  end if;
  -- Every newly added gallery photo must belong to this base and already be uploaded.
  if exists(select 1 from unnest(new.galerie) item where spotivity_private.base_image_base(item) is distinct from new.id) then
    raise exception 'Sports-base gallery photos must use their own base UUID and an allowed raster extension.';
  end if;
  if exists(select 1 from unnest(new.galerie) item
    where (tg_op='INSERT' or not item=any(old.galerie))
      and not exists(select 1 from storage.objects o where o.bucket_id='poze_baze_sportive' and o.name=item)) then
    raise exception 'Upload each sports-base gallery photo before adding it.';
  end if;
  new.updated_at:=statement_timestamp();
  return new;
end
$$;
revoke all on function spotivity_private.guard_base(),
  spotivity_private.base_facilities_valid(text[]),
  spotivity_private.base_gallery_valid(uuid,text[])
  from public,anon,authenticated,service_role;
grant execute on function spotivity_private.base_facilities_valid(text[]),
  spotivity_private.base_gallery_valid(uuid,text[])
  to authenticated,service_role;
comment on table public.baze_sportive_admini is
  'Explicit permission to edit one base description, cover, profile photo, gallery and facilities. Only superadmins assign it. No court, reservation, profile, chat or court-photo access is inherited.';

insert into spotivity_private.migrations(version) values(58) on conflict(version) do nothing;
notify pgrst,'reload schema';
commit;
