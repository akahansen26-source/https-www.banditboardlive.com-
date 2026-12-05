# https-www.banditboardlive.com-
https://www.banditboardlive.com/

## Billeder og cache (valgfrit)

- **Vercel Blob** (`BLOB_READ_WRITE_TOKEN`): spillerfotos og logoer gemmes som filer i stedet for i databasen.
- **Upstash Redis** (`KV_REST_API_URL`, `KV_REST_API_TOKEN`): tavlens polling, OBS- og spiller-links svarer "uændret" uden at spørge databasen.

Begge er fejlsikre: mangler nøglerne, eller svarer tjenesten ikke, kører siden direkte mod databasen som før.

## Betaling og abonnementer (Stripe)

Betaling er **slået fra** som standard: kun administratorer kan se `/priser`, `/abonnement` og `/betaling`.
Indtil Stripe er sat op, kan administratorer gennemføre en testbetaling uden kort.

- **Planer:** Basis (gratis) og Pro med fire perioder: månedlig, kvartalsvis, halvårlig og årlig. Priser, moms og prøveperiode rettes under **Betaling** i menuen.
- **Rettigheder:** Et aktivt abonnement giver automatisk rollen *Administrer scoreboard* og godkender kontoen. Rollen gemmes ikke – den falder væk af sig selv, når abonnementet stopper. Administratorer og manuelt tildelte roller røres ikke.
- **Miljøvariabler i Vercel:**
  - `STRIPE_SECRET_KEY` – start med testnøglen (`sk_test_…`). Rigtige nøgler (`sk_live_…`) kan kun bruges, når betaling er slået til.
  - `STRIPE_WEBHOOK_SECRET` – fra webhooken i Stripe (`whsec_…`). Webhook-adressen står på siden **Betaling**: `/api/billing/webhook`.
    Hændelser: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.
  - Valgfrit `PUBLIC_SITE_URL`, hvis tilbage-linkene fra Stripe skal pege på en fast adresse.
- **Kundeportal:** Slå Stripes kundeportal til (Indstillinger → Billing → Customer portal) i både test og live, så kunderne kan skifte kort, hente kvitteringer og opsige.
