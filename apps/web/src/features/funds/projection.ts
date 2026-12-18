import type { Fund } from './types'

export type MovementType = 'income' | 'expense'

export function movementEffect(type: MovementType, amountMinor: bigint): bigint {
  return type === 'income' ? amountMinor : -amountMinor
}

interface ProjectFundBalanceArgs {
  fund: Pick<Fund, 'id' | 'balance'>
  type: MovementType
  amountMinor: string
  original: { fundId: string; type: MovementType; amount: string } | null
}

export function projectFundBalance({ fund, type, amountMinor, original }: ProjectFundBalanceArgs): bigint | null {
  if (!/^\d+$/.test(amountMinor)) return null
  const amount = BigInt(amountMinor)
  if (amount <= 0n) return null

  let balance = BigInt(fund.balance)
  if (original && original.fundId === fund.id) {
    balance -= movementEffect(original.type, BigInt(original.amount))
  }
  return balance + movementEffect(type, amount)
}
