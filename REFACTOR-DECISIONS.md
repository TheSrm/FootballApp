# Registro de refactorización

La revisión inicial es estática; los hallazgos son hipótesis hasta comprobarlos con pruebas. Las migraciones históricas, la validación del calendario oficial y el acceso por nombre tienen contratos de compatibilidad y no se eliminan por parecer casos especiales.

## Decisiones y problemas

- Separar el resumen de ESPN de la página de partido y mantener su transformación junto al proveedor.
  - `src/app/partido/[id]/page.tsx` mezcla petición, tipos externos, normalización, deduplicación y presentación.
  - `src/lib/sync.ts` y la página interpretan eventos de ESPN por separado; cambios del proveedor afectan a ambas rutas.
  - El resumen se omite para partidos programados, absorbe errores y depende del identificador `espn-`; estas decisiones se deben mantener explícitas.
- Hacer que todas las mutaciones del almacén JSON compartan el mismo mecanismo de serialización y un modelo de suscripción tipado.
  - `src/lib/db-json.ts` actualiza las suscripciones push sin el bloqueo utilizado para otras escrituras; pueden perderse cambios concurrentes.
  - Las suscripciones están fuera del tipo `Db` y se accede a ellas con `any`.
  - La cola inicial solo bloqueaba por proceso; ahora se complementa con un bloqueo de directorio compartido entre procesos.
  - Una lectura inicial podía crear el respaldo simultáneamente con una escritura; la creación inicial publica un archivo completo solo si no existe y los temporales tienen nombres únicos.
- Clarificar las responsabilidades de la vista de grupo y sus parámetros mediante selectores y navegación propios del dominio.
  - `src/app/g/[slug]/page.tsx` combina sincronización, selección temporal, navegación, privacidad y componentes; reconstruye consultas en varios lugares.
  - Etiquetas de fases y criterios temporales se reparten entre grupo y detalle.
  - El refresco en segundo plano, los spoilers por jornada y las distintas competiciones son comportamientos que requieren caracterización antes de modificarse.
- Mantener una política explícita para cada operación de persistencia, compartida entre los dos backends y verificada mediante contratos de comportamiento.
  - `src/lib/db-json.ts` y `src/lib/db-postgres.ts` difieren en reemplazo de calendarios, sesiones, fusiones y serialización; reemplazar un calendario incompleto puede eliminar pronósticos.
  - Los identificadores ESPN, la completitud del calendario de Champions y la sincronización conjunta de tres competiciones son dependencias implícitas.
  - Migraciones y compatibilidad con datos antiguos no son código muerto; requieren pruebas con datos aislados antes de cambiarlas.
- Mantener el estado de edición ligado a jugador y partido, y separar las respuestas de guardados sucesivos.
  - `src/components/prediction-card.tsx` puede recibir respuestas de guardado fuera de orden y conserva estado inicial al cambiar las propiedades.
  - `src/components/retroactive-panel.tsx` indexa sus valores por partido pero no por jugador.
- Validar en un único límite los destinos locales de OAuth.
  - `src/lib/auth.ts` comprobaba por separado que el destino comenzara por `/`, lo que permitía rutas relativas a otro servidor como `//example.org`.
  - La selección de membresía del callback se puede expresar como una decisión pura, separada de cookies y redirecciones.
- Consolidar las opciones de competición y la semántica de notificaciones en los límites correspondientes.
  - `src/components/landing-forms.tsx` y `src/lib/actions.ts` repiten el catálogo sin validarlo en servidor.
  - `src/app/api/notify/route.ts` usa todos los partidos pero el mensaje menciona Champions; el cliente push no comprueba el estado HTTP.
- Mantener los scripts de administración como consumidores explícitos de un contrato común, sin ejecutarlos contra datos reales durante las pruebas.
  - `scripts/generate-template.mjs` y `scripts/show-predictions.mjs` dependen directamente de ambos esquemas y mezclan jornadas de competiciones distintas.
  - Los scripts difieren al cargar configuración y algunos pueden modificar o borrar datos de producción.

## Decisiones pendientes de producto o seguridad

- El código y el historial indican que la carga retroactiva se abrió a todos los miembros, aunque un comentario dice lo contrario. No restringirla sin confirmación.
- La recuperación por nombre sin contraseña está documentada; cambiarla requiere decidir una política de identidad y recuperación.
- La suscripción anónima y el respaldo inicial ficticio tienen implicaciones de despliegue; se mantienen como decisiones explícitas sin modificar secretos ni datos de producción.
- El calendario de LaLiga para 2026, la falta de playoffs de Hypermotion y el fallback oficial son limitaciones explícitas, no simplificaciones seguras.
- En ESPN un gol y una anulación pueden tener identificadores o datos incompletos; se evita eliminar goles distintos sin evidencia suficiente, aunque esto puede mostrar ambos eventos si el proveedor no permite emparejarlos inequívocamente.
- El usuario ha elegido bloquear la sincronización si desaparece un partido de Champions de la temporada activa ya almacenado, en vez de borrar sus pronósticos o conservarlo silenciosamente.
- El usuario ha elegido conservar el histórico de temporadas. Las escrituras conservan partidos y pronósticos de temporadas anteriores; los registros legados sin temporada no se atribuyen por fecha.
- El usuario ha elegido ocultar resultados hasta el final de cada jornada. En Champions, ESPN no proporciona una jornada explícita en el marcador consultado y la agrupación actual se infiere por fechas; un aplazamiento podría asociarse a otra jornada y afectar a esta protección.
- El inicio de la descarga ESPN se compara con el último inicio aplicado dentro del bloqueo de escritura: Postgres usa la transacción y JSON un directorio de bloqueo compartido. Un inicio anterior o igual se rechaza sin actualizar fixtures ni TTL; fallos de descarga no avanzan la marca. Los datos legados sin marca y llamadas antiguas a `applyFixtures` siguen funcionando, pero estas últimas no participan en la garantía de orden.
- El reloj de pared en milisegundos exige relojes sincronizados entre hosts: deriva, ajustes hacia atrás o empates pueden rechazar una respuesta más nueva o permitir una más antigua. Para orden estricto entre máquinas haría falta asignar un número secuencial compartido antes de descargar. El bloqueo JSON requiere un sistema de archivos compartido con `mkdir` atómico; si un proceso muere con el lock adquirido, se agota la espera de 30 segundos y el error identifica el directorio `.lock`. Solo debe retirarse manualmente tras confirmar que ningún escritor sigue activo. No se recupera automáticamente para evitar escrituras simultáneas. El límite de espera también usa reloj de pared y puede variar si este se ajusta. La prueba sintética fuerza contención entre dos procesos locales, pero no valida la atomicidad de sistemas de archivos distribuidos ni coordina escritores antiguos o externos que no respeten el bloqueo.
- El importador de pronósticos JSON no comparte el bloqueo de la aplicación: debe ejecutarse con los demás escritores detenidos y con copia de seguridad.

## Línea de partida

- `npm test`, `npm run typecheck` y `npm run build`: correctos.
- `npm run lint`: limpio tras la refactorización.
- La cobertura añadida cubre sincronización, puntuación, identidad, spoilers, scripts y contratos de persistencia mediante dobles y archivos temporales; Postgres real aún requiere una rama o base aislada.

## Avance

- Extraído el adaptador de ESPN y añadidas pruebas de su contrato.
- Serializadas las suscripciones JSON en la cola del almacén y coordinadas las escrituras entre procesos mediante bloqueo de directorio.
- El estado retroactivo se identifica por jugador y partido y permite guardar el 0-0 inicial.
- El soporte de push se consulta sin una actualización síncrona de estado en un efecto.
- La selección de jornada y su reloj explícito se separan de la página; el tipo de ficha se define independientemente del componente cliente.
- El catálogo de competiciones alimenta también el formulario y la validación del marcador se comparte entre las acciones ordinaria y retroactiva.
- La sincronización rechaza respuestas ESPN manifiestamente incompletas antes de persistir. Ambos almacenes bloquean la desaparición de IDs de la temporada confirmada; los IDs antiguos de Champions sin temporada se protegen de forma conservadora y pueden requerir reconciliación.
- Las pruebas incluyen selección de jornada, puntuación, concurrencia local y protección frente a respuestas ESPN incompletas; `npm test` busca también pruebas en subdirectorios.
- Las consultas de grupo por ID y por slug comparten las columnas requeridas por el mapeador Postgres, incluido el propietario. No se ha conectado a una base de producción para probarlo.
- Los guardados ordinarios verifican que la sesión siga perteneciendo al jugador que inició la edición; la cola de cliente sigue siendo local al navegador.
- Las sincronizaciones concurrentes dentro del proceso comparten trabajo, esperan las peticiones ya iniciadas incluso en caso de fallo y tienen pruebas con barreras controladas.
