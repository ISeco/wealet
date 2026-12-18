import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TransactionsTable, type TableRow } from './TransactionsTable'
import type { Transaction } from './types'
import type { Transfer } from '../transfers/types'
import type { Fund } from '../funds'
import type { Category } from '../categories'
import { formatMoney } from '../../lib/money'

const fund = (id: string, name: string): Fund => ({
  id,
  name,
  classification: 'available',
  color: null,
  isOperative: true,
  countsForRunway: true,
  frameworkSlot: null,
  targetPercentage: null,
  archivedAt: null,
  archiveReason: null,
  balance: '0',
  balanceFormatted: '$0',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const category = (id: string, name: string, type: 'expense' | 'income'): Category => ({
  id,
  name,
  type,
  color: '#123456',
  isSystem: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const funds = [fund('f1', 'Cuenta Corriente'), fund('f2', 'Ahorros')]
const categories = [category('c1', 'Supermercado', 'expense'), category('c2', 'Sueldo', 'income')]

const expense: Transaction = {
  id: 't1',
  fundId: 'f1',
  categoryId: 'c1',
  type: 'expense',
  amount: '42000',
  amountFormatted: '$42.000',
  currency: 'CLP',
  originalAmount: null,
  originalCurrency: null,
  exchangeRate: null,
  description: 'Compra semanal',
  occurredOn: '2026-06-03',
  source: 'manual',
  createdAt: '2026-06-03T00:00:00.000Z',
  updatedAt: '2026-06-03T00:00:00.000Z',
}

const income: Transaction = {
  ...expense,
  id: 't2',
  categoryId: 'c2',
  type: 'income',
  amount: '1000000',
  amountFormatted: '$1.000.000',
  description: 'Pago de sueldo',
}

const transfer: Transfer = {
  id: 'x1',
  fromFundId: 'f1',
  toFundId: 'f2',
  amount: '200000',
  amountFormatted: '$200.000',
  currency: 'CLP',
  note: 'Ahorro mensual',
  occurredOn: '2026-06-03',
  createdAt: '2026-06-03T00:00:00.000Z',
}

function renderTable(rows: TableRow[], onRowClick = vi.fn()) {
  render(
    <TransactionsTable
      rows={rows}
      funds={funds}
      allFunds={funds}
      categories={categories}
      onRowClick={onRowClick}
      onReassign={vi.fn()}
    />,
  )
  return onRowClick
}

describe('TransactionsTable (caracterización)', () => {
  const rows: TableRow[] = [
    { kind: 'transaction', data: expense, netWorthAfter: null },
    { kind: 'transaction', data: income, netWorthAfter: null },
    { kind: 'transfer', data: transfer, netWorthAfter: null },
  ]

  it('muestra fecha, descripción, fondo, categoría y monto de cada fila', () => {
    renderTable(rows)

    expect(screen.getAllByText('3 jun')).toHaveLength(3)
    expect(screen.getByText('Compra semanal')).toBeInTheDocument()
    expect(screen.getByText('Pago de sueldo')).toBeInTheDocument()
    expect(screen.getByText('Supermercado')).toBeInTheDocument()
    expect(screen.getByText('Sueldo')).toBeInTheDocument()
    expect(screen.getAllByText('Cuenta Corriente').length).toBeGreaterThan(0)
    expect(screen.getByText('−$42.000')).toBeInTheDocument()
    expect(screen.getByText('+$1.000.000')).toBeInTheDocument()
    expect(screen.getByText('$200.000')).toBeInTheDocument()
  })

  it('muestra la transferencia con su nota y el par de fondos', () => {
    renderTable(rows)

    expect(screen.getByText('Ahorro mensual')).toBeInTheDocument()
    expect(screen.getByText('Cuenta Corriente → Ahorros')).toBeInTheDocument()
  })

  it('click en una transacción llama onRowClick con esa transacción', async () => {
    const onRowClick = renderTable(rows)

    await userEvent.click(screen.getByText('Compra semanal'))

    expect(onRowClick).toHaveBeenCalledTimes(1)
    expect(onRowClick).toHaveBeenCalledWith(expense)
  })

  it('click en una transferencia no llama onRowClick', async () => {
    const onRowClick = renderTable(rows)

    await userEvent.click(screen.getByText('Ahorro mensual'))

    expect(onRowClick).not.toHaveBeenCalled()
  })

  it('con lista vacía muestra el mensaje de sin movimientos', () => {
    renderTable([])

    expect(screen.getByText('No hay movimientos para los filtros seleccionados.')).toBeInTheDocument()
  })
})

describe('TransactionsTable (columna Patrimonio)', () => {
  it('el encabezado Patrimonio explica que no depende del filtro', () => {
    renderTable([])

    const header = screen.getByTitle('Patrimonio total después de este movimiento, sin importar el filtro')
    expect(header).toHaveTextContent('Patrimonio')
  })

  it('muestra el patrimonio formateado y la etiqueta Patrimonio dentro de la celda', () => {
    renderTable([{ kind: 'transaction', data: expense, netWorthAfter: '958000' }])

    const cell = document.querySelector('.tx-row-networth') as HTMLElement
    expect(within(cell).getByText('$958.000')).toBeInTheDocument()
    expect(within(cell).getByText('Patrimonio')).toBeInTheDocument()
  })

  it('la celda de una transferencia explica que no cambia el patrimonio', () => {
    renderTable([{ kind: 'transfer', data: transfer, netWorthAfter: '958000' }])

    const cell = document.querySelector('.tx-row-networth') as HTMLElement
    expect(cell).toHaveAttribute('title', 'Las transferencias no cambian tu patrimonio')
    expect(within(cell).getByText('$958.000')).toBeInTheDocument()
  })

  it('las transacciones no llevan tooltip de transferencia', () => {
    renderTable([{ kind: 'transaction', data: expense, netWorthAfter: '958000' }])

    const cell = document.querySelector('.tx-row-networth') as HTMLElement
    expect(cell).not.toHaveAttribute('title')
  })

  it('sin netWorthAfter (API vieja) muestra — y marca la celda como vacía', () => {
    renderTable([{ kind: 'transaction', data: expense, netWorthAfter: null }])

    const cell = document.querySelector('.tx-row-networth') as HTMLElement
    expect(cell).toHaveClass('tx-row-networth--empty')
    expect(within(cell).getByText('—')).toBeInTheDocument()
    expect(within(cell).queryByText('Patrimonio')).not.toBeInTheDocument()
  })

  it('un patrimonio negativo se muestra con formatMoney sin romper', () => {
    renderTable([{ kind: 'transaction', data: expense, netWorthAfter: '-12000' }])

    const cell = document.querySelector('.tx-row-networth') as HTMLElement
    expect(within(cell).getByText(formatMoney('-12000', 'CLP'))).toBeInTheDocument()
  })
})
