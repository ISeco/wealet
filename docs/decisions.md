# Architecture Decisions

Consult this file when you need to understand *why* something is built a certain way,
or before making a decision that might conflict with an existing one.

---

## ADR-01 — Modular Monolith (not microservices)

Single NestJS backend organized in modules with explicit domain boundaries.
Each module exposes its service as an internal API — no module accesses another module's repository directly.

**Trade-off:** everything deploys together. Acceptable at this scale. Modular structure leaves the door open to extract a service later if needed.

---

## ADR-02 — TypeORM with versioned migrations

TypeORM as ORM. Migrations versioned in git. `synchronize: false` in all environments — no exceptions.

**Trade-off:** worse DX than Prisma. Chosen because it aligns with the enterprise stack used in ongoing job interviews and can be defended in depth.

---

## ADR-03 — Money as integer in minimum currency unit

Amounts stored as `BIGINT` in the currency's minimum unit. Never `FLOAT` or `DECIMAL`.
CLP has no decimals (1 peso = 1 unit). USD has 2 decimal places (1 dollar = 100 cents).
`currency` field (ISO 4217) on every transaction, default `CLP`.
All formatting goes through the `Money` helper in `common/money/`.

**Trade-off:** presentation layer must format (divide by 10^exponent). Minimal cost; the helper encapsulates it.

---

## ADR-04 — JWT access token + rotating refresh token

- Access token: short-lived (~15 min), returned in response body, stored in memory on the client (NOT localStorage).
- Refresh token: long-lived (~7 days), stored **hashed** in DB, sent as `httpOnly; Secure; SameSite=None` cookie.
- Refresh is **rotated** on each use — old token revoked immediately on reuse detection.
- Passwords hashed with `argon2`.
- Cross-origin setup (Vercel + Railway): CORS with `credentials: true`, explicit origin whitelist.

**Trade-off:** more moving parts (`/refresh` endpoint, rotation logic). Worth it — auth is the first thing a technical reviewer looks at.

---

## ADR-05 — Row-level multi-tenancy

Every user-owned entity has `userId` FK. Isolation enforced in the service layer: `userId` always comes from `@CurrentUser()` (the authenticated JWT), never from the request body.

No controller builds queries. No service trusts a client-supplied `userId`.

Verified by mandatory cross-user E2E tests (user A cannot read or modify user B's data).

**Trade-off:** not DB-level RLS (Postgres row-level security). The explicit service pattern + tests is more demonstrable and less fragile for this scope.

---

## ADR-06 — Excel import: preview before commit

Import is a two-step flow: **parse + validate → preview (with duplicate flags) → confirmed commit**.
Duplicate detection via a hash of (sheet name + fund name + cell reference + amount), stored as `dedupeHash` —
the physical Excel cell is a more reliable identity than (date + amount + description) for this ledger format,
since the same description can repeat across unrelated rows.
Uniqueness enforced at DB level (partial unique index where `source = 'import'`).

**Trade-off:** more work than a direct INSERT. This is the feature with the highest signal-per-hour-invested ratio — don't simplify it.

---

## ADR-07 — Envelope system (Funds) as core domain

The domain spine is `Fund` (envelope), not loose transactions.
Each fund has a `classification`: `available`, `reserve`, or `committed`.
Every transaction hits exactly one fund (`fundId`).
Reallocations between funds are `Transfer` — they don't change net worth.
Fund balance is derived via SQL aggregation (never a stored column).

**Downstream design decisions:**
- Net worth = aggregate funds by `classification`
- Runway = `Σ(funds where countsForRunway = true)` ÷ average monthly burn
- Jars of Eker = a factory that seeds 6 funds with preset classifications — no extra schema needed
- Categories remain, but as an analysis dimension on transactions, not the domain spine

**Trade-off:** more complex than Category + Transaction. The atomic transfer, derived balance, and segmented net worth are the technically interesting parts — don't simplify them away.

**Note — API additions from design review (2026-06):** the design prototype surfaced a few endpoints the original API lacked. Importantly, they introduce **no new pattern**: `/funds/:id/history` and `/reports/cash-flow` are SQL-aggregated reads consistent with the derived-balance rule above, and `/funds/preset` is the implementation of the Jars-factory seed mentioned in this ADR. The canonical endpoint list lives in `modules.md` (single source of truth) — not duplicated here.

---

## ADR-08 — Endpoint unificado `/activity` para el timeline de Transacciones

La vista Transacciones muestra transacciones y transferencias mezcladas en un timeline cronológico.

**Problema:** el enfoque de doble llamada (`GET /transactions` + `GET /transfers`) hace imposible paginar el resultado combinado correctamente — la página 1 de cada stream no equivale a los N eventos más recientes del timeline unificado. Cualquier intento de mezclar en el cliente produce un orden incorrecto.

**Solución:** endpoint único `GET /activity` que ejecuta un `UNION ALL` en SQL entre `transactions` y `transfers`, aplica filtros, ordena por `occurred_on DESC`, y pagina sobre el resultado combinado. La respuesta incluye un discriminador `type: 'transaction' | 'transfer'` para que el frontend renderice cada item según su naturaleza.

**Trade-off:** TypeORM no soporta UNION nativo — se usa `DataSource.query()` con raw SQL parametrizado. Es aceptable porque es un endpoint de lectura puro, la query usa parámetros posicionales (sin concatenación de strings de usuario), y sigue el patrón ya establecido en `reports.service.ts`.

**`netWorthAfter`:** cada item trae el patrimonio total después del movimiento (string CLP, unidad mínima), calculado con una ventana `SUM(delta) OVER (ORDER BY occurred_on, created_at, id)` sobre todos los movimientos del usuario *antes* de aplicar los filtros (no depende del filtro ni de la página); la lista desempata por `id DESC`.

**`GET /transfers` se mantiene** para el formulario de creación y cualquier uso puntual que no necesite el timeline combinado. `/activity` es el endpoint del listado paginado.

---

## ADR-09 — API de tipo de cambio consumida solo vía proxy del backend

Para ingresar transacciones en moneda extranjera (ver spec de moneda extranjera), el prellenado del tipo de cambio se obtiene de una API externa (mindicador.cl, dólar observado). **Esa API se consulta únicamente desde el backend, nunca desde el navegador.** El frontend llama a nuestro propio endpoint `GET /exchange-rate?from=USD`; el `ExchangeRateService` es quien habla con el proveedor.

**Por qué el proxy y no un fetch directo desde el front:**
- **Sin CORS.** Servidor↔servidor no depende de que el proveedor habilite nuestro origen.
- **Punto único de control.** Cache (~6h), timeout (~3s) y degradación a `null` viven en un solo lugar; con fetch desde el cliente cada navegador re-consultaría sin cache compartido.
- **Aislamiento del proveedor (anti-corruption layer).** El front depende de nuestro contrato `{ rate, date, source }`, no del formato de mindicador. Cambiar de fuente (u optar por el SOAP del Banco Central) no toca el frontend.
- **Secretos fuera del bundle.** Hoy mindicador es sin API key, pero fuentes financieras suelen exigir token/credenciales. Ese secreto jamás puede viajar en el bundle del navegador — vive en variables de entorno del backend.
- **Resiliencia y auditoría del lado servidor.** Logging, rate-limiting y fallback con gracia (el `null` diseñado) pertenecen al backend.

**El valor manual siempre manda.** El tipo de cambio de la API es solo un prellenado de referencia (dólar observado, con rezago); el usuario lo ajusta al valor real que le cobró el banco. Por eso la API es *best-effort*: si falla, el flujo no se rompe.

**Cliente HTTP — `fetch` nativo, no `HttpService`/`@nestjs/axios`.** El `ExchangeRateService` usa el `fetch` global (Node 18+, `undici`) con `AbortController` para el timeout, en vez del `HttpModule`/`HttpService` idiomático de NestJS (un wrapper sobre Axios que devuelve `Observable<AxiosResponse>`). Razones:
- **Sin dependencias nuevas.** `HttpService` exige `@nestjs/axios` + `axios`. Para una sola llamada GET no compensa.
- **Alcance mínimo.** Lo que `HttpService` te da hecho — parse de JSON, error automático en 4xx/5xx, timeout por config, interceptors, reintentos, `baseURL` — hoy no se necesita. El costo aquí son tres líneas (`response.ok`, `.json()`, `AbortController`), no un patrón.
- **`fetch` es estándar.** Desde Node 18 es nativo; la propia doc de NestJS trata `HttpService` como opcional. `AbortController` aborta la operación completa (conexión + lectura del body), que es el comportamiento deseado para el timeout de ~3s.

**Cuándo migrar a `HttpService`:** si aparecen reintentos, interceptors (logging/headers de auth centralizados), varias APIs externas, o una `baseURL` compartida — ahí Axios paga su costo. Mientras sea un GET best-effort que degrada a `null`, `fetch` es la opción correcta.

**Trade-off:** un endpoint y un servicio propios en vez de pegarle directo desde el front. Es exactamente el patrón esperado en un contexto de banca/retail y el costo es mínimo; degradar a `null` mantiene la feature usable aunque el proveedor caiga.

---

## ADR-10 — Archivar fondos: motivo, protección del framework y movimientos bloqueados

**Contexto.** `archivedAt` se usaba para dos cosas distintas (eliminar un fondo y archivarlo por cambio de framework) y no había forma de que el usuario archivara a propósito y luego restaurara.

**Decisión.**
- **`archive_reason`** (`deleted` | `archived` | `framework_switch`, `NULL` si y solo si `archived_at IS NULL`, con CHECK). `archivedAt` no cambia de significado: todo lo que ya excluía archivados (runway, reportes, salud, asignación mensual, Transferencias, índice único de nombre) sigue igual. Solo los fondos con motivo `archived` aparecen en Archivados y se pueden restaurar.
- **Fondos del framework protegidos.** `frameworkSlot IS NOT NULL AND archivedAt IS NULL` no se puede eliminar ni archivar (409); lo único que los archiva o reactiva es `provisionFrameworkFunds`. Editar sigue permitido. Evita que el usuario deje el framework activo con un slot roto.
- **Movimientos bloqueados.** Crear una transacción o transferencia desde/hacia un fondo archivado (cualquier motivo) devuelve 409 `Fund is archived`. Editar una transacción existente de un fondo archivado sigue permitido si no cambia de fondo.
- **Archivar con saldo está permitido**, con aviso en el diálogo: el saldo sigue contando en el patrimonio (los reportes de patrimonio no filtran por `archivedAt`).
- **Restaurar** exige motivo `archived` y que el nombre no esté ocupado por un fondo activo (409); deja `isOperative = true`, como los fondos propios nuevos.
- **Import de Excel** busca fondos solo entre los activos; si un nombre coincide con uno archivado, la vista previa avisa (`archivedFundMatches`) y se crea un fondo nuevo.

**Trade-off.** Eliminar un fondo ya archivado lo deja sin posibilidad de restaurarse (motivo `deleted`). La migración `down` pierde la distinción entre `archived` y `deleted`.

---

## §7 — Engineering Best Practices

### Architecture
- Domain logic (balance derivation, runway, framework adherence, dedupe) lives **inline in each module's service** (`funds.service.ts`, `reports.service.ts`, `import-export.service.ts`), not split into separate calculator classes. At this scale, one service per domain is the right level of indirection — splitting `BalanceCalculator`/`RunwayCalculator`/`DedupeService` out today would be an abstraction with a single caller and no real benefit (see "what we deliberately don't do" below).
- Services inject TypeORM's `Repository<Entity>` directly via `@InjectRepository()` — no repository-interface/DI-token layer on top. NestJS's own DI already lets tests mock the repository; an extra interface would duplicate what NestJS gives for free.
- We do NOT do full hexagonal/ports-and-adapters — too much ceremony for a project this size.

### SOLID applied to this project
- **S**: one service per domain; `reports/` (read) is separate from `transactions/` (write). A service owns one aggregate's read+write logic rather than being split further.
- **O**: financial frameworks (50/30/20, Jars, Fondos) are open for extension via `FRAMEWORK_FUND_TEMPLATES` in `health/framework-funds.ts` — adding a new framework = new entry in the templates map. The `FinancialFrameworkStrategy` class hierarchy was removed; targets live as `frameworkSlot` + `targetPercentage` on each `Fund` row, which is more granular and needs no extra abstraction layer.
- **L**: all strategies honor the same contract; interchangeable without breaking consumers.
- **I**: small, focused interfaces where they exist — specific DTOs per endpoint; `FinancialFrameworkStrategy` is intentionally narrow (one method).
- **D**: services depend on NestJS DI to receive their `Repository<Entity>` and collaborator services — concrete TypeORM types, not hand-rolled abstractions over them.

### Clean Code
- Names express intent. Short functions with a single job. No magic numbers — use named constants.
- Guard clauses and early returns over nested conditionals.
- DRY with judgment — KISS and YAGNI take priority. Don't abstract until there are 2–3 real uses.

### Repository hygiene
- **Conventional Commits** — commit history tells a story a reviewer can follow.
- **PRs even when working solo** — one-line description of the *why*.
- **husky + lint-staged** — lint + format + `tsc --noEmit` before every commit. The repo never accumulates noise.

### What we deliberately don't do
- No microservices, CQRS with event sourcing, or full hexagonal architecture.
- No "just in case" abstractions (interfaces with a single implementation that will never change).
- **The rule:** every abstraction must pay for its complexity with a concrete benefit today. If it doesn't, leave it out.
