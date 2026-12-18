import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { UnknownFundsSection } from './UnknownFundsSection'

const base = { unknownFunds: ['Viajes', 'Ocio'], approvedFunds: new Set(['Viajes', 'Ocio']), onToggle: () => {} }

describe('UnknownFundsSection', () => {
  it('avisa cuando un nombre coincide con un fondo archivado', () => {
    render(<UnknownFundsSection {...base} archivedFundMatches={['Viajes']} />)
    expect(
      screen.getByText('«Viajes» coincide con un fondo archivado; se creará un fondo nuevo con ese nombre.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/«Ocio»/)).not.toBeInTheDocument()
  })

  it('no muestra avisos si el campo no viene (API anterior)', () => {
    render(<UnknownFundsSection {...base} />)
    expect(screen.queryByText(/fondo archivado/)).not.toBeInTheDocument()
    expect(screen.getByText('Viajes')).toBeInTheDocument()
  })
})
