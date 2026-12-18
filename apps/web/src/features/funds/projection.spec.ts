import { describe, expect, it } from 'vitest'
import { movementEffect, projectFundBalance } from './projection'

describe('movementEffect', () => {
  it('adds for income and subtracts for expense', () => {
    expect(movementEffect('income', 500n)).toBe(500n)
    expect(movementEffect('expense', 500n)).toBe(-500n)
  })
})

describe('projectFundBalance', () => {
  it('subtracts an expense from the balance', () => {
    expect(projectFundBalance({ fund: { id: 'f1', balance: '958000' }, type: 'expense', amountMinor: '42000', original: null })).toBe(916000n)
  })

  it('adds an income to the balance', () => {
    expect(projectFundBalance({ fund: { id: 'f1', balance: '0' }, type: 'income', amountMinor: '500000', original: null })).toBe(500000n)
  })

  it.each(['', '0', 'abc'])('returns null for invalid amount %j', (amountMinor) => {
    expect(projectFundBalance({ fund: { id: 'f1', balance: '1000' }, type: 'expense', amountMinor, original: null })).toBeNull()
  })

  it('reverts the original effect when editing in the same fund and type', () => {
    const original = { fundId: 'f1', type: 'expense' as const, amount: '42000' }
    expect(projectFundBalance({ fund: { id: 'f1', balance: '916000' }, type: 'expense', amountMinor: '50000', original })).toBe(908000n)
  })

  it('reverts the original effect when the type changes in the same fund', () => {
    const original = { fundId: 'f1', type: 'income' as const, amount: '42000' }
    expect(projectFundBalance({ fund: { id: 'f1', balance: '1042000' }, type: 'expense', amountMinor: '42000', original })).toBe(958000n)
  })

  it('only applies the new effect when editing into a different fund', () => {
    const original = { fundId: 'other', type: 'expense' as const, amount: '42000' }
    expect(projectFundBalance({ fund: { id: 'f1', balance: '100000' }, type: 'expense', amountMinor: '30000', original })).toBe(70000n)
  })

  it('goes negative when the expense exceeds the balance', () => {
    expect(projectFundBalance({ fund: { id: 'f1', balance: '10000' }, type: 'expense', amountMinor: '25000', original: null })).toBe(-15000n)
  })
})
