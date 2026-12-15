-- Test fixture only, never applied anywhere: the eleven permissive poze_terenuri policies that
-- were created by hand in production (early prototype) and that migration 060 drops.
-- The fixtures run this right before 060, so 060 is tested against the production state.
-- Only the names and the permissive kind matter to 060; the admin conditions are left out
-- because the fixture has no public.is_admin().
create policy "Doar adminii modifica poze" on storage.objects for update to public using ((bucket_id='poze_terenuri'));
create policy "Doar adminii pot incarca poze" on storage.objects for insert to public with check ((bucket_id='poze_terenuri'));
create policy "Doar adminii pot sterge poze" on storage.objects for delete to public using ((bucket_id='poze_terenuri'));
create policy "Doar adminii sterg poze" on storage.objects for delete to public using ((bucket_id='poze_terenuri'));
create policy "Doar adminii urca poze" on storage.objects for insert to public with check ((bucket_id='poze_terenuri'));
create policy "Oricine poate vedea pozele" on storage.objects for select to public using (bucket_id='poze_terenuri');
create policy "Permite_Orice 1ichr6f_0" on storage.objects for insert to public with check (bucket_id='poze_terenuri');
create policy "Permite_Orice 1ichr6f_1" on storage.objects for select to public using (bucket_id='poze_terenuri');
create policy "Permite_Orice 1ichr6f_2" on storage.objects for update to public using (bucket_id='poze_terenuri');
create policy "Permite_Orice 1ichr6f_3" on storage.objects for delete to public using (bucket_id='poze_terenuri');
create policy "Public pot vedea pozele" on storage.objects for select to public using (bucket_id='poze_terenuri');
