import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { SiteShell } from "@/components/site-shell";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { deleteMyPlayer, getMyPlayer, joinVenue, leaveVenue, saveMyPlayer, venueForKey } from "@/lib/players";
import { LIVE_COUNTRIES, countryOf } from "@/lib/live-shared";
import type { MyPlayer, PlayerInput } from "@/lib/players-shared";

type Search = { sted?: string };

export const Route = createFileRoute("/spiller")({
  head: () => ({ meta: [{ title: "Min spillerprofil · BanditBoard Live" }, { name: "robots", content: "noindex" }] }),
  validateSearch: (s: Record<string, unknown>): Search => (typeof s.sted === "string" && /^[A-Za-z0-9_-]{20,80}$/.test(s.sted) ? { sted: s.sted } : {}),
  component: PlayerPage,
});

const input = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-fg outline-none focus-visible:border-primary";
const btnPrimary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-fg disabled:opacity-60";
const btnGhost = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold hover:border-primary disabled:opacity-60";

function F({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-semibold">{label}</span>
      {children}
      {hint ? <span className="text-muted">{hint}</span> : null}
    </label>
  );
}

const errText = (e: unknown) => {
  const m = (e as Error)?.message || "";
  return m && !/^\s*[{[]/.test(m) && m.length < 300 ? m : "Det gik galt – prøv igen.";
};

/** Gør billedet lille (højst 480 px, JPEG), så det fylder lidt. */
function shrink(file: File): Promise<string> {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 480 / Math.max(im.width, im.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(im.width * k));
      c.height = Math.max(1, Math.round(im.height * k));
      c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let d = c.toDataURL("image/jpeg", 0.82);
      if (d.length > 150_000) d = c.toDataURL("image/jpeg", 0.6);
      d.length > 158_000 ? no(new Error("big")) : ok(d);
    };
    im.onerror = () => { URL.revokeObjectURL(url); no(new Error("read")); };
    im.src = url;
  });
}

const EMPTY: PlayerInput = { first: "", last: "", club: "", sponsor: "", region: "", country: "DK", visible: true };

function PlayerPage() {
  const { sted } = Route.useSearch();
  const { user, isPending } = useCurrentUserState();
  const [data, setData] = useState<MyPlayer | null>(null);
  const [form, setForm] = useState<PlayerInput>(EMPTY);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [venue, setVenue] = useState<string | null>(null);
  const [sign, setSign] = useState(true);
  const [joined, setJoined] = useState("");

  const apply = (d: MyPlayer) => {
    setData(d);
    if (d.profile) {
      const p = d.profile;
      setForm({ first: p.first, last: p.last, club: p.club, sponsor: p.sponsor, region: p.region, country: p.country, visible: p.visible });
      setPreview(p.photo);
    }
  };
  useEffect(() => { if (user) getMyPlayer().then(apply).catch((e) => setMsg({ ok: false, text: errText(e) })); }, [user]);
  useEffect(() => { if (sted) venueForKey({ data: { key: sted } }).then((v) => setVenue(v.venue)).catch(() => setVenue("")); }, [sted]);

  if (isPending) return <SiteShell><p className="mx-auto max-w-3xl px-4 py-16 text-muted">Indlæser…</p></SiteShell>;
  if (!user) return <RedirectToSignIn />;

  const set = (p: Partial<PlayerInput>) => setForm((f) => ({ ...f, ...p }));
  const regions = countryOf(form.country).regions as readonly string[];
  const has = Boolean(data?.profile);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const d = await saveMyPlayer({ data: form });
      apply(d);
      setForm((f) => ({ ...f, photo: undefined }));
      setMsg({ ok: true, text: has ? "Din profil er gemt – ændringerne kommer med på alle dine steder." : "Din spillerprofil er oprettet." });
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  };
  const join = async () => {
    if (!sted) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await joinVenue({ data: { key: sted, sign } });
      setJoined(r.venue);
      apply(await getMyPlayer());
    } catch (err) {
      setMsg({ ok: false, text: errText(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SiteShell>
      <div className="mx-auto grid max-w-3xl gap-6 px-4 py-10">
        <header>
          <p className="font-display text-lg tracking-widest text-primary">SPILLERKARTOTEK</p>
          <h1 className="mt-1 font-display text-5xl">Min spillerprofil</h1>
          <p className="mt-2 text-muted">
            Din profil er din egen og kan bruges på alle steder med BanditBoard. Du opretter den én gang, og så kan klubber og pubber hente dig ind på deres tavle. Retter du navn, klub eller foto, følger det med alle steder.
          </p>
        </header>

        {sted ? (
          <section className="grid gap-3 rounded-card border-2 border-primary bg-surface p-5">
            {joined ? (
              <>
                <h2 className="font-display text-3xl">✓ Du er tilføjet hos {joined}</h2>
                <p className="text-muted">Du står nu på tavlen{sign ? " og er tilmeldt turneringen" : ""}. Du kan lukke siden.</p>
              </>
            ) : venue === "" ? (
              <p className="text-danger">Linket til stedet er ugyldigt eller udløbet. Scan QR-koden på tavlen igen.</p>
            ) : (
              <>
                <h2 className="font-display text-3xl">Tilføj dig hos {venue ?? "…"}</h2>
                <p className="text-muted">{has ? "Tryk på knappen, så kommer du med på stedets tavle med din profil." : "Udfyld din profil herunder først – så kan du tilføje dig med ét tryk."}</p>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sign} onChange={(e) => setSign(e.target.checked)} /> Tilmeld mig også stedets turnering</label>
                <div><button type="button" className={btnPrimary} disabled={busy || !has || venue === null} onClick={() => void join()}>Tilføj mig hos {venue ?? "stedet"}</button></div>
              </>
            )}
          </section>
        ) : null}

        {msg ? <p role="status" className={`rounded-xl border bg-surface px-4 py-3 text-sm ${msg.ok ? "border-success/40 text-success" : "border-danger/40 text-danger"}`}>{msg.text}</p> : null}

        {data === null ? <div className="h-64 animate-pulse rounded-card bg-surface-2" /> : (
          <form onSubmit={save} className="grid gap-4 rounded-card border border-line bg-surface p-5">
            <h2 className="font-display text-3xl">{has ? "Din profil" : "Opret din profil"}</h2>
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid size-24 place-items-center overflow-hidden rounded-full bg-surface-2 text-3xl font-bold">
                {preview ? <img src={preview} alt="" className="size-full object-cover" /> : (form.first[0] || "?").toUpperCase()}
              </span>
              <div className="flex flex-wrap gap-2">
                <label className={btnGhost}>
                  📷 {preview ? "Skift foto" : "Vælg foto"}
                  <input type="file" accept="image/*" hidden onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) shrink(f).then((d) => { setPreview(d); set({ photo: d }); }).catch((err) => setMsg({ ok: false, text: (err as Error).message === "big" ? "Billedet er for stort – prøv et andet." : "Billedet kunne ikke læses." }));
                  }} />
                </label>
                {preview ? <button type="button" className={btnGhost} onClick={() => { setPreview(""); set({ photo: "" }); }}>Fjern foto</button> : null}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <F label="Fornavn"><input className={input} required maxLength={40} value={form.first} onChange={(e) => set({ first: e.target.value })} /></F>
              <F label="Efternavn"><input className={input} maxLength={40} value={form.last} onChange={(e) => set({ last: e.target.value })} /></F>
              <F label="Klub"><input className={input} maxLength={60} value={form.club} onChange={(e) => set({ club: e.target.value })} /></F>
              <F label="Sponsor (valgfri)"><input className={input} maxLength={60} value={form.sponsor} onChange={(e) => set({ sponsor: e.target.value })} /></F>
              <F label="Land">
                <select className={input} value={form.country} onChange={(e) => set({ country: e.target.value, region: "" })}>
                  {LIVE_COUNTRIES.map((c) => <option key={c.id} value={c.id}>{c.flag} {c.label}</option>)}
                </select>
              </F>
              <F label="Region eller by">
                <input className={input} maxLength={40} list="pl-regions" value={form.region} onChange={(e) => set({ region: e.target.value })} />
                <datalist id="pl-regions">{regions.map((r) => <option key={r} value={r} />)}</datalist>
              </F>
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
              <input type="checkbox" className="mt-1" checked={form.visible} onChange={(e) => set({ visible: e.target.checked })} />
              <span><b>Vis mig i landskartoteket</b><br /><span className="text-muted">Klubber og pubber kan søge dig frem og hente dig ind på deres tavle. Andre kan se dit navn, klub, region og foto. Slår du det fra, kan du stadig selv tilføje dig via QR-koden på et sted.</span></span>
            </label>
            {data.profile?.hidden ? <p className="text-sm text-danger">Din profil er skjult af en administrator og vises ikke i kartoteket.</p> : null}
            <div><button className={btnPrimary} disabled={busy}>{has ? "Gem profil" : "Opret profil"}</button></div>
          </form>
        )}

        {data?.profile ? (
          <section className="grid gap-3">
            <h2 className="font-display text-3xl">Dine steder</h2>
            {data.venues.length ? (
              <ul className="grid gap-2">
                {data.venues.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
                    <b className="min-w-0 flex-1 truncate">{v.name}</b>
                    <span className="text-sm text-muted">siden {new Date(v.addedAt).toLocaleDateString("da-DK")}</span>
                    <button type="button" className={btnGhost} disabled={busy} onClick={() => {
                      if (!window.confirm(`Fjern dig fra ${v.name}? Stedet beholder dit navn i sin egen kamphistorik.`)) return;
                      setBusy(true);
                      leaveVenue({ data: { venueId: v.id } }).then(() => getMyPlayer()).then(apply).catch((e) => setMsg({ ok: false, text: errText(e) })).finally(() => setBusy(false));
                    }}>Fjern</button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted">Du er ikke tilføjet nogen steder endnu. Scan QR-koden på et steds tavle, eller bed stedet hente dig fra landskartoteket.</p>}
            <p className="text-sm text-muted">Se hele kartoteket: <Link to="/spillere" search={{ q: "" }} className="underline">Spillerkartotek</Link></p>
            <details className="rounded-xl border border-line bg-surface p-4 text-sm">
              <summary className="cursor-pointer font-semibold">Slet min spillerprofil</summary>
              <p className="mt-2 text-muted">Profilen slettes fra kartoteket. Stederne beholder dig som en almindelig spiller på deres egen tavle, men den er ikke længere koblet til dig.</p>
              <button type="button" className={`${btnGhost} mt-3 border-danger text-danger`} disabled={busy} onClick={() => {
                if (!window.confirm("Slet din spillerprofil?")) return;
                setBusy(true);
                deleteMyPlayer().then(() => { setForm(EMPTY); setPreview(""); return getMyPlayer(); }).then((d) => { setData(d); setMsg({ ok: true, text: "Din spillerprofil er slettet." }); }).catch((e) => setMsg({ ok: false, text: errText(e) })).finally(() => setBusy(false));
              }}>Slet profil</button>
            </details>
          </section>
        ) : null}
      </div>
    </SiteShell>
  );
}
