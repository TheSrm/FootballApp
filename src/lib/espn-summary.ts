import type { Fixture, FixtureEvent, FixtureStatistics } from "@/lib/types";

type SummaryPlay = {
  id?: string;
  type?: { text?: string; type?: string };
  text?: string;
  shortText?: string;
  clock?: { displayValue?: string };
  scoringPlay?: boolean;
  redCard?: boolean;
  yellowCard?: boolean;
  ownGoal?: boolean;
  penaltyKick?: boolean;
  team?: { displayName?: string };
  participants?: Array<{ athlete?: { displayName?: string } }>;
};

type SummaryStat = { name?: string; displayValue?: string };
type SummaryLineup = {
  team: string;
  formation: string | null;
  starters: Array<{ name: string; number: string | null; position: string | null; formationPlace: number | null }>;
  substitutes: Array<{ name: string; number: string | null }>;
};
type SummaryExtraStatistics = Pick<FixtureStatistics["home"], "saves" | "offsides" | "blockedShots">;
type SummaryData = { events: FixtureEvent[] | null; statistics: { home: SummaryExtraStatistics; away: SummaryExtraStatistics } | null; lineups: SummaryLineup[] | null };

export async function loadSummary(fixture: Fixture): Promise<SummaryData | null> {
  if (fixture.status === "scheduled") return null;
  const eventId = fixture.id.match(/^espn-(\d+)$/)?.[1];
  if (!eventId) return null;
  try {
    const response = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(fixture.competition)}/summary?event=${eventId}`,
      { next: { revalidate: 60 }, signal: AbortSignal.timeout(4000) },
    );
    if (!response.ok) return null;
    const summary = await response.json() as {
      keyEvents?: SummaryPlay[];
      commentary?: Array<{ text?: string; time?: { displayValue?: string }; play?: SummaryPlay }>;
      boxscore?: { teams?: Array<{ team?: { displayName?: string }; homeAway?: string; statistics?: SummaryStat[] }> };
      rosters?: Array<{ team?: { displayName?: string }; formation?: string; roster?: Array<{ athlete?: { displayName?: string }; jersey?: string; starter?: boolean; position?: { abbreviation?: string }; formationPlace?: string }> }>;
    };
    const statValue = (stats: SummaryStat[] | undefined, name: string) => {
      const raw = stats?.find((stat) => stat.name === name)?.displayValue;
      if (raw === undefined) return null;
      const value = Number(raw.replace(/%/g, ""));
      return Number.isFinite(value) ? value : null;
    };
    const homeTeam = summary.boxscore?.teams?.find((team) => team.homeAway === "home" || team.team?.displayName === fixture.home);
    const awayTeam = summary.boxscore?.teams?.find((team) => team.homeAway === "away" || team.team?.displayName === fixture.away);
    const extraStats = homeTeam && awayTeam ? {
      home: { saves: statValue(homeTeam.statistics, "saves"), offsides: statValue(homeTeam.statistics, "offsides"), blockedShots: statValue(homeTeam.statistics, "blockedShots") },
      away: { saves: statValue(awayTeam.statistics, "saves"), offsides: statValue(awayTeam.statistics, "offsides"), blockedShots: statValue(awayTeam.statistics, "blockedShots") },
    } : null;
    const lineups = summary.rosters?.flatMap((roster): SummaryLineup[] => {
      const team = roster.team?.displayName;
      const players = roster.roster ?? [];
      const starters = players.filter((person) => person.starter && person.athlete?.displayName).map((person) => ({
        name: person.athlete!.displayName!,
        number: person.jersey ?? null,
        position: person.position?.abbreviation ?? null,
        formationPlace: person.formationPlace ? Number(person.formationPlace) || null : null,
      }));
      if (!team || starters.length === 0) return [];
      return [{ team, formation: roster.formation ?? null, starters, substitutes: players.filter((person) => !person.starter && person.athlete?.displayName).map((person) => ({ name: person.athlete!.displayName!, number: person.jersey ?? null })) }];
    }) ?? [];
    const plays: Array<{ play: SummaryPlay; source: "key" | "commentary" }> = (summary.keyEvents ?? []).map((play) => ({ play, source: "key" }));
    for (const note of summary.commentary ?? []) {
      if (/\bgoal\b.*\b(disallowed|overturned|ruled out)\b|\b(disallowed|overturned|ruled out)\b.*\bgoal\b/i.test(note.text ?? "")) {
        plays.push({ play: { ...note.play, text: note.text, clock: note.play?.clock ?? note.time }, source: "commentary" });
      }
    }
    let events: FixtureEvent[] | null = null;
    if (plays.length > 0) {
    const parsed = plays.flatMap(({ play, source }): Array<{ event: FixtureEvent; id: string | undefined; source: "key" | "commentary" }> => {
      const type = `${play.type?.text ?? ""} ${play.type?.type ?? ""}`.toLowerCase();
      const text = play.text ?? play.shortText ?? "";
      const disallowedGoal = /\bgoal\b.*\b(disallowed|overturned|ruled out)\b|\b(disallowed|overturned|ruled out)\b.*\bgoal\b/i.test(`${type} ${text}`);
      const missedPenalty = /penalt/i.test(type) && /\b(saved|missed|off target|wide)\b/i.test(`${type} ${text}`);
      const secondYellow = /second yellow|second caution/i.test(text);
      const kind = disallowedGoal
        ? "goal-disallowed"
        : missedPenalty
          ? "penalty-missed"
        : play.scoringPlay || /\b(goal|own goal|penalty - scored)\b/.test(type)
          ? "goal"
          : play.redCard || type.includes("red-card") || type.includes("red card")
            ? "red-card"
            : play.yellowCard || type.includes("yellow-card") || type.includes("yellow card")
              ? "yellow-card"
              : null;
      if (!kind || !play.team?.displayName) return [];
      return [{ id: play.id, source, event: {
        kind,
        minute: play.clock?.displayValue ?? null,
        player: play.participants?.[0]?.athlete?.displayName ?? null,
        assist: kind === "goal" && /\bassisted by\b/i.test(text)
          ? play.participants?.[1]?.athlete?.displayName ?? null
          : null,
        team: play.team.displayName,
        ownGoal: play.ownGoal ?? /own goal/i.test(type),
        penalty: kind === "penalty-missed" || (play.penaltyKick ?? /penalty/i.test(type)),
        secondYellow: kind === "red-card" && secondYellow,
        description: kind === "goal-disallowed" ? text : undefined,
      } }];
    });
    const samePlay = (a: typeof parsed[number], b: typeof parsed[number]) => {
      if (a.event.team !== b.event.team) return false;
      if (a.id && b.id) return a.id === b.id;
      return !!a.event.player && !!b.event.player &&
        normalizeName(a.event.player) === normalizeName(b.event.player) &&
        !!a.event.minute && !!b.event.minute &&
        a.event.minute.trim() === b.event.minute.trim();
    };
    const disallowed = parsed.filter(({ event }) => event.kind === "goal-disallowed");
    const remaining = parsed.filter((item) =>
      item.event.kind !== "goal" || !disallowed.some((other) => samePlay(item, other)),
    );
    const unique: typeof parsed = [];
    for (const item of remaining) {
      if (!unique.some((other) => item.event.kind === other.event.kind &&
        (item.id && other.id ? item.id === other.id : item.source !== other.source && samePlay(item, other)))) {
        unique.push(item);
      }
    }
    events = unique.length ? unique.map(({ event }) => event) : null;
    }
    return { events, statistics: extraStats, lineups: lineups.length ? lineups : null };
  } catch {
    return null;
  }
}

export function mergeStatistics(base: FixtureStatistics | null | undefined, extra: NonNullable<SummaryData["statistics"]>): FixtureStatistics {
  const empty = { possession: null, shots: null, shotsOnTarget: null, corners: null, fouls: null };
  return {
    home: { ...(base?.home ?? empty), ...extra.home },
    away: { ...(base?.away ?? empty), ...extra.away },
  };
}

function normalizeName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").trim();
}
