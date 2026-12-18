# Transacciones y transferencias

## Transacciones

- Lista con filtros (`tab`, `from`, `to`, `fundId`, `categoryId`, `q`, `page`) persistidos en la URL (`useSearchParams`) y lógica extraída a `useTransactionsUrlState`. El sidebar restaura los últimos filtros guardados en `sessionStorage['tx:params']` al navegar a `/transacciones`; el botón Atrás del navegador también restaura estado.
- Exportar `.xlsx` respeta el rango de fechas filtrado (`GET /export?from=&to=`); sin filtro exporta todo.
- La reasignación de fondo por fila y los filtros listan solo fondos activos (`activeFunds()` centralizado en `funds/utils.ts`). Las opciones del formulario también son los fondos activos; al editar, además se muestra el fondo archivado de la transacción con la pastilla "Archivado".
- **Selector de fondo del formulario**: `TransactionFormModal` usa el `FundSelect` compartido (`funds/components/FundSelect.tsx`, variante `compact`, nombre accesible "Fondo de origen"); cada opción muestra el saldo del fondo. Al editar, si el fondo original está archivado se muestra igual en el disparador con la pastilla "Archivado" (no el placeholder), aunque no aparezca entre las opciones.
- **Proyección en el formulario**: dentro del cuadro informativo se muestra "Saldo actual $X → Quedará $Y" (`projectFundBalance` de `funds/projection.ts`, aritmética `bigint`). En edición, si el fondo no cambia se descuenta primero el efecto original de la transacción; en moneda extranjera se usa el monto convertido a CLP. Si el resultado es negativo se resalta y aparece "El fondo quedará en negativo" — es solo un aviso, nunca bloquea el guardado.
- `TransactionsTable` es responsive vía `grid-template-areas` con container query (`.tx-table-container`, salto a grid de 5 columnas desde 760px de ancho de *contenedor*, no de viewport — el sidebar fijo angosta el contenido real en pantallas "de escritorio" entre ~768-1050px). Por debajo de eso cada fila es una card apilada.
- Paneles flotantes (popover de Filtros, dropdown de reasignar fondo, `DateInput`) comparten `computeFloatingPosition()` (`components/ui/floatingPosition.ts`): portal + `position: fixed`, con el resultado clampeado a los bordes del viewport y `max-height`/`overflow-y` para contenido más alto que el espacio disponible.
- Usa `SegmentedTabs`/`Button`/icons compartidos; mapeo tab→`type`/`subtype` centralizado en `buildActivityQuery()` (`transactions/utils.ts`).
- **Moneda extranjera (USD/EUR → CLP)**: una transacción puede ingresarse en moneda extranjera indicando el tipo de cambio. Se guarda convertida a la moneda base del usuario (`users.base_currency`, default `CLP`) en `amount` — la fuente de verdad contable — y conserva `original_amount`/`original_currency`/`exchange_rate` como metadato. El backend recalcula el `amount` server-side (`convertToBase`, no confía en el monto del cliente); la agregación de balances no cambia porque todo lo sumado está en la base. `TransactionFormModal` ofrece selector de moneda + campo de tipo de cambio con prellenado opcional desde `GET /exchange-rate` (proxy backend a mindicador.cl — best-effort: timeout ~3s + cache en memoria ~6h + fallback a `null`; el valor manual siempre manda). La tabla muestra una nota de procedencia (`formatForeignNote`, ej. `US$9,99 · TC 948,95`) cuando la transacción tiene los campos original, propagados por `/activity`. Ver ADR-09.

## Transferencias

- Transferencia entre fondos: atómica (una transacción DB, ambos lados o ninguno).
- Los selectores Desde/Hacia usan el mismo `FundSelect` (variante `card`) con la proyección del saldo "después". Es un combobox accesible (ARIA, teclado: flechas/Enter/Escape) y el panel se renderiza en un portal posicionado con `computeFloatingPosition`, por lo que no se recorta en móvil ni en escritorio.
- Quick amounts (25/50/75/Todo del saldo) vía `computeQuickAmounts`; validación de monto en `validateTransferAmount` (`transfers/utils.ts`).
- Bloque Desde/Hacia responsive: fila horizontal desde 520px de ancho de contenedor, apilado debajo (mismo componente reutilizado en el formulario y en la pantalla de éxito).
- Usa `formatMoney`/`formatThousands` y `Button` compartidos — sin `Intl.NumberFormat` local.
