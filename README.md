# La Porra · Champions

Webapp para pronosticar los resultados de la Champions con amigos. Sin
instalaciones: se crea un grupo, se comparte un código de cinco caracteres y
cada uno mete sus marcadores antes del pitido inicial. Los partidos y los
resultados se actualizan solos con datos reales.

## Arrancar

```bash
npm install
npm run dev
```

Abre http://localhost:3000. No hace falta configurar nada para probar: la app
descarga el calendario real de la Champions en el primer arranque.

## Cómo funciona

- **Identidad**: puedes entrar con Google (opcional) o simplemente con tu
  nombre dentro del grupo. La sesión se guarda en una cookie `httpOnly` con un
  token aleatorio; si vuelves con el mismo nombre, recuperas tus puntos.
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
    page.tsx                    landing: entrar con Google, crear o unirse
    g/[code]/page.tsx           jornada, pronósticos y clasificación
    reglas/page.tsx
    api/auth/google/            inicio y callback de OAuth
    api/sync/route.ts           sincronización para cron
  components/                   tarjetas, formularios, botones
  lib/
    db.ts                       persistencia (JSON local, serializada)
    sync.ts                     datos reales de ESPN
    google.ts / auth.ts         OAuth y sesión
    scoring.ts                  puntos y clasificación
    fallback.ts                 calendario de respaldo (sin conexión)
data/db.json                    base de datos local (gitignored)
```

## Producción

`npm run build && npm start`, o Vercel.

Dos avisos:

1. El almacenamiento en JSON necesita **disco persistente**. En Vercel el
   sistema de ficheros es efímero: para producción de verdad cambia
   `src/lib/db.ts` por Postgres/Supabase (solo se toca ese fichero).
2. Define `APP_URL` con el dominio real; si no, el redirect de Google apunta a
   localhost.

## Comandos

```bash
npm run dev         # desarrollo
npm run build       # build de producción
npm run lint        # eslint
npm run typecheck   # tsc
npm run db:reset    # borra data/db.json (grupos y pronósticos incluidos)
```

## Ideas para la v2

- Varios grupos por cuenta con selector.
- Pronóstico de campeón y pichichi como bonus.
- Ver los pronósticos del resto cuando el partido ya ha empezado.
- Notificación push cuando falta 1 hora para el cierre.
- Historial por jornadas y gráfica de evolución.
