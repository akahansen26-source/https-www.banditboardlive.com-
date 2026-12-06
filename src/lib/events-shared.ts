import type { SocialLink } from "@/lib/socials";

/** Hvor man kan se med live. */
export const STREAM_PLATFORMS = [
  { id: "youtube", label: "YouTube" },
  { id: "linkedin", label: "LinkedIn Live" },
  { id: "facebook", label: "Facebook Live" },
  { id: "twitch", label: "Twitch" },
  { id: "kick", label: "Kick" },
  { id: "tiktok", label: "TikTok Live" },
  { id: "other", label: "Andet link" },
] as const;
export type StreamPlatform = (typeof STREAM_PLATFORMS)[number]["id"];
export type StreamLink = { platform: StreamPlatform; url: string; label: string };

/** none = ingen tilmelding · site = tilmelding her på siden · external = tilmelding et andet sted (link) */
export type SignupMode = "none" | "site" | "external";
export type EventStatus = "published" | "draft" | "cancelled";

export type EventInput = {
  id?: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  address: string;
  description: string;
  tournamentId: string;
  streams: StreamLink[];
  socials: SocialLink[];
  signupMode: SignupMode;
  signupUrl: string;
  maxParticipants: number | null;
  signupDeadline: string;
  feeKr: number;
  paymentInfo: string;
  paymentUrl: string;
  requirements: string;
  status: EventStatus;
};

export type EventSummary = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  location: string;
  status: EventStatus;
  feeKr: number;
  signupMode: SignupMode;
  registered: number;
  maxParticipants: number | null;
  hasStream: boolean;
  tournamentId: string | null;
  mine: boolean;
};

export type EventRegistration = { id: string; name: string; contact: string; note: string; paid: boolean; createdAt: string };

export type EventDetail = EventSummary & {
  address: string;
  description: string;
  streams: StreamLink[];
  socials: SocialLink[];
  signupUrl: string;
  signupDeadline: string | null;
  paymentInfo: string;
  paymentUrl: string;
  requirements: string;
  organizer: string;
  tournamentName: string | null;
  signupOpen: boolean;
  signupClosedReason: string;
  me: { registered: boolean; paid: boolean } | null;
  can: { edit: boolean };
  /** Kun for arrangøren. */
  registrations: EventRegistration[] | null;
};

export const isStreamPlatform = (x: unknown): x is StreamPlatform => STREAM_PLATFORMS.some((p) => p.id === x);
