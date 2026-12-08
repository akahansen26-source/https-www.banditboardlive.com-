import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { convert, defaultCurrency, money, parseEcb } from "./fx-shared.ts";

const XML = `<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope><Cube><Cube time='2026-12-07'>
<Cube currency='USD' rate='1.0500'/><Cube currency='SEK' rate='11.20'/><Cube currency='DKK' rate='7.4600'/><Cube currency='GBP' rate='0.8400'/><Cube currency='NOK' rate='11.70'/><Cube currency='PLN' rate='4.27'/><Cube currency='CHF' rate='0.94'/></Cube></Cube></gesmes:Envelope>`;

describe("valuta", () => {
  it("læser ECB og omregner til pr. krone", () => {
    const fx = parseEcb(XML)!;
    assert.equal(fx.date, "2026-12-07");
    assert.ok(Math.abs(fx.perDkk.EUR! - 1 / 7.46) < 1e-9);
    assert.ok(Math.abs(fx.perDkk.USD! - 1.05 / 7.46) < 1e-9);
    // 99 kr. ≈ 13,27 €
    assert.ok(Math.abs(convert(9900, "EUR", fx)! - 13.27) < 0.01);
    assert.equal(convert(9900, "DKK", fx), 99);
    assert.equal(parseEcb("<html>fejl</html>"), null);
  });
  it("manglende kurs giver null (vis kroner)", () => {
    assert.equal(convert(9900, "EUR", null), null);
    assert.equal(convert(9900, "USD", { date: "2026-12-07", perDkk: {} }), null);
  });
  it("standardvaluta ud fra sprog, ikke land/IP", () => {
    assert.equal(defaultCurrency(["da-DK"]), "DKK");
    assert.equal(defaultCurrency(["de-DE", "en"]), "EUR");
    assert.equal(defaultCurrency(["en-US"]), "USD");
    assert.equal(defaultCurrency(["en-GB"]), "GBP");
    assert.equal(defaultCurrency(["sv"]), "SEK");
    assert.equal(defaultCurrency(["nb-NO"]), "NOK");
    assert.equal(defaultCurrency(["pl-PL"]), "PLN");
    assert.equal(defaultCurrency(["de-CH"]), "CHF");
  });
  it("formaterer beløb", () => {
    assert.match(money(13.27, "EUR", "da-DK"), /13,27\s€/);
    assert.match(money(1234.4, "SEK", "sv-SE"), /1\s?234\skr/);
  });
});
