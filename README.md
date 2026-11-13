# La Porra · Fútbol

Webapp para pronosticar partidos de fútbol con amigos. Actualmente admite
Champions, Primera y Hypermotion. Se crea una porra, se comparte el enlace y
cada persona introduce sus marcadores antes del pitido inicial. Los partidos y
los resultados se actualizan con datos reales de ESPN y, para las ligas
españolas, con el calendario oficial de LaLiga.

## Arrancar

```bash
npm install
npm run dev
```

Abre http://localhost:3000. No hace falta configurar nada para probar: la app
usa el almacenamiento JSON local y descarga los calendarios al sincronizar.

El almacenamiento JSON local coordina las escrituras de la aplicación mediante
un directorio de bloqueo en el sistema de archivos compartido. Si un proceso se
interrumpe mientras escribe, puede dejar el bloqueo; antes de retirarlo hay que
confirmar que no queda ningún escritor activo. Para despliegues con réplicas usa
PostgreSQL. Los scripts de administración no comparten el bloqueo: detén la
aplicación y otros escritores antes de usarlos y haz una copia de seguridad.
La creación inicial del JSON requiere que el sistema de archivos permita enlaces
duros dentro del directorio de datos.

Para verificar los cambios: `npm test`, `npm run typecheck`, `npm run lint` y
`npm run build`.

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
- **En directo**: mientras se juega, la ficha muestra el minuto y la fase que
  publica ESPN (`1T`, `Descanso`, `2T`, prórroga o penaltis).
- **Sin spoilers**: el modo oculta los marcadores, eventos, estadísticas,
  clasificación y evolución de una jornada mientras quede algún partido sin
  terminar. También se aplica al detalle del partido y a la carga retroactiva.
  La preferencia se guarda en una cookie del navegador.
- **Evolución**: gráfica de puntos acumulados jornada a jornada, con una línea
  por jugador y el total de cada uno.
- **Puntuación**: 3 pts marcador exacto, 1 pt acertar el ganador (o el empate),
  0 el resto. Desempate por exactos y luego por aciertos.
- **Zona horaria**: todo se guarda en UTC y se muestra en `Europe/Madrid`
  (`src/lib/format.ts`).

## Datos: cada cuánto se actualizan

- Fuente: endpoints públicos de ESPN para `uefa.champions`, `esp.1` y `esp.2`
  (sin API key).
- **Automático**: al abrir el grupo se comprueba la antigüedad de los datos y se
  sincroniza si tienen más de **10 minutos**. Cuando hay un partido en juego el
  margen baja a **90 segundos** y la página se refresca sola cada **2 minutos**.
- **Manual**: botón «Actualizar» en la ficha de la jornada.
- **Cron** (recomendado en producción): `GET /api/sync` cada 10-15 minutos,
  protegido obligatoriamente con `CRON_SECRET`. Las notificaciones usan
  `GET /api/notify` y la misma protección.

La sincronización trae calendario completo (fase liga, playoff, octavos,
cuartos, semis y final), horarios, estado (programado / en juego / final) y
marcador. Los pronósticos se conservan porque cada partido tiene un id estable
de ESPN.

Para Primera y Hypermotion, las jornadas se obtienen del calendario JSON que
publica la web oficial de LaLiga. Los cruces se emparejan con ESPN mediante
identidades explícitas de equipos y orden local/visitante, no mediante fechas.
ESPN conserva horarios, resultados, directo e identificadores de pronósticos.

La temporada 2026/27 incluye un respaldo validado en
`src/lib/data/laliga-2026.json` (380 y 462 partidos). Si LaLiga no responde o
devuelve un calendario inválido, se usa ese respaldo. No se inventan jornadas.
Los calendarios ESPN incompletos o cruces desconocidos cancelan la escritura,
conservando el calendario y los pronósticos anteriores.

### Champions: temporada desconocida y transición segura

Los partidos y pronósticos de temporadas anteriores se conservan; la vista
normal usa la temporada activa de cada competición. La interfaz todavía no
incluye un selector para navegar por temporadas históricas. Los partidos antiguos sin
temporada identificada permanecen sin clasificar: no se deduce su temporada por
la fecha. Si ESPN omite un ID de Champions que ya estaba guardado y no tiene
temporada conocida, la sincronización se bloquea para revisión. No uses
`db:reset` ni borres datos para sortear el bloqueo.

La migración de Postgres añade una columna nullable y un índice. Antes de
desplegarla, pruébala con datos sintéticos en una base o rama aislada y verifica
una copia de seguridad.

Las plantillas nuevas de pronósticos incluyen `fixtureId`, `competition` y
`season` (también cuando es `null`). La carga comprueba que identifican el mismo
partido activo; tras un cambio de temporada hay que generar una plantilla nueva.
Las plantillas antiguas sin esos campos solo se aceptan si los equipos y la
jornada no coinciden con otro partido del historial de las competiciones de la
porra. Una identidad parcial se rechaza. Esta comprobación solo puede detectar
ambigüedades presentes en los datos conservados, no partidos ausentes.
Antes de usar estos scripts con Postgres hay que aplicar la migración
`013_fixture_season`; no se infiere la temporada de los registros anteriores.
Como con cualquier carga JSON, detén los demás procesos escritores: el script
no ofrece bloqueo multiproceso ni actualización atómica frente a ellos.

- `npm run calendar:refresh`: regenera el respaldo desde LaLiga, validándolo.
- `npm run calendar:verify`: contrasta el respaldo con ESPN sin acceder a la BD.
- El ID LaLiga `102` corresponde a 2026/27. Antes de cambiar de temporada hay
  que configurar el nuevo ID, revisar equipos y generar su respaldo.
- Los playoffs de Hypermotion aún no están integrados; las plazas «por
  determinar» no se convierten en partidos. Champions mantiene el agrupador ESPN.
- El acceso técnico sin API key no constituye una licencia abierta: revisar
  las condiciones de uso de LaLiga antes de reutilizar sus datos públicamente.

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

## Pronósticos atrasados

Si una jornada se apuntó en papel antes de que la app estuviera lista, se puede
cargar después. El script solo admite partidos ya terminados, se salta el cierre
del kickoff y no toca los resultados: los puntos se recalculan solos con el
marcador real de ESPN.

1. Genera una plantilla con los partidos terminados de una jornada:

   ```bash
   node scripts/generate-template.mjs --matchday 3 --group E62ED --player Sergio --output predictions.json
   ```

   La plantilla incluye la identidad del partido (`fixtureId`, competición y
   temporada), por lo que no debe reutilizarse después de cambiar de temporada.
   Para un jugador concreto, su contenido tiene esta forma:

    ```json
    {
      "group": "E62ED",
      "player": "Sergio",
      "matchdays": [{
        "matchday": 3,
        "matches": [
          { "fixtureId": "espn-123", "competition": "uefa.champions", "season": 2026,
            "fixture": "Real Madrid - Bayern", "score": "2-1" }
        ]
      }]
    }
    ```

    También admite varios jugadores mediante `scores`:

   ```json
    {
      "group": "E62ED",
      "matchdays": [{
        "matchday": 3,
        "matches": [{
          "fixtureId": "espn-123",
          "competition": "uefa.champions",
          "season": 2026,
          "fixture": "Real Madrid - Bayern",
          "scores": { "Sergio": "2-1", "Inés": "1-1" }
        }]
      }]
    }
   ```

2. Primero en seco, luego de verdad:

   ```bash
   node scripts/load-predictions.mjs predictions.json --simular
   node scripts/load-predictions.mjs predictions.json
   ```

   También vale `npm run predictions:load -- predictions.json`, pero para pasar
   opciones (`--simular`, `--overwrite`) hay que usar `node` directamente o
   añadir un segundo `--`.

- `group` es el slug del enlace; también vale `--group E62ED`.
- `player` (o `--player Sergio`) asigna todos los partidos a esa ficha. El
  nombre puede ser corto («Inés») si no hay otra ficha que coincida.
- Los partidos con `score` vacío se ignoran, así puedes rellenar la plantilla
  poco a poco y volver a ejecutarla.
- Las plantillas generadas usan `fixtureId`, competición y temporada. Las
  plantillas antiguas basadas solo en nombres se rechazan cuando son ambiguas.
- Por defecto no pisa un pronóstico que ya exista; usa `--overwrite` si quieres
  reemplazarlo.
- Se puede agrupar por jornadas con `"matchdays": [{ "matchday": 2, "matches":
  [...] }]`.
- Lee `DATABASE_URL` de `.env.local`, así que en este repo escribe en la base de
  producción. El script imprime el destino antes de tocar nada.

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
- `settings`: última sincronización y temporadas activas por competición.

Define siempre `APP_URL` con el dominio real; si no, el redirect de Google
apunta a localhost.

## Comandos

```bash
npm run dev              # desarrollo
npm run build            # build de producción
npm run lint             # eslint
npm run typecheck        # tsc
npm test                 # pruebas unitarias y de scripts
npm run calendar:verify  # verifica los calendarios españoles frente a ESPN
npm run db:reset         # borra grupos y pronósticos (JSON local o Postgres)
npm run predictions:load -- fichero.json           # pronósticos atrasados
node scripts/load-predictions.mjs fichero.json --simular   # ver sin escribir
```

## Ideas para la v2

- Pronóstico de campeón y pichichi como bonus.
- Ver los pronósticos del resto cuando el partido ya ha empezado.
- Selector visual para consultar temporadas históricas conservadas.
