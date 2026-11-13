/**
 * Migraciones del esquema, en orden. Cada una se ejecuta una sola vez y queda
 * anotada en `schema_migrations`; si falla, se deshace entera (todo va dentro
 * de una transacción).
 *
 * Reglas de la casa:
 *  - Nada de borrar datos sin copiarlos antes a su sitio nuevo.
 *  - Los identificadores de las fichas se conservan para que las cookies y los
 *    pronósticos antiguos sigan siendo válidos.
 *  - Todo es idempotente: se puede volver a ejecutar sobre una base a medias.
 */
export type Migration = { version: string; sql: string };

export const MIGRATIONS: Migration[] = [
  {
    // Las tablas del modelo anterior se apartan (no se borran todavía) para
    // dejar libres los nombres `players`, `predictions` y `meta`.
    version: "001_legacy_rename",
    sql: `
      do $$
      begin
        if to_regclass('public.players') is not null
           and to_regclass('public.legacy_players') is null then
          alter table players rename to legacy_players;
        end if;

        if to_regclass('public.predictions') is not null
           and to_regclass('public.legacy_predictions') is null then
          alter table predictions rename to legacy_predictions;
        end if;

        if to_regclass('public.meta') is not null
           and to_regclass('public.legacy_meta') is null then
          alter table meta rename to legacy_meta;
        end if;
      end $$;

      -- Los nombres de los índices no cambian al renombrar la tabla: hay que
      -- liberarlos para que las tablas nuevas puedan crear los suyos.
      alter index if exists players_pkey rename to legacy_players_pkey;
      alter index if exists players_group_idx rename to legacy_players_group_idx;
      alter index if exists players_google_idx rename to legacy_players_google_idx;
      alter index if exists players_group_name_idx rename to legacy_players_group_name_idx;
      alter index if exists predictions_pkey rename to legacy_predictions_pkey;
      alter index if exists predictions_player_id_fixture_id_key
        rename to legacy_predictions_unique;
      alter index if exists meta_pkey rename to legacy_meta_pkey;
    `,
  },

  {
    version: "002_schema",
    sql: `
      create table if not exists accounts (
        id uuid primary key default gen_random_uuid(),
        google_sub text,
        email text,
        avatar text,
        created_at timestamptz not null default now()
      );
      create unique index if not exists accounts_google_sub_idx
        on accounts (google_sub) where google_sub is not null;

      create table if not exists groups (
        id uuid primary key,
        slug text not null unique,
        name text not null,
        created_at timestamptz not null default now()
      );

      create table if not exists memberships (
        id uuid primary key default gen_random_uuid(),
        account_id uuid not null references accounts(id) on delete cascade,
        group_id uuid not null references groups(id) on delete cascade,
        name text not null,
        joined_at timestamptz not null default now(),
        unique (group_id, account_id)
      );
      create index if not exists memberships_account_idx on memberships (account_id);
      create unique index if not exists memberships_name_idx
        on memberships (group_id, lower(name));

      create table if not exists sessions (
        id uuid primary key default gen_random_uuid(),
        membership_id uuid not null references memberships(id) on delete cascade,
        token_hash text not null unique,
        created_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now(),
        expires_at timestamptz not null
      );
      create index if not exists sessions_membership_idx on sessions (membership_id);

      create table if not exists fixtures (
        id text primary key,
        matchday integer not null,
        stage text not null,
        home text not null,
        away text not null,
        home_abbr text,
        away_abbr text,
        home_logo text,
        away_logo text,
        kickoff timestamptz not null,
        status text not null,
        home_score integer,
        away_score integer,
        updated_at timestamptz not null default now()
      );
      create index if not exists fixtures_kickoff_idx on fixtures (kickoff);
      -- Bases creadas por la versión anterior: la columna no existía.
      alter table fixtures add column if not exists updated_at timestamptz not null default now();

      create table if not exists predictions (
        membership_id uuid not null references memberships(id) on delete cascade,
        fixture_id text not null references fixtures(id) on delete cascade,
        home_goals smallint not null,
        away_goals smallint not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (membership_id, fixture_id)
      );
      create index if not exists predictions_fixture_idx on predictions (fixture_id);

      create table if not exists settings (
        key text primary key,
        value jsonb not null,
        updated_at timestamptz not null default now()
      );

      -- Reglas de validación (idempotentes, por si la tabla ya existía).
      do $$
      begin
        if not exists (
          select 1 from pg_constraint
          where conname = 'groups_name_check' and conrelid = 'groups'::regclass
        ) then
          alter table groups add constraint groups_name_check
            check (char_length(name) between 2 and 40);
        end if;

        if not exists (
          select 1 from pg_constraint
          where conname = 'groups_slug_check' and conrelid = 'groups'::regclass
        ) then
          alter table groups add constraint groups_slug_check
            check (slug ~ '^[A-Za-z0-9_-]{5,64}$');
        end if;

        if not exists (
          select 1 from pg_constraint
          where conname = 'memberships_name_check' and conrelid = 'memberships'::regclass
        ) then
          alter table memberships add constraint memberships_name_check
            check (char_length(name) between 2 and 20);
        end if;

        if not exists (
          select 1 from pg_constraint
          where conname = 'fixtures_status_check' and conrelid = 'fixtures'::regclass
        ) then
          alter table fixtures add constraint fixtures_status_check
            check (status in ('scheduled', 'live', 'finished'));
        end if;

        if not exists (
          select 1 from pg_constraint
          where conname = 'fixtures_stage_check' and conrelid = 'fixtures'::regclass
        ) then
          alter table fixtures add constraint fixtures_stage_check
            check (stage in (
              'league-phase', 'knockout-round-playoffs', 'round-of-16',
              'quarterfinals', 'semifinals', 'final'
            ));
        end if;

        if not exists (
          select 1 from pg_constraint
          where conname = 'fixtures_scores_check' and conrelid = 'fixtures'::regclass
        ) then
          alter table fixtures add constraint fixtures_scores_check
            check (
              (home_score is null or home_score >= 0)
              and (away_score is null or away_score >= 0)
            );
        end if;

        if not exists (
          select 1 from pg_constraint
          where conname = 'predictions_goals_check' and conrelid = 'predictions'::regclass
        ) then
          alter table predictions add constraint predictions_goals_check
            check (home_goals between 0 and 99 and away_goals between 0 and 99);
        end if;
      end $$;
    `,
  },

  {
    // Traspaso de los datos del modelo anterior (fichas con token dentro).
    version: "003_data_from_legacy",
    sql: `
      do $$
      begin
        if to_regclass('public.legacy_players') is not null then

          -- Una cuenta por persona. Si varias fichas comparten Google, la
          -- cuenta es la de la ficha más antigua.
          insert into accounts (id, google_sub, email, avatar, created_at)
          select distinct on (coalesce(p.google_sub, p.id::text))
                 p.id, p.google_sub, p.email, p.avatar, p.joined_at
            from legacy_players p
           order by coalesce(p.google_sub, p.id::text), p.joined_at, p.id
          on conflict do nothing;

          -- Fichas: mismo id que antes, para no romper cookies ni pronósticos.
          insert into memberships (id, account_id, group_id, name, joined_at)
          select p.id,
                 coalesce(
                   (select a.id from accounts a where a.google_sub = p.google_sub),
                   p.id
                 ),
                 p.group_id, p.name, p.joined_at
            from legacy_players p
          on conflict do nothing;

          -- Sesiones abiertas: id = id de la ficha y hash del token antiguo.
          insert into sessions (
            id, membership_id, token_hash, created_at, last_seen_at, expires_at
          )
          select p.id, m.id,
                 encode(sha256(convert_to(p.token::text, 'utf8')), 'hex'),
                 p.joined_at, p.joined_at, now() + interval '365 days'
            from legacy_players p
            join memberships m on m.id = p.id
          on conflict do nothing;

          -- Pronósticos, solo si su ficha y su partido han llegado vivos.
          insert into predictions (
            membership_id, fixture_id, home_goals, away_goals, created_at, updated_at
          )
          select lp.player_id, lp.fixture_id, lp.home, lp.away,
                 lp.updated_at, lp.updated_at
            from legacy_predictions lp
           where exists (select 1 from memberships m where m.id = lp.player_id)
             and exists (select 1 from fixtures f where f.id = lp.fixture_id)
          on conflict do nothing;

          -- Última sincronización.
          insert into settings (key, value, updated_at)
          select 'sync',
                 jsonb_build_object('lastSync', lm.last_sync, 'source', lm.source),
                 coalesce(lm.last_sync, now())
            from legacy_meta lm
           where lm.id = 'main'
          on conflict (key) do update
             set value = excluded.value, updated_at = excluded.updated_at;

          drop table if exists legacy_predictions;
          drop table if exists legacy_players;
          drop table if exists legacy_meta;
        end if;
      end $$;
    `,
  },

  {
    // Minuto y fase en directo (1T, descanso, 2T...) que publica ESPN.
    version: "004_fixture_clock",
    sql: `
      alter table fixtures add column if not exists live_clock text;
      alter table fixtures add column if not exists live_phase text;
    `,
  },
  {
    // `sync_runs` era un log de auditoría de sincronizaciones que nunca se
    // consultaba. Se elimina para simplificar el esquema.
    version: "005_drop_sync_runs",
    sql: `
      drop table if exists sync_runs;
    `,
  },
  {
    // Suscripciones push para notificaciones (recordatorio de pronósticos).
    version: "006_push_subscriptions",
    sql: `
      create table if not exists push_subscriptions (
        id uuid primary key default gen_random_uuid(),
        endpoint text not null unique,
        p256dh text not null,
        auth text not null,
        membership_id uuid references memberships(id) on delete cascade,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create index if not exists push_subscriptions_membership_idx
        on push_subscriptions (membership_id);
    `,
  },
  {
    // Soporte multi-competicion: Champions, La Liga, Hypermotion.
    version: "007_competition",
    sql: `
      alter table groups add column if not exists competition text not null default 'uefa.champions';
      alter table fixtures add column if not exists competition text not null default 'uefa.champions';
      create index if not exists fixtures_competition_idx on fixtures (competition);
      create index if not exists groups_competition_idx on groups (competition);
    `,
  },
  {
    version: "008_competitions_array",
    sql: `
      alter table groups add column if not exists competitions text[];
      update groups set competitions = array[competition] where competitions is null;
      alter table groups alter column competitions set not null;
      alter table groups alter column competitions set default array['uefa.champions'];
    `,
  },
  {
    // Propietario del grupo (quien lo creó).
    version: "009_group_owner",
    sql: `
      alter table groups add column if not exists owner_id uuid references memberships(id) on delete set null;
    `,
  },
  {
    // Ida/vuelta real de las eliminatorias publicada por ESPN.
    version: "010_fixture_leg",
    sql: `
      alter table fixtures add column if not exists leg smallint;
      do $$
      begin
        if not exists (
          select 1 from pg_constraint
          where conname = 'fixtures_leg_check' and conrelid = 'fixtures'::regclass
        ) then
          alter table fixtures add constraint fixtures_leg_check
            check (leg is null or leg in (1, 2));
        end if;
      end $$;
    `,
  },
  {
    // Eventos destacados del partido (goles y tarjetas) publicados por ESPN.
    version: "011_fixture_events",
    sql: `
      alter table fixtures add column if not exists events jsonb not null default '[]'::jsonb;
    `,
  },
  {
    // Estadísticas comparativas del partido publicadas por ESPN.
    version: "012_fixture_statistics",
    sql: `
      alter table fixtures add column if not exists statistics jsonb;
    `,
  },
  {
    version: "013_fixture_season",
    sql: `
      alter table fixtures add column if not exists season integer;
      create index if not exists fixtures_competition_season_idx on fixtures (competition, season);
    `,
  },
];
