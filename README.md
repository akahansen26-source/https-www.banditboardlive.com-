# https-www.banditboardlive.com-
https://www.banditboardlive.com/

## Billeder og cache (valgfrit)

- **Vercel Blob** (`BLOB_READ_WRITE_TOKEN`): spillerfotos og logoer gemmes som filer i stedet for i databasen.
- **Upstash Redis** (`KV_REST_API_URL`, `KV_REST_API_TOKEN`): tavlens polling, OBS- og spiller-links svarer "uændret" uden at spørge databasen.

Begge er fejlsikre: mangler nøglerne, eller svarer tjenesten ikke, kører siden direkte mod databasen som før.

## Betaling og abonnementer (Revolut)

Betaling er **slået fra** som standard: kun administratorer kan se `/priser`, `/abonnement` og `/betaling`.
Indtil Revolut er sat op, kan administratorer gennemføre en testbetaling uden kort.

- **Planer:** Basis (gratis) og Pro med fire perioder: månedlig, kvartalsvis, halvårlig og årlig. Priser, moms og prøveperiode rettes under **Betaling**.
- **To måder at betale på:**
  - *Betal med kort* (Visa/Mastercard): rigtigt abonnement via Revoluts Subscriptions API. Revolut trækker automatisk hver periode og prøver igen, hvis en betaling fejler.
  - *Betal for perioden* (Apple Pay, Google Pay eller kort): én betaling, ingen automatisk fornyelse. Kunden kan forlænge, og ny periode lægges oven i.
- **Rettigheder:** Et aktivt abonnement giver automatisk rollen *Administrer scoreboard* og godkender kontoen. Rollen gemmes ikke – den falder væk af sig selv, når abonnementet stopper. Administratorer og manuelt tildelte roller røres ikke.
- **Bekræftelse:** Revolut sender `ORDER_*`-webhooks til `/api/billing/webhook` (signeret, HMAC-SHA256). Derudover tjekkes status, når kunden kommer tilbage, når siden åbnes, og dagligt via Vercel cron (`/api/billing/sync`).
- **Miljøvariabler i Vercel:**
  - `REVOLUT_SECRET_KEY` – den hemmelige API-nøgle fra Revolut Business → Merchant → API. Start med nøglen fra sandbox.
  - `REVOLUT_MODE` – `live` for rigtige betalinger. Udelades den, bruges Revoluts sandbox. Rigtige betalinger kan kun ske, når betaling er slået til.
  - Valgfrit `REVOLUT_WEBHOOK_SECRET` – ellers gemmes nøglen automatisk, når du trykker **Forbind webhook hos Revolut** på siden Betaling.
  - Valgfrit `PUBLIC_SITE_URL`, hvis tilbage-linkene fra Revolut skal pege på en fast adresse.
- Husk at slå Apple Pay og Google Pay til i Revolut Business under Merchant → betalingsmetoder.
