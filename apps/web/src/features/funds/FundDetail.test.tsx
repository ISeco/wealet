import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/api/client'
import { FundDetail } from './FundDetail'
import type { Fund } from './types'

const mocks = vi.hoisted(() => ({
  funds: [] as unknown[],
  deleteMutateAsync: vi.fn(),
  archiveMutateAsync: vi.fn(),
  restoreMutateAsync: vi.fn(),
}))

vi.mock('./hooks', () => ({
  useFunds: () => ({ data: (mocks.funds as Fund[]).filter((fund) => !fund.archivedAt) }),
  useFundsAll: () => ({ data: mocks.funds }),
  useFundHistory: () => ({ data: [] }),
  useFundMonths: () => ({ data: ['2026-12'] }),
  useDeleteFund: () => ({ mutateAsync: mocks.deleteMutateAsync, isPending: false }),
  useArchiveFund: () => ({ mutateAsync: mocks.archiveMutateAsync, isPending: false }),
  useRestoreFund: () => ({ mutateAsync: mocks.restoreMutateAsync, isPending: false }),
  useCreateFund: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateFund: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

vi.mock('../categories', () => ({
  useCategories: () => ({ data: [] }),
}))

vi.mock('../transactions/hooks', () => ({
  useTransactions: () => ({ data: { data: [], total: 0 } }),
}))

vi.mock('../transactions/TransactionFormModal', () => ({
  TransactionFormModal: () => null,
}))

function makeFund(overrides: Partial<Fund> & Pick<Fund, 'id' | 'name'>): Fund {
  return {
    classification: 'available',
    color: null,
    isOperative: true,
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

const viaje = makeFund({ id: 'f-via', name: 'Viaje', balance: '120000', balanceFormatted: '$120.000' })

function renderDetail(fundId: string, onBack = vi.fn()) {
  render(<FundDetail fundId={fundId} onBack={onBack} />)
  return { onBack }
}

beforeEach(() => {
  mocks.funds = []
  mocks.deleteMutateAsync.mockReset()
  mocks.archiveMutateAsync.mockReset()
  mocks.restoreMutateAsync.mockReset()
})

describe('FundDetail — comportamiento actual (caracterización)', () => {
  it('muestra el fondo activo con los botones Eliminar y Editar', () => {
    mocks.funds = [viaje]
    renderDetail(viaje.id)

    expect(screen.getAllByText('Viaje').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Eliminar fondo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Editar/ })).toBeInTheDocument()
  })

  it('eliminar confirma, llama a la mutación con el id y vuelve a la lista', async () => {
    const user = userEvent.setup()
    mocks.funds = [viaje]
    mocks.deleteMutateAsync.mockResolvedValue(undefined)
    const { onBack } = renderDetail(viaje.id)

    await user.click(screen.getByRole('button', { name: 'Eliminar fondo' }))
    expect(screen.getByText('Eliminar «Viaje»')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    expect(mocks.deleteMutateAsync).toHaveBeenCalledWith(viaje.id)
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('si eliminar falla, muestra el error y no vuelve', async () => {
    const user = userEvent.setup()
    mocks.funds = [viaje]
    mocks.deleteMutateAsync.mockRejectedValue(new Error('boom'))
    const { onBack } = renderDetail(viaje.id)

    await user.click(screen.getByRole('button', { name: 'Eliminar fondo' }))
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    expect(await screen.findByText('Error al eliminar. Intenta nuevamente.')).toBeInTheDocument()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('Editar abre el formulario del fondo', async () => {
    const user = userEvent.setup()
    mocks.funds = [viaje]
    renderDetail(viaje.id)

    await user.click(screen.getByRole('button', { name: /Editar/ }))
    expect(screen.getByDisplayValue('Viaje')).toBeInTheDocument()
  })

  it('no renderiza nada si el fondo no existe', () => {
    mocks.funds = [viaje]
    const { container } = render(<FundDetail fundId="no-existe" onBack={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})

const ARCHIVE_TEXT =
  'El fondo dejará de aparecer en tus listas y no podrás registrar movimientos nuevos en él. Puedes restaurarlo cuando quieras desde Archivados.'
const DELETE_TEXT =
  'El fondo dejará de aparecer en tus listas y no podrás restaurarlo. Sus movimientos se conservan y siguen contando en tu patrimonio.'
const FRAMEWORK_TEXT =
  'Este fondo pertenece a tu framework de salud financiera. Para quitarlo, cambia de framework en Salud financiera.'
const BANNER_TEXT = 'Fondo archivado el 18 dic 2026. Es de solo lectura.'
const RENAME_TEXT = 'Ya tienes un fondo activo con este nombre. Renómbralo antes de restaurar este.'

const necesidades = makeFund({ id: 'f-nec', name: 'Necesidades', frameworkSlot: 'needs' })
const sinSaldo = makeFund({ id: 'f-cero', name: 'Vacío' })
const archivedAt = '2026-12-18T15:00:00.000Z'
const archivado = makeFund({ id: 'f-arc', name: 'Bicicleta', archivedAt, archiveReason: 'archived', isOperative: false })
const eliminado = makeFund({ id: 'f-del', name: 'Viejo', archivedAt, archiveReason: 'deleted', isOperative: false })
const cambioFramework = makeFund({
  id: 'f-fw',
  name: 'Gustos',
  frameworkSlot: 'wants',
  archivedAt,
  archiveReason: 'framework_switch',
  isOperative: false,
})

function queryButton(name: string) {
  return screen.queryByRole('button', { name })
}

describe('FundDetail — fondo activo propio', () => {
  it('muestra Archivar, Eliminar y Editar, sin aviso del framework ni banner', () => {
    mocks.funds = [viaje]
    renderDetail(viaje.id)

    expect(queryButton('Archivar fondo')).toBeInTheDocument()
    expect(queryButton('Eliminar fondo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Editar/ })).toBeInTheDocument()
    expect(screen.queryByText(FRAMEWORK_TEXT)).not.toBeInTheDocument()
    expect(screen.queryByText(/Fondo archivado el/)).not.toBeInTheDocument()
  })

  it('el diálogo de Eliminar usa el texto corregido', async () => {
    const user = userEvent.setup()
    mocks.funds = [viaje]
    renderDetail(viaje.id)

    await user.click(screen.getByRole('button', { name: 'Eliminar fondo' }))
    expect(screen.getByText(DELETE_TEXT)).toBeInTheDocument()
  })

  it('el diálogo de Archivar con saldo avisa que sigue contando en el patrimonio', async () => {
    const user = userEvent.setup()
    mocks.funds = [viaje]
    renderDetail(viaje.id)

    await user.click(screen.getByRole('button', { name: 'Archivar fondo' }))
    expect(screen.getByText('Archivar «Viaje»')).toBeInTheDocument()
    expect(screen.getByText(ARCHIVE_TEXT)).toBeInTheDocument()
    expect(screen.getByText('Tiene $120.000; seguirá contando en tu patrimonio.')).toBeInTheDocument()
    expect(screen.getByTestId('confirm-dialog-icon')).toHaveAttribute('data-tone', 'neutral')
  })

  it('el diálogo de Archivar sin saldo no muestra la línea del saldo', async () => {
    const user = userEvent.setup()
    mocks.funds = [sinSaldo]
    renderDetail(sinSaldo.id)

    await user.click(screen.getByRole('button', { name: 'Archivar fondo' }))
    expect(screen.getByText(ARCHIVE_TEXT)).toBeInTheDocument()
    expect(screen.queryByText(/seguirá contando en tu patrimonio/)).not.toBeInTheDocument()
  })

  it('confirmar Archivar llama a la mutación con el id y vuelve a la lista', async () => {
    const user = userEvent.setup()
    mocks.funds = [viaje]
    mocks.archiveMutateAsync.mockResolvedValue(viaje)
    const { onBack } = renderDetail(viaje.id)

    await user.click(screen.getByRole('button', { name: 'Archivar fondo' }))
    await user.click(screen.getByRole('button', { name: 'Archivar' }))

    expect(mocks.archiveMutateAsync).toHaveBeenCalledWith(viaje.id)
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('si archivar falla, muestra el error y no vuelve', async () => {
    const user = userEvent.setup()
    mocks.funds = [viaje]
    mocks.archiveMutateAsync.mockRejectedValue(new Error('boom'))
    const { onBack } = renderDetail(viaje.id)

    await user.click(screen.getByRole('button', { name: 'Archivar fondo' }))
    await user.click(screen.getByRole('button', { name: 'Archivar' }))

    expect(await screen.findByText('Error al archivar. Intenta nuevamente.')).toBeInTheDocument()
    expect(onBack).not.toHaveBeenCalled()
  })
})

describe('FundDetail — fondo activo del framework', () => {
  it('muestra el aviso del framework en lugar de Archivar y Eliminar, y mantiene Editar', () => {
    mocks.funds = [necesidades]
    renderDetail(necesidades.id)

    expect(screen.getByText(FRAMEWORK_TEXT)).toBeInTheDocument()
    expect(queryButton('Archivar fondo')).not.toBeInTheDocument()
    expect(queryButton('Eliminar fondo')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Editar/ })).toBeInTheDocument()
  })
})

describe('FundDetail — fondo archivado', () => {
  it('archivado por el usuario: banner de solo lectura con Restaurar, sin Archivar, Eliminar ni Editar', () => {
    mocks.funds = [archivado]
    renderDetail(archivado.id)

    expect(screen.getByText(BANNER_TEXT)).toBeInTheDocument()
    expect(queryButton('Restaurar')).toBeInTheDocument()
    expect(queryButton('Archivar fondo')).not.toBeInTheDocument()
    expect(queryButton('Eliminar fondo')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument()
    expect(screen.queryByText(FRAMEWORK_TEXT)).not.toBeInTheDocument()
    expect(screen.getByText('Saldo actual')).toBeInTheDocument()
  })

  it.each([
    ['eliminado', eliminado],
    ['por cambio de framework', cambioFramework],
  ])('%s: banner sin Restaurar y sin acciones', (_label, fund) => {
    mocks.funds = [fund]
    renderDetail(fund.id)

    expect(screen.getByText(BANNER_TEXT)).toBeInTheDocument()
    expect(queryButton('Restaurar')).not.toBeInTheDocument()
    expect(queryButton('Archivar fondo')).not.toBeInTheDocument()
    expect(queryButton('Eliminar fondo')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument()
    expect(screen.queryByText(FRAMEWORK_TEXT)).not.toBeInTheDocument()
  })

  it('Restaurar llama a la mutación y se queda en el detalle', async () => {
    const user = userEvent.setup()
    mocks.funds = [archivado]
    mocks.restoreMutateAsync.mockResolvedValue({ ...archivado, archivedAt: null, archiveReason: null })
    const { onBack } = renderDetail(archivado.id)

    await user.click(screen.getByRole('button', { name: 'Restaurar' }))

    expect(mocks.restoreMutateAsync).toHaveBeenCalledWith(archivado.id)
    expect(onBack).not.toHaveBeenCalled()
  })

  it('Restaurar con nombre ocupado muestra el mensaje de renombrar y no navega', async () => {
    const user = userEvent.setup()
    mocks.funds = [archivado]
    mocks.restoreMutateAsync.mockRejectedValue(
      new ApiError(409, 'A fund with this name already exists', 'Conflict'),
    )
    const { onBack } = renderDetail(archivado.id)

    await user.click(screen.getByRole('button', { name: 'Restaurar' }))

    expect(await screen.findByText(RENAME_TEXT)).toBeInTheDocument()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('Restaurar con otro error muestra un error genérico', async () => {
    const user = userEvent.setup()
    mocks.funds = [archivado]
    mocks.restoreMutateAsync.mockRejectedValue(new Error('boom'))
    renderDetail(archivado.id)

    await user.click(screen.getByRole('button', { name: 'Restaurar' }))

    expect(await screen.findByText('Error al restaurar. Intenta nuevamente.')).toBeInTheDocument()
    expect(screen.queryByText(RENAME_TEXT)).not.toBeInTheDocument()
  })
})
