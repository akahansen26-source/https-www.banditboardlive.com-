import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SiteShell } from "@/components/site-shell";
import { EventForm } from "@/components/event-form";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/begivenheder/ny")({
  head: () => ({ meta: [{ title: "Opret begivenhed · BanditBoard Live" }, { name: "robots", content: "noindex" }] }),
  validateSearch: (s: Record<string, unknown>): { turnering?: string } => (typeof s.turnering === "string" ? { turnering: s.turnering.slice(0, 80) } : {}),
  component: NewEvent,
});

function NewEvent() {
  const { turnering } = Route.useSearch();
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <SiteShell><p className="mx-auto max-w-4xl px-4 py-16 text-muted">Indlæser…</p></SiteShell>;
  if (!user) return <RedirectToSignIn />;
  return (
    <SiteShell>
      <div className="mx-auto grid max-w-4xl gap-5 px-4 py-10">
        <header>
          <p className="font-display text-lg tracking-widest text-primary">BEGIVENHEDER</p>
          <h1 className="mt-1 font-display text-5xl">Opret begivenhed</h1>
          <p className="mt-2 text-muted">Dato, sted, beskrivelse, livestream, sociale medier og tilmelding – alt på én side, som du kan dele.</p>
        </header>
        <EventForm tournamentId={turnering} onSaved={(id) => void navigate({ to: "/begivenheder/$id", params: { id } })} />
      </div>
    </SiteShell>
  );
}
