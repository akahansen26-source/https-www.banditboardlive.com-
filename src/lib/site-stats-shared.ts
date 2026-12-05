export const LANG_COUNT = 8;

export type SiteStats = {
  matchesToday: number;
  matchesWeek: number;
  matchesTotal: number;
  players: number;
  venues: number;
  tournaments: number;
  sports: number;
  languages: number;
  liveNow: number;
  updatedAt: string;
};
