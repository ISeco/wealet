import { describe, expect, it } from 'vitest'
import { activeFunds, classColor, getFundChip, getInitials, selectableFunds } from './utils'
import type { Fund } from './types'

function buildFund(overrides: Partial<Fund> = {}): Fund {
  return {
    id: 'f1',
    name: 'Operativa',
    classification: 'available',
    color: null,
    isOperative: false,
    countsForRunway: false,
    frameworkSlot: null,
    targetPercentage: null,
    archivedAt: null,
    archiveReason: null,
    balance: '100000',
    balanceFormatted: '$100.000',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  }
}

describe('activeFunds', () => {
  it('excludes archived funds', () => {
    const funds = [buildFund({ id: 'a', archivedAt: null }), buildFund({ id: 'b', archivedAt: new Date().toISOString() })]
    expect(activeFunds(funds).map((f) => f.id)).toEqual(['a'])
  })

  it('returns all funds when none are archived', () => {
    const funds = [buildFund({ id: 'a' }), buildFund({ id: 'b' })]
    expect(activeFunds(funds)).toHaveLength(2)
  })
})

describe('selectableFunds', () => {
  const archivedAt = new Date().toISOString()
  const funds = [buildFund({ id: 'a' }), buildFund({ id: 'x', archivedAt }), buildFund({ id: 'b' })]

  it('equals activeFunds when keepId is null', () => {
    expect(selectableFunds(funds, null)).toEqual(activeFunds(funds))
  })

  it('appends the archived fund matching keepId at the end', () => {
    expect(selectableFunds(funds, 'x').map((f) => f.id)).toEqual(['a', 'b', 'x'])
  })

  it('does not duplicate an active fund matching keepId', () => {
    expect(selectableFunds(funds, 'a').map((f) => f.id)).toEqual(['a', 'b'])
  })
})

describe('getInitials', () => {
  it('returns first letters of the first two words in uppercase', () => {
    expect(getInitials('Fondo Operativo')).toBe('FO')
  })

  it('returns first 2 characters of a single word', () => {
    expect(getInitials('Operativa')).toBe('OP')
  })

  it('handles extra whitespace between words', () => {
    expect(getInitials('Ahorro  Largo Plazo')).toBe('AL')
  })
})

describe('classColor', () => {
  it('returns teal token for available', () => {
    expect(classColor('available').color).toBe('var(--disp)')
    expect(classColor('available').label).toBe('Disponible')
  })

  it('returns blue token for reserve', () => {
    expect(classColor('reserve').color).toBe('var(--res)')
    expect(classColor('reserve').label).toBe('Reserva')
  })

  it('returns amber token for committed', () => {
    expect(classColor('committed').color).toBe('var(--comp)')
    expect(classColor('committed').label).toBe('Comprometido')
  })
})

describe('getFundChip', () => {
  it('uses fund.color when set', () => {
    const chip = getFundChip(buildFund({ color: '#FF5733' }))
    expect(chip.color).toBe('#FF5733')
    expect(chip.bg).toBe('#FF573322')
  })

  it('falls back to classification color when fund.color is null', () => {
    const chip = getFundChip(buildFund({ classification: 'reserve', color: null }))
    expect(chip.color).toBe('var(--res)')
  })
})
