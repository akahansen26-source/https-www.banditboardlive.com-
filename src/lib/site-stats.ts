import { createServerFn } from "@tanstack/react-start";
import type { SiteStats } from "@/lib/site-stats-shared";

/** Offentlige nøgletal til forsiden (ingen persondata – kun antal). */
export const getSiteStats = createServerFn({ method: "GET" }).handler(async (): Promise<SiteStats> => {
  const { siteStats } = await import("./site-stats.server");
  return siteStats();
});
