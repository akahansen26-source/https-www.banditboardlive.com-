# Oversættelser

Siden er skrevet på dansk. `public/i18n/runtime.js` oversætter teksten i browseren ud fra
`public/i18n/<sprog>.json` (en, sv, nb, de). Mangler en oversættelse, står den danske tekst.

- `src.txt` – alle danske tekster, én pr. linje (linjenummeret er nøglen).
- `tr/<sprog>/*.tsv` – oversættelser: `linjenummer<TAB>tekst`. `{0}`, `{1}` er pladsholdere.
- `python3 i18n/build.py da en sv nb de fi nl pl` – bygger JSON-filerne i `public/i18n/`.

Nye tekster: tilføj dem nederst i `src.txt` og oversæt linjerne i hvert sprogs `.tsv`.
Bump `VERSION` i `runtime.js`, når ordbøgerne ændres.
