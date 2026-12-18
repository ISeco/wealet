import { apiFetch } from '../../lib/api/client'
import type { CreateFundPayload, Fund, FundHistoryPoint, UpdateFundPayload } from './types'

export function listFunds(includeArchived = false): Promise<Fund[]> {
  const params = new URLSearchParams()
  if (includeArchived) params.set('includeArchived', 'true')
  const qs = params.toString()
  return apiFetch<Fund[]>(`/funds${qs ? `?${qs}` : ''}`)
}

export function listArchivedFunds(): Promise<Fund[]> {
  return apiFetch<Fund[]>('/funds?status=archived')
}

export function getFund(id: string): Promise<Fund> {
  return apiFetch<Fund>(`/funds/${id}`)
}

export function getFundHistory(id: string, months = 12): Promise<FundHistoryPoint[]> {
  return apiFetch<FundHistoryPoint[]>(`/funds/${id}/history?months=${months}`)
}

export function getFundMonths(fundId: string): Promise<string[]> {
  return apiFetch<string[]>(`/transactions/months?fundId=${fundId}`)
}

export function createFund(payload: CreateFundPayload): Promise<Fund> {
  return apiFetch<Fund>('/funds', { method: 'POST', body: payload })
}

export function updateFund(id: string, payload: UpdateFundPayload): Promise<Fund> {
  return apiFetch<Fund>(`/funds/${id}`, { method: 'PATCH', body: payload })
}

export function deleteFund(id: string): Promise<void> {
  return apiFetch<void>(`/funds/${id}`, { method: 'DELETE' })
}

export function archiveFund(id: string): Promise<Fund> {
  return apiFetch<Fund>(`/funds/${id}/archive`, { method: 'POST' })
}

export function restoreFund(id: string): Promise<Fund> {
  return apiFetch<Fund>(`/funds/${id}/restore`, { method: 'POST' })
}
