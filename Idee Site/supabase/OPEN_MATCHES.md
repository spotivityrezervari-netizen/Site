# Meciuri deschise („Caută jucători”), migrarea 054

Specificația pentru proprietar: `Desktop\Spotivity\Modificari\Idei\meciuri-deschise.md`.

## Ce conține
| Parte | Fișier |
|---|---|
| Baza de date: tabele, reguli, funcții RPC, cascadă la anularea rezervării, emailuri în coadă | `054_open_matches.sql` |
| Emailuri (șabloane) | `functions/_shared/transactional-mail.ts` (tipul `open_match`) |
| Trimiterea emailurilor | `functions/booking-notifications/handler.ts` (acceptă `open_match`) |
| Pagina principală, „Caută jucători”, „Meciurile mele” | `js/open-matches.js`, butonul din `js/modules/public-history.js`, `index.html` |
| Panoul superadminului (contestații, interdicții) | `js/admin-open-matches.js` |
| Link din email `#spotivity-action=open-matches` | `js/email-links.js` |
| Teste | `tests/open-matches.test.cjs` (SQL), `tests/open-matches-browser.test.cjs` (browser), plus `transactional-mail` și `booking-notifications-edge` |

## Pe site (actualizat 01.12.2026)
- Lista se citește cu `list_open_matches(p_limit=100)`. Orașul și sportul se filtrează în browser. **Nu trimite `null` într-un RPC GET:** supabase-js îl trimite ca textul „null”.
- Meciul organizatorului apare și el în listă („Meciul tău”).
- Pozele, descrierea, tariful și harta vin din tabelele publice `terenuri` și `baze_sportive`.
- „Găsește meci” se deschide din meniul cu trei linii (`data-open-matches-target`, `SpotivityOpenMatches.openFind()`).
- Chatul cu administratorul rămâne doar pentru cine are rezervarea (`guard_chat`, migrarea 032). Jucătorii din meci nu pot scrie.

## Reguli (impuse în SQL, nu în browser)
- Doar conturi cu emailul confirmat. Lista se poate vedea și fără cont (fără email sau telefon, doar „Prenume I.”).
- Meciul pornește dintr-o rezervare proprie, întreagă, activă și cu ore consecutive, cu cel puțin 30 de minute înainte de start. Un singur meci deschis pe rezervare și cel mult 3 meciuri active pe organizator.
- `players_present` include organizatorul (1–29), iar `players_total` e între 2 și 30. Prețul pe jucător = `total rezervare / players_total`.
- Intrarea blochează rândul meciului (`for update`), deci ultimul loc nu poate fi ocupat de două ori. Limite: 10 intrări în 24 de ore; nu poți intra în două meciuri care se suprapun.
- Ieșirea cu mai puțin de 2 ore înainte de start înseamnă neprezentare (`late_leave`) și nu se mai poate reintra. După start nu se mai poate ieși.
- Organizatorul poate scoate jucători fără penalizare (cei scoși nu mai pot reintra) și poate închide meciul.
- Orice oră anulată din rezervare anulează meciul (trigger `zz_spotivity_open_match_booking`) și îi anunță pe jucători.
- Neprezentări: organizatorul le marchează (sau le retrage) între sfârșitul meciului și 48 de ore după. Organizatorul absent e înregistrat când îl raportează 2 jucători (sau 1, dacă a fost unul singur).
- Banul se calculează la cerere (`open_match_standing`), nu se stochează:
  - 3 neprezentări în 180 de zile → 14 zile fără meciuri deschise (nici intrare, nici organizare);
  - după primul ban, încă 3 neprezentări (care nu expiră) → interdicție permanentă;
  - rezervările nu sunt afectate niciodată.
- Contestație: în 14 zile, 10–500 de caractere. Cât e deschisă, neprezentarea contează. Superadminul acceptă (neprezentarea se anulează) sau respinge (rămâne și nu se mai poate contesta).
- Superadminul ridică banul (`admin_pardon_open_match_ban`), iar contorul pornește de la 0. Toate deciziile rămân în istoric (`resolved_by`, `open_match_pardons`).

## Emailuri
Un singur tip nou în coadă, `open_match`, cu evenimentul în payload:

| Eveniment | Primește | Când |
|---|---|---|
| `match_full` | organizatorul | s-a ocupat ultimul loc |
| `player_left` | organizatorul | un jucător a ieșit |
| `match_cancelled` | jucătorii înscriși | organizatorul a închis meciul sau rezervarea s-a anulat |
| `player_removed` | jucătorul scos | organizatorul l-a scos |
| `no_show` | cel marcat | neprezentare, ieșire târzie sau organizator absent (cu situația banului) |

- Evenimentele învechite se marchează `skipped` și nu pleacă târziu. Exemple: un marcaj retras înainte de trimitere sau un meci deja încheiat.
- Intrarea unui jucător nu trimite email: apare în „Meciurile mele”. Așa economisim cele 100 de emailuri pe zi din Resend Free.

## Locuri disponibile, live (01.12.2026, doar site)
- Cardul arată mare „2 locuri disponibile” / „1 loc disponibil” / „20 de locuri disponibile”, iar dedesubt „8 din 10 jucători”.
- Lista de pe pagina principală și fereastra „Găsește meci” se recitesc la **10 secunde** cât timp fila e vizibilă. Dacă sunt aceleași meciuri, se schimbă doar numerele: cardul nu se redesenează, iar numărul pulsează scurt când se schimbă. Un meci complet dispare din listă (regula SQL din 054).
- Dacă o reîmprospătare eșuează, cardurile deja afișate rămân.
- Fără Realtime: tabelele sunt private (`spotivity_private`), deci nu se expun pe canalul Realtime.

## Chat meci (migrarea 055)
| Parte | Fișier |
|---|---|
| Baza de date: mesaje, citiri, raportări, reguli, email, curățenie | `055_open_match_chat.sql` |
| Revenire | `rollback/055_revert.sql` |
| Email „Mesaje noi în chatul meciului” | `functions/_shared/transactional-mail.ts` (evenimentul `chat_message`) |
| Fereastra de chat, butoanele „💬 Chat meci” | `js/open-matches.js?v=4` |
| Mesaje raportate în panoul superadminului | `js/admin-open-matches.js?v=2` |
| Teste | `tests/open-match-chat.test.cjs` (SQL), `tests/open-matches-browser.test.cjs`, `tests/transactional-mail.test.cjs` |

**Cine are acces (impus în SQL):**
- Doar organizatorul și jucătorii înscriși (`status='joined'`). Cine iese sau e scos pierde accesul imediat. Dacă reintră, revede discuția.
- Vizitatorii, conturile neconfirmate și ceilalți utilizatori primesc `open_match_chat_forbidden` sau `open_match_sign_in`.
- Se poate **scrie** doar cât meciul există: deschis, complet sau în desfășurare. După ce se termină sau se anulează (de organizator sau prin anularea rezervării), membrii mai pot **citi** 48 de ore, apoi chatul se închide.
- Mesajele se șterg definitiv la 30 de zile după meci (`open_match_chat_maintenance`, la 2 minute prin `pg_cron`, dacă extensia e activă).

**Reguli:**
- Textul se curăță (caractere de control, spații repetate) și are 1–500 de caractere. Se afișează doar cu `textContent`, niciodată ca HTML.
- Limită: 6 mesaje în 30 de secunde și 300 pe zi pentru fiecare meci și persoană (`open_match_chat_rate_limited`).
- **Doar autorul își poate șterge mesajele** (056). Organizatorul NU poate șterge mesajele altora: dacă un mesaj e nepotrivit, îl raportează ca orice membru, iar superadminul decide. Textul șters dispare din baza de date, nu doar se ascunde.
- Orice membru poate raporta mesajul altcuiva (motiv opțional, cel mult 20 de raportări pe zi). Superadminul vede raportările în cardul „Meciuri deschise” și alege „Șterge mesajul” sau „Păstrează”.
- În chat se afișează doar „Prenume I.”. Fără email sau telefon.

**RPC-uri:**
| Funcție | Tip | Ce face |
|---|---|---|
| `open_match_chat(p_match_id)` | GET | ultimele 100 de mesaje, membrii, `can_write` |
| `my_open_match_chats()` | GET | chaturile mele și câte mesaje necitite am |
| `send_open_match_message(p_match_id, p_body)` | POST | trimite mesajul |
| `mark_open_match_chat_read(p_match_id)` | POST | marchează chatul ca citit |
| `delete_open_match_message(p_message_id)` | POST | șterge mesajul (doar autorul lui) |
| `report_open_match_message(p_message_id, p_reason)` | POST | raportează mesajul |
| `admin_list_open_match_message_reports()` | superadmin | raportările deschise |
| `admin_resolve_open_match_message_report(p_message_id, p_remove)` | superadmin | decizia |

**Pe site:**
- „💬 Chat meci (2 noi)” apare pe cardul meciului (doar pentru membri) și în „Meciurile mele”.
- Fereastra se recitește la 5 secunde cât e deschisă. „Enter” trimite, „Shift+Enter” face rând nou.
- Chatul se marchează citit doar când a scris altcineva: un singur POST, nu câte unul la fiecare recitire.

**Email (`open_match` → evenimentul `chat_message`):**
- Pentru fiecare destinatar și meci se trimite cel mult **un email la 30 de minute**, cu **3 minute** întârziere. Emailul arată numele celui care a scris și primele 200 de caractere din mesaj.
- Nu se trimite dacă între timp destinatarul a citit chatul, a ieșit din meci, meciul s-a terminat sau s-a anulat, ori mesajul a fost șters.
- Tipul din coadă rămâne `open_match`, deci filtrul din Make nu se schimbă.
- Funcția `booking-notifications` **v15** trebuie publicată **înainte** de 055. v14 ar refuza evenimentul nou și l-ar reîncerca până se blochează.
- Emailurile întârziate pleacă atunci când pornește funcția de trimitere. `pg_cron` o pornește la 2 minute. Fără `pg_cron`, pleacă la următorul email obișnuit. În producție, `pg_cron` e activ, iar jobul `spotivity-open-match-chat` rulează fără erori (verificat pe 02.12.2026).
- **056 (aplicată pe 02.12.2026):** limita de 30 de minute numără doar emailurile care așteaptă sau au fost trimise. Un email sărit pentru că destinatarul citise deja chatul nu mai ascunde mesajele scrise după el.

**Aplicare 055, în această ordine:**
1. Se publică `booking-notifications` v15 (`supabase functions deploy booking-notifications --no-verify-jwt`).
2. Proba, cu revenire automată la final: se aplică fișierul cu `commit;` înlocuit de `rollback;`.
3. Aplicarea, din `Desktop\Spotivity\supabase`: `supabase db query --remote --yes -f "../Git/Site/Idee Site/supabase/055_open_match_chat.sql"`.
4. Se verifică dacă `pg_cron` e activ: `select jobname from cron.job where jobname='spotivity-open-match-chat'`.
5. Site-ul (`open-matches.js?v=4`, `admin-open-matches.js?v=2`). Până la 055, butonul de chat nu apare: `my_open_match_chats` lipsește, iar lista merge normal.

## Activare 054, în această ordine
1. **Make**, scenariul 7938404, modulul 11, filtrul „Notificare Spotivity normalizată”: se adaugă un grup SAU identic cu celelalte, cu `{{1.kind}}` egal cu `open_match`. Fără el, Make primește emailul, dar nu îl trimite.
2. **Supabase:** se aplică `054_open_matches.sql`, întâi ca probă cu `rollback`, apoi de-adevăratelea, din `Desktop\Spotivity\supabase`, cu `supabase db query --remote --yes -f "<cale>"`.
3. **Funcția `booking-notifications`:** se publică **după** 054. Ordinea inversă ar opri toate emailurile, pentru că funcția veche din baza de date refuză tipul nou.
4. **Site-ul:** se publică pe Netlify doar când decide proprietarul. Până la 054, secțiunea de pe pagina principală afișează „nu au putut fi încărcate”.

## Revenire
`rollback/054_revert.sql`: șterge doar obiectele 054 și readuce cele două funcții extinse la versiunea de dinainte. Datele din meciuri se pierd. Funcția `booking-notifications` trebuie readusă la versiunea anterioară **înainte** de revenire.
