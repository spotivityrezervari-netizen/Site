-- 057: share links for a booking (owner's request 13.12.2026).
--
-- After booking, the person sends a link on WhatsApp or SMS. The link opens a page
-- with the court's background, location, time, price and, if they agree, their own
-- name and phone ("persoana de contact" = the person who booked).
--
-- How it stays private:
-- 1. The browser makes two random 256-bit tokens per booking: one for a link without
--    contact details and one for a link with them. Only their SHA-256 digests reach
--    the database (attach_booking_share_links, called by the booking-workflow Edge
--    function with the service role, right after the booking is created). The tokens
--    themselves exist only in the link.
-- 2. get_booking_share(token) is the only way to read a share. It returns the public
--    court details and the booking's time and price, never the booking id, email,
--    cancellation data or anything else. Name and phone only come back from the
--    "with contact" token, and only while the booking is still to come.
-- 3. After the booking ends or is cancelled, the page still opens but without contact
--    details. 30 days after the booking day the link only answers "expired".
-- 4. The page is noindex: it is not meant for Google.
--
-- Adds one table and two functions. Apply as postgres, after 056. Not re-runnable.
-- Revert: rollback/057_revert.sql.
begin;

do $guard$
begin
 if not exists(select 1 from spotivity_private.migrations where version=56) then
  raise exception 'Apply 056 before 057.';
 end if;
 if exists(select 1 from spotivity_private.migrations where version>56) then
  raise exception 'Migration 057 is already applied or superseded.';
 end if;
end
$guard$;

create table spotivity_private.booking_share_links(
 token_hash text primary key check(token_hash ~ '^[0-9a-f]{64}$'),
 booking_id uuid not null references spotivity_private.booking_groups(id) on delete cascade,
 show_contact boolean not null,
 created_at timestamptz not null default statement_timestamp()
);
create index booking_share_links_booking_idx on spotivity_private.booking_share_links(booking_id);
alter table spotivity_private.booking_share_links enable row level security;
revoke all on spotivity_private.booking_share_links from public,anon,authenticated;

-- Service role only (booking-workflow). Idempotent for a retried request with the
-- same digests. At most 10 links per booking: beyond that it returns false and the
-- browser falls back to the court page link.
create function public.attach_booking_share_links(p_booking_id uuid,p_plain_hash text,p_contact_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_booking_id is null or p_plain_hash is null or p_contact_hash is null
  or p_plain_hash !~ '^[0-9a-f]{64}$' or p_contact_hash !~ '^[0-9a-f]{64}$' or p_plain_hash=p_contact_hash then
  raise exception 'Invalid share link digest.' using errcode='22023';
 end if;
 perform 1 from spotivity_private.booking_groups where id=p_booking_id for update;
 if not found then raise exception 'Unknown booking.' using errcode='22023'; end if;
 if exists(select 1 from spotivity_private.booking_share_links
   where token_hash in (p_plain_hash,p_contact_hash) and booking_id<>p_booking_id) then
  raise exception 'Share link digest already used.' using errcode='42501';
 end if;
 if (select count(*) from spotivity_private.booking_share_links where booking_id=p_booking_id
   and token_hash not in (p_plain_hash,p_contact_hash))>=10 then
  return false;
 end if;
 insert into spotivity_private.booking_share_links(token_hash,booking_id,show_contact)
 values(p_plain_hash,p_booking_id,false),(p_contact_hash,p_booking_id,true)
 on conflict(token_hash) do nothing;
 -- A digest retried with the other meaning would silently change what the link shows.
 if exists(select 1 from spotivity_private.booking_share_links
   where (token_hash=p_plain_hash and show_contact) or (token_hash=p_contact_hash and not show_contact)) then
  raise exception 'Share link digest already used.' using errcode='42501';
 end if;
 return true;
end
$$;

-- Public (anon): what the shared page shows. Unknown or malformed tokens return
-- null, exactly like a token that never existed.
create function public.get_booking_share(p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 link spotivity_private.booking_share_links%rowtype;
 g spotivity_private.booking_groups%rowtype;
 court public.terenuri%rowtype;
 base public.baze_sportive%rowtype;
 active_hours text[]; active_total numeric; last_start timestamptz;
 state text; contact_name text; contact_phone text;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
 select * into link from spotivity_private.booking_share_links
  where token_hash=encode(pg_catalog.sha256(convert_to(p_token,'UTF8')),'hex');
 if not found then return null; end if;
 select * into g from spotivity_private.booking_groups where id=link.booking_id;
 if not found then return null; end if;
 if g.booking_day < (statement_timestamp() at time zone 'Europe/Bucharest')::date - 30 then
  return jsonb_build_object('status','expirata');
 end if;

 select array_agg(r.ora order by r.ora),
   sum(replace(coalesce(substring(r.pret_total from '^([0-9]+(?:[.,][0-9]+)?)'),'0'),',','.')::numeric),
   max(r.starts_at)
  into active_hours,active_total,last_start
  from public.rezervari r where r.booking_group_id=g.id and r.stare='activa';

 if g.status='anulata' or active_hours is null then state:='anulata';
 elsif last_start is not null and last_start+interval '1 hour' <= statement_timestamp() then state:='incheiata';
 else state:='activa';
 end if;

 -- court_id is text (the court's id) or 'legacy-removed:...' for a deleted court.
 select * into court from public.terenuri where id::text=g.court_id;
 if court.baza_sportiva_id is not null then
  select * into base from public.baze_sportive where id=court.baza_sportiva_id and este_activa;
 end if;

 if link.show_contact and state='activa' then
  select coalesce(nullif(btrim(c.nume),''),g.contact_name),coalesce(nullif(btrim(g.contact_phone),''),nullif(btrim(c.telefon),''))
   into contact_name,contact_phone
   from (select 1) one left join public.clienti c on c.user_id=coalesce(g.identity_user_id,g.owner_auth_id);
 end if;

 return jsonb_strip_nulls(jsonb_build_object(
  'status',state,
  'court_id',case when court.id is not null and court.este_activ then court.id::text end,
  'court_name',coalesce(court.nume,g.court_name),
  'sport',coalesce(court.sport,g.sport),
  'city',coalesce(nullif(btrim(court.oras),''),nullif(btrim(base.oras),'')),
  'base_id',base.id::text,
  'base_name',base.nume,
  'location',case when court.locatie ~ '^https://[^[:space:]]+$' then court.locatie end,
  'photo',coalesce(case when court.poza ~ '^https://[^[:space:]]+$' then court.poza end,
    case when base.poza ~ '^https://[^[:space:]]+$' then base.poza end),
  'day',g.booking_day::text,
  'hours',to_jsonb(coalesce(active_hours,g.hours)),
  'total',case when state='anulata' then null when g.status='partial' then active_total else g.total end,
  'with_ball',g.with_ball,
  'contact_name',contact_name,
  'contact_phone',contact_phone));
end
$$;

revoke all on function public.attach_booking_share_links(uuid,text,text) from public,anon,authenticated;
grant execute on function public.attach_booking_share_links(uuid,text,text) to service_role;
revoke all on function public.get_booking_share(text) from public;
grant execute on function public.get_booking_share(text) to anon,authenticated,service_role;

insert into spotivity_private.migrations(version) values(57) on conflict(version) do nothing;
notify pgrst,'reload schema';
commit;
