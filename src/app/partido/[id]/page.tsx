import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentPlayer } from "@/lib/auth";
import { competitionName } from "@/lib/competitions";
import { getFixtures, getGroupById, getGroupBySlug } from "@/lib/db";
import { formatKickoff } from "@/lib/format";
import type { Fixture, FixtureEvent, FixtureStatistics } from "@/lib/types";

export const metadata: Metadata = { title: "Partido · La Porra" };

const STAT_ROWS = [
  { key: "possession", label: "Posesión", percent: true },
  { key: "shots", label: "Tiros", percent: false },
  { key: "shotsOnTarget", label: "Tiros a puerta", percent: false },
  { key: "corners", label: "Córners", percent: false },
  { key: "fouls", label: "Faltas", percent: false },
  { key: "saves", label: "Paradas", percent: false },
  { key: "offsides", label: "Fueras de juego", percent: false },
  { key: "blockedShots", label: "Tiros bloqueados", percent: false },
] as const;

export default async function MatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ g?: string }>;
}) {
  const [{ id }, query, fixtures, player] = await Promise.all([
    params,
    searchParams,
    getFixtures(),
    getCurrentPlayer(),
  ]);
  const fixture = fixtures.find((item) => item.id === id);
  if (!fixture) notFound();

  const [group, summary] = await Promise.all([
    query.g
      ? getGroupBySlug(query.g)
      : player
        ? getGroupById(player.groupId)
        : Promise.resolve(null),
    loadSummary(fixture),
  ]);
  const backHref = group ? `/g/${group.slug}` : "/";
  const status = matchStatus(fixture);
  const events = summary?.events ?? fixture.events ?? [];
  const statistics = summary?.statistics ? mergeStatistics(fixture.statistics, summary.statistics) : fixture.statistics;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-14 pt-7">
      <header className="flex items-center justify-between border-b border-ink/20 pb-2">
        <Link href={backHref} className="eyebrow transition hover:text-ink">← Volver a la liga</Link>
        <span className="eyebrow">{competitionName(fixture.competition)}</span>
      </header>

      <section className="border-b border-rule py-8 text-center sm:py-10">
        <p className="eyebrow">{matchdayName(fixture)}</p>
        <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
          <Team name={fixture.home} logo={fixture.homeLogo} />
          <p className="whitespace-nowrap font-mono text-[32px] font-bold tabular-nums tracking-tight sm:text-[42px]">
            {fixture.homeScore ?? "–"}<span className="px-1 text-ink-faint">:</span>{fixture.awayScore ?? "–"}
          </p>
          <Team name={fixture.away} logo={fixture.awayLogo} />
        </div>
        <p className={`mt-5 text-[12px] ${fixture.status === "live" ? "font-semibold text-signal" : "text-ink-soft"}`}>
          {status}
        </p>
      </section>

      <section className="border-b border-rule py-6">
        <div className="flex items-baseline justify-between gap-3 border-b border-ink/20 pb-2">
          <h2 className="font-display text-[21px]">Estadísticas</h2>
          <span className="eyebrow">{statisticsLabel(fixture)}</span>
        </div>
        {statistics ? (
          <div className="mt-4 space-y-4">
            {STAT_ROWS.map((stat) => (
              <StatisticRow key={stat.key} statistics={statistics} stat={stat} />
            ))}
          </div>
        ) : (
          <p className="py-5 text-center text-[13px] leading-relaxed text-ink-faint">
            {fixture.status === "scheduled"
              ? "Las estadísticas aparecerán cuando empiece el partido."
              : "ESPN todavía no ha publicado estadísticas para este partido."}
          </p>
        )}
      </section>

      {summary?.lineups ? (
        <section className="border-t border-rule py-6">
          <div className="flex items-baseline justify-between gap-3 border-b border-ink/20 pb-2">
            <h2 className="font-display text-[21px]">Alineaciones</h2>
            <span className="eyebrow">ESPN</span>
          </div>
          <div className="grid grid-cols-2 gap-5 pt-4">
            {summary.lineups.map((lineup) => (
              <div key={lineup.team} className="min-w-0">
                <h3 className="truncate text-[12px] font-semibold">{lineup.team}</h3>
                {lineup.formation ? <p className="mt-1 text-[11px] text-ink-faint">{lineup.formation}</p> : null}
                <p className="eyebrow mt-4">Titulares</p>
                <ul className="mt-2 space-y-1.5 text-[12px]">
                  {lineup.starters.map((person) => <li key={`${person.number}-${person.name}`} className="flex gap-2"><span className="w-5 shrink-0 font-mono text-ink-faint">{person.number ?? "·"}</span><span className="min-w-0 truncate">{person.name}</span></li>)}
                </ul>
                {lineup.substitutes.length ? <><p className="eyebrow mt-4">Suplentes</p><ul className="mt-2 space-y-1.5 text-[12px]">{lineup.substitutes.map((person) => <li key={`${person.number}-${person.name}`} className="flex gap-2"><span className="w-5 shrink-0 font-mono text-ink-faint">{person.number ?? "·"}</span><span className="min-w-0 truncate">{person.name}</span></li>)}</ul></> : null}
              </div>
            ))}
          </div>
        </section>
      ) : fixture.status !== "scheduled" ? (
        <section className="border-t border-rule py-6"><h2 className="font-display text-[21px]">Alineaciones</h2><p className="mt-3 text-[13px] text-ink-faint">ESPN no ha publicado las alineaciones de este partido.</p></section>
      ) : null}

      <section className="py-6">
        <div className="flex items-baseline justify-between gap-3 border-b border-ink/20 pb-2">
          <h2 className="font-display text-[21px]">Goles y tarjetas</h2>
          <span className="eyebrow">{events.length} eventos</span>
        </div>
        {events.length ? (
          <ol className="mt-2">
            {events.map((event, index) => {
              const homeEvent = event.team === fixture.home;
              return (
                <li key={`${event.kind}-${event.minute}-${index}`} className="grid grid-cols-[1fr_3rem_1fr] items-center border-b border-rule/60 py-2.5 text-[12px]">
                  <span className={`flex min-w-0 items-center gap-2 ${homeEvent ? "justify-end text-right" : "invisible"}`}>
                    {homeEvent ? <EventDescription event={event} /> : null}
                  </span>
                  <time className="text-center font-mono text-[11px] tabular-nums text-ink-faint">
                    {event.minute ?? "–"}
                  </time>
                  <span className={`flex min-w-0 items-center gap-2 ${!homeEvent ? "text-left" : "invisible"}`}>
                    {!homeEvent ? <EventDescription event={event} /> : null}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="py-5 text-center text-[13px] text-ink-faint">
            {fixture.status === "scheduled" ? "Los eventos aparecerán durante el partido." : "No hay goles ni tarjetas registrados."}
          </p>
        )}
      </section>
    </main>
  );
}

function Team({ name, logo }: { name: string; logo: string | null }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2">
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" width={48} height={48} className="size-10 object-contain sm:size-12" />
      ) : null}
      <span className="max-w-full text-[12px] font-semibold leading-tight sm:text-[14px]">{name}</span>
    </div>
  );
}

function StatisticRow({
  statistics,
  stat,
}: {
  statistics: FixtureStatistics;
  stat: (typeof STAT_ROWS)[number];
}) {
  const home = statistics.home[stat.key] ?? null;
  const away = statistics.away[stat.key] ?? null;
  if (home === null && away === null) return null;
  const total = (home ?? 0) + (away ?? 0);
  const homeShare = total > 0 ? ((home ?? 0) / total) * 100 : 50;
  const awayShare = total > 0 ? ((away ?? 0) / total) * 100 : 50;
  const format = (value: number | null) => value === null
    ? "–"
    : `${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })}${stat.percent ? "%" : ""}`;

  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-3 text-[12px]">
        <span className="font-mono font-semibold tabular-nums">{format(home)}</span>
        <span className="text-center text-ink-soft">{stat.label}</span>
        <span className="text-right font-mono font-semibold tabular-nums">{format(away)}</span>
      </div>
      {home !== null && away !== null ? (
        <div aria-hidden="true" className="mt-1.5 flex h-1 overflow-hidden rounded-full bg-rule">
          <span className="bg-ink" style={{ width: `${homeShare}%` }} />
          <span className="bg-signal" style={{ width: `${awayShare}%` }} />
        </div>
      ) : null}
    </div>
  );
}

function EventDescription({ event }: { event: NonNullable<Fixture["events"]>[number] }) {
  const eventLabel = event.kind === "goal-disallowed"
    ? "Gol anulado"
    : event.kind === "penalty-missed"
      ? "Penalti fallado"
      : event.secondYellow
        ? "Expulsión por doble amarilla"
        : event.kind === "red-card"
          ? "Tarjeta roja"
          : event.kind === "yellow-card"
            ? "Tarjeta amarilla"
            : event.penalty
              ? "Penalti marcado"
              : "Gol";
  const player = event.player ?? (event.kind === "red-card" ? "Expulsión" : "");
  return (
    <>
      <span className="inline-flex shrink-0 items-center gap-0.5" role="img" aria-label={eventLabel} title={eventLabel}>
        {event.kind === "penalty-missed" ? (
          <PenaltyGoalIcon missed />
        ) : event.kind === "goal" && event.penalty ? (
          <PenaltyGoalIcon />
        ) : event.kind === "goal" || event.kind === "goal-disallowed" ? (
          <FootballEventIcon
            crossed={event.kind !== "goal"}
            penalty={event.penalty}
          />
        ) : null}
        {event.secondYellow ? (
          <>
            <span className="h-3.5 w-2 rounded-[1px] bg-[#e1b844]" />
            <span className="h-3.5 w-2 rounded-[1px] bg-[#e1b844]" />
          </>
        ) : event.kind === "red-card" ? (
          <span className="h-3.5 w-2.5 rounded-[1px] bg-signal" />
        ) : event.kind === "yellow-card" ? (
          <span className="h-3.5 w-2.5 rounded-[1px] bg-[#e1b844]" />
        ) : null}
      </span>
      <span className="sr-only">{eventLabel}: </span>
      <span className="min-w-0">
        <span className="block truncate">{player}{event.ownGoal ? " · p.p." : ""}</span>
        {event.assist ? (
          <span className="block truncate text-[10px] leading-tight text-ink-faint">Asist. {event.assist}</span>
        ) : null}
      </span>
    </>
  );
}

function FootballEventIcon({ crossed, penalty }: { crossed: boolean; penalty: boolean }) {
  return (
    <svg
      viewBox="-1 -1 26 26"
      className="size-[18px] shrink-0 overflow-visible text-ink-soft"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2m1 3.3 1.35-.95c1.82.56 3.37 1.76 4.38 3.34l-.39 1.34-1.35.46L13 6.7zm-3.35-.95L11 5.3v1.4L7.01 9.49l-1.35-.46-.39-1.34c1.01-1.57 2.56-2.77 4.38-3.34M7.08 17.11l-1.14.1C4.73 15.81 4 13.99 4 12c0-.12.01-.23.02-.35l1-.73 1.38.48 1.46 4.34zm7.42 2.48c-.79.26-1.63.41-2.5.41s-1.71-.15-2.5-.41l-.69-1.49.64-1.1h5.11l.64 1.11zM14.27 15H9.73l-1.35-4.02L12 8.44l3.63 2.54zm3.79 2.21-1.14-.1-.79-1.37 1.46-4.34 1.39-.47 1 .73c.01.11.02.22.02.34 0 1.99-.73 3.81-1.94 5.21"
        fill={crossed ? "var(--color-signal, #bd3f2a)" : "currentColor"}
      />
      {crossed ? <path d="m5 19 14-14" stroke="var(--color-signal, #bd3f2a)" strokeWidth="2" /> : null}
      {penalty ? (
        <>
          <circle cx="15.5" cy="15.5" r="4" fill="var(--color-paper, #fff)" />
          <text x="15.5" y="17" textAnchor="middle" fontSize="5.2" fontWeight="700" fill="currentColor">P</text>
        </>
      ) : null}
    </svg>
  );
}

function PenaltyGoalIcon({ missed = false }: { missed?: boolean }) {
  const iconColor = missed ? "var(--color-signal, #bd3f2a)" : "currentColor";
  return (
    <svg
      viewBox="0 0 26 26"
      className="size-5 shrink-0 text-ink-soft"
      fill="none"
      aria-hidden="true"
    >
      <g transform="translate(0 -1.5) scale(1 1.15)">
        <path d="M7.375 16.5077V10.252C7.375 10.0862 7.44078 9.92726 7.55792 9.80998C7.67506 9.6927 7.83399 9.62671 7.99976 9.62651H17.9995C18.1653 9.62671 18.3242 9.6927 18.4413 9.80998C18.5584 9.92726 18.6243 10.0862 18.6243 10.252V16.5077H20.5V10.252C20.4996 9.58894 20.2362 8.95313 19.7675 8.48407C19.2989 8.015 18.6633 7.75099 18.0002 7.75H7.99976C7.3367 7.75099 6.70111 8.015 6.23247 8.48407C5.76382 8.95313 5.5004 9.58894 5.5 10.252V16.5077H7.375Z" fill={iconColor} />
        {missed ? (
          <path d="M15.0603 17.1813L13.7553 15.8748L15.0588 14.5697C15.1684 14.451 15.2278 14.2946 15.2246 14.1331C15.2214 13.9716 15.1559 13.8175 15.0417 13.7033C14.9275 13.589 14.7736 13.5233 14.6121 13.52C14.4506 13.5167 14.294 13.576 14.1753 13.6855L12.8717 14.9905L11.5683 13.6855C11.4495 13.576 11.293 13.5167 11.1315 13.52C10.97 13.5233 10.816 13.589 10.7018 13.7033C10.5876 13.8175 10.5221 13.9716 10.5189 14.1331C10.5158 14.2946 10.5752 14.451 10.6848 14.5697L11.9883 15.8762L10.6833 17.1813C10.5958 17.2688 10.5363 17.3803 10.5122 17.5017C10.488 17.6231 10.5004 17.749 10.5478 17.8633C10.5951 17.9777 10.6753 18.0754 10.7782 18.1443C10.881 18.2131 11.002 18.2499 11.1257 18.25C11.2078 18.2502 11.289 18.234 11.3647 18.2024C11.4405 18.1709 11.5091 18.1246 11.5668 18.0663L12.8717 16.7613L14.1767 18.0663C14.2347 18.1244 14.3035 18.1706 14.3793 18.2021C14.4551 18.2336 14.5364 18.2498 14.6185 18.2498C14.7006 18.2498 14.7819 18.2336 14.8577 18.2021C14.9335 18.1706 15.0024 18.1244 15.0603 18.0663C15.1775 17.9488 15.2434 17.7897 15.2434 17.6237C15.2434 17.4578 15.1775 17.2987 15.0603 17.1813Z" fill={iconColor} />
        ) : null}
      </g>
    </svg>
  );
}

type SummaryPlay = {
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
  starters: Array<{ name: string; number: string | null }>;
  substitutes: Array<{ name: string; number: string | null }>;
};
type SummaryExtraStatistics = Pick<FixtureStatistics["home"], "saves" | "offsides" | "blockedShots">;
type SummaryData = { events: FixtureEvent[] | null; statistics: { home: SummaryExtraStatistics; away: SummaryExtraStatistics } | null; lineups: SummaryLineup[] | null };

async function loadSummary(fixture: Fixture): Promise<SummaryData | null> {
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
      rosters?: Array<{ team?: { displayName?: string }; formation?: string; roster?: Array<{ athlete?: { displayName?: string }; jersey?: string; starter?: boolean }> }>;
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
      const starters = players.filter((person) => person.starter && person.athlete?.displayName).map((person) => ({ name: person.athlete!.displayName!, number: person.jersey ?? null }));
      if (!team || starters.length === 0) return [];
      return [{ team, formation: roster.formation ?? null, starters, substitutes: players.filter((person) => !person.starter && person.athlete?.displayName).map((person) => ({ name: person.athlete!.displayName!, number: person.jersey ?? null })) }];
    }) ?? [];
    const plays = [...(summary.keyEvents ?? [])];
    for (const note of summary.commentary ?? []) {
      if (/\bgoal\b.*\b(disallowed|overturned|ruled out)\b|\b(disallowed|overturned|ruled out)\b.*\bgoal\b/i.test(note.text ?? "")) {
        plays.push({ ...note.play, text: note.text, clock: note.play?.clock ?? note.time });
      }
    }
    let events: FixtureEvent[] | null = null;
    if (plays.length > 0) {
    events = plays.flatMap((play): FixtureEvent[] => {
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
      return [{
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
      }];
    });
    const disallowed = events.filter((event) => event.kind === "goal-disallowed");
    const withoutOverturnedGoalDuplicates = events.filter((event) =>
      event.kind !== "goal" || !disallowed.some((overturned) =>
        overturned.team === event.team &&
        ((overturned.player && event.player && normalizeName(overturned.player) === normalizeName(event.player)) ||
          (overturned.minute !== null && event.minute !== null && minuteNumber(overturned.minute) === minuteNumber(event.minute))),
      ),
    );
    const deduplicated = new Map(withoutOverturnedGoalDuplicates.map((event) => [
      `${event.kind}|${event.minute}|${event.team}|${event.player ?? ""}`,
      event,
    ]));
    events = [...deduplicated.values()];
    }
    return { events, statistics: extraStats, lineups: lineups.length ? lineups : null };
  } catch {
    return null;
  }
}

function mergeStatistics(base: FixtureStatistics | null | undefined, extra: NonNullable<SummaryData["statistics"]>): FixtureStatistics {
  const empty = { possession: null, shots: null, shotsOnTarget: null, corners: null, fouls: null };
  return {
    home: { ...(base?.home ?? empty), ...extra.home },
    away: { ...(base?.away ?? empty), ...extra.away },
  };
}

function normalizeName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").trim();
}

function minuteNumber(minute: string | null): number | null {
  const value = minute?.match(/\d+/)?.[0];
  return value ? Number(value) : null;
}

function matchdayName(fixture: Fixture): string {
  if (fixture.stage !== "league-phase") {
    const labels: Record<string, string> = {
      "knockout-round-playoffs": "Playoff",
      "round-of-16": "Octavos",
      quarterfinals: "Cuartos",
      semifinals: "Semifinal",
      final: "Final",
    };
    const stage = labels[fixture.stage] ?? fixture.stage;
    return fixture.leg ? `${stage} · ${fixture.leg === 1 ? "Ida" : "Vuelta"}` : stage;
  }
  return `Jornada ${fixture.matchday}`;
}

function matchStatus(fixture: Fixture): string {
  if (fixture.status === "finished") return "Finalizado";
  if (fixture.status === "live") {
    return ["En directo", fixture.livePhase, fixture.liveClock].filter(Boolean).join(" · ");
  }
  return formatKickoff(fixture.kickoff);
}

function statisticsLabel(fixture: Fixture): string {
  if (fixture.status === "scheduled") return "Pendiente";
  if (fixture.status === "finished") return "Final";
  if (fixture.livePhase === "Descanso") return "En directo · descanso";
  return fixture.liveClock ? `En directo · ${fixture.liveClock}` : "En directo";
}
