import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { actionsFor, defaultValues, eventLabels, replayProblem, SPORTS, sportById, summarize, validateEvent } from "./engine.ts";
import { popupFor, signalsFor } from "./signals.ts";
import type { MatchEvent, Participant } from "./types.ts";

const AB: Participant[] = [{ id: "a", name: "Hjemme" }, { id: "b", name: "Ude" }];
const mk = (sportId: string, parts = AB) => ({ sportId, rules: defaultValues(sportById(sportId)!), participants: parts });
let seq = 0;
const ev = (type: string, side?: string, data?: Record<string, unknown>, at = 1_000_000 + seq * 1000): MatchEvent => ({ id: `e${++seq}`, seq, at, type, side, data });

describe("skærmsignaler", () => {
  it("alle sportsgrene har signaler med unikke id'er og 'Egen besked'", () => {
    for (const s of SPORTS) {
      const list = signalsFor(s);
      assert.ok(list.length >= 2, s.id);
      assert.equal(new Set(list.map((x) => x.id)).size, list.length, `dubletter i ${s.id}`);
      assert.equal(list.at(-1)!.id, "custom");
      assert.ok(actionsFor(mk(s.id), []).some((a) => a.type === "signal"), s.id);
    }
  });

  it("signaler ændrer ikke stillingen og forstyrrer ikke reglerne", () => {
    const m = mk("fodbold");
    seq = 0;
    const events: MatchEvent[] = [];
    const push = (e: MatchEvent) => { assert.equal(validateEvent(m, events, e), null, e.type); events.push(e); };
    push(ev("start"));
    push(ev("signal", undefined, { id: "review" }));
    push(ev("goal", "a"));
    const s = summarize(m, events, 1_000_000 + 10_000);
    assert.equal(s.scores.find((x) => x.id === "a")!.main, "1");
    assert.equal(s.track?.id, "review");
    assert.equal(replayProblem(m, events), null);
    push(ev("signal", undefined, { id: "review_done", note: "Mål godkendt" }));
    assert.equal(summarize(m, events).track, undefined);
    assert.ok(summarize(m, events).feed.some((f) => f.kind === "signal" && f.text.includes("Mål godkendt")));
  });

  it("validerer ukendt signal, manglende side og manglende tekst", () => {
    const m = mk("fodbold");
    assert.match(validateEvent(m, [], ev("signal", undefined, { id: "findes-ikke" }))!, /Ukendt/);
    assert.match(validateEvent(m, [], ev("signal", undefined, { id: "offside" }))!, /hold/);
    assert.match(validateEvent(m, [], ev("signal", undefined, { id: "custom" }))!, /teksten/);
    assert.equal(validateEvent(m, [], ev("signal", undefined, { id: "custom", note: "Velkommen!" })), null);
  });

  it("motorsport: gult flag og safety car bliver stående, grønt flag fjerner dem", () => {
    const parts = [{ id: "a", name: "Bil 1" }, { id: "b", name: "Bil 2" }, { id: "c", name: "Bil 3" }];
    const m = mk("motorsport", parts);
    seq = 0;
    const events = [ev("start"), ev("signal", undefined, { id: "yellow" }), ev("signal", undefined, { id: "sc" })];
    assert.equal(summarize(m, events).track?.id, "sc");
    events.push(ev("signal", undefined, { id: "green" }));
    assert.equal(summarize(m, events).track, undefined);
    // feltkonkurrence: blåt flag vælger deltager i dialogen
    const blue = actionsFor(m, events).find((a) => a.type === "signal" && a.preset?.id === "blue")!;
    assert.equal(blue.side, false);
    assert.equal(blue.fields?.[0]?.kind, "side");
  });

  it("pop-up: signal og gult kort vises i 7 sekunder, ikke annullerede", () => {
    const sport = sportById("fodbold")!;
    const m = mk("fodbold");
    seq = 0;
    const events = [ev("start", undefined, undefined, 1000), ev("yellow", "a", undefined, 5000)];
    events[1].player = "Hansen";
    let s = summarize(m, events, 6000);
    const p = popupFor(sport, events, s, 6000)!;
    assert.equal(p.title, "Gult kort");
    assert.equal(p.visual, "card");
    assert.equal(popupFor(sport, events, s, 5000 + 8000), null);
    events.push(ev("signal", "b", { id: "offside" }, 9000));
    s = summarize(m, events, 9500);
    assert.equal(popupFor(sport, events, s, 9500)!.title, "Offside");
    events[2].voided = { at: 9600, reason: "fejl" };
    s = summarize(m, events, 9700);
    assert.equal(popupFor(sport, events, s, 9700)!.title, "Gult kort");
  });

  it("hændelsesloggen kender signalernes navne", () => {
    const l = eventLabels(mk("motorsport", [{ id: "a", name: "A" }, { id: "b", name: "B" }]), []);
    assert.equal(l["signal:sc"], "🚗 Safety car");
  });
});
