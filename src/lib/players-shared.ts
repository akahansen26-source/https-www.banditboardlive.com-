/** Landsdækkende spillerkartotek – typer, der deles mellem side og server. */
export type PlayerCard = {
  id: string;
  first: string;
  last: string;
  club: string;
  sponsor: string;
  region: string;
  country: string;
  /** Adresse til fotoet (tom = intet foto) */
  photo: string;
  /** Antal steder, spilleren er tilknyttet */
  venues: number;
};

export type MyPlayer = {
  profile: (PlayerCard & { visible: boolean; hidden: boolean }) | null;
  venues: { id: string; name: string; addedAt: string }[];
};

export type PlayerInput = {
  first: string;
  last: string;
  club: string;
  sponsor: string;
  region: string;
  country: string;
  visible: boolean;
  /** data-URL, "" = fjern, undefined = uændret */
  photo?: string;
};

export const playerName = (p: { first: string; last: string }) => `${p.first} ${p.last}`.trim();
