# La Porra · Champions

Webapp para pronosticar los resultados de la Champions con amigos. Sin
instalaciones: se crea un grupo, se comparte el enlace y cada uno mete sus
marcadores antes del pitido inicial. Los partidos y los resultados se actualizan
solos con datos reales.

## Arrancar

```bash
npm install
npm run dev
```

Abre http://localhost:3000. No hace falta configurar nada para probar: la app
descarga el calendario real de la Champions en el primer arranque.

## Cómo funciona

- **Identidad**: puedes entrar con Google (opcional) o simplemente con tu
  nombre dentro del grupo. La sesión es una cookie `httpOnly` cuyo token se
  guarda **hasheado** en la base de datos, con caducidad de un año; si vuelves
  con el mismo nombre, recuperas tus puntos.
- **Varias porras**: con Google puedes jugar en varias a la vez. Al abrir un
  enlace entras en esa porra; al iniciar sesión sin enlace, si juegas en más de
  una eliges en `/porras` (la portada recuerda con qué cuenta entraste).
- **Cierre por partido**: los pronósticos se bloquean en el kickoff de cada
  partido, no al empezar la jornada. Se valida en el servidor.
- **Puntuación**: 3 pts marcador exacto, 1 pt acertar el ganador (o el empate),
  0 el resto. Desempate por exactos y luego por aciertos.
- **Zona horaria**: todo se guarda en UTC y se muestra en `Europe/Madrid`
  (`src/lib/format.ts`).

## Datos: cada cuánto se actualizan

- Fuente: endpoint público de ESPN para `uefa.champions` (sin API key).
- **Automático**: al abrir el grupo se comprueba la antigüedad de los datos y se
  sincroniza si tienen más de **10 minutos**. Cuando hay un partido en juego el
  margen baja a **90 segundos** y la página se refresca sola cada **2 minutos**.
- **Manual**: botón «Actualizar» en la ficha de la jornada.
- **Cron** (recomendado en producción): `GET /api/sync` cada 10-15 minutos,
  protegido con `CRON_SECRET`.

La sincronización trae calendario completo (fase liga, playoff, octavos,
cuartos, semis y final), horarios, estado (programado / en juego / final) y
marcador. Los pronósticos se conservan porque cada partido tiene un id estable
de ESPN.

## Login con Google

1. En [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
   crea un **ID de cliente OAuth** de tipo *Aplicación web*.
2. Añade como URI de redirección autorizada:
   - `http://localhost:3000/api/auth/google/callback`
   - `https://tu-dominio.com/api/auth/google/callback`
3. Copia `.env.example` a `.env.local` y rellena:

   ```
   APP_URL=http://localhost:3000
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```

Sin esas variables el botón de Google desaparece y todo funciona como antes.
Quien ya esté jugando puede vincular su cuenta desde la cabecera del grupo.

## Estructura

```
src/
  app/
    page.tsx                    landing: entrar con Google, crear el grupo
    porras/page.tsx             tus porras cuando juegas en varias
    g/[slug]/page.tsx           jornada, pronósticos y clasificación
    reglas/page.tsx
    api/auth/google/            inicio y callback de OAuth
    api/sync/route.ts           sincronización para cron
  components/                   tarjetas, formularios, botones
  lib/
    db.ts                       elige JSON o Postgres según el entorno
    db-json.ts                  persistencia local (data/db.json)
    db-postgres.ts              persistencia en Postgres (producción)
    migrations.ts               esquema y traspaso de datos (se aplica solo)
    sync.ts                     datos reales de ESPN
    google.ts / auth.ts         OAuth y sesión
    memberships.ts              porras de una misma cuenta de Google
    scoring.ts                  puntos y clasificación
    fallback.ts                 calendario de respaldo (sin conexión)
data/db.json                    base de datos local (gitignored)
```

## Producción

`npm run build && npm start`, o Vercel.

**Base de datos.** En local no hay que configurar nada: se usa `data/db.json`.
En cuanto defines `DATABASE_URL`, la app usa Postgres (Neon, Supabase, RDS…) y
crea el esquema sola en el primer arranque. En Vercel el sistema de ficheros es
efímero, así que la variable es obligatoria allí:

1. Crea un proyecto en [Neon](https://neon.tech) (plan gratis) y copia la
   cadena de conexión **pooled**.
2. En Vercel → *Settings → Environment Variables*:

   ```
   DATABASE_URL=postgresql://...
   APP_URL=https://tu-dominio.vercel.app
   CRON_SECRET=<cadena aleatoria>
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```

3. Deploy. Las tablas se crean solas en la primera petición. Las migraciones
   viven en `src/lib/migrations.ts` y se aplican en orden una única vez,
   anotadas en `schema_migrations`; las bases creadas con el modelo antiguo se
   convierten sin perder fichas, sesiones ni pronósticos.

**Esquema.** Personas y porras están separadas para que una misma cuenta de
Google pueda jugar en varias:

- `accounts`: la persona (`google_sub`, email, avatar). Única por cuenta.
- `groups`: la porra, con su `slug` público del enlace.
- `memberships`: la ficha (nombre elegido) de una cuenta dentro de una porra.
  Única por `(group_id, account_id)` y por nombre dentro del grupo.
- `sessions`: sesiones abiertas; se guarda solo el hash del token.
- `fixtures`: calendario de ESPN (id de ESPN como clave).
- `predictions`: marcador de una ficha para un partido, `(membership_id,
  fixture_id)`.
- `settings` / `sync_runs`: última sincronización e historial del cron.

Define siempre `APP_URL` con el dominio real; si no, el redirect de Google
apunta a localhost.

## Comandos

```bash
npm run dev         # desarrollo
npm run build       # build de producción
npm run lint        # eslint
npm run typecheck   # tsc
npm run db:reset    # borra grupos y pronósticos (JSON local o Postgres)
```

## Ideas para la v2

- Varios grupos por cuenta con selector.
- Pronóstico de campeón y pichichi como bonus.
- Ver los pronósticos del resto cuando el partido ya ha empezado.
- Notificación push cuando falta 1 hora para el cierre.
- Historial por jornadas y gráfica de evolución.
