import { getSql } from "@/lib/db";
import { cacheGet, cacheSet } from "@/lib/cache.server";
import { SPORTS } from "@/lib/sports/catalog";
import { LANG_COUNT, type SiteStats } from "@/lib/site-stats-shared";

/**
 * Rigtige tal til forsiden: kampe fra alle scoreboards (historikken i hver tavle),
 * kampe fra sportsmodulet og gæsteturneringen. Regnes højst hvert 5. minut.
 */

const TZ = "Europe/Copenhagen";

/** Midnat i dag og mandag i denne uge, dansk tid, som millisekunder. */
function dayAndWeekStart(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(now).map((p) => [p.type, p.value]),
  );
  const sinceMidnight = (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000 + now.getMilliseconds();
  const today = now.getTime() - sinceMidnight;
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(String(parts.weekday));
  // Omkring skift til/fra sommertid kan der være en times forskel – det er godt nok til en tæller.
  return { today, week: today - Math.max(0, weekday) * 86400000 };
}

async function compute(): Promise<SiteStats> {
  const sql = await getSql();
  const { today, week } = dayAndWeekStart();
  let matchesToday = 0;
  let matchesWeek = 0;
  let matchesTotal = 0;
  let players = 0;
  const boardTournaments = new Set<string>();
  let liveNow = 0;

  const boards = await sql<{ user_id: string; state: string; updated_at: string | Date }>`
    select b.user_id, b.state, b.updated_at from board_state b
    join profiles p on p.user_id = b.user_id where p.active = true
  `;
  for (const b of boards) {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(b.state) as Record<string, unknown>;
    } catch {
      continue;
    }
    const history = Array.isArray(data.history) ? (data.history as Record<string, unknown>[]) : [];
    for (const h of history) {
      const at = Number(h?.at);
      if (!Number.isFinite(at)) continue;
      matchesTotal++;
      if (at >= today) matchesToday++;
      if (at >= week) matchesWeek++;
      const tour = typeof h.tour === "string" ? h.tour.trim().toLowerCase() : "";
      if (tour) boardTournaments.add(`${b.user_id}:${tour}`);
    }
    if (Array.isArray(data.players)) players += data.players.length;
    const updated = new Date(b.updated_at).getTime();
    const game = data.game as Record<string, unknown> | null | undefined;
    if (game && !game.over && Date.now() - updated < 15 * 60 * 1000) liveNow++;
  }

  const sport = await sql<{ total: number; today: number; week: number }>`
    select count(*)::int as total,
      count(*) filter (where finished_at >= to_timestamp(${today / 1000}))::int as today,
      count(*) filter (where finished_at >= to_timestamp(${week / 1000}))::int as week
    from sport_matches where finished_at is not null
  `;
  const hist = await sql<{ total: number; today: number; week: number }>`
    select count(*)::int as total,
      count(*) filter (where played_at >= to_timestamp(${today / 1000}))::int as today,
      count(*) filter (where played_at >= to_timestamp(${week / 1000}))::int as week
    from match_history
  `;
  const tours = await sql<{ n: number }>`select count(*)::int as n from sport_tournaments`;
  const guests = await sql<{ n: number }>`select count(*)::int as n from tournament_players`;
  const venues = await sql<{ n: number }>`
    select count(*)::int as n from profiles
    where active = true and account_status = 'approved' and role not in ('gaest')
  `;

  return {
    matchesToday: matchesToday + Number(sport[0]?.today ?? 0) + Number(hist[0]?.today ?? 0),
    matchesWeek: matchesWeek + Number(sport[0]?.week ?? 0) + Number(hist[0]?.week ?? 0),
    matchesTotal: matchesTotal + Number(sport[0]?.total ?? 0) + Number(hist[0]?.total ?? 0),
    players: players + Number(guests[0]?.n ?? 0),
    venues: Number(venues[0]?.n ?? 0),
    tournaments: boardTournaments.size + Number(tours[0]?.n ?? 0),
    sports: SPORTS.length,
    languages: LANG_COUNT,
    liveNow,
    updatedAt: new Date().toISOString(),
  };
}

export async function siteStats(): Promise<SiteStats> {
  const cached = await cacheGet("public:site-stats", 60);
  if (cached) {
    try {
      return JSON.parse(cached) as SiteStats;
    } catch {
      /* regn igen */
    }
  }
  const stats = await compute();
  await cacheSet("public:site-stats", JSON.stringify(stats), 300, 60);
  return stats;
}
