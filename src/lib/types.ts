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
  createdAt: string;
};

export type Player = {
  id: string;
  groupId: string;
  name: string;
  /** Secreto de sesión: evita que alguien se haga pasar por otro jugador. */
  token: string;
  joinedAt: string;
  /** Cuenta de Google vinculada (opcional). */
  googleSub?: string | null;
  email?: string | null;
  avatar?: string | null;
};

export type Fixture = {
  id: string;
  /** Número de jornada/tanda dentro de la fase (1..8 en la fase liga). */
  matchday: number;
  stage: Stage;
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
};

export type Prediction = {
  id: string;
  groupId: string;
  playerId: string;
  fixtureId: string;
  home: number;
  away: number;
  updatedAt: string;
};

export type DataSource = "espn" | "fallback";

export type Db = {
  groups: Group[];
  players: Player[];
  fixtures: Fixture[];
  predictions: Prediction[];
  /** Última sincronización correcta con la API, en ISO. */
  lastSync: string | null;
  source: DataSource;
};

export type Standing = {
  playerId: string;
  name: string;
  points: number;
  exact: number;
  hits: number;
  played: number;
};
