import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useArchiveFund, useDeleteFund, useRestoreFund } from './hooks'

vi.mock('./api', () => ({
  archiveFund: vi.fn().mockResolvedValue({}),
  restoreFund: vi.fn().mockResolvedValue({}),
  deleteFund: vi.fn().mockResolvedValue(undefined),
}))

const EXPECTED_KEYS = [['funds'], ['reports'], ['health']]

describe.each([
  ['useArchiveFund', useArchiveFund],
  ['useRestoreFund', useRestoreFund],
  ['useDeleteFund', useDeleteFund],
])('%s', (_name, useHook) => {
  let qc: QueryClient
  beforeEach(() => {
    qc = new QueryClient()
  })

  it('invalida fondos, reportes y salud al terminar', async () => {
    const spy = vi.spyOn(qc, 'invalidateQueries')
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    )
    const { result } = renderHook(() => useHook(), { wrapper })
    result.current.mutate('f1')
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const keys = spy.mock.calls.map((c) => (c[0] as { queryKey: unknown[] }).queryKey)
    for (const key of EXPECTED_KEYS) expect(keys).toContainEqual(key)
  })
})
