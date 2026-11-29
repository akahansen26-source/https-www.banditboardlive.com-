/**
 * Prøveudgaver (Vercel "Preview") må aldrig røre den rigtige database.
 * DATABASE_URL gælder både Production og Preview i Vercel, så her skiftes den ud for prøveudgaver:
 * med Neon-integrationens egen test-database (banditboardlive_DATABASE_URL), ellers den indbyggede
 * midlertidige database. Skal importeres før alt andet, der læser DATABASE_URL.
 */
if (typeof process !== "undefined" && process.env.VERCEL_ENV === "preview") {
  process.env.DATABASE_URL = process.env.banditboardlive_DATABASE_URL || "";
}
export {};
