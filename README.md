# https-www.banditboardlive.com-
https://www.banditboardlive.com/

## Billeder og cache (valgfrit)

- **Vercel Blob** (`BLOB_READ_WRITE_TOKEN`): spillerfotos og logoer gemmes som filer i stedet for i databasen.
- **Upstash Redis** (`KV_REST_API_URL`, `KV_REST_API_TOKEN`): tavlens polling, OBS- og spiller-links svarer "uændret" uden at spørge databasen.

Begge er fejlsikre: mangler nøglerne, eller svarer tjenesten ikke, kører siden direkte mod databasen som før.
