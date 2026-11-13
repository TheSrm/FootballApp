export type MatchStatus = "scheduled" | "live" | "finished";

/** Fase de la competición según la nomenclatura de la API. */
export type Stage =
  | "league-phase"
  | "knockout-round-playoffs"
  | "round-of-16"
  | "quarterfinals"
  | "semifinals"
  | "final";

export type Group = {
  id: string;
  /** Identificador público que va en el enlace, ej. "V1StGXR8_Z5j". */
  slug: string;
  name: string;
  /** Códigos ESPN de las competiciones del grupo. */
  competitions: string[];
  /** Membresía del creador del grupo (owner). */
  ownerId: string | null;
  createdAt: string;
};

/** Persona: una cuenta de Google (o una cuenta anónima si aún no ha entrado). */
export type Account = {
  id: string;
  googleSub: string | null;
  email: string | null;
  avatar: string | null;
  createdAt: string;
};

/** Ficha de una persona dentro de una porra. El nombre es propio de cada porra. */
export type Membership = {
  id: string;
  accountId: string;
  groupId: string;
  name: string;
  joinedAt: string;
};

/**
 * Vista de una ficha con los datos de su cuenta. Es lo que consume la interfaz:
 * el nombre sale de la porra; el avatar y el Google, de la cuenta.
 */
export type Player = Membership & {
  googleSub: string | null;
  email: string | null;
  avatar: string | null;
};

/** Sesión abierta en un navegador. Solo se guarda el hash del token. */
export type Session = {
  id: string;
  membershipId: string;
  tokenHash: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
};

/** Fase en la que está un partido en juego (según ESPN). */
export type LivePhase = "1T" | "Descanso" | "2T" | "Prórroga" | "Penaltis";

export type FixtureEvent = {
  kind: "goal" | "goal-disallowed" | "penalty-missed" | "yellow-card" | "red-card";
  minute: string | null;
  player: string | null;
  assist?: string | null;
  team: string;
  ownGoal: boolean;
  penalty: boolean;
  secondYellow?: boolean;
  description?: string;
};

export type FixtureStatistics = {
  home: {
    possession: number | null;
    shots: number | null;
    shotsOnTarget: number | null;
    corners: number | null;
    fouls: number | null;
    saves?: number | null;
    offsides?: number | null;
    blockedShots?: number | null;
  };
  away: {
    possession: number | null;
    shots: number | null;
    shotsOnTarget: number | null;
    corners: number | null;
    fouls: number | null;
    saves?: number | null;
    offsides?: number | null;
    blockedShots?: number | null;
  };
};

export type Fixture = {
  id: string;
  /** Año de temporada confirmado por el proveedor; ausente en datos legados. */
  season?: number | null;
  /** Código ESPN de la competición. */
  competition: string;
  /** Número de jornada/tanda dentro de la fase. */
  matchday: number;
  stage: Stage;
  /** Ida/vuelta de una eliminatoria; null en la fase liga o finales a partido único. */
  leg: 1 | 2 | null;
  home: string;
  away: string;
  homeAbbr: string | null;
  awayAbbr: string | null;
  homeLogo: string | null;
  awayLogo: string | null;
  /** ISO 8601 en UTC. */
  kickoff: string;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  /** Minuto en juego tal cual lo da ESPN ("67'", "90'+1'"); null si no juega. */
  liveClock: string | null;
  livePhase: LivePhase | null;
  events?: FixtureEvent[];
  statistics?: FixtureStatistics | null;
};

export type Prediction = {
  groupId: string;
  /** Ficha que pronostica (siempre de este grupo). */
  playerId: string;
  fixtureId: string;
  home: number;
  away: number;
  updatedAt: string;
};

export type DataSource = "espn" | "fallback";

export type PushSubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
  membershipId: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Forma del backend JSON (el mismo modelo que las tablas de Postgres). */
export type Db = {
  accounts: Account[];
  memberships: Membership[];
  sessions: Session[];
  groups: Group[];
  fixtures: Fixture[];
  predictions: Prediction[];
  pushSubscriptions?: PushSubscription[];
  /** Última sincronización correcta con la API, en ISO. */
  lastSync: string | null;
  source: DataSource;
  /** Temporada ESPN confirmada para el calendario de Champions, si se conoce. */
  championsSeason?: number;
  activeSeasons?: Record<string, number>;
  /** Inicio de la última sincronización ESPN aplicada (milisegundos Unix). */
  syncStartedAt?: number;
};

export type Standing = {
  playerId: string;
  name: string;
  points: number;
  exact: number;
  hits: number;
  played: number;
};
