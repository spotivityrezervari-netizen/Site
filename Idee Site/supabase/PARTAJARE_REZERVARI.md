# Linkul de rezervare trimis prietenilor (migrarea 057)

Scris de Claude pe 13.12.2026.

## Ce vede omul
1. După rezervare apare fereastra „Rezervare confirmată”, cu butoanele „Trimite pe WhatsApp”, „Trimite prin mesaj (SMS)” și „Copiază mesajul”.
2. Căsuța „Arată în link numele și telefonul meu” e **nebifată** de fiecare dată. Fără bifă, linkul arată doar terenul, locația, data, ora și prețul.
3. Linkul arată așa: `https://spotivity.ro/rezervare/?cod=<64 de caractere>`. Pagina are:
   - fundalul sportului și poza terenului;
   - locația pe hartă, data, ora și prețul;
   - persoana de contact (cu butoanele „Sună” și „Scrie pe WhatsApp”), doar dacă s-a bifat;
   - butoanele „Vezi terenul pe Spotivity” și „Mergi pe Spotivity”.
4. Butonul „Înapoi” al telefonului duce pe pagina principală Spotivity, nu înapoi în WhatsApp.
5. Pe WhatsApp, previzualizarea arată poza terenului, numele terenului, ziua și ora. Previzualizarea **nu** conține niciodată numele sau telefonul.

## Cum e protejat
- **Codul din link** e un număr aleator de 256 de biți, făcut în browser. Serverul primește doar amprenta lui SHA-256 (`share_hashes`), deci nici baza de date, nici funcția de pe server nu cunosc codul.
- Pentru fiecare rezervare se fac **două coduri**: unul fără contact și unul cu contact. Bifa alege doar care dintre ele intră în link.
- `public.get_booking_share(cod)` e singura cale de citire. Întoarce numai: starea, terenul, sportul, orașul, baza, locația (doar `https://`), poza (doar `https://`), ziua, orele active, totalul, mingea și, dacă e cazul, numele și telefonul. Nu întoarce niciodată id-ul rezervării, emailul sau date de anulare.
- **Numele și telefonul** apar doar din codul „cu contact” și doar cât timp rezervarea urmează. După final sau la anulare ele dispar. La 30 de zile după ziua rezervării, linkul răspunde doar „expirat”.
- Un cod greșit, inventat sau stricat primește același răspuns (`null`), deci nu se poate ghici dacă există.
- **Fără Google:** pagina are `noindex,nofollow,noarchive`, iar Netlify trimite și `X-Robots-Tag` și `Cache-Control: private, no-store`.
- Maximum 10 linkuri pe rezervare.
- **Un link anume se dezactivează** de către administrator, ștergând rândul lui din `spotivity_private.booking_share_links`:
  - `delete from spotivity_private.booking_share_links where booking_id='<id rezervare>';` le șterge pe toate ale rezervării.

## Piesele
| Unde | Ce face |
|---|---|
| `057_booking_share_links.sql` | Tabelul `spotivity_private.booking_share_links` (amprentă, rezervare, cu/fără contact), `attach_booking_share_links` (doar `service_role`) și `get_booking_share` (public). Revenire: `rollback/057_revert.sql`. |
| `functions/booking-workflow/handler.ts` | Primește `share_hashes` la `create` / `create_guest`. Le verifică (2 × 64 de caractere hex, diferite) **înainte** de rezervare. Le salvează **după** rezervare. Răspunde cu `share_ready: true/false`. Dacă salvarea nu reușește, rezervarea rămâne valabilă. |
| `js/guest-booking.js` | Face codurile pentru fiecare încercare de rezervare și le păstrează doar în memorie, inclusiv la reîncercare. Fereastra de confirmare construiește linkul. |
| `rezervare/index.html`, `js/booking-share.js`, `css/booking-share.css` | Pagina deschisă din link. |
| `netlify/edge-functions/booking-share-preview.js` | Doar pe Netlify: scrie în pagină titlul, descrierea și poza pentru previzualizarea din WhatsApp, cu poza transformată în JPEG 1200×630 de serviciul de imagini Netlify. |

## Ordinea la publicare
1. Se aplică `057_booking_share_links.sql`.
2. Se publică funcția `booking-workflow`.
3. Se publică site-ul pe Netlify.

Până la pasul 2, site-ul merge ca înainte: serverul vechi ignoră `share_hashes`, iar fereastra trimite linkul paginii terenului.

## Teste
- `tests/booking-share-links.test.cjs`: SQL (PGlite). Acoperă:
  - drepturile;
  - ce apare și ce nu în răspuns;
  - contactul din profil;
  - anularea parțială și cea totală;
  - finalul rezervării și expirarea;
  - limita de 10 linkuri;
  - revenirea.
- `tests/booking-workflow-edge.test.cjs` (ultimele 4 teste): `share_hashes` pe server.
- `tests/booking-context-browser.test.cjs`: amprenta trimisă corespunde codului din link, iar bifa alege codul „cu contact”.
- `tests/booking-share-page-browser.test.cjs`: pagina în Chromium. Acoperă:
  - afișarea;
  - butonul „Înapoi”;
  - rezervarea anulată;
  - linkurile expirate sau greșite;
  - reîncercarea.
- `scripts/tests/booking-share-preview.test.mjs`: previzualizarea Netlify.
