import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentPlayer, readNoSpoilers, readPendingIdentity } from "@/lib/auth";
import { getFixtures, getGroupBySlug, getPlayers, getPredictions, getSyncMeta } from "@/lib/db";
import { formatKickoff, formatRelative } from "@/lib/format";
import { buildEvolution, buildStandings, pointsFor } from "@/lib/scoring";
import { ensureFresh, hasLiveWindow } from "@/lib/sync";
import { isGoogleEnabled } from "@/lib/google";
import { competitionName } from "@/lib/competitions";
import type { Standing } from "@/lib/types";
import { buildMatchdayTabs, selectMatchdayFixtures, upcomingMatchdayLabel } from "./selectors";
import { createSpoilerPolicy } from "@/lib/spoiler-policy";
import { getRequestTime } from "./request-time";
import { EvolutionChart } from "@/components/evolution-chart";
import { JoinCard } from "@/components/join-card";
import { LiveRefresh } from "@/components/live-refresh";
import { LoadingSkeleton } from "@/components/loading-skeleton";
import { PredictionCard } from "@/components/prediction-card";
import type { FixtureView } from "@/lib/fixture-view";
import { RetroactivePanel } from "@/components/retroactive-panel";
import { RefreshButton } from "@/components/refresh-button";
import { ShareButton } from "@/components/share-button";
import { leaveGroupAction } from "@/lib/actions";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ j?: string; ver?: string; comp?: string; modo?: string; pagina?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const group = await getGroupBySlug(slug);
  if (!group) return { title: "La Porra" };
  return { title: `${group.name} · ${group.competitions.map(competitionName).join(" + ")} · La Porra` };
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

  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <GroupContent
        group={group}
        me={me}
        searchParams={searchParams}
      />
    </Suspense>
  );
}

async function GroupContent({
  group,
  me,
  searchParams,
}: {
  group: { id: string; slug: string; name: string; competitions: string[]; ownerId: string | null };
  me: { id: string; name: string; avatar: string | null; googleSub: string | null };
  searchParams: Promise<{ j?: string; ver?: string; comp?: string; modo?: string; pagina?: string }>;
}) {
  const noSpoilers = await readNoSpoilers();

  const before = await getFixtures();
  const live = hasLiveWindow(before.filter((f) => group.competitions.includes(f.competition)));
  ensureFresh(live ? 90_000 : undefined).catch(() => {});

  const [players, predictions, fixtures, meta] = await Promise.all([
    getPlayers(group.id),
    getPredictions(group.id),
    getFixtures(),
    getSyncMeta(),
  ]);

  const params = await searchParams;
  const viewedId = params.ver ?? null;
  const retroMode = params.modo === "retro";
  const viewedPlayer = viewedId ? players.find((p) => p.id === viewedId) ?? null : null;
  const isViewingOther = viewedPlayer !== null && viewedPlayer.id !== me.id;

  const targetId = isViewingOther ? viewedPlayer!.id : me.id;
  const targetPredictions = new Map(
    predictions.filter((p) => p.playerId === targetId).map((p) => [p.fixtureId, p]),
  );

  const isAll = params.comp === "all";
  const selectedComp = !isAll && params.comp && group.competitions.includes(params.comp)
    ? params.comp
    : isAll
      ? "all"
      : group.competitions[0];

  const groupFixtures = fixtures.filter((f) => group.competitions.includes(f.competition));
  const spoilerPolicy = createSpoilerPolicy(fixtures, noSpoilers);
  const competitionFixtures = isAll
    ? groupFixtures
    : groupFixtures.filter((f) => f.competition === selectedComp);

  const toFixtureView = (fixture: (typeof fixtures)[number]): FixtureView => {
    const prediction = targetPredictions.get(fixture.id) ?? null;
    const hidden = spoilerPolicy.hideResult(fixture);
    return {
      id: fixture.id,
      competition: fixture.competition,
      statistics: hidden ? null : fixture.statistics ?? null,
      matchday: fixture.matchday,
      stage: fixture.stage,
      leg: fixture.leg,
      home: fixture.home,
      away: fixture.away,
      homeAbbr: fixture.homeAbbr,
      awayAbbr: fixture.awayAbbr,
      homeLogo: fixture.homeLogo,
      awayLogo: fixture.awayLogo,
      kickoff: fixture.kickoff,
      kickoffLabel: formatKickoff(fixture.kickoff),
      status: fixture.status,
      homeScore: hidden ? null : fixture.homeScore,
      awayScore: hidden ? null : fixture.awayScore,
      liveClock: fixture.liveClock,
      livePhase: fixture.livePhase,
      events: hidden ? [] : fixture.events ?? [],
      prediction: prediction ? { home: prediction.home, away: prediction.away } : null,
      points: !hidden && prediction ? pointsFor(prediction, fixture) : null,
    };
  };
  const views = competitionFixtures.map(toFixtureView);
  const groupViews = isAll ? views : groupFixtures.map(toFixtureView);

  const { matchdays, tabLabels } = buildMatchdayTabs(views);
  const now = await getRequestTime();
  const {
    upcomingMode, selected, upcomingFixtures, upcomingPageSize,
    upcomingPageCount, upcomingPage, current,
  } = selectMatchdayFixtures(views, groupViews, params.j, params.pagina, now);
  const hideMatchday = current.some(spoilerPolicy.hideResult);
  const hideStandings = spoilerPolicy.hideStandings(competitionFixtures);

  const predicted = current.filter((v) => v.prediction).length;
  const standings = buildStandings(players, predictions, competitionFixtures);
  const evolution = isAll ? { matchdays: [], lines: [], max: 0 } : buildEvolution(players, predictions, competitionFixtures);
  const evolutionLabels = evolution.matchdays.map(
    (matchday) => tabLabels.get(matchday) ?? `J${matchday}`,
  );
  const myPosition = standings.findIndex((row) => row.playerId === me.id) + 1;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-14 pt-7">
      <LiveRefresh live={live} />
      <header className="border-b border-ink/20 pb-4">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="eyebrow transition hover:text-ink">
            La Porra · Champions
          </Link>
          <div className="flex items-center gap-3">
            <ShareButton
              path={`/g/${group.slug}`}
              title={`Únete a ${group.name} en La Porra`}
            />
            <Link href="/perfil" className="link-btn gap-1.5" aria-label="Ir a tu perfil" title="Tu perfil">
              {me.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={me.avatar} alt="" width={20} height={20} className="size-5 rounded-full" />
              ) : (
                <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-full border border-rule font-mono text-[10px] text-ink-soft">
                  {me.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              Perfil
            </Link>
          </div>
        </div>

        <h1 className="mt-5 text-center font-display text-[32px] leading-[1.02] tracking-tight sm:text-[38px]">
          {group.name}
        </h1>

      </header>

      {!retroMode ? (
        <nav className="-mx-5 mt-6 flex gap-5 overflow-x-auto border-b border-rule px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {group.competitions.length > 1 ? (
            <Link
              href={`/g/${group.slug}?comp=all`}
              scroll={false}
              className={`-mb-px shrink-0 border-b-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                isAll && !upcomingMode
                  ? "border-ink text-ink"
                  : "border-transparent text-ink-faint hover:text-ink-soft"
              }`}
            >
              Todas
            </Link>
          ) : null}
          {group.competitions.map((comp) => (
            <Link
              key={comp}
              href={`/g/${group.slug}?comp=${comp}`}
              scroll={false}
              className={`-mb-px shrink-0 border-b-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                !upcomingMode && selectedComp === comp
                  ? "border-ink text-ink"
                  : "border-transparent text-ink-faint hover:text-ink-soft"
              }`}
            >
              {competitionName(comp)}
            </Link>
          ))}
          <Link
            href={`/g/${group.slug}?j=proximos&comp=all`}
            scroll={false}
            className={`-mb-px shrink-0 border-b-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
              upcomingMode
                ? "border-ink text-ink"
                : "border-transparent text-ink-faint hover:text-ink-soft"
            }`}
          >
            Próximos
          </Link>
        </nav>
      ) : null}

      {(!isAll || upcomingMode) && !retroMode ? (
      <section className="mt-6">
        <div className="mt-4 flex items-baseline justify-between">
          <h2 className="font-display text-[19px]">
            {isViewingOther
              ? `Pronósticos de ${viewedPlayer!.name}`
              : upcomingMode
                ? "Próximos partidos"
                : "Tu jornada"}
          </h2>
          <span className="eyebrow">
            {predicted}/{current.length} pronosticados
          </span>
        </div>

        {isViewingOther ? (
          <div className="mt-2">
            <Link
              href={`/g/${group.slug}?j=${selected}&comp=${selectedComp}`}
              scroll={false}
              className="link-btn"
            >
              ← Volver a mis pronósticos
            </Link>
          </div>
        ) : null}

        {!isAll ? (
          <nav className="-mx-5 mt-3 flex gap-5 overflow-x-auto border-b border-rule px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {matchdays.map((md) => {
              const active = !upcomingMode && md === selected;
              return (
                <Link
                  key={md}
                  href={`/g/${group.slug}?j=${md}&comp=${selectedComp}${retroMode ? "&modo=retro" : ""}`}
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
        ) : null}

        {hideMatchday ? (
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            Sin spoilers: los resultados se verán cuando termine el último partido de cada jornada.
          </p>
        ) : null}

        <div className="divide-y divide-rule">
          {current.map((fixture) => {
            const hideResult = spoilerPolicy.hideResult(fixture);
            return (
              <PredictionCard
                key={fixture.id}
                fixture={fixture}
                matchdayLabel={upcomingMode ? upcomingMatchdayLabel(fixture, group.competitions.length > 1) : undefined}
                detailsHref={`/partido/${encodeURIComponent(fixture.id)}?g=${group.slug}`}
                hideResult={hideResult}
                readOnly={isViewingOther}
                playerId={me.id}
              />
            );
          })}
          {upcomingMode && current.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-faint">
              No hay partidos pendientes de pronóstico.
            </p>
          ) : null}
        </div>

        {upcomingMode && upcomingFixtures.length > upcomingPageSize ? (
          <nav aria-label="Paginación de próximos partidos" className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
            <span className="eyebrow">
              {Math.min((upcomingPage - 1) * upcomingPageSize + 1, upcomingFixtures.length)}–{Math.min(upcomingPage * upcomingPageSize, upcomingFixtures.length)} de {upcomingFixtures.length} partidos
            </span>
            <div className="flex items-center gap-3">
              {upcomingPage > 1 ? (
                <Link href={`/g/${group.slug}?j=proximos&comp=all&pagina=${upcomingPage - 1}`} className="link-btn">
                  Anterior
                </Link>
              ) : null}
              <span className="font-mono text-[11px] tabular-nums text-ink-faint">
                {upcomingPage}/{upcomingPageCount}
              </span>
              {upcomingPage < upcomingPageCount ? (
                <Link href={`/g/${group.slug}?j=proximos&comp=all&pagina=${upcomingPage + 1}`} className="link-btn">
                  Siguiente
                </Link>
              ) : null}
            </div>
          </nav>
        ) : null}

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
      ) : null}

      <section className="mt-9">
        <div className="flex items-baseline justify-between border-b border-ink/20 pb-2">
          <h2 className="font-display text-[19px]">
            {isAll ? "Clasificación combinada" : "Clasificación"}
          </h2>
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
                isViewed={row.playerId === viewedId}
                isViewingOther={isViewingOther}
                groupSlug={group.slug}
                selected={selected}
                selectedComp={selectedComp}
              />
            ))}
          </div>
        )}
      </section>

      {retroMode ? (
        <RetroactivePanel
          players={players}
          matches={competitionFixtures
            .filter((f) => f.status === "finished")
            .map((f) => ({
              id: f.id,
              home: f.home,
              away: f.away,
              homeScore: spoilerPolicy.hideResult(f) ? null : f.homeScore,
              awayScore: spoilerPolicy.hideResult(f) ? null : f.awayScore,
              hasPrediction: false,
            }))}
        />
      ) : null}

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

      {!retroMode ? (
        <div className="mt-6">
          <Link
            href={`/g/${group.slug}?comp=${selectedComp}&modo=retro`}
            scroll={false}
            className="btn-plain"
          >
            Cargar pronóstico retroactivo
          </Link>
        </div>
      ) : null}

      {retroMode ? (
        <div className="mt-6">
          <Link
            href={`/g/${group.slug}?comp=${selectedComp}`}
            scroll={false}
            className="link-btn"
          >
            ← Volver a la vista normal
          </Link>
        </div>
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
        <form action={leaveGroupAction}>
          <button type="submit" className="link-btn signal">Salir del grupo</button>
        </form>
      </footer>
    </main>
  );
}

function StandingRow({
  row,
  position,
  isMe,
  isViewed,
  isViewingOther,
  groupSlug,
  selected,
  selectedComp,
}: {
  row: Standing;
  position: number;
  isMe: boolean;
  isViewed: boolean;
  isViewingOther: boolean;
  groupSlug: string;
  selected: number;
  selectedComp: string;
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
        {isViewed ? <span className="eyebrow ml-2 align-middle text-signal">viendo</span> : null}
        {!isMe && !isViewed && !isViewingOther ? (
          <Link
            href={`/g/${groupSlug}?j=${selected}&ver=${row.playerId}&comp=${selectedComp}`}
            scroll={false}
            className="eyebrow ml-2 text-ink-faint underline decoration-rule decoration-1 underline-offset-2 transition hover:text-ink"
          >
            Ver
          </Link>
        ) : null}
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
