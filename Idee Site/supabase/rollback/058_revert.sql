-- Revert of 058 (base facilities and gallery). Only for the owner's decision to undo 058;
-- it is NOT a migration and must not be numbered.
-- The facilities and gallery lists are deleted; the gallery photo files stay in the
-- poze_baze_sportive bucket (remove them from Storage if they are no longer wanted).
-- The base guard returns to its 017 text exactly. Covers, profile photos, bases and
-- bookings are not touched. The site keeps working: it shows no facilities or gallery.
-- Apply as postgres: supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/rollback/058_revert.sql"
begin;
do $guard$ begin
 if not exists(select 1 from spotivity_private.migrations where version=58) then raise exception '058 is not applied.'; end if;
 if exists(select 1 from spotivity_private.migrations where version>58) then raise exception 'A later migration depends on 058; review before reverting.'; end if;
end $guard$;

alter table public.baze_sportive
  drop constraint spotivity_base_facilities_valid,
  drop constraint spotivity_base_gallery_valid,
  drop column facilitati,
  drop column galerie;
drop function spotivity_private.base_facilities_valid(text[]);
drop function spotivity_private.base_gallery_valid(uuid,text[]);

create or replace function spotivity_private.guard_base() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and not spotivity_private.is_super_admin() then
    if tg_op<>'UPDATE' then
      raise exception 'Only superadmins may create or delete sports bases.';
    end if;
    if not spotivity_private.manages_base(old.id)
      or (to_jsonb(new)-array['descriere','poza','poza_profil','updated_at'])
        is distinct from (to_jsonb(old)-array['descriere','poza','poza_profil','updated_at']) then
      raise exception 'Authorized admins may edit only a sports-base description, cover and profile photo.';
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
  new.updated_at:=statement_timestamp();
  return new;
end
$$;
revoke all on function spotivity_private.guard_base() from public,anon,authenticated,service_role;
comment on table public.baze_sportive_admini is
  'Explicit permission to edit one base description, cover and profile photo. Only superadmins assign it. No court, reservation, profile, chat or court-photo access is inherited.';

delete from spotivity_private.migrations where version=58;
notify pgrst,'reload schema';
commit;
