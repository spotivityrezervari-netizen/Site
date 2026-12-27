# Administratori: invitații și verificare în doi pași (053)

Scris pe 30.11.2026, la cererea proprietarului: un mod profesionist, ușor și sigur de a crea administratori.

## Pe scurt

1. **Superadminul**, din panoul de admin, deschide **Administratori**, completează numele, emailul și terenurile, apoi apasă **Trimite invitația**.
2. **Invitatul** primește pe email un link personal: `https://spotivity.ro/#admin-invite=…`. Linkul e valabil **72 de ore** și se poate folosi **o singură dată**.
3. Deschide linkul, apoi se conectează sau își creează cont **cu aceeași adresă** (cu email și parolă sau cu Google) și apasă **Acceptă invitația**.
4. La prima intrare, își activează **verificarea în doi pași (MFA)**: scanează un cod QR cu Google Authenticator sau Microsoft Authenticator și scrie codul de 6 cifre. De atunci, la fiecare conectare i se cere codul.

Nimeni nu mai trebuie să intre în Supabase pentru a crea un administrator.

## Administrator de bază și pași mai scurți (062, 27.12.2026)

- **Toată baza:** în „Ce va administra” alegi baza, sau din **Setări bază → Invită administrator** (baza e deja aleasă). Primește toate terenurile ei, inclusiv cele adăugate sau mutate în bază ulterior. Poate edita și descrierea și fotografiile bazei.
- **Trimitere:** fără `RESEND_API_KEY`, lângă link apar **WhatsApp**, **SMS** și **Copiază**.
- **Retrimite:** pentru invitațiile în așteptare sau expirate (creează un link nou; cel vechi se anulează).
- **Revocare:** „Revocă accesul” șterge și calitatea de administrator de bază.
- **Ordinea la instalare:** migrarea `062_base_administrators.sql`, apoi funcția `admin-invitations`, apoi site-ul. Revenire: `rollback/062_revert.sql`.

## De ce e sigur

| Regulă | Unde e impusă |
|---|---|
| Linkul conține un token aleator de 256 de biți. În baza de date se păstrează doar amprenta lui SHA-256. | `admin-invitations` (Edge), `spotivity_private.admin_invitations` |
| Invitația se acceptă doar dacă tokenul e valid **și** emailul confirmat al contului e exact cel invitat. | `public.accept_admin_invitation` |
| Expiră în 72 de ore, merge o singură dată și poate fi anulată. O invitație nouă pentru aceeași adresă o anulează pe cea veche. | `spotivity_private.admin_invitations` |
| Fără o sesiune MFA (`aal2`), adminii noi nu au niciun drept: nu văd terenuri, rezervări sau clienți. | `is_super_admin()`, `manages_court()`, `manages_base()`, `get_admin_access()` |
| Gestionarea administratorilor (invitare, revocare, resetare MFA, jurnal) cere **superadmin + MFA**, fără excepție. | `require_secure_superadmin()` |
| Superadminii **nu** pot fi creați din browser, doar din SQL. Nici cerința MFA nu poate fi scăzută din browser. | trigger `spotivity_admin_security_guard` |
| Toate modificările de roluri sunt jurnalizate: din panou, din aprobarea cererilor de baze, din invitații, din SQL. | `spotivity_private.admin_audit_log` |
| Cheia `service_role` nu e folosită. Funcția Edge rulează cererea cu JWT-ul superadminului, iar baza de date îl verifică. | `functions/admin-invitations` |

## Adminii existenți

- Cei 3 administratori de azi au `mfa_required = false`: lucrează ca până acum până își activează MFA.
- Site-ul le cere tuturor să activeze MFA înainte să deschidă panoul. Din momentul în care un admin are un factor MFA verificat, serverul cere `aal2` pentru el, fără excepție.
- Adminii noi (invitați sau aprobați din cererile de înscriere a bazelor) au `mfa_required = true` din prima zi.
- După ce toți și-au activat MFA, poți închide complet tranziția:
  ```sql
  update public.users_admin set mfa_required = true;
  ```

## Pierderea telefonului

- **Un admin obișnuit:** superadminul deschide **Administratori → Resetează verificarea**. Adminul configurează MFA din nou la următoarea conectare.
- **Superadminul:** din SQL Editor, cu rolul `postgres`:
  ```sql
  delete from auth.mfa_factors where user_id = (select id from auth.users where email = '<emailul superadminului>');
  ```

## Instalare (o singură dată)

1. **Migrarea:** e **deja aplicată** pe 30.11.2026, 18:00 UTC (detalii în `Modificari\Supabase\jurnal.md`). Pentru un proiect nou, din `Desktop\Spotivity\supabase` rulezi:
   `supabase db query --remote --yes -f "Git/Site/Idee Site/supabase/053_admin_invitations_mfa.sql"`.
   Migrarea refuză să ruleze dacă funcțiile de roluri diferă de cele verificate. Pentru revenire există `rollback/053_revert.sql`, testat local.
2. **Funcția Edge:**
   `supabase functions deploy admin-invitations --project-ref ndubcdwohqzgxpuiowye --no-verify-jwt --use-api --workdir "<...>\Git\Site\Idee Site"`.
   Ruta verifică ea însăși sesiunea, prin baza de date.
3. **Emailul (recomandat):** în Resend creezi o cheie API cu permisiunea **Sending access**, limitată la domeniul `spotivity.ro`, apoi:
   `supabase secrets set RESEND_API_KEY=<cheia> --project-ref ndubcdwohqzgxpuiowye`.
   Fără cheie, invitațiile funcționează la fel, dar panoul afișează linkul o singură dată, ca să-l trimiți tu (pe WhatsApp sau SMS) doar persoanei invitate.
4. **MFA în Supabase Auth:** *Authentication → Multi-Factor* trebuie să aibă **TOTP** activat (e activat implicit).
5. **Site-ul:** după publicarea pe spotivity.ro, superadminul își activează MFA la prima deschidere a panoului.

## Funcțiile mai vechi

Nouă funcții mai vechi citeau rolul direct, fără funcțiile comune:
- prezența (034, 035, 040);
- restricțiile clienților (037, 041);
- lista anulărilor târzii (025);
- cererea de teren într-un sport nou (045).

053 le adaugă aceeași condiție MFA, fără să schimbe altceva în ele. Migrarea verifică amprenta fiecăreia și se oprește dacă găsește o funcție nouă de acest tip, nelistată.

Crearea unui teren (019) era deja blocată fără MFA, prin triggerul de alocare.

## Teste

- `tests/admin-invitations-mfa.test.cjs` (PostgreSQL izolat)
- `tests/admin-invitations-edge.test.cjs` (funcția Edge)
- `tests/admin-mfa-browser.test.cjs` și `tests/admin-pending-drafts-browser.test.cjs` (browser)
