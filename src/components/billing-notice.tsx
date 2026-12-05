import type { BillingPublic } from "@/lib/billing-shared";

/** Viser administratorer, at betaling er skjult, og om Revolut står i testtilstand. */
export function BillingNotice({ info }: { info: BillingPublic }) {
  const showNone = info.admin && info.provider === "none";
  if (!info.previewOnly && !showNone && info.provider !== "sandbox") return null;
  return (
    <div className="mb-6 grid gap-1 rounded-xl border border-primary/50 bg-surface px-4 py-3 text-sm">
      {info.previewOnly ? (
        <p><b>Kun synlig for administratorer.</b> Betaling er slået fra, så andre kan ikke se eller åbne siden.</p>
      ) : null}
      {showNone ? (
        <p>Revolut er ikke sat op endnu. Du kan klikke flowet igennem med en testbetaling uden kort.</p>
      ) : null}
      {info.provider === "sandbox" ? (
        <p>Testtilstand (Revolut sandbox): betal med et af Revoluts testkort. Der trækkes ingen penge.</p>
      ) : null}
    </div>
  );
}
