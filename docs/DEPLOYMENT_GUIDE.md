# ASFANU Internal Database Application - Deployment Guide

## 1. System Requirements & Environment
- **Node.js**: v18.x or v20.x+
- **Database**: Supabase PostgreSQL (Managed Cloud instance)
- **Deployment Platform**: Vercel / Cloudflare Pages / Node.js Server

---

## 2. Environment Variables Configuration

Set the following environment variables in your deployment dashboard (e.g. Vercel Project Settings):

```bash
# Supabase Public Credentials (Safe for Client & SSR)
NEXT_PUBLIC_SUPABASE_URL="https://<your-project-ref>.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="<your-supabase-anon-key>"

# Optional: Supabase Service Role Key (Used ONLY for automated migrations / server scripts)
SUPABASE_SERVICE_ROLE_KEY="<your-supabase-service-role-key>"
```

> [!CAUTION]
> **CRITICAL SECURITY REQUIREMENT**
> Never expose `SUPABASE_SERVICE_ROLE_KEY` to client-side code or prefix it with `NEXT_PUBLIC_`.

---

## 3. Database Migration Execution

Apply the SQL migration scripts located in `supabase/migrations/` using the Supabase CLI or Supabase SQL Editor:

```bash
# Option A: Using Supabase CLI
supabase db push

# Option B: Manual Execution via SQL Editor (in sequential order):
# 1. 20260730000001_initial_schema.sql  (Tables, Enums & Triggers)
# 2. 20260730000002_rls_policies.sql    (Row Level Security Policies)
# 3. 20260730000003_indexes.sql         (Trigram pg_trgm & B-Tree Indexes)
```

---

## 4. Production Build & Deployment Command

```bash
# Install production dependencies
npm install

# Run automated unit test suite
npm run test

# Compile production bundle
npm run build

# Start production server (Port 4081 or 8080)
npm run start
```

---

## 5. Verification Checklist Post-Deployment

1. Access `https://your-domain.com/login` and verify Supabase Auth redirects.
2. Login with an `operator` or `admin` account and verify `/dashboard` metric widgets load.
3. Test uploading `/docs/Lista familii inscrise Brasov 05,03,2026.xlsx` in `/imports/new`.
4. Verify CNP values are masked (`199******1234`) for non-admin accounts.
5. Check `/settings` audit log table to confirm sensitive event logging.

---

## 6. Motorul de campanii email (Vercel Hobby + Supabase Cron)

Motorul nu rulează în browser și nu necesită un proces Node permanent. Supabase Cron invocă
`POST /api/cron/email-campaigns` numai când un email este eligibil sau o rezervare a expirat.
O verificare SQL ușoară rulează la fiecare 10 secunde; limita de trimitere rămâne minimum
60 de secunde. Nu adăugați un Vercel Cron per minut: Hobby nu îl suportă.

### Configurare

1. Aplicați migrațiile în ordine:
   - `supabase/migrations/20261223000001_email_campaigns.sql`
   - `supabase/migrations/20261223210225_email_campaign_dispatch_engine.sql`
   - `supabase/migrations/20261223213449_email_campaign_html_content.sql`
   - `supabase/migrations/20261224120459_email_campaign_recipient_editing.sql`
2. În variabilele **Production** ale proiectului Vercel, configurați:
   - `NEXT_PUBLIC_SUPABASE_URL` și `NEXT_PUBLIC_SUPABASE_ANON_KEY` existente;
   - `SUPABASE_SERVICE_ROLE_KEY`, exclusiv server-side;
   - `CRON_SECRET`: un secret aleator de minimum 16 caractere (recomandat 32);
   - configurația SMTP existentă: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
3. Publicați noua versiune în Production.
4. În **Supabase Vault**, creați din interfață două secrete:
   - `email_campaign_app_url`: URL-ul HTTPS stabil al aplicației Production, fără cale și fără slash final;
   - `email_campaign_cron_secret`: exact aceeași valoare ca `CRON_SECRET` din Vercel.
   Nu salvați secretele în fișiere SQL, Git sau în URL.
5. Activați extensiile **pg_cron** și **pg_net**, apoi executați
   `supabase/setup-email-campaign-cron.sql` în SQL Editor ca proprietar al bazei de date.
   Rularea din nou a scriptului actualizează jobul cu același nume.
   Intervalele sub un minut necesită Supabase Postgres 15.1.1.61 sau mai nou.
6. Deschideți o campanie și apăsați **Pornește campania**. Primul email este eligibil la
   următoarea execuție a schedulerului. Închiderea paginii nu întrerupe trimiterea.

### Comportament și verificare

- Rezervarea unui singur destinatar și limita globală sunt atomice în PostgreSQL.
  Apelurile suprapuse ale endpointului nu trimit mesaje suplimentare.
- După fiecare rezultat SMTP se păstrează o pauză de minimum 60 de secunde. În mod normal,
  verificarea la 10 secunde adaugă până la aproximativ 10 secunde de așteptare; întârzierile
  infrastructurii pot mări intervalul. Endpointul nu este apelat inutil în timpul pauzei.
  Campaniile active sunt alternate; mesajele de test nu intră în această coadă.
- Un email rezervat se poate finaliza chiar dacă operatorul pune campania pe pauză.
- Editarea destinatarilor este disponibilă în Ciornă și Pe pauză, numai după finalizarea
  trimiterii deja rezervate. Se înlocuiesc doar adresele în așteptare; rezultatele trimise/eșuate
  sunt păstrate, iar salvarea nu reia campania. Modificările concurente sunt respinse explicit.
- Nu există retry automat pentru emailuri eșuate sau rezultate SMTP incerte.
  După un crash/timeout, rezervarea expiră în 5 minute, iar destinatarul primește o eroare
  explicită. Verificați logul SMTP înainte de a folosi reîncercarea manuală.
- Verificați rezultatele în pagina campaniei, în Supabase Cron și în logurile funcției Vercel.
  O solicitare fără bearer token valid primește `401`; lipsa configurării secretului primește `503`.
  Un eșec al workerului primește `500` și este înregistrat în logurile Vercel.
- Pentru oprirea schedulerului: `select cron.unschedule('asfanu-email-campaigns');`.
  Puneți întâi campaniile pe pauză, dacă doriți și oprirea operațională.
- Configurați în Preview o bază Supabase separată. Nu îndreptați schedulerul către un deployment
  Preview și nu folosiți aceeași coadă pentru teste și producție.
- Verificați retenția istoricului Cron (`cron.job_run_details`); Supabase nu îl curăță automat.
  Stabiliți o retenție potrivită în proiect pentru a evita creșterea necontrolată a istoricului.

`pg_net` păstrează temporar antetul bearer în coada internă de cereri. Limitați accesul SQL
la roluri de încredere și protejați accesul la Vault. Rotiți împreună secretul din Vault și
`CRON_SECRET` din Vercel, apoi redeployați aplicația.
