import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { SiteShell } from "@/components/site-shell";
import { FixedSections, FixedTop } from "@/components/cms-blocks";
import { loadFixedPage } from "@/lib/cms/fixed";
import { Field, inputClass } from "@/components/auth-card";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMe, getSiteSettings, type PublicSettings } from "@/lib/venues";
import { Building2, Clock, Mail, MapPin, Phone, User } from "lucide-react";
import { companyCityLine, hasCompanyInfo } from "@/lib/company";
import { SUPPORT_CATEGORIES } from "@/lib/support-shared";
import { sendSupportMessage, supportBoardHints } from "@/lib/support";

type ContactSearch = { kategori?: string; emne?: string; besked?: string };
export const Route = createFileRoute("/kontakt")({
  // Felterne kan udfyldes på forhånd fra et link (fx "Bed om en liga" på tavlen).
  validateSearch: (s: Record<string, unknown>): ContactSearch => ({
    ...(typeof s.kategori === "string" ? { kategori: s.kategori.slice(0, 40) } : {}),
    ...(typeof s.emne === "string" ? { emne: s.emne.slice(0, 140) } : {}),
    ...(typeof s.besked === "string" ? { besked: s.besked.slice(0, 2000) } : {}),
  }),
  loader: () => loadFixedPage("kontakt"),
  component: ContactPage,
});

function readUpload(file: File) {
  return new Promise<{ name: string; type: string; data: string }>((resolve, reject) => {
    if (file.size > 600000) {
      reject(new Error("Filen må højst være 600 KB."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Filen kunne ikke læses."));
    reader.onload = () => resolve({ name: file.name, type: file.type, data: String(reader.result || "") });
    reader.readAsDataURL(file);
  });
}

function CompanyCard() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  useEffect(() => {
    getSiteSettings().then(setSettings).catch(() => undefined);
  }, []);
  if (!settings) return null;
  const c = settings.company;
  if (!hasCompanyInfo(c) && !settings.contactEmail && !settings.contactPhone) return null;
  const tel = settings.contactPhone.replace(/[^\d+]/g, "");
  const address = [c.address, companyCityLine(c), c.country].filter(Boolean).join(", ");
  const row = "flex items-start gap-3";
  const icon = "mt-0.5 size-4 shrink-0 text-primary";
  return (
    <section aria-label="Firmaoplysninger" className="mt-8 grid gap-3 rounded-card border border-line bg-surface p-6 text-sm sm:grid-cols-2">
      {c.name ? <p className={`${row} sm:col-span-2`}><Building2 className={icon} aria-hidden="true" /><b className="text-base">{c.name}</b></p> : null}
      {c.contactName ? <p className={row}><User className={icon} aria-hidden="true" />{c.contactName}</p> : null}
      {address ? <p className={row}><MapPin className={icon} aria-hidden="true" />{address}</p> : null}
      {settings.contactEmail ? <a href={`mailto:${settings.contactEmail}`} className={`${row} hover:text-primary`}><Mail className={icon} aria-hidden="true" />{settings.contactEmail}</a> : null}
      {settings.contactPhone ? <a href={tel ? `tel:${tel}` : undefined} className={`${row} hover:text-primary`}><Phone className={icon} aria-hidden="true" />{settings.contactPhone}</a> : null}
      {c.hours ? <p className={row}><Clock className={icon} aria-hidden="true" />{c.hours}</p> : null}
      {c.cvr || c.ean ? <p className="text-muted">{[c.cvr ? `CVR: ${c.cvr}` : "", c.ean ? `EAN: ${c.ean}` : ""].filter(Boolean).join(" · ")}</p> : null}
      {c.note ? <p className="text-muted sm:col-span-2">{c.note}</p> : null}
    </section>
  );
}

function ContactPage() {
  const fixed = Route.useLoaderData();
  const pre = Route.useSearch();
  const { user } = useCurrentUserState();
  const [form, setForm] = useState({
    name: "",
    email: "",
    category: pre.kategori && (SUPPORT_CATEGORIES as readonly string[]).includes(pre.kategori) ? pre.kategori : "Teknisk hjælp",
    subject: pre.emne ?? "",
    tournament: "",
    tableName: "",
    message: pre.besked ?? "",
    company: "",
  });
  const [file, setFile] = useState<{ name: string; type: string; data: string } | null>(null);
  const [hints, setHints] = useState<{ tournaments: string[]; tables: string[] }>({ tournaments: [], tables: [] });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<{ code: string; token: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    getMe()
      .then((profile) => {
        setForm((current) => ({
          ...current,
          name: current.name || profile.contactName || profile.venueName,
          email: current.email || profile.email,
        }));
      })
      .catch(() => undefined);
    supportBoardHints()
      .then(setHints)
      .catch(() => undefined);
  }, [user]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const result = await sendSupportMessage({ data: { ...form, file } });
      setDone(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Beskeden kunne ikke sendes.");
    } finally {
      setPending(false);
    }
  }

  return (
    <SiteShell>
      <div className="mx-auto max-w-3xl px-4 py-10">
        <FixedTop page={fixed} h1Class="mt-1 font-display text-5xl" eyebrow="SUPPORT" heading="Kontakt BanditBoard Live" text="Har du spørgsmål, problemer eller forslag? Send os en besked, så vender vi tilbage hurtigst muligt." />
        <FixedSections page={fixed} where="over" />
        <CompanyCard />
        {done ? (
          <div className="mt-8 rounded-card border border-line bg-surface p-6">
            <h2 className="font-display text-3xl">Tak for din besked. Din henvendelse er modtaget.</h2>
            <p className="mt-3 text-lg">Din sag: <b className="text-primary">{done.code}</b></p>
            <p className="mt-2 text-sm text-muted">Gem nummeret. Svaret ligger på sagen. E-mail og push sendes, når de er koblet på.</p>
            <Link to="/support" search={{ sag: done.code, k: done.token }} className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-primary px-5 font-display text-2xl text-primary-fg">
              Åbn sagen
            </Link>
          </div>
        ) : (
          <form className="mt-8 grid gap-4" onSubmit={onSubmit}>
            <input className="hidden" tabIndex={-1} autoComplete="off" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} aria-hidden="true" />
            <Field label="Navn"><input className={inputClass} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
            <Field label="E-mail"><input className={inputClass} type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
            <Field label="Kategori">
              <select className={inputClass} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                {SUPPORT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
              </select>
            </Field>
            <Field label="Emne"><input className={inputClass} required value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></Field>
            <Field label="Turnering (valgfri)">
              <input className={inputClass} list="tours" value={form.tournament} onChange={(event) => setForm({ ...form, tournament: event.target.value })} />
              <datalist id="tours">{hints.tournaments.map((name) => <option key={name} value={name} />)}</datalist>
            </Field>
            <Field label="Kamp eller bord (valgfri)">
              <input className={inputClass} list="tables" placeholder="Bord 1" value={form.tableName} onChange={(event) => setForm({ ...form, tableName: event.target.value })} />
              <datalist id="tables">{hints.tables.map((name) => <option key={name} value={name} />)}</datalist>
            </Field>
            <Field label="Besked">
              <textarea className={`${inputClass} min-h-36`} required value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} />
            </Field>
            <Field label="Vedhæft fil (valgfri)">
              <input className={inputClass} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(event) => {
                const next = event.target.files?.[0];
                if (!next) { setFile(null); return; }
                readUpload(next).then(setFile).catch((err: Error) => { setFile(null); setError(err.message); });
              }} />
            </Field>
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <button type="submit" disabled={pending} className="min-h-12 rounded-xl bg-primary font-display text-2xl text-primary-fg disabled:opacity-60">
              {pending ? "Sender…" : "Send besked"}
            </button>
          </form>
        )}
      </div>
    <FixedSections page={fixed} where="under" />
    </SiteShell>
  );
}
