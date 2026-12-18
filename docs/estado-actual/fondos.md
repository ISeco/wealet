# Fondos

- CRUD completo. Balance derivado por agregación SQL — sin columna `balance` en `Fund`.
- `/fondos` tiene tabs de scope **Todas / Del framework / Propios**, filtrado 100% client-side por `frameworkSlot !== null` (mismo patrón que Categorías). Todos los fondos se siguen trayendo con `useFunds()`, sin filtro server-side — un framework nunca oculta los fondos propios del usuario.
- Cambio de framework (`HealthService.provisionFrameworkFunds`, transaccional): archiva los fondos-slot del framework saliente y reactiva (misma fila, mismo historial) o crea los del entrante. Restaura `isOperative` desde el template al reactivar; preserva `name`/`classification`/`targetPercentage`/`countsForRunway` que el usuario haya customizado. Colisión de nombre con un fondo activo se traduce a `409 Conflict`. El índice único de nombre de fondo aplica a *todos* los fondos activos (no solo propios) — archivar libera el nombre.
- `POST /funds/preset` (onboarding, incluido "Reconfigurar fondos" desde Ajustes) delega en el mismo `provisionFrameworkFunds`, sin templates propios duplicados.
- `targetPercentage` (meta de asignación) acepta enteros **0–100** (`@Min(0)` en los DTOs + validación en `FundFormDrawer`); vacío = sin meta. En BD es `integer` nullable sin CHECK. Un 0 se trata igual que sin meta en la distribución del ingreso y en `AdherenceChart`.
- Botón eliminar vive en el header de `FundDetail.tsx` (junto a "Editar"), no en el drawer de edición. `FundFormDrawer` es solo create/edit.
- `FundDetail.tsx` navega por mes reutilizando `MonthSelector` del Dashboard. Endpoint dedicado `GET /transactions/months?fundId=` — a diferencia de `/reports/months` (global, tope 12 meses), es scoped al fondo, sin tope de antigüedad, y siempre incluye el mes actual aunque esté vacío. Lista de movimientos paginada (10/página).
- `GET /reports/runway` excluye fondos archivados.
- Responsive: resumen por clasificación usa el mismo container query de `StatRow`; el grid `FundHeaderCard`+`FundStatsColumn` usa `auto-fit`/`minmax(320px,1fr)` (con 2 ítems no hay estado intermedio con hueco).
- Usa `Button`/`SegmentedTabs`/icons/`classColor()` compartidos; `CLASS_ORDER` y `MONTH_NAMES` centralizados (sin arrays locales duplicados).
- **Archivar / restaurar**: `POST /funds/:id/archive` y `/restore` (ver ADR-10). Archivar (con o sin saldo, con aviso) guarda `archive_reason = 'archived'` y `isOperative = false`; restaurar lo deja activo con `isOperative = true`. `/fondos` muestra el enlace `Archivados (N)` (solo si N > 0) hacia `/fondos/archivados`, que lista únicamente los fondos archivados por el usuario (`GET /funds?status=archived`) con botón Restaurar. Los eliminados o archivados por cambio de framework no aparecen y no se restauran.
- Detalle de un fondo archivado: solo lectura (banner "Fondo archivado el … Es de solo lectura."; Restaurar solo si lo archivó el usuario, sin Archivar/Eliminar/Editar). Restaurar con el nombre ocupado muestra "Ya tienes un fondo activo con este nombre. Renómbralo antes de restaurar este."
- Fondos del framework activo: en el detalle no hay Archivar ni Eliminar, solo el aviso "Este fondo pertenece a tu framework de salud financiera…" (API: 409 `Framework funds cannot be deleted or archived`). Los fondos propios muestran Archivar (diálogo neutro, `ConfirmDialog tone="neutral"`) y Eliminar (diálogo de peligro).
- Movimientos nuevos (transacción o transferencia) en un fondo archivado → 409 `Fund is archived`; el selector de origen y Transferencias solo ofrecen fondos activos.
- Eliminar no es restaurable: el texto del diálogo lo dice y los movimientos se conservan y siguen contando en el patrimonio.
- **Paso de producción** (migración `AddArchiveReasonToFunds`): compilar primero (`pnpm --filter api build`), porque `migration:run:prod` corre desde `dist/`, con las variables de la BD de producción; luego `pnpm --filter api migration:run:prod` **antes** de que suba la API nueva, y desplegar la API nueva justo después: entre ambos pasos la API vieja falla (500, violación del CHECK) al eliminar un fondo o al cambiar/reconfigurar el framework, así que conviene evitar esas acciones en esa ventana. La consulta de control es solo informativa: los fondos que aparezcan quedan como `framework_switch`, ocultos, y se reactivan en el próximo aprovisionamiento como hoy; no requiere acción manual (la migración marca todo fondo archivado con `framework_slot` como `framework_switch`; comparar el slot con `framework_activo` — los prefijos son `50_30_20_`, `jars_`, `profit_first:`):
  ```sql
  SELECT f.id, f.user_id, f.name, f.framework_slot, f.archived_at, hp.framework AS framework_activo
  FROM funds f
  LEFT JOIN health_profiles hp ON hp.user_id = f.user_id
  WHERE f.framework_slot IS NOT NULL AND f.archived_at IS NOT NULL
  ORDER BY f.user_id, f.archived_at;
  ```
