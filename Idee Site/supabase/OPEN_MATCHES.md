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

## Activare, în această ordine
1. **Make**, scenariul 7938404, modulul 11, filtrul „Notificare Spotivity normalizată”: se adaugă un grup SAU identic cu celelalte, cu `{{1.kind}}` egal cu `open_match`. Fără el, Make primește emailul, dar nu îl trimite.
2. **Supabase:** se aplică `054_open_matches.sql`, întâi ca probă cu `rollback`, apoi de-adevăratelea, din `Desktop\Spotivity\supabase`, cu `supabase db query --remote --yes -f "<cale>"`.
3. **Funcția `booking-notifications`:** se publică **după** 054. Ordinea inversă ar opri toate emailurile, pentru că funcția veche din baza de date refuză tipul nou.
4. **Site-ul:** se publică pe Netlify doar când decide proprietarul. Până la 054, secțiunea de pe pagina principală afișează „nu au putut fi încărcate”.

## Revenire
`rollback/054_revert.sql`: șterge doar obiectele 054 și readuce cele două funcții extinse la versiunea de dinainte. Datele din meciuri se pierd. Funcția `booking-notifications` trebuie readusă la versiunea anterioară **înainte** de revenire.
