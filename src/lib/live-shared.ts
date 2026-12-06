/**
 * Livestreams fra klubber og pubber (YouTube, Twitch og Kick).
 * Vi sender ikke selv video – vi viser platformenes egne afspillere, så al trafik ligger hos dem.
 */

export const LIVE_PLATFORMS = [
  { id: "youtube", label: "YouTube", color: "#ff0033" },
  { id: "twitch", label: "Twitch", color: "#9146ff" },
  { id: "kick", label: "Kick", color: "#53fc18" },
] as const;
export type LivePlatform = (typeof LIVE_PLATFORMS)[number]["id"];
export const isLivePlatform = (x: unknown): x is LivePlatform => LIVE_PLATFORMS.some((p) => p.id === x);
export const platformLabel = (p: string) => LIVE_PLATFORMS.find((x) => x.id === p)?.label ?? p;
export const platformColor = (p: string) => LIVE_PLATFORMS.find((x) => x.id === p)?.color ?? "#888";

export const LIVE_COUNTRIES = [
  { id: "DK", label: "Danmark", flag: "🇩🇰", regions: ["København", "Sjælland", "Fyn", "Jylland", "Bornholm", "Lolland-Falster"] },
  { id: "NO", label: "Norge", flag: "🇳🇴", regions: ["Oslo", "Østlandet", "Vestlandet", "Sørlandet", "Trøndelag", "Nord-Norge"] },
  { id: "SE", label: "Sverige", flag: "🇸🇪", regions: ["Stockholm", "Götaland", "Svealand", "Norrland", "Skåne"] },
  { id: "DE", label: "Tyskland", flag: "🇩🇪", regions: ["Nord", "Süd", "West", "Ost", "Berlin", "Hamburg"] },
  { id: "FI", label: "Finland", flag: "🇫🇮", regions: [] },
  { id: "NL", label: "Holland", flag: "🇳🇱", regions: [] },
  { id: "PL", label: "Polen", flag: "🇵🇱", regions: [] },
  { id: "IS", label: "Island", flag: "🇮🇸", regions: [] },
  { id: "FO", label: "Færøerne", flag: "🇫🇴", regions: [] },
  { id: "GL", label: "Grønland", flag: "🇬🇱", regions: [] },
  { id: "GB", label: "Storbritannien", flag: "🇬🇧", regions: [] },
  { id: "XX", label: "Andet land", flag: "🌍", regions: [] },
] as const;
export const countryOf = (id: string) => LIVE_COUNTRIES.find((c) => c.id === id) ?? LIVE_COUNTRIES[LIVE_COUNTRIES.length - 1];

export type LiveChannel = {
  id: string;
  platform: LivePlatform;
  /** YouTube: kanal-id (UC…) eller @navn · Twitch/Kick: brugernavn */
  handle: string;
  title: string;
  venue: string;
  country: string;
  region: string;
  sportId: string;
  /** Sender lige nu (fundet automatisk eller trykket "Vi sender nu") */
  live: boolean;
  manual: boolean;
  liveTitle: string;
  viewers: number | null;
  thumbnail: string;
  /** YouTube: id på den igangværende video */
  videoId: string;
  liveSince: string | null;
  checkedAt: string | null;
  hidden?: boolean;
  mine?: boolean;
  ownerName?: string;
};

export type LiveEvent = { id: string; title: string; startsAt: string; endsAt: string | null; location: string; live: boolean; stream: { platform: LivePlatform; handle: string; videoId: string; url: string } | null };

export type LiveOverview = { channels: LiveChannel[]; events: LiveEvent[]; stale: boolean; checkedAt: string | null };

export type ChannelInput = { id?: string; url: string; title: string; venue: string; country: string; region: string; sportId: string };

/** Genkender et kanal-link (eller bare et navn) fra YouTube, Twitch eller Kick. */
export function parseChannel(raw: string, fallback?: LivePlatform): { platform: LivePlatform; handle: string; videoId?: string } | null {
  const text = String(raw || "").trim();
  if (!text) return null;
  let u: URL | null = null;
  try {
    u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    u = null;
  }
  const host = u ? u.hostname.toLowerCase().replace(/^(www|m|player|go)\./, "") : "";
  const parts = u ? u.pathname.split("/").filter(Boolean) : [];
  const name = (s: string | undefined) => (s && /^[A-Za-z0-9_][A-Za-z0-9_.-]{1,39}$/.test(s) ? s : "");
  if (u && (host === "youtube.com" || host === "youtu.be")) {
    if (parts[0]?.startsWith("@")) { const h = name(parts[0].slice(1)); return h ? { platform: "youtube", handle: "@" + h } : null; }
    if (parts[0] === "channel" && /^UC[A-Za-z0-9_-]{22}$/.test(parts[1] || "")) return { platform: "youtube", handle: parts[1] };
    if ((parts[0] === "c" || parts[0] === "user") && name(parts[1])) return { platform: "youtube", handle: "@" + parts[1] };
    const vid = host === "youtu.be" ? parts[0] : u.searchParams.get("v") || (parts[0] === "live" ? parts[1] : "");
    if (vid && /^[A-Za-z0-9_-]{11}$/.test(vid)) return { platform: "youtube", handle: "", videoId: vid };
    return null;
  }
  if (u && host === "twitch.tv") { const h = name(parts[0]) || name(u.searchParams.get("channel") || ""); return h ? { platform: "twitch", handle: h.toLowerCase() } : null; }
  if (u && host === "kick.com") { const h = name(parts[0]); return h ? { platform: "kick", handle: h.toLowerCase() } : null; }
  if (/^UC[A-Za-z0-9_-]{22}$/.test(text)) return { platform: "youtube", handle: text };
  if (text.startsWith("@") && name(text.slice(1))) return { platform: fallback ?? "youtube", handle: fallback && fallback !== "youtube" ? text.slice(1).toLowerCase() : text };
  if (fallback && name(text)) return { platform: fallback, handle: fallback === "youtube" ? "@" + text : text.toLowerCase() };
  return null;
}

export function channelUrl(c: { platform: string; handle: string; videoId?: string }): string {
  if (c.platform === "youtube") {
    if (c.videoId) return `https://www.youtube.com/watch?v=${c.videoId}`;
    return c.handle.startsWith("UC") ? `https://www.youtube.com/channel/${c.handle}/live` : `https://www.youtube.com/${c.handle}/live`;
  }
  if (c.platform === "twitch") return `https://www.twitch.tv/${c.handle}`;
  return `https://kick.com/${c.handle}`;
}

/** Adresse til platformens egen afspiller (lyd slået fra, så flere kan køre på én gang). Tom = kan ikke vises her. */
export function embedUrl(c: { platform: string; handle: string; videoId?: string }, host: string): string {
  if (c.platform === "youtube") {
    if (c.videoId) return `https://www.youtube.com/embed/${c.videoId}?autoplay=1&mute=1&playsinline=1`;
    if (c.handle.startsWith("UC")) return `https://www.youtube.com/embed/live_stream?channel=${c.handle}&autoplay=1&mute=1&playsinline=1`;
    return "";
  }
  if (c.platform === "twitch") {
    const parents = [...new Set([host, host.replace(/^www\./, ""), "www." + host.replace(/^www\./, "")])].filter(Boolean).map((p) => `&parent=${encodeURIComponent(p)}`).join("");
    return `https://player.twitch.tv/?channel=${encodeURIComponent(c.handle)}${parents}&muted=true&autoplay=true`;
  }
  return `https://player.kick.com/${encodeURIComponent(c.handle)}?muted=true&autoplay=true`;
}

/** Livestream-link fra en begivenhed, hvis den er fra en platform vi kan vise. */
export function streamFromUrl(url: string): LiveEvent["stream"] {
  const p = parseChannel(url);
  if (!p) return null;
  return { platform: p.platform, handle: p.handle, videoId: p.videoId ?? "", url };
}
