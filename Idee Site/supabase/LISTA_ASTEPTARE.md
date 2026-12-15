# Lista de așteptare pentru orele rezervate (migrarea 059)

Scrisă și **aplicată pe 15.12.2026**: filtrul Make, migrarea 059 și workerul `booking-notifications` v16 sunt active. Pe spotivity.ro butoanele apar după următoarea publicare a site-ului.

## Ce vede clientul
- În formularul de rezervare, o oră ocupată de altcineva are butonul **„🔔 Anunță-mă”**. Apăsat, te pune pe lista de așteptare a acelei ore. Apăsat încă o dată („✓ Ești pe listă”), te scoate de pe ea.
- Vizitatorul fără cont e trimis să intre în cont.
- Dacă rezervarea se anulează, se șterge sau se mută, toți cei de pe listă primesc un email: „S-a eliberat ora 18:00–19:00 la …”, cu butonul **„Rezervă acum”**.
- Ora **nu se ține** pentru nimeni: primul care rezervă o ia. Așa lucrează și Playtomic sau Resy. Emailul spune clar asta.
- Butonul din email deschide formularul de rezervare cu ziua și ora deja alese. Dacă ora a fost luată între timp, site-ul spune asta.
- În cont, **„🔔 Lista de așteptare”** arată orele pe care le aștepți, câte persoane mai așteaptă, „Rezervă acum” când ora e liberă și „Ieși de pe listă”.

## Reguli (verificate pe server, nu în browser)
| Regula | Cod de eroare |
| --- | --- |
| Doar cu cont confirmat | `waitlist_sign_in` |
| Ora trebuie să existe, să fie în următoarele 7 zile și peste cel puțin o oră | `waitlist_invalid`, `waitlist_slot_unavailable` |
| Ora trebuie să fie ocupată (cea liberă se rezervă direct) | `waitlist_slot_free` |
| Nu pe propria rezervare | `waitlist_own_booking` |
| Nu dacă ai deja o rezervare la acel sport în acea zi (aceeași regulă ca la rezervare) | `waitlist_has_booking` |
| Nu dacă ai restricție de rezervare | `waitlist_restricted` |
| Cel mult 10 ore așteptate odată, 30 de înscrieri pe zi | `waitlist_limit`, `waitlist_rate_limited` |
| Cel mult 15 persoane pe aceeași oră | `waitlist_full` |

- O persoană se poate înscrie o singură dată pe aceeași oră: a doua apăsare întoarce aceeași înscriere.
- Cine anulează nu primește emailul pentru ora proprie.
- Două ore eliberate în aceeași zi, la același teren, cât emailul încă nu a plecat, ajung într-un singur email. Cel mult 10 emailuri de acest fel pe persoană în 24 de ore.
- Emailul se scrie în momentul trimiterii: conține doar orele încă libere. Dacă toate au fost luate, emailul nu mai pleacă deloc.
- Când îți faci o rezervare la acel sport în acea zi, intrările tale de pe listă se închid singure: „booked” pentru ora rezervată, „closed” pentru celelalte.
- O eroare în lista de așteptare nu poate bloca o anulare: totul e prins și doar raportat ca avertisment.
- Datele mai vechi de 30 de zile se șterg zilnic la 03:17 (job `spotivity-booking-waitlist`).

## Tehnic
| Parte | Fișier |
| --- | --- |
| Tabele, reguli, RPC, triggere, email în coadă | `059_booking_waitlist.sql` |
| Anulare (doar la decizia proprietarului) | `rollback/059_revert.sql` |
| Email | `functions/_shared/transactional-mail.ts` (tipul `booking_waitlist`) |
| Trimitere | `functions/booking-notifications/handler.ts` (versiunea 16 acceptă `booking_waitlist`) |
| Site | `js/booking-waitlist.js`, plus `public-bookings.js`, `public-courts.js`, `email-links.js`, `app.js`, `index.html` |
| Teste | `tests/booking-waitlist.test.cjs` (SQL, 16), `tests/booking-waitlist-browser.test.cjs` (UI), testele de email și worker |

- Tabelele `spotivity_private.booking_waitlist` și `booking_waitlist_alerts`: RLS activ, fără niciun drept direct. Se lucrează doar prin `join_booking_waitlist(text,date,text)`, `leave_booking_waitlist(uuid)` și `my_booking_waitlist()`, numai pentru `authenticated`.
- Triggerele pe `rezervari`: `zz_spotivity_waitlist_freed` (anulare sau mutare), `zz_spotivity_waitlist_deleted` (ștergere), `zz_spotivity_waitlist_booked` (rezervare nouă).
- Emailul `booking_waitlist` nu are `booking_id`. `event_key` = id-ul alertei, destinatarul = `user:<uuid>`.
- Linkul din email: `#spotivity-action=waitlist&entry=<uuid>`.
- Site-ul verifică singur dacă 059 există (`my_booking_waitlist`). Doar un răspuns bun sau „permission denied” îl activează. Altfel nu se schimbă nimic.

## Ordinea de pornire (obligatorie)
1. **Make**, scenariul 7938404, modulul 11 (filtrul „Notificare Spotivity normalizată”): un grup SAU nou cu `kind = booking_waitlist`. Fără el, emailul ajunge în Make și se oprește la filtru.
2. **Migrarea 059**, din `Desktop\Spotivity\supabase`: `supabase db query --remote --yes -f "../Git/Site/Idee Site/supabase/059_booking_waitlist.sql"`. Migrarea refuză să ruleze dacă producția nu e exact la 058.
3. **Workerul** `booking-notifications` v16: `supabase functions deploy booking-notifications --no-verify-jwt`. Nu înainte de 059: workerul nou cere tipul `booking_waitlist`, iar funcția veche îl refuză, deci s-ar opri toate emailurile.
4. **Site-ul**, pe Netlify, când decide proprietarul.

La anulare se merge invers: întâi workerul v15, apoi `rollback/059_revert.sql`.
