import type { FixtureView } from "@/lib/fixture-view";
import { competitionName } from "@/lib/competitions";
import type { Stage } from "@/lib/types";

const STAGE_NAMES: Record<string, string> = {
  "knockout-round-playoffs": "Playoff",
  "round-of-16": "Octavos",
  quarterfinals: "Cuartos",
  semifinals: "Semis",
  final: "Final",
};

export function buildMatchdayTabs(views: FixtureView[]) {
  const matchdays = [...new Set(views.map((v) => v.matchday))].sort((a, b) => a - b);
  const stages = new Map<number, Stage>();
  const legs = new Map<number, 1 | 2 | null>();
  for (const view of views) {
    stages.set(view.matchday, view.stage);
    legs.set(view.matchday, view.leg);
  }
  const totals = new Map<Stage, number>();
  for (const matchday of matchdays) {
    const stage = stages.get(matchday);
    if (stage) totals.set(stage, (totals.get(stage) ?? 0) + 1);
  }
  const seen = new Map<Stage, number>();
  const tabLabels = new Map<number, string>();
  for (const matchday of matchdays) {
    const stage = stages.get(matchday) ?? "league-phase";
    if (stage === "league-phase") {
      tabLabels.set(matchday, `J${matchday}`);
      continue;
    }
    const total = totals.get(stage) ?? 1;
    const index = (seen.get(stage) ?? 0) + 1;
    seen.set(stage, index);
    const name = STAGE_NAMES[stage] ?? stage;
    const leg = legs.get(matchday);
    tabLabels.set(matchday, leg ? `${name} · ${leg === 1 ? "Ida" : "Vuelta"}` : total > 1 ? `${name} ${index}` : name);
  }
  return { matchdays, tabLabels };
}

export function selectMatchdayFixtures(views: FixtureView[], groupViews: FixtureView[], j: string | undefined, pagina: string | undefined, now: number) {
  const matchdays = [...new Set(views.map((v) => v.matchday))].sort((a, b) => a - b);
  const upcomingMode = j === "proximos";
  const requested = Number(j);
  const auto = matchdays.find((md) => views.some((v) => v.matchday === md && Date.parse(v.kickoff) > now)) ?? matchdays[matchdays.length - 1];
  const selected = matchdays.includes(requested) ? requested : auto;
  const upcomingFixtures = groupViews
    .filter((view) => view.status === "scheduled" && Date.parse(view.kickoff) > now)
    .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
  const upcomingPageSize = 8;
  const upcomingPageCount = Math.max(1, Math.ceil(upcomingFixtures.length / upcomingPageSize));
  const requestedUpcomingPage = Math.max(1, Number(pagina) || 1);
  const upcomingPage = Math.min(requestedUpcomingPage, upcomingPageCount);
  const current = upcomingMode
    ? upcomingFixtures.slice((upcomingPage - 1) * upcomingPageSize, upcomingPage * upcomingPageSize)
    : views.filter((v) => v.matchday === selected);
  return { upcomingMode, selected, upcomingFixtures, upcomingPageSize, upcomingPageCount, upcomingPage, current };
}

export function isInProgress(view: FixtureView, now: number): boolean {
  return view.status === "live" || (view.status === "scheduled" && Date.parse(view.kickoff) <= now);
}

export function upcomingMatchdayLabel(fixture: FixtureView, showCompetition: boolean): string {
  const matchdayLabel = fixture.stage === "league-phase"
    ? `J${fixture.matchday}`
    : `${STAGE_NAMES[fixture.stage] ?? fixture.stage}${fixture.leg ? ` · ${fixture.leg === 1 ? "Ida" : "Vuelta"}` : ""}`;
  return showCompetition ? `${competitionName(fixture.competition)} · ${matchdayLabel}` : matchdayLabel;
}
