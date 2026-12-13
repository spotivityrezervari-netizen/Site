-- Revert of 057 (booking share links). Only for the owner's decision to undo 057;
-- it is NOT a migration and must not be numbered.
-- Every link already sent stops working (the page then says the link is not valid).
-- Bookings are not touched. The booking-workflow function keeps working: it treats a
-- missing attach_booking_share_links as "no share link" and the site falls back to
-- the court page link.
-- Apply as postgres: supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/rollback/057_revert.sql"
begin;
do $guard$ begin
 if not exists(select 1 from spotivity_private.migrations where version=57) then raise exception '057 is not applied.'; end if;
 if exists(select 1 from spotivity_private.migrations where version>57) then raise exception 'A later migration depends on 057; review before reverting.'; end if;
end $guard$;

drop function public.get_booking_share(text);
drop function public.attach_booking_share_links(uuid,text,text);
drop table spotivity_private.booking_share_links;
delete from spotivity_private.migrations where version=57;
notify pgrst,'reload schema';
commit;
