import { getPublishedPage } from "./api";
import { fixedSlug, type CmsPage, type FixedPageKey } from "./schema";

/** Henter den udgivne tilpasning af en fast side (eller null). Fejler aldrig – siden virker også uden. */
export async function loadFixedPage(key: FixedPageKey): Promise<CmsPage | null> {
  return getPublishedPage({ data: { slug: fixedSlug(key) } }).catch(() => null);
}
