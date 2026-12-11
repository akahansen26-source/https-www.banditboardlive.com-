import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseKr, parseSpecs, slugify, specsText } from "./shop-shared.ts";

describe("butik", () => {
  it("læser priser skrevet på dansk", () => {
    assert.equal(parseKr("2.499"), 249900);
    assert.equal(parseKr("2.499,95"), 249995);
    assert.equal(parseKr("2499"), 249900);
    assert.equal(parseKr("2499.5"), 249950);
    assert.equal(parseKr("1.234.567"), 123456700);
    assert.equal(parseKr("199 kr."), 19900);
    assert.equal(parseKr(""), null);
    assert.ok(Number.isNaN(parseKr("abc")));
  });
  it("laver pæne adresser", () => {
    assert.equal(slugify('BanditBoard Touch 21,5"'), "banditboard-touch-21-5");
    assert.equal(slugify("Rød æblekasse på Ø"), "roed-aeblekasse-paa-oe");
  });
  it("specifikationer frem og tilbage", () => {
    const s = parseSpecs("RAM: 4 GB\n\nSkærm: 21,5\": IPS\nGaranti");
    assert.deepEqual(s, [["RAM", "4 GB"], ["Skærm", "21,5\": IPS"], ["Garanti", ""]]);
    assert.equal(specsText(s), "RAM: 4 GB\nSkærm: 21,5\": IPS\nGaranti");
  });
});
