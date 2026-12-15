-- 060: indexes for foreign keys and a clean set of Storage rules for court photos.
-- Owner's request 15.12.2026 („verifică absolut tot … industry standard”; approved: „fă și ce ai
-- zis cu migrarea și supabase”). Found by the read-only audit of 15.12.2026 (Modificari/Supabase).
--
--  1. Sixteen foreign keys had no index on the referencing column. Deletes or updates on the
--     referenced row then scan the whole child table, and joins on them are slower. One btree
--     index each. No data, rule or right changes.
--  2. Bucket poze_terenuri kept eleven old PERMISSIVE policies from the early prototype
--     ("Permite_Orice 1ichr6f_0..3", two "Doar adminii …" pairs, two public read policies).
--     They were never a hole: the RESTRICTIVE policies spotivity_images_*_guard (anon blocked,
--     authenticated only through spotivity_private.may_write_image / may_delete_court_image)
--     decide every write. The proper policies spotivity_images_read / _insert / _update /
--     _delete (anyone reads; authenticated writes only through may_write_image) already exist,
--     so the old ones add nothing and are dropped. Effective rights stay exactly the same.
--     The proper policies and the guards are checked first and not touched.
-- Apply as postgres, after 059. Not re-runnable (guarded). Revert: rollback/060_revert.sql.
begin;

do $guard$
declare expected text[] := array['Doar adminii modifica poze','Doar adminii pot incarca poze','Doar adminii pot sterge poze',
  'Doar adminii sterg poze','Doar adminii urca poze','Oricine poate vedea pozele','Permite_Orice 1ichr6f_0',
  'Permite_Orice 1ichr6f_1','Permite_Orice 1ichr6f_2','Permite_Orice 1ichr6f_3','Public pot vedea pozele'];
 guards text[] := array['spotivity_images_anon_delete_guard','spotivity_images_anon_insert_guard','spotivity_images_anon_update_guard',
  'spotivity_images_delete_guard','spotivity_images_insert_guard','spotivity_images_unreferenced_delete_guard','spotivity_images_update_guard'];
 n int;
begin
 if not exists(select 1 from spotivity_private.migrations where version=59) then
  raise exception 'Apply 059 before 060.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>=60) then
  raise exception 'Migration 060 is already applied or superseded.';
 end if;
 select count(*) into n from pg_policies where schemaname='storage' and tablename='objects' and policyname=any(expected) and permissive='PERMISSIVE';
 if n<>11 then raise exception 'Review the old poze_terenuri policies before 060 (found % of 11).',n; end if;
 select count(*) into n from pg_policies where schemaname='storage' and tablename='objects' and policyname=any(guards) and permissive='RESTRICTIVE';
 if n<>7 then raise exception 'The poze_terenuri guards are not all in place (found % of 7); 060 relies on them.',n; end if;
 if (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and permissive='PERMISSIVE' and (
     (policyname='spotivity_images_read' and cmd='SELECT' and roles='{anon,authenticated}' and qual='(bucket_id = ''poze_terenuri''::text)')
  or (policyname='spotivity_images_insert' and cmd='INSERT' and roles='{authenticated}' and with_check='((bucket_id = ''poze_terenuri''::text) AND spotivity_private.may_write_image(name))')
  or (policyname='spotivity_images_update' and cmd='UPDATE' and roles='{authenticated}' and qual='((bucket_id = ''poze_terenuri''::text) AND spotivity_private.may_write_image(name))'
      and with_check='((bucket_id = ''poze_terenuri''::text) AND spotivity_private.may_write_image(name))')
  or (policyname='spotivity_images_delete' and cmd='DELETE' and roles='{authenticated}' and qual='((bucket_id = ''poze_terenuri''::text) AND spotivity_private.may_write_image(name))')))<>4 then
  raise exception 'The proper spotivity_images_* policies are not as expected; 060 relies on them.';
 end if;
end
$guard$;

-- 1. Foreign key indexes
create index if not exists cereri_teren_sport_nou_decis_de_idx on public.cereri_teren_sport_nou(decis_de);
create index if not exists cereri_teren_sport_nou_teren_creat_id_idx on public.cereri_teren_sport_nou(teren_creat_id);
create index if not exists cereri_baze_sportive_approved_base_id_idx on public.cereri_baze_sportive(approved_base_id);
create index if not exists cereri_baze_sportive_reviewer_user_id_idx on public.cereri_baze_sportive(reviewer_user_id);
create index if not exists open_match_organizer_reports_reporter_id_idx on spotivity_private.open_match_organizer_reports(reporter_id);
create index if not exists booking_groups_owner_auth_id_idx on spotivity_private.booking_groups(owner_auth_id);
create index if not exists open_match_events_recipient_id_idx on spotivity_private.open_match_events(recipient_id);
create index if not exists open_match_events_no_show_id_idx on spotivity_private.open_match_events(no_show_id);
create index if not exists open_match_events_message_id_idx on spotivity_private.open_match_events(message_id);
create index if not exists admin_invitations_accepted_by_idx on spotivity_private.admin_invitations(accepted_by);
create index if not exists admin_invitations_revoked_by_idx on spotivity_private.admin_invitations(revoked_by);
create index if not exists open_match_messages_deleted_by_idx on spotivity_private.open_match_messages(deleted_by);
create index if not exists open_match_chat_reads_user_id_idx on spotivity_private.open_match_chat_reads(user_id);
create index if not exists open_match_message_reports_reporter_id_idx on spotivity_private.open_match_message_reports(reporter_id);
create index if not exists open_match_message_reports_resolved_by_idx on spotivity_private.open_match_message_reports(resolved_by);
create index if not exists booking_restriction_events_restriction_id_idx on spotivity_private.booking_restriction_events(restriction_id);

-- 2. Court photo Storage rules: drop the old redundant ones
drop policy "Doar adminii modifica poze" on storage.objects;
drop policy "Doar adminii pot incarca poze" on storage.objects;
drop policy "Doar adminii pot sterge poze" on storage.objects;
drop policy "Doar adminii sterg poze" on storage.objects;
drop policy "Doar adminii urca poze" on storage.objects;
drop policy "Oricine poate vedea pozele" on storage.objects;
drop policy "Permite_Orice 1ichr6f_0" on storage.objects;
drop policy "Permite_Orice 1ichr6f_1" on storage.objects;
drop policy "Permite_Orice 1ichr6f_2" on storage.objects;
drop policy "Permite_Orice 1ichr6f_3" on storage.objects;
drop policy "Public pot vedea pozele" on storage.objects;


do $check$
declare n int;
begin
 select count(*) into n from pg_policies where schemaname='storage' and tablename='objects' and permissive='PERMISSIVE'
   and (coalesce(qual,'')||coalesce(with_check,'')) like '%poze_terenuri%';
 if n<>4 then raise exception '060 check: expected 4 permissive poze_terenuri policies, found %.',n; end if;
 select count(*) into n from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
   join pg_class r on r.oid=c.conrelid join pg_namespace s on s.oid=r.relnamespace
   where c.contype='f' and s.nspname in ('public','spotivity_private') and array_length(c.conkey,1)=1
   and not exists(select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1]);
 if n<>0 then raise exception '060 check: % foreign keys still without an index.',n; end if;
end
$check$;

insert into spotivity_private.migrations(version) values(60) on conflict(version) do nothing;
notify pgrst,'reload schema';
commit;
