import { useEffect, useRef, useState } from "react";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { beginAdminSetup, confirmAdminSetup, unlockAdmin } from "@/lib/admin-security";

const input = "min-h-12 w-full rounded-xl border border-line bg-bg px-4 text-center font-mono text-2xl tracking-[0.3em] text-fg outline-none focus-visible:border-primary";
const btnPrimary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-fg disabled:opacity-60";
const btnGhost = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line px-5 font-semibold text-fg hover:border-primary disabled:opacity-60";

/** Kodefelt: kun tal (eller reservekode), autoudfyld fra SMS/app på telefoner. */
function CodeInput({ value, onChange, recovery, autoFocus = true }: { value: string; onChange: (v: string) => void; recovery?: boolean; autoFocus?: boolean }) {
  return (
    <input
      className={input}
      value={value}
      autoFocus={autoFocus}
      inputMode={recovery ? "text" : "numeric"}
      autoComplete="one-time-code"
      aria-label={recovery ? "Reservekode" : "6-cifret kode"}
      placeholder={recovery ? "XXXX-XXXX" : "000000"}
      maxLength={recovery ? 9 : 6}
      onChange={(e) => onChange(recovery ? e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") : e.target.value.replace(/\D/g, ""))}
    />
  );
}

/** Vises i stedet for admin-siderne, indtil administrationen er låst op. */
export function AdminGate({ lock }: { lock: "setup" | "locked" }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="mb-6 flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-primary/15 text-primary"><ShieldCheck className="size-6" aria-hidden="true" /></span>
        <div>
          <p className="font-display text-lg tracking-widest text-primary">ADMINISTRATION</p>
          <h1 className="font-display text-4xl">{lock === "setup" ? "Slå totrinslogin til" : "Lås administrationen op"}</h1>
        </div>
      </div>
      {lock === "setup" ? <SetupFlow onDone={() => window.location.reload()} /> : <UnlockForm onDone={() => window.location.reload()} />}
    </div>
  );
}

export function UnlockForm({ onDone, compact }: { onDone: () => void; compact?: boolean }) {
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (value = code) => {
    setBusy(true);
    setError("");
    try {
      const res = await unlockAdmin({ data: { code: value } });
      if (res.usedRecovery && res.recoveryLeft <= 3) window.alert(`Du har ${res.recoveryLeft} reservekoder tilbage. Lav nye under Administration → Sikkerhed.`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Koden kunne ikke bekræftes.");
      setCode("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className={compact ? "grid gap-3" : "grid gap-4 rounded-card border border-line bg-surface p-6"} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {compact ? null : <p className="text-muted">Åbn din godkendelses-app (fx Google Authenticator eller Microsoft Authenticator), og tast den 6-cifrede kode for <b className="text-fg">BanditBoard Live</b>. Du er låst op i 12 timer på denne enhed.</p>}
      <CodeInput value={code} recovery={recovery} onChange={(v) => { setCode(v); if (!recovery && v.length === 6 && !busy) void submit(v); }} />
      {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}
      <button type="submit" className={btnPrimary} disabled={busy || code.length < 6}>{busy ? "Tjekker…" : "Lås op"}</button>
      <button type="button" className="min-h-11 text-sm text-muted underline" onClick={() => { setRecovery((r) => !r); setCode(""); setError(""); }}>
        {recovery ? "Brug koden fra appen i stedet" : "Har du ikke telefonen? Brug en reservekode"}
      </button>
    </form>
  );
}

export function SetupFlow({ onDone, changing }: { onDone: () => void; changing?: boolean }) {
  const [step, setStep] = useState<"intro" | "scan" | "codes">("intro");
  const [secret, setSecret] = useState("");
  const [uri, setUri] = useState("");
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setBusy(true);
    setError("");
    try {
      const res = await beginAdminSetup();
      setSecret(res.secret);
      setUri(res.uri);
      const QR = await import("qrcode");
      setQr(await QR.toDataURL(res.uri, { margin: 1, width: 240, color: { dark: "#0b0f17", light: "#ffffff" } }));
      setStep("scan");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Opsætningen kunne ikke starte.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(value = code) {
    setBusy(true);
    setError("");
    try {
      const res = await confirmAdminSetup({ data: { code: value, secret } });
      setCodes(res.recoveryCodes);
      setStep("codes");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Koden passer ikke.");
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  if (step === "intro") {
    return (
      <div className="grid gap-4 rounded-card border border-line bg-surface p-6">
        <p className="text-muted">{changing ? "Scan en ny QR-kode med den nye telefon. Den gamle virker, indtil den nye er bekræftet." : "Administrationen er beskyttet med totrinslogin. Ud over din adgangskode skal du taste en kode fra din telefon – så kan en, der har stjålet adgangskoden, ikke komme ind."}</p>
        <ol className="grid gap-2 text-sm">
          <li className="flex gap-3"><Smartphone className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" /><span>Hent en gratis godkendelses-app på telefonen, fx <b>Google Authenticator</b> eller <b>Microsoft Authenticator</b>.</span></li>
          <li className="flex gap-3"><KeyRound className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" /><span>Scan QR-koden, tast den første kode, og gem dine reservekoder et sikkert sted.</span></li>
        </ol>
        {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => void start()}>{busy ? "Starter…" : "Start opsætning"}</button>
      </div>
    );
  }

  if (step === "scan") {
    const pretty = secret.match(/.{1,4}/g)?.join(" ") ?? secret;
    return (
      <form className="grid gap-4 rounded-card border border-line bg-surface p-6" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
        <p className="text-muted">Scan koden med appen. På telefonen kan du i stedet trykke “Åbn i app”.</p>
        <div className="flex flex-wrap items-center gap-5">
          {qr ? <img src={qr} alt="QR-kode til godkendelses-appen" className="size-48 rounded-xl bg-white p-2" /> : null}
          <div className="grid gap-2 text-sm">
            <a href={uri} className={btnGhost}><Smartphone className="size-4" aria-hidden="true" />Åbn i app</a>
            <span className="text-muted">Eller skriv nøglen ind manuelt:</span>
            <code className="select-all break-all rounded-lg bg-bg px-3 py-2 font-mono text-base text-fg" data-no-i18n="">{pretty}</code>
          </div>
        </div>
        <label className="grid gap-2 text-sm font-semibold">Tast den 6-cifrede kode fra appen
          <CodeInput value={code} autoFocus={false} onChange={(v) => { setCode(v); if (v.length === 6 && !busy) void confirm(v); }} />
        </label>
        {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}
        <button type="submit" className={btnPrimary} disabled={busy || code.length !== 6}>{busy ? "Tjekker…" : "Bekræft"}</button>
      </form>
    );
  }

  return <RecoveryCodes codes={codes} saved={saved} setSaved={setSaved} onDone={onDone} />;
}

export function RecoveryCodes({ codes, saved, setSaved, onDone }: { codes: string[]; saved: boolean; setSaved: (v: boolean) => void; onDone: () => void }) {
  const text = `BanditBoard Live – reservekoder til administration\nHver kode kan bruges én gang.\n\n${codes.join("\n")}\n`;
  return (
    <div className="grid gap-4 rounded-card border-2 border-primary bg-surface p-6">
      <h2 className="font-display text-3xl">Gem dine reservekoder</h2>
      <p className="text-muted">Mister du telefonen, kan du komme ind med en af disse koder. Hver kode virker én gang. De vises kun nu.</p>
      <ul className="grid grid-cols-2 gap-2 font-mono text-lg" data-no-i18n="">
        {codes.map((c) => <li key={c} className="rounded-lg bg-bg px-3 py-2 text-center">{c}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnGhost} onClick={() => void navigator.clipboard?.writeText(text)}>Kopiér</button>
        <a className={btnGhost} download="banditboard-reservekoder.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>Hent som fil</a>
        <button type="button" className={btnGhost} onClick={() => window.print()}>Print</button>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5" checked={saved} onChange={(e) => setSaved(e.target.checked)} />Jeg har gemt reservekoderne et sikkert sted</label>
      <button type="button" className={btnPrimary} disabled={!saved} onClick={onDone}>Færdig</button>
    </div>
  );
}

/** Kode-dialog, der dukker op, når en farlig handling kræver en frisk kode. */
export function ReauthDialog() {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const show = () => { setDone(false); setOpen(true); };
    window.addEventListener("admin-reauth", show);
    return () => window.removeEventListener("admin-reauth", show);
  }, []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={() => setOpen(false)} className="m-auto w-[min(26rem,92vw)] rounded-card border border-line bg-surface p-0 text-fg backdrop:bg-black/70">
      {open ? (
        <div className="grid gap-4 p-6">
          <div className="flex items-center gap-3">
            <ShieldCheck className="size-6 text-primary" aria-hidden="true" />
            <h2 className="font-display text-2xl">{done ? "Bekræftet" : "Bekræft med din kode"}</h2>
          </div>
          {done ? (
            <>
              <p className="text-muted">Tak. Tryk på knappen igen for at gennemføre ændringen. Du behøver ikke taste koden igen de næste 15 minutter.</p>
              <button type="button" className={btnPrimary} onClick={() => setOpen(false)}>OK</button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">Ændringer af roller, konti, betaling og rabatter kræver en kode fra din godkendelses-app inden for de sidste 15 minutter.</p>
              <UnlockForm compact onDone={() => setDone(true)} />
              <button type="button" className="min-h-11 text-sm text-muted underline" onClick={() => setOpen(false)}>Annullér</button>
            </>
          )}
        </div>
      ) : null}
    </dialog>
  );
}
