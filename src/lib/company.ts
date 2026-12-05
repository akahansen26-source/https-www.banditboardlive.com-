/** Firmaoplysninger, der kan udfyldes efterhånden. Tomme felter vises ikke. */
export type CompanyInfo = {
  /** Firmanavn, fx "BanditBoard Live ApS". */
  name: string;
  /** Kontaktperson. */
  contactName: string;
  address: string;
  postalCode: string;
  city: string;
  country: string;
  /** CVR- eller momsnummer. */
  cvr: string;
  /** EAN-nummer (til fakturaer til det offentlige). */
  ean: string;
  /** Fx "Telefontid hverdage 10-16". */
  hours: string;
  /** Fri tekst, fx bank eller "Momsregistreret". */
  note: string;
};

export const COMPANY_FIELDS: { key: keyof CompanyInfo; label: string; max: number; placeholder: string }[] = [
  { key: "name", label: "Firmanavn", max: 120, placeholder: "BanditBoard Live ApS" },
  { key: "contactName", label: "Kontaktperson", max: 80, placeholder: "Fornavn Efternavn" },
  { key: "address", label: "Adresse", max: 120, placeholder: "Vejnavn 1" },
  { key: "postalCode", label: "Postnummer", max: 12, placeholder: "2770" },
  { key: "city", label: "By", max: 60, placeholder: "Kastrup" },
  { key: "country", label: "Land", max: 60, placeholder: "Danmark" },
  { key: "cvr", label: "CVR-nummer", max: 20, placeholder: "12345678" },
  { key: "ean", label: "EAN-nummer (valgfrit)", max: 20, placeholder: "5790000000000" },
  { key: "hours", label: "Åbnings- eller telefontid", max: 120, placeholder: "Hverdage 10-16" },
  { key: "note", label: "Ekstra linje (valgfri)", max: 200, placeholder: "Fx bank eller momsregistrering" },
];

export const EMPTY_COMPANY: CompanyInfo = {
  name: "", contactName: "", address: "", postalCode: "", city: "", country: "", cvr: "", ean: "", hours: "", note: "",
};

function clean(value: unknown, max: number) {
  // eslint-disable-next-line no-control-regex -- fjern usynlige kontroltegn
  return String(value ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Læs gemte firmaoplysninger (JSON) eller et input og ryd op. */
export function parseCompany(raw: unknown): CompanyInfo {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      obj = {};
    }
  }
  const o = (obj && typeof obj === "object" ? obj : {}) as Record<string, unknown>;
  const out = { ...EMPTY_COMPANY };
  for (const f of COMPANY_FIELDS) out[f.key] = clean(o[f.key], f.max);
  return out;
}

/** Tjek CVR/EAN: kun cifre (og evt. landekode foran CVR). Kaster en fejl med en forståelig besked. */
export function validateCompany(c: CompanyInfo): CompanyInfo {
  const cvr = c.cvr.replace(/[\s.-]/g, "").toUpperCase();
  if (cvr && !/^(DK)?\d{8}$/.test(cvr) && !/^[A-Z]{2}[A-Z0-9]{4,14}$/.test(cvr)) {
    throw new Error("CVR-nummeret skal være 8 cifre (eller et udenlandsk momsnummer med landekode, fx SE123456789001).");
  }
  const ean = c.ean.replace(/\s/g, "");
  if (ean && !/^\d{13}$/.test(ean)) throw new Error("EAN-nummeret skal være 13 cifre.");
  return { ...c, cvr: cvr.replace(/^DK(?=\d{8}$)/, ""), ean };
}

/** Postnummer og by på én linje. */
export function companyCityLine(c: CompanyInfo) {
  return [c.postalCode, c.city].filter(Boolean).join(" ");
}

export function hasCompanyInfo(c: CompanyInfo) {
  return Object.values(c).some(Boolean);
}
