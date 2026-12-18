// apps/web/src/features/funds/components/FundSelect.test.tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { transferPickerOptions } from '../../transfers/utils'
import type { Fund } from '../types'
import { FundSelect } from './FundSelect'

function makeFund(overrides: Partial<Fund> & Pick<Fund, 'id' | 'name'>): Fund {
  return {
    classification: 'available',
    color: null,
    isOperative: false,
    countsForRunway: false,
    frameworkSlot: null,
    targetPercentage: null,
    archivedAt: null,
    balance: '0',
    balanceFormatted: '$0',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const ahorro = makeFund({ id: 'a', name: 'Ahorro', classification: 'reserve', balance: '1000000', balanceFormatted: '$1.000.000' })
const viajes = makeFund({ id: 'b', name: 'Viajes', classification: 'committed', balance: '250000', balanceFormatted: '$250.000' })
const vacio = makeFund({ id: 'c', name: 'Vacío', balance: '0', balanceFormatted: '$0' })

interface Opts {
  funds?: Fund[]
  direction?: 'from' | 'to'
  selectedId?: string | null
  projectedBalance?: bigint | null
  onChange?: (id: string) => void
}

function renderSelect({ funds = [ahorro, viajes, vacio], direction = 'from', selectedId = null, projectedBalance = null, onChange = vi.fn() }: Opts = {}) {
  return render(
    <FundSelect
      variant="card"
      label="Desde"
      options={transferPickerOptions(funds, direction, null)}
      selected={funds.find((f) => f.id === selectedId) ?? null}
      onChange={onChange}
      placeholder="Seleccionar fondo"
      projectedBalance={projectedBalance}
    />,
  )
}

describe('fund select (card)', () => {
  it('sin fondo elegido muestra el label y el placeholder', () => {
    renderSelect()
    expect(screen.getByText('Desde')).toBeInTheDocument()
    expect(screen.getByText('Seleccionar fondo')).toBeInTheDocument()
  })

  it('con fondo elegido muestra nombre, clasificación, saldo actual y saldo', () => {
    renderSelect({ selectedId: 'a' })
    expect(screen.getByText('Ahorro')).toBeInTheDocument()
    expect(screen.getByText('Reserva')).toBeInTheDocument()
    expect(screen.getByText('Saldo actual')).toBeInTheDocument()
    expect(screen.getByText('$1.000.000')).toBeInTheDocument()
  })

  it('muestra el saldo proyectado', () => {
    renderSelect({ selectedId: 'a', projectedBalance: 916000n })
    expect(screen.getByText(/→ \$916\.000 después/)).toBeInTheDocument()
  })

  it('al abrir lista cada opción con nombre, clasificación y saldo; en from oculta saldo 0', async () => {
    renderSelect()
    await userEvent.click(screen.getByText('Seleccionar fondo'))
    expect(screen.getByText('Ahorro')).toBeInTheDocument()
    expect(screen.getByText('Reserva')).toBeInTheDocument()
    expect(screen.getByText('$1.000.000')).toBeInTheDocument()
    expect(screen.getByText('Viajes')).toBeInTheDocument()
    expect(screen.getByText('Comprometido')).toBeInTheDocument()
    expect(screen.getByText('$250.000')).toBeInTheDocument()
    expect(screen.queryByText('Vacío')).not.toBeInTheDocument()
  })

  it('un clic en una opción llama onChange(id) y cierra', async () => {
    const onChange = vi.fn()
    renderSelect({ onChange })
    await userEvent.click(screen.getByText('Seleccionar fondo'))
    await userEvent.click(screen.getByText('Viajes'))
    expect(onChange).toHaveBeenCalledWith('b')
    expect(screen.queryByText('Viajes')).not.toBeInTheDocument()
  })

  it('sin opciones muestra "Sin fondos disponibles"', async () => {
    renderSelect({ funds: [vacio] })
    await userEvent.click(screen.getByText('Seleccionar fondo'))
    expect(screen.getByText('Sin fondos disponibles')).toBeInTheDocument()
  })
})
