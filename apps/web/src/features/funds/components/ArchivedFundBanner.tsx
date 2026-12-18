import { Button } from '../../../components/ui/Button'
import { useRestoreFundAction } from '../useRestoreFundAction'
import { formatArchivedDate } from '../utils'

interface ArchivedFundBannerProps {
  fundId: string
  archivedAt: string
  canRestore: boolean
}

/** Aviso de solo lectura de un fondo archivado; ofrece Restaurar solo si lo archivó el usuario. */
export function ArchivedFundBanner({ fundId, archivedAt, canRestore }: ArchivedFundBannerProps) {
  const { restore, error, isPending } = useRestoreFundAction(fundId)

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>
          {`Fondo archivado el ${formatArchivedDate(archivedAt)}. Es de solo lectura.`}
        </span>
        {canRestore && (
          <Button
            variant="secondary"
            onClick={restore}
            disabled={isPending}
            style={{ height: 32, padding: '0 12px', fontSize: 13, flexShrink: 0 }}
          >
            Restaurar
          </Button>
        )}
      </div>
      {error && <div style={{ fontSize: 12.5, color: 'var(--neg)', marginTop: 6 }}>{error}</div>}
    </div>
  )
}
