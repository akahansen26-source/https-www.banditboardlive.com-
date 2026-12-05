import type { BillingPublic } from "@/lib/billing-shared";

/** Viser administratorer, at betaling er skjult, og om Stripe står i testtilstand. */
export function BillingNotice({ info }: { info: BillingPublic }) {
  const showNone = info.admin && info.stripe === "none";
  if (!info.previewOnly && !showNone && info.stripe !== "test") return null;
  return (
    <div className="mb-6 grid gap-1 rounded-xl border border-primary/50 bg-surface px-4 py-3 text-sm">
      {info.previewOnly ? (
        <p><b>Kun synlig for administratorer.</b> Betaling er slået fra, så andre kan ikke se eller åbne siden.</p>
      ) : null}
      {showNone ? (
        <p>Stripe er ikke sat op endnu. Du kan klikke flowet igennem med en testbetaling uden kort.</p>
      ) : null}
      {info.stripe === "test" ? (
        <p>Testtilstand: betal med kortnummer 4242 4242 4242 4242, en dato i fremtiden og en vilkårlig kode. Der trækkes ingen penge.</p>
      ) : null}
    </div>
  );
}
