import { useEffect, useState } from "react";
import { Field, inputClass } from "@/components/auth-card";
import { getSiteSettings, saveSiteSettings, type PublicSettings } from "@/lib/venues";
import { MAX_SOCIALS, SOCIAL_PLATFORMS, type SocialPlatform } from "@/lib/socials";
import { COMPANY_FIELDS, EMPTY_COMPANY } from "@/lib/company";

/** Bunden af siden: sociale kanaler, telefon/mail og firmaoplysninger. */
export function FooterSettings() {
  const [settings, setSettings] = useState<PublicSettings>({ socials: [], company: EMPTY_COMPANY, contactEmail: "", contactPhone: "" });
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    getSiteSettings().then((x) => { setSettings(x); setLoaded(true); }).catch((e: Error) => setError(e.message));
  }, []);
  if (!loaded && !error) return <p className="text-muted">Indlæser…</p>;
  return (
    <>
      <div aria-live="polite" className="min-h-6 text-sm">{error ? <p className="text-red-400">{error}</p> : note ? <p className="text-emerald-300">{note}</p> : null}</div>
      <form
        className="grid gap-4 rounded-card border border-line bg-surface p-5"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          void saveSiteSettings({ data: settings })
            .then((next) => {
              setSettings(next);
              setNote("Bunden af siden er opdateret.");
            })
            .catch((err: Error) => setError(err.message));
        }}
      >
        <h2 className="font-display text-3xl">Bund, firma og sociale medier</h2>
        <p className="text-sm text-muted">Tilføj de kanaler, I bruger – fx Facebook-gruppe, Discord, TikTok, Twitch eller Kick. https:// tilføjes automatisk. De vises nederst på siden i den rækkefølge, de står her.</p>
        <ul className="grid gap-2">
          {settings.socials.map((link, i) => (
            <li key={i} className="grid gap-2 rounded-xl bg-surface-2 p-3 sm:grid-cols-[11rem_1fr_11rem_auto] sm:items-center">
              <select
                className={inputClass}
                aria-label="Kanal"
                value={link.platform}
                onChange={(e) => setSettings({ ...settings, socials: settings.socials.map((x, j) => (j === i ? { ...x, platform: e.target.value as SocialPlatform } : x)) })}
              >
                {SOCIAL_PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              <input
                className={inputClass}
                aria-label="Link"
                value={link.url}
                placeholder={SOCIAL_PLATFORMS.find((p) => p.id === link.platform)?.hint}
                onChange={(e) => setSettings({ ...settings, socials: settings.socials.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
              />
              <input
                className={inputClass}
                aria-label="Navn (valgfrit)"
                value={link.label}
                maxLength={40}
                placeholder="Navn (valgfrit)"
                onChange={(e) => setSettings({ ...settings, socials: settings.socials.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
              />
              <div className="flex gap-1">
                <button type="button" className="grid size-11 place-items-center rounded-xl border border-line disabled:opacity-40" aria-label="Flyt op" disabled={i === 0}
                  onClick={() => { const next = [...settings.socials]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; setSettings({ ...settings, socials: next }); }}>↑</button>
                <button type="button" className="grid size-11 place-items-center rounded-xl border border-line disabled:opacity-40" aria-label="Flyt ned" disabled={i === settings.socials.length - 1}
                  onClick={() => { const next = [...settings.socials]; [next[i + 1], next[i]] = [next[i], next[i + 1]]; setSettings({ ...settings, socials: next }); }}>↓</button>
                <button type="button" className="grid size-11 place-items-center rounded-xl border border-line text-red-300" aria-label="Fjern"
                  onClick={() => setSettings({ ...settings, socials: settings.socials.filter((_, j) => j !== i) })}>✕</button>
              </div>
            </li>
          ))}
        </ul>
        {settings.socials.length < MAX_SOCIALS ? (
          <button type="button" className="min-h-11 justify-self-start rounded-xl border border-line px-4 text-sm font-semibold"
            onClick={() => setSettings({ ...settings, socials: [...settings.socials, { platform: "facebook", url: "", label: "" }] })}>
            + Tilføj kanal
          </button>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefon i bunden">
            <input className={inputClass} value={settings.contactPhone} onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })} />
          </Field>
          <Field label="Mail i bunden">
            <input className={inputClass} value={settings.contactEmail} onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })} />
          </Field>
        </div>
        <h3 className="mt-2 font-display text-2xl">Firmaoplysninger</h3>
        <p className="text-sm text-muted">Udfyld det, I har – resten kan tilføjes senere. Det, der er udfyldt, vises nederst på alle sider og på Kontakt-siden.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {COMPANY_FIELDS.map((f) => (
            <Field key={f.key} label={f.label}>
              <input
                className={inputClass}
                value={settings.company[f.key]}
                maxLength={f.max}
                placeholder={f.placeholder}
                inputMode={f.key === "cvr" || f.key === "ean" || f.key === "postalCode" ? "numeric" : undefined}
                onChange={(e) => setSettings({ ...settings, company: { ...settings.company, [f.key]: e.target.value } })}
              />
            </Field>
          ))}
        </div>
        <button type="submit" className="min-h-12 rounded-xl bg-surface-2 font-display text-2xl">
          Gem bunden
        </button>
      </form>
    </>
  );
}
