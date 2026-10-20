import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  getCurrentPlayer,
  readIdentity,
  readNoSpoilers,
  readPendingIdentity,
} from "@/lib/auth";
import { getFixtures, getGroupBySlug, getPlayers, getPredictions, getSyncMeta } from "@/lib/db";
import { formatKickoff, formatRelative } from "@/lib/format";
import { buildEvolution, buildStandings, pointsFor } from "@/lib/scoring";
import { ensureFresh, hasLiveWindow } from "@/lib/sync";
import { isGoogleEnabled } from "@/lib/google";
import type { Stage, Standing } from "@/lib/types";
import { EvolutionChart } from "@/components/evolution-chart";
import { JoinCard } from "@/components/join-card";
import { LiveRefresh } from "@/components/live-refresh";
import { PredictionCard, type FixtureView } from "@/components/prediction-card";
import { RefreshButton } from "@/components/refresh-button";
import { ShareButton } from "@/components/share-button";
import { leaveGroupAction, toggleNoSpoilersAction } from "@/lib/actions";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ j?: string }>;
};

const STAGE_NAMES: Record<string, string> = {
  "knockout-round-playoffs": "Playoff",
  "round-of-16": "Octavos",
  quarterfinals: "Cuartos",
  semifinals: "Semis",
  final: "Final",
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const group = await getGroupBySlug(slug);
  return { title: group ? `${group.name} · La Porra` : "La Porra" };
}

export default async function GroupPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const group = await getGroupBySlug(slug);
  if (!group) notFound();

  const player = await getCurrentPlayer();
  const me = player && player.groupId === group.id ? player : null;
  if (!me) {
    const pending = await readPendingIdentity();
    return (
      <JoinCard
        group={group}
        defaultName={pending?.name ?? ""}
        googleEnabled={isGoogleEnabled()}
      />
    );
  }

  const identity = await readIdentity();
  const noSpoilers = await readNoSpoilers();

  // Datos reales: 10 minutos por defecto; 90 segundos si hay partidos en juego.
  // (En directo la página además se refresca sola cada dos minutos.)
  const before = await getFixtures();
  const live = hasLiveWindow(before);
  try {
    await ensureFresh(live ? 90_000 : undefined);
  } catch {
    // Sin conexión: seguimos con lo último que haya guardado.
  }

  const [players, predictions, fixtures, meta] = await Promise.all([
    getPlayers(group.id),
    getPredictions(group.id),
    getFixtures(),
    getSyncMeta(),
  ]);

  const mine = new Map(
    predictions.filter((p) => p.playerId === me.id).map((p) => [p.fixtureId, p]),
  );

  const views: FixtureView[] = fixtures.map((fixture) => {
    const prediction = mine.get(fixture.id) ?? null;
    return {
      id: fixture.id,
      matchday: fixture.matchday,
      stage: fixture.stage,
      home: fixture.home,
      away: fixture.away,
      homeAbbr: fixture.homeAbbr,
      awayAbbr: fixture.awayAbbr,
      homeLogo: fixture.homeLogo,
      awayLogo: fixture.awayLogo,
      kickoff: fixture.kickoff,
      kickoffLabel: formatKickoff(fixture.kickoff),
      status: fixture.status,
      homeScore: fixture.homeScore,
      awayScore: fixture.awayScore,
      liveClock: fixture.liveClock,
      livePhase: fixture.livePhase,
      prediction: prediction ? { home: prediction.home, away: prediction.away } : null,
      points: prediction ? pointsFor(prediction, fixture) : null,
    };
  });

  const matchdays = [...new Set(views.map((v) => v.matchday))].sort((a, b) => a - b);
  const stageByMatchday = new Map<number, Stage>();
  for (const view of views) stageByMatchday.set(view.matchday, view.stage);
  const tabLabels = buildTabLabels(matchdays, stageByMatchday);

  const requested = Number((await searchParams).j);
  const auto =
    matchdays.find((md) =>
      views.some((v) => v.matchday === md && Date.parse(v.kickoff) > Date.now()),
    ) ?? matchdays[matchdays.length - 1];
  const selected = matchdays.includes(requested) ? requested : auto;
  const current = views.filter((v) => v.matchday === selected);

  // Sin spoilers: la jornada se destapa cuando termina su último partido.
  const selectedStarted = current.some((view) => view.status !== "scheduled");
  const hideMatchday =
    noSpoilers &&
    selectedStarted &&
    !current.every((view) => view.status === "finished");

  const anyOpenMatchday = matchdays.some((matchday) => {
    const games = views.filter((view) => view.matchday === matchday);
    return (
      games.some((view) => view.status !== "scheduled") &&
      !games.every((view) => view.status === "finished")
    );
  });
  const hideStandings = noSpoilers && anyOpenMatchday;

  const predicted = current.filter((v) => v.prediction).length;
  const standings = buildStandings(players, predictions, fixtures);
  const evolution = buildEvolution(players, predictions, fixtures);
  const evolutionLabels = evolution.matchdays.map(
    (matchday) => tabLabels.get(matchday) ?? `J${matchday}`,
  );
  const myPosition = standings.findIndex((row) => row.playerId === me.id) + 1;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-14 pt-7">
      <LiveRefresh live={live} />
      <header className="border-b border-ink/20 pb-4">
        <div className="flex items-baseline justify-between gap-3">
          <Link href="/" className="eyebrow transition hover:text-ink">
            La Porra · Champions
          </Link>
          <ShareButton
            path={`/g/${group.slug}`}
            title={`Únete a ${group.name} en La Porra`}
          />
        </div>

        <h1 className="mt-3 font-display text-[32px] leading-[1.02] tracking-tight sm:text-[38px]">
          {group.name}
        </h1>

        <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[12px] text-ink-soft">
          <span>
            {players.length} {players.length === 1 ? "jugador" : "jugadores"}
          </span>
          <span className="flex flex-wrap items-baseline gap-2">
            <span className="flex items-baseline gap-1.5">
              {me.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={me.avatar}
                  alt=""
                  width={18}
                  height={18}
                  className="size-[18px] translate-y-0.5 rounded-full"
                />
              ) : null}
              Juegas como <b className="font-medium text-ink">{me.name}</b>
            </span>
            {isGoogleEnabled() && !me.googleSub ? (
              <a
                href="/api/auth/google?link=1"
                className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
              >
                Vincular Google
              </a>
            ) : null}
            {identity ? (
              <Link
                href="/porras"
                className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
              >
                Mis porras
              </Link>
            ) : null}
            <form action={toggleNoSpoilersAction}>
              <button
                type="submit"
                title={
                  noSpoilers
                    ? "Volver a mostrar los resultados"
                    : "Ocultar los resultados hasta el final de la jornada"
                }
                className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
              >
                {noSpoilers ? "Ver resultados" : "Sin spoilers"}
              </button>
            </form>
            <form action={leaveGroupAction}>
              <button
                type="submit"
                className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-signal"
              >
                Salir
              </button>
            </form>
          </span>
        </div>
      </header>

      <section className="mt-6">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[19px]">Tu jornada</h2>
          <span className="eyebrow">
            {predicted}/{current.length} pronosticados
          </span>
        </div>

        <nav className="-mx-5 mt-3 flex gap-5 overflow-x-auto border-b border-rule px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {matchdays.map((md) => {
            const active = md === selected;
            return (
              <Link
                key={md}
                href={`/g/${group.slug}?j=${md}`}
                scroll={false}
                className={`-mb-px shrink-0 border-b-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                  active
                    ? "border-ink text-ink"
                    : "border-transparent text-ink-faint hover:text-ink-soft"
                }`}
              >
                {tabLabels.get(md)}
              </Link>
            );
          })}
        </nav>

        {hideMatchday ? (
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            Sin spoilers: los resultados de esta jornada se verán cuando termine
            el último partido.
          </p>
        ) : null}

        <div className="divide-y divide-rule">
          {current.map((fixture) => (
            <PredictionCard
              key={fixture.id}
              fixture={
                hideMatchday
                  ? { ...fixture, homeScore: null, awayScore: null, points: null }
                  : fixture
              }
              hideResult={hideMatchday}
            />
          ))}
        </div>

        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2 border-t border-rule pt-2.5">
          <span className="text-[11px] text-ink-faint">
            Cierre en el pitido inicial · 3 pts exacto · 1 pt ganador
          </span>
          {meta.source === "espn" ? (
            <RefreshButton label={formatRelative(meta.lastSync)} />
          ) : (
            <span className="flex items-baseline gap-3">
              <span className="eyebrow text-signal">sin conexión · calendario de respaldo</span>
              <RefreshButton label="Reintentar" />
            </span>
          )}
        </div>
      </section>

      <section className="mt-9">
        <div className="flex items-baseline justify-between border-b border-ink/20 pb-2">
          <h2 className="font-display text-[19px]">Clasificación</h2>
          {hideStandings ? (
            <span className="eyebrow">Sin spoilers</span>
          ) : myPosition > 0 ? (
            <span className="eyebrow">
              Vas {myPosition}º · {standings[myPosition - 1]?.points ?? 0} pts
            </span>
          ) : null}
        </div>

        {hideStandings ? (
          <p className="py-4 text-[12px] leading-relaxed text-ink-faint">
            Oculta hasta que termine el último partido de la jornada. La
            clasificación y la evolución volverán solas.
          </p>
        ) : (
          <div>
            {standings.map((row, index) => (
              <StandingRow
                key={row.playerId}
                row={row}
                position={index + 1}
                isMe={row.playerId === me.id}
              />
            ))}
          </div>
        )}
      </section>

      {!hideStandings && evolution.matchdays.length > 0 ? (
        <section className="mt-9">
          <div className="flex items-baseline justify-between border-b border-ink/20 pb-2">
            <h2 className="font-display text-[19px]">Evolución</h2>
            <span className="eyebrow">Puntos acumulados</span>
          </div>
          <EvolutionChart
            evolution={evolution}
            labels={evolutionLabels}
            meId={me.id}
          />
        </section>
      ) : null}

      <footer className="mt-8 flex flex-wrap items-baseline justify-between gap-2 border-t border-rule pt-3">
        <Link
          href="/reglas"
          className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
        >
          Reglas de puntuación
        </Link>
        <span className="text-[10px] text-ink-faint">
          {meta.source === "espn" ? "Calendario y resultados: ESPN" : "Sin conexión con ESPN"}
        </span>
      </footer>
    </main>
  );
}

function StandingRow({
  row,
  position,
  isMe,
}: {
  row: Standing;
  position: number;
  isMe: boolean;
}) {
  return (
    <div
      className={`grid grid-cols-[1.6rem_1fr_auto] items-baseline gap-3 border-b border-rule/60 py-2.5 ${
        isMe ? "border-l-2 border-l-signal pl-2" : ""
      }`}
    >
      <span className="font-mono text-[11px] tabular-nums text-ink-faint">
        {String(position).padStart(2, "0")}
      </span>
      <span className={`truncate text-[14px] ${isMe ? "font-bold" : "font-medium"}`}>
        {row.name}
        {isMe ? <span className="eyebrow ml-2 align-middle">tú</span> : null}
      </span>
      <span className="flex items-baseline gap-2">
        <span className="hidden text-[10px] text-ink-faint sm:inline">
          {row.exact} ex · {row.hits} ac
        </span>
        <span className="w-12 text-right font-mono text-[16px] font-bold tabular-nums">
          {row.points}
          <span className="ml-1 font-sans text-[9px] font-medium uppercase tracking-wider text-ink-faint">
            pts
          </span>
        </span>
      </span>
    </div>
  );
}

function buildTabLabels(
  matchdays: number[],
  stageByMatchday: Map<number, Stage>,
): Map<number, string> {
  const totals = new Map<Stage, number>();
  for (const matchday of matchdays) {
    const stage = stageByMatchday.get(matchday);
    if (!stage) continue;
    totals.set(stage, (totals.get(stage) ?? 0) + 1);
  }

  const seen = new Map<Stage, number>();
  const labels = new Map<number, string>();

  for (const matchday of matchdays) {
    const stage = stageByMatchday.get(matchday) ?? "league-phase";
    if (stage === "league-phase") {
      labels.set(matchday, `J${matchday}`);
      continue;
    }
    const total = totals.get(stage) ?? 1;
    const index = (seen.get(stage) ?? 0) + 1;
    seen.set(stage, index);
    const name = STAGE_NAMES[stage] ?? `Ronda ${matchday}`;
    labels.set(
      matchday,
      total === 2 ? `${name} ${index === 1 ? "ida" : "vuelta"}` : total > 2 ? `${name} ${index}` : name,
    );
  }

  return labels;
}
