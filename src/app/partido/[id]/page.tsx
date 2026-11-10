import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentPlayer } from "@/lib/auth";
import { competitionName } from "@/lib/competitions";
import { getFixtures, getGroupById, getGroupBySlug } from "@/lib/db";
import { formatKickoff } from "@/lib/format";
import type { Fixture, FixtureStatistics } from "@/lib/types";

export const metadata: Metadata = { title: "Partido · La Porra" };

const STAT_ROWS = [
  { key: "possession", label: "Posesión", percent: true },
  { key: "shots", label: "Tiros", percent: false },
  { key: "shotsOnTarget", label: "Tiros a puerta", percent: false },
  { key: "corners", label: "Córners", percent: false },
  { key: "fouls", label: "Faltas", percent: false },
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

  const group = query.g
    ? await getGroupBySlug(query.g)
    : player
      ? await getGroupById(player.groupId)
      : null;
  const backHref = group ? `/g/${group.slug}` : "/";
  const status = matchStatus(fixture);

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
        {fixture.statistics ? (
          <div className="mt-4 space-y-4">
            {STAT_ROWS.map((stat) => (
              <StatisticRow key={stat.key} statistics={fixture.statistics!} stat={stat} />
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

      <section className="py-6">
        <div className="flex items-baseline justify-between gap-3 border-b border-ink/20 pb-2">
          <h2 className="font-display text-[21px]">Goles y tarjetas</h2>
          <span className="eyebrow">{fixture.events?.length ?? 0} eventos</span>
        </div>
        {fixture.events?.length ? (
          <ol className="mt-2">
            {fixture.events.map((event, index) => {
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
  const home = statistics.home[stat.key];
  const away = statistics.away[stat.key];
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
  const isGoal = event.kind === "goal";
  return (
    <>
      <span className="shrink-0">
        {isGoal ? "⚽" : (
          <span className={`inline-block h-3.5 w-2.5 rounded-[1px] align-middle ${event.kind === "red-card" ? "bg-signal" : "bg-[#e1b844]"}`} />
        )}
      </span>
      <span className="min-w-0 truncate">
        {event.player ?? (isGoal ? "Gol" : "Tarjeta")}
        {event.ownGoal ? " · p.p." : ""}
        {event.penalty ? " · pen." : ""}
      </span>
    </>
  );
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
