-- Revert of 060 (foreign key indexes and court photo Storage rules). Only for the owner's
-- decision to undo 060; it is NOT a migration and must not be numbered.
-- Drops the 16 indexes and puts back the eleven old poze_terenuri policies with their
-- exact earlier text (the spotivity_images_* policies were never touched by 060). Effective rights are the same either way (the guards decide).
-- Apply as postgres: supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/rollback/060_revert.sql"
begin;
do $guard$ begin
 if not exists(select 1 from spotivity_private.migrations where version=60) then raise exception '060 is not applied.'; end if;
 if exists(select 1 from spotivity_private.migrations where version>60) then raise exception 'A later migration depends on 060; review before reverting.'; end if;
end $guard$;

drop index public.cereri_teren_sport_nou_decis_de_idx, public.cereri_teren_sport_nou_teren_creat_id_idx,
  public.cereri_baze_sportive_approved_base_id_idx, public.cereri_baze_sportive_reviewer_user_id_idx,
  spotivity_private.open_match_organizer_reports_reporter_id_idx, spotivity_private.booking_groups_owner_auth_id_idx,
  spotivity_private.open_match_events_recipient_id_idx, spotivity_private.open_match_events_no_show_id_idx,
  spotivity_private.open_match_events_message_id_idx, spotivity_private.admin_invitations_accepted_by_idx,
  spotivity_private.admin_invitations_revoked_by_idx, spotivity_private.open_match_messages_deleted_by_idx,
  spotivity_private.open_match_chat_reads_user_id_idx, spotivity_private.open_match_message_reports_reporter_id_idx,
  spotivity_private.open_match_message_reports_resolved_by_idx, spotivity_private.booking_restriction_events_restriction_id_idx;

create policy "Doar adminii modifica poze" on storage.objects for update to public using ((bucket_id='poze_terenuri') and public.is_admin());
create policy "Doar adminii pot incarca poze" on storage.objects for insert to public with check ((bucket_id='poze_terenuri') and exists(select 1 from public.users_admin where users_admin.email=(auth.jwt()->>'email')));
create policy "Doar adminii pot sterge poze" on storage.objects for delete to public using ((bucket_id='poze_terenuri') and exists(select 1 from public.users_admin where users_admin.email=(auth.jwt()->>'email')));
create policy "Doar adminii sterg poze" on storage.objects for delete to public using ((bucket_id='poze_terenuri') and public.is_admin());
create policy "Doar adminii urca poze" on storage.objects for insert to public with check ((bucket_id='poze_terenuri') and public.is_admin());
create policy "Oricine poate vedea pozele" on storage.objects for select to public using (bucket_id='poze_terenuri');
create policy "Permite_Orice 1ichr6f_0" on storage.objects for insert to public with check (bucket_id='poze_terenuri');
create policy "Permite_Orice 1ichr6f_1" on storage.objects for select to public using (bucket_id='poze_terenuri');
create policy "Permite_Orice 1ichr6f_2" on storage.objects for update to public using (bucket_id='poze_terenuri');
create policy "Permite_Orice 1ichr6f_3" on storage.objects for delete to public using (bucket_id='poze_terenuri');
create policy "Public pot vedea pozele" on storage.objects for select to public using (bucket_id='poze_terenuri');

delete from spotivity_private.migrations where version=60;
notify pgrst,'reload schema';
commit;
