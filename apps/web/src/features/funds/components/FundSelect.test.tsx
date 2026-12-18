// apps/web/src/features/funds/components/FundSelect.test.tsx
import { render, screen, within } from '@testing-library/react'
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
    archiveReason: null,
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

function renderCompact(props: Partial<React.ComponentProps<typeof FundSelect>> = {}) {
  const onChange = props.onChange ?? vi.fn()
  render(
    <FundSelect
      variant="compact"
      label="Fondo"
      options={[ahorro, viajes]}
      selected={null}
      onChange={onChange}
      placeholder="Selecciona un fondo"
      {...props}
    />,
  )
  return { onChange, trigger: screen.getByRole('combobox') }
}

describe('fund select (accesibilidad y teclado)', () => {
  it('el disparador expone combobox, aria-expanded, aria-haspopup y aria-controls', async () => {
    const { trigger } = renderCompact()
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const listbox = screen.getByRole('listbox')
    expect(trigger).toHaveAttribute('aria-controls', listbox.id)
  })

  it('el panel va en un portal en document.body con opciones y aria-selected', async () => {
    const { trigger } = renderCompact({ selected: viajes })
    await userEvent.click(trigger)
    const listbox = screen.getByRole('listbox')
    expect(listbox.parentElement).toBe(document.body)
    const options = within(listbox).getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options[0]).toHaveAttribute('aria-selected', 'false')
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
  })

  it('en la variante card también hay combobox y listbox', async () => {
    renderSelect()
    await userEvent.click(screen.getByRole('combobox'))
    expect(screen.getAllByRole('option')).toHaveLength(2)
  })

  it('ArrowDown abre y marca la primera opción; flechas se mueven; Enter elige y cierra', async () => {
    const { trigger, onChange } = renderCompact()
    trigger.focus()
    await userEvent.keyboard('{ArrowDown}')
    const options = screen.getAllByRole('option')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute('aria-activedescendant', options[0].id)
    await userEvent.keyboard('{ArrowDown}')
    expect(trigger).toHaveAttribute('aria-activedescendant', options[1].id)
    await userEvent.keyboard('{ArrowUp}')
    expect(trigger).toHaveAttribute('aria-activedescendant', options[0].id)
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith('b')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('Escape cierra sin elegir y devuelve el foco al disparador', async () => {
    const { trigger, onChange } = renderCompact()
    trigger.focus()
    await userEvent.keyboard('{ArrowDown}{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(trigger).toHaveFocus()
  })

  it('clic fuera cierra el panel', async () => {
    const { trigger } = renderCompact()
    await userEvent.click(trigger)
    await userEvent.click(document.body)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('disabled no abre con clic ni con teclado', async () => {
    const { trigger } = renderCompact({ disabled: true })
    await userEvent.click(trigger)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    trigger.focus()
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('adjunta la ref al disparador', () => {
    const ref = { current: null as HTMLButtonElement | null }
    render(
      <FundSelect ref={ref} variant="compact" label="Fondo" options={[]} selected={null} onChange={vi.fn()} placeholder="x" />,
    )
    expect(ref.current).toBe(screen.getByRole('combobox'))
  })
})

describe('fund select (compact)', () => {
  it('muestra el saldo del fondo elegido en el disparador, sin bloque "Saldo actual"', () => {
    renderCompact({ selected: ahorro })
    expect(screen.getByRole('combobox')).toHaveTextContent('$1.000.000')
    expect(screen.queryByText('Saldo actual')).not.toBeInTheDocument()
  })

  it('muestra el error debajo', () => {
    renderCompact({ error: 'Campo requerido' })
    expect(screen.getByText('Campo requerido')).toBeInTheDocument()
  })

  it('marca "Archivado" en el disparador y en las opciones', async () => {
    const archivado = makeFund({ id: 'z', name: 'Viejo', archivedAt: '2026-02-01T00:00:00.000Z', balance: '5', balanceFormatted: '$5' })
    const { trigger } = renderCompact({ selected: archivado, options: [archivado, ahorro] })
    expect(within(trigger).getByText('Archivado')).toBeInTheDocument()
    await userEvent.click(trigger)
    const opts = screen.getAllByRole('option')
    expect(within(opts[0]).getByText('Archivado')).toBeInTheDocument()
    expect(within(opts[1]).queryByText('Archivado')).not.toBeInTheDocument()
  })
})

describe('fund select (projectedTone)', () => {
  it('usa var(--neg) para neg y var(--pos) para pos', () => {
    const { unmount } = render(
      <FundSelect variant="card" label="Desde" options={[ahorro]} selected={ahorro} onChange={vi.fn()} placeholder="x" projectedBalance={-5n} projectedTone="neg" />,
    )
    expect(screen.getByText(/después/)).toHaveStyle({ color: 'var(--neg)' })
    unmount()
    render(
      <FundSelect variant="card" label="Desde" options={[ahorro]} selected={ahorro} onChange={vi.fn()} placeholder="x" projectedBalance={5n} projectedTone="pos" />,
    )
    expect(screen.getByText(/después/)).toHaveStyle({ color: 'var(--pos)' })
  })
})

describe('fund select (nombre accesible y Escape)', () => {
  it('el combobox tiene nombre accesible desde el label en compact', () => {
    renderCompact()
    expect(screen.getByRole('combobox', { name: 'Fondo' })).toBeInTheDocument()
  })

  it('el combobox tiene nombre accesible desde el label en card', () => {
    renderSelect()
    expect(screen.getByRole('combobox', { name: 'Desde' })).toBeInTheDocument()
  })

  it('Escape con la lista abierta la cierra y no llega al document', async () => {
    const spy = vi.fn()
    document.addEventListener('keydown', spy)
    try {
      const { trigger } = renderCompact()
      trigger.focus()
      await userEvent.keyboard('{ArrowDown}')
      spy.mockClear()
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(spy).not.toHaveBeenCalled()
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  it('Escape con la lista cerrada sí llega al document', async () => {
    const spy = vi.fn()
    document.addEventListener('keydown', spy)
    try {
      const { trigger } = renderCompact()
      trigger.focus()
      await userEvent.keyboard('{Escape}')
      expect(spy).toHaveBeenCalled()
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })
})

describe('fund select (geometría del panel)', () => {
  const rect = (width: number, bottom: number) => ({ width, top: bottom - 40, bottom, left: 20, right: 20 + width, height: 40, x: 20, y: bottom - 40, toJSON: () => ({}) }) as DOMRect

  it('card: el panel usa el ancho y el borde inferior de la tarjeta, no del disparador', async () => {
    const { container } = renderSelect({ selectedId: 'a' })
    const trigger = screen.getByRole('combobox')
    const card = container.firstElementChild as HTMLElement
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(rect(300, 200))
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(260, 80))
    await userEvent.click(trigger)
    const panel = screen.getByRole('listbox')
    expect(panel.style.width).toBe('300px')
    expect(panel.style.top).toBe('206px')
  })

  it('compact: el panel usa el ancho y la posición del disparador', async () => {
    const { trigger } = renderCompact()
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(260, 80))
    await userEvent.click(trigger)
    const panel = screen.getByRole('listbox')
    expect(panel.style.width).toBe('260px')
    expect(panel.style.top).toBe('86px')
  })
})
