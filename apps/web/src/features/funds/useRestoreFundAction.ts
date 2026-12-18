import { useState } from 'react'
import { useRestoreFund } from './hooks'
import { restoreErrorMessage } from './utils'

/** Restaura un fondo archivado y deja listo el mensaje de error en español si falla. */
export function useRestoreFundAction(fundId: string) {
  const [error, setError] = useState<string | null>(null)
  const mutation = useRestoreFund()

  async function restore() {
    setError(null)
    try {
      await mutation.mutateAsync(fundId)
    } catch (err) {
      setError(restoreErrorMessage(err))
    }
  }

  return { restore, error, isPending: mutation.isPending }
}
