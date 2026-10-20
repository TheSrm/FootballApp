# Development Notes & Lessons Learned

> Mantén este archivo actualizado con cada hallazgo relevante. Evita repetir errores.

---

## Next.js 15+ Server Actions

### ❌ No uses `revalidatePath` con rutas dinámicas en Server Actions
```ts
// MAL - causa timeout en Vercel (ERR_ABORTED)
export async function toggleNoSpoilersAction() {
  await toggleNoSpoilers();
  revalidatePath("/g/[slug]", "page");  // 💥 No resuelve la ruta dinámica
}
```

### ✅ Next.js revalida la página actual automáticamente
```ts
// BIEN - basta con mutar la cookie/DB
export async function toggleNoSpoilersAction() {
  await toggleNoSpoilers();  // Next.js hace router.refresh() implícito
}
```
**Regla**: Si el Server Action se invoca desde `<form action={...}>` en la misma página, **nunca** llames a `revalidatePath` manualmente.

---

## Cookies

### ❌ Borrar cookie sin `path` coincide
```ts
store.delete("cookie_name");  // 💥 Falla si se creó con path="/"
```

### ✅ Usar mismo `path` al crear y borrar
```ts
// Crear
store.set("cookie_name", "1", { path: "/", ... });

// Borrar
store.delete("cookie_name");  // Next.js usa path="/" por defecto en delete()
```
**Nota**: En `next/headers` v15, `delete()` ya usa `path: "/"` por defecto. No pases segundo argumento.

---

## React Purity (ESLint `react-hooks/purity`)

### ❌ `Date.now()` / `Date.parse()` en render
```ts
const hideMatchday = current.some(v => Date.parse(v.kickoff) <= Date.now());
// 💥 "Cannot call impure function during render"
```

### ✅ Extraer a variable fuera del loop o usar `useEffect` en cliente
```ts
// Server Component: calcular una vez
const now = Date.now();  // Una sola llamada, no en callback
const hideMatchday = current.some(v => Date.parse(v.kickoff) <= now);

// O en Client Component:
const started = useStarted(kickoff);  // hook con useEffect + interval
```

---

## Vercel Deployment

- **No testees en local** salvo que se pida explícitamente (el usuario prueba en producción).
- Los logs de build en Vercel son la fuente de verdad para TypeScript/ESLint.
- `x-vercel-id` header confirma deploy nuevo (`age=0` = fresh).

---

## Testing con Playwright/Browser Tools

- Las pestañas se quedan "loading" si hay requests pendientes (prefetch de RSC).
- Usa `browser.network.list({ tabID })` para ver requests fallidos (`ERR_ABORTED` = server action timeout).
- `browser.wait({ condition: "text", ... })` es más fiable que `reload()` + snapshot.

---

## Patrones de UI - Botones

### Clases base en `globals.css`
```css
.btn          /* Botón principal (ink bg) */
.btn-plain    /* Botón secundario (border rule) */
.link-btn     /* Botón tipo enlace (eyebrow, sin bg/border) */
```

### Estados obligatorios
```css
:hover   { color/bg change }
:active  { transform: scale(0.98) }
:focus-visible { outline: 2px solid var(--color-signal); outline-offset: 2px }
:disabled { cursor: not-allowed; opacity: 0.5 }
```

**Aplicar a**: `<button>`, `<Link>`, `<a>` que actúan como acciones.

---

## Esquema de Base de Datos (Postgres/JSON)

- `players` → `memberships` + `accounts` (separación identidad/pertenencia).
- `sessions.tokenHash = sha256(token)` — nunca guardar token en claro.
- `fixtures.liveClock` / `livePhase` — nulos en histórico, poblados en vivo.
- `predictions` únicas por `(groupId, playerId, fixtureId)` (upsert).

---

## Sincronización ESPN

- Endpoint: `site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard`
- Cache: 10 min default, 90 seg si hay `live`.
- Auto-refresh en cliente: 2 min mientras `hasLiveWindow()`.
- Cron recomendado: `GET /api/sync` cada 10-15 min (header `Authorization: Bearer ${CRON_SECRET}`).
- **No bloquear el render**: `ensureFresh()` en fire-and-forget (`ensureFresh(...).catch(() => {})`), no `await`. Los datos se actualizan en la próxima carga o via `LiveRefresh`.
- **Suspense streaming**: Envolver contenido pesado en `<Suspense fallback={<Skeleton />}>` para mostrar algo inmediatamente. El esqueleto se envía al instante y el contenido stream cuando los datos estén listos.
- **useTransition en mutaciones**: Envolver `savePrediction` / `router.refresh()` en `startTransition()` para no bloquear interacciones del usuario mientras se guarda. Mostrar "Guardando…" con `isPending`.
- **useOptimistic para toggles**: El estado visual cambia al instante; el server action sincroniza en background.

---

## Pronósticos Retroactivos

### Scripts disponibles
1. **`scripts/generate-template.mjs`**: genera plantilla JSON con partidos terminados de una jornada.
   ```bash
   node scripts/generate-template.mjs --matchday 3 --group PglNM93Nh_OU --player "Sergio Regueiro"
   ```
2. **`scripts/load-predictions.mjs`**: carga pronósticos desde JSON a la DB.
   ```bash
   node scripts/load-predictions.mjs plantilla.json --simular   # preview
   node scripts/load-predictions.mjs plantilla.json             # cargar
   ```

### Formatos JSON soportados
- **Grupal**: `{ "group": "slug", "matches": [{ "fixture": "A - B", "scores": { "Jugador": "2-1" } }] }`
- **Jugador-centrado**: `{ "group": "slug", "player": "Nombre", "matches": [{ "fixture": "A - B", "score": "2-1" }] }`
- **Por jornadas**: `{ "group": "slug", "matchdays": [{ "matchday": 3, "matches": [{ "fixture": "A - B", "score": "2-1" }] }] }`

### Reglas del loader
- Partidos se identifican por texto "Local - Visitante" (nombre completo o abreviatura).
- Jugadores se identifican por tokens normalizados (nombre corto funciona si es unívoco).
- Scores vacíos se saltan (plantilla rellenable progresivamente).
- Partidos no terminados se rechazan salvo `--allow-unfinished`.
- Pronósticos existentes se preservan salvo `--overwrite`.
- `--simular` / `--dry-run` nunca escriben.

### Flujo completo
1. Generar plantilla: `node scripts/generate-template.mjs --matchday N --group SLUG --player "Nombre"`
2. Rellenar scores en el JSON.
3. Preview: `node scripts/load-predictions.mjs plantilla.json --simular`
4. Cargar: `node scripts/load-predictions.mjs plantilla.json`
5. Commit del JSON actualizado.

---

## No Spoilers Mode

- Cookie `porra_nospoilers` (httpOnly, 1 año).
- `inProgress`: un partido está "en juego" si `status === "live"` o `status === "scheduled"` con kickoff ya pasado.
- `hideResult` (por partido): `noSpoilers && inProgress(partido)`. Los partidos terminados muestran su resultado.
- `hideMatchday` (nota): `noSpoilers && any inProgress` en la jornada seleccionada.
- `hideStandings`: `noSpoilers && any inProgress` en cualquier jornada → oculta clasificación + evolución.
- Sanitizar `fixture` antes de pasarlo a Client Component (`homeScore: null, awayScore: null, points: null`) solo para partidos en juego.

---

## Comandos Útiles

```bash
npm run lint        # ESLint (incluye react-hooks/purity)
npm run typecheck   # tsc --noEmit
npm run build       # Build completo (lint + typecheck + compile)
npm run dev         # Dev server (Turbopack)
```

---

## Próximas Mejoras (Backlog)

- [ ] Rotar password Neon + actualizar `DATABASE_URL` en Vercel/.env.local
- [ ] Regenerar slug de grupo `E62ED` (5 chars → más legible)
- [ ] Tests E2E automatizados para login / predicciones / no-spoilers
- [ ] PWA: manifest + service worker offline (fallback fixtures)
- [ ] Migración a App Router completo (eliminar pages/ si queda algo)

---

*Última actualización: 2026-10-20 — commit c1eba4f*