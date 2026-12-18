import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/api/client'
import { ArchivedFundsPage } from './ArchivedFundsPage'
import type { Fund } from './types'

const mocks = vi.hoisted(() => ({
  archived: [] as unknown[],
  isLoading: false,
  restoreMutateAsync: vi.fn(),
}))

vi.mock('./hooks', () => ({
  useArchivedFunds: () => ({ data: mocks.archived, isLoading: mocks.isLoading }),
  useRestoreFund: () => ({ mutateAsync: mocks.restoreMutateAsync, isPending: false }),
}))

function makeFund(overrides: Partial<Fund> & Pick<Fund, 'id' | 'name'>): Fund {
  return {
    classification: 'available',
    color: null,
    isOperative: false,
    countsForRunway: false,
    frameworkSlot: null,
    targetPercentage: null,
    archivedAt: '2026-12-18T15:00:00.000Z',
    archiveReason: 'archived',
    balance: '0',
    balanceFormatted: '$0',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const bicicleta = makeFund({ id: 'f-bic', name: 'Bicicleta', classification: 'committed', balance: '45000', balanceFormatted: '$45.000' })
const curso = makeFund({ id: 'f-cur', name: 'Curso', archivedAt: '2026-11-03T15:00:00.000Z' })

function DetailStub() {
  const { id } = useParams()
  return <div>Detalle {id}</div>
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/fondos/archivados']}>
      <Routes>
        <Route path="/fondos" element={<div>Lista de fondos</div>} />
        <Route path="/fondos/archivados" element={<ArchivedFundsPage />} />
        <Route path="/fondos/:id" element={<DetailStub />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mocks.archived = []
  mocks.isLoading = false
  mocks.restoreMutateAsync.mockReset()
})

describe('ArchivedFundsPage', () => {
  it('lista los fondos archivados con nombre, clasificación, saldo y fecha', () => {
    mocks.archived = [bicicleta, curso]
    renderPage()

    expect(screen.getByText('Fondos archivados')).toBeInTheDocument()
    const row = screen.getByRole('link', { name: /Bicicleta/ })
    expect(within(row).getByText('Comprometido')).toBeInTheDocument()
    expect(within(row).getByText('$45.000')).toBeInTheDocument()
    expect(within(row).getByText('Archivado el 18 dic 2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Curso/ })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Restaurar' })).toHaveLength(2)
  })

  it('muestra el vacío cuando no hay fondos archivados', () => {
    renderPage()
    expect(screen.getByText('No tienes fondos archivados.')).toBeInTheDocument()
  })

  it('abrir una fila navega al detalle del fondo', async () => {
    const user = userEvent.setup()
    mocks.archived = [bicicleta]
    renderPage()

    await user.click(screen.getByRole('link', { name: /Bicicleta/ }))
    expect(screen.getByText('Detalle f-bic')).toBeInTheDocument()
  })

  it('el botón de volver lleva a Todos los fondos', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: /Todos los fondos/ }))
    expect(screen.getByText('Lista de fondos')).toBeInTheDocument()
  })

  it('Restaurar en una fila llama a la mutación sin abrir el detalle', async () => {
    const user = userEvent.setup()
    mocks.archived = [bicicleta]
    mocks.restoreMutateAsync.mockResolvedValue({ ...bicicleta, archivedAt: null, archiveReason: null })
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Restaurar' }))

    expect(mocks.restoreMutateAsync).toHaveBeenCalledWith(bicicleta.id)
    expect(screen.getByText('Fondos archivados')).toBeInTheDocument()
  })

  it('Restaurar con nombre ocupado muestra el mensaje de renombrar', async () => {
    const user = userEvent.setup()
    mocks.archived = [bicicleta]
    mocks.restoreMutateAsync.mockRejectedValue(
      new ApiError(409, 'A fund with this name already exists', 'Conflict'),
    )
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Restaurar' }))

    expect(
      await screen.findByText('Ya tienes un fondo activo con este nombre. Renómbralo antes de restaurar este.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Fondos archivados')).toBeInTheDocument()
  })
})
