import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import { FooterSettings } from "@/components/footer-settings";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMe } from "@/lib/venues";
import { canEditSiteSettings, type UserRole } from "@/lib/roles";

export const Route = createFileRoute("/administration/bund")({
  head: () => ({ meta: [{ title: "Bund og sociale medier · Administration" }, { name: "robots", content: "noindex" }] }),
  component: FooterPage,
});

function FooterPage() {
  const { user, isPending } = useCurrentUserState();
  const [role, setRole] = useState<UserRole | null>(null);
  useEffect(() => { if (user) getMe().then((p) => setRole(p.role)).catch(() => setRole("gaest")); }, [user]);
  if (isPending) return <SiteShell><p className="mx-auto max-w-6xl px-4 py-16 text-muted">Indlæser…</p></SiteShell>;
  if (!user) return <RedirectToSignIn />;
  return (
    <SiteShell>
      <div className="mx-auto grid max-w-4xl gap-4 px-4 py-10">
        <header>
          <p className="font-display text-lg tracking-widest text-primary">ADMINISTRATION</p>
          <h1 className="mt-1 font-display text-5xl">Bund og sociale medier</h1>
          <p className="mt-2 text-muted">Det, der står nederst på alle sider: jeres kanaler (Facebook-grupper, Discord, Twitch, TikTok, Kick …), telefon, mail og firmaoplysninger.</p>
        </header>
        {role === null ? <p className="text-muted">Indlæser…</p> : canEditSiteSettings(role) ? <FooterSettings /> : <p className="text-muted">Din rolle kan ikke ændre bunden af siden.</p>}
      </div>
    </SiteShell>
  );
}
