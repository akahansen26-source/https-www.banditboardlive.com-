import { AtSign, Camera, Facebook, Globe, Instagram, Link2, Linkedin, MessageCircle, MessagesSquare, Music2, Twitch, Twitter, Tv, Users, Youtube, type LucideIcon } from "lucide-react";
import type { SocialPlatform } from "@/lib/socials";

/** Neutrale ikoner fra ikonbiblioteket; navnet står altid ved siden af. */
const ICONS: Record<SocialPlatform, LucideIcon> = {
  facebook: Facebook,
  facebook_group: Users,
  instagram: Instagram,
  youtube: Youtube,
  tiktok: Music2,
  twitch: Twitch,
  kick: Tv,
  discord: MessagesSquare,
  x: Twitter,
  threads: AtSign,
  linkedin: Linkedin,
  snapchat: Camera,
  whatsapp: MessageCircle,
  website: Globe,
  other: Link2,
};

export function SocialIcon({ platform, className }: { platform: SocialPlatform; className?: string }) {
  const Icon = ICONS[platform] ?? Link2;
  return <Icon className={className} aria-hidden="true" />;
}
