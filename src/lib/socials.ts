/** Sociale medier og streamingtjenester, der kan vises nederst på siden. */
export const SOCIAL_PLATFORMS = [
  { id: "facebook", label: "Facebook", hint: "facebook.com/jeresside" },
  { id: "facebook_group", label: "Facebook-gruppe", hint: "facebook.com/groups/…" },
  { id: "instagram", label: "Instagram", hint: "instagram.com/…" },
  { id: "youtube", label: "YouTube", hint: "youtube.com/@…" },
  { id: "tiktok", label: "TikTok", hint: "tiktok.com/@…" },
  { id: "twitch", label: "Twitch", hint: "twitch.tv/…" },
  { id: "kick", label: "Kick", hint: "kick.com/…" },
  { id: "discord", label: "Discord", hint: "discord.gg/…" },
  { id: "x", label: "X (Twitter)", hint: "x.com/…" },
  { id: "threads", label: "Threads", hint: "threads.net/@…" },
  { id: "linkedin", label: "LinkedIn", hint: "linkedin.com/company/…" },
  { id: "snapchat", label: "Snapchat", hint: "snapchat.com/add/…" },
  { id: "whatsapp", label: "WhatsApp", hint: "wa.me/45…" },
  { id: "website", label: "Hjemmeside", hint: "jeresklub.dk" },
  { id: "other", label: "Andet link", hint: "https://…" },
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]["id"];
export type SocialLink = { platform: SocialPlatform; url: string; label: string };
export const MAX_SOCIALS = 16;

export function isSocialPlatform(value: unknown): value is SocialPlatform {
  return SOCIAL_PLATFORMS.some((p) => p.id === value);
}

export function socialLabel(link: Pick<SocialLink, "platform" | "label">) {
  return link.label || SOCIAL_PLATFORMS.find((p) => p.id === link.platform)?.label || "Link";
}

/** Læs en gemt liste (JSON) og smid alt ugyldigt væk. */
export function parseSocials(raw: unknown): SocialLink[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, MAX_SOCIALS)
    .map((x) => (x ?? {}) as Record<string, unknown>)
    .filter((x) => isSocialPlatform(x.platform) && typeof x.url === "string" && /^https:\/\//i.test(x.url))
    .map((x) => ({ platform: x.platform as SocialPlatform, url: String(x.url).slice(0, 300), label: String(x.label ?? "").slice(0, 40) }));
}
