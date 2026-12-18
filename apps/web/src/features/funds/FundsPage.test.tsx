import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FundsPage } from './FundsPage'
import type { Fund } from './types'

const mocks = vi.hoisted(() => ({
  funds: [] as unknown[],
  archived: [] as unknown[],
}))

vi.mock('./hooks', () => ({
  useFunds: () => ({ data: mocks.funds, isLoading: false }),
  useArchivedFunds: () => ({ data: mocks.archived }),
  useCreateFund: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateFund: () => ({ mutateAsync: vi.fn(), isPending: false }),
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
    balance: '1000',
    balanceFormatted: '$1.000',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const viaje = makeFund({ id: 'f-via', name: 'Viaje' })
const archivedAt = '2026-12-18T15:00:00.000Z'

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/fondos']}>
      <Routes>
        <Route path="/fondos" element={<FundsPage />} />
        <Route path="/fondos/archivados" element={<div>Página de archivados</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mocks.funds = [viaje]
  mocks.archived = []
})

describe('FundsPage — enlace a Archivados', () => {
  it('muestra Archivados (N) con la cantidad de fondos archivados y navega a la página', async () => {
    const user = userEvent.setup()
    mocks.archived = [
      makeFund({ id: 'f-a', name: 'A', archivedAt, archiveReason: 'archived' }),
      makeFund({ id: 'f-b', name: 'B', archivedAt, archiveReason: 'archived' }),
    ]
    renderPage()

    await user.click(screen.getByRole('link', { name: 'Archivados (2)' }))
    expect(screen.getByText('Página de archivados')).toBeInTheDocument()
  })

  it('oculta el enlace si no hay fondos archivados', () => {
    renderPage()
    expect(screen.queryByRole('link', { name: /Archivados/ })).not.toBeInTheDocument()
  })

  it('sigue mostrando los fondos activos', () => {
    renderPage()
    expect(screen.getByText('Viaje')).toBeInTheDocument()
  })
})
