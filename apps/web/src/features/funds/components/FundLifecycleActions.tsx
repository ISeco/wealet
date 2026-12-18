import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { ArchiveIcon, TrashIcon } from '../../../components/ui/icons'
import { useArchiveFund, useDeleteFund } from '../hooks'
import type { Fund } from '../types'

const BUTTON_STYLE = { height: 32, padding: '0 12px 0 10px', fontSize: 13 }

const ERROR_STYLE = { display: 'block', color: 'var(--neg)', marginTop: 6 }

interface FundLifecycleActionsProps {
  fund: Fund
  /** Se llama cuando el fondo sale de la lista activa (archivado o eliminado). */
  onDone: () => void
}

/** Botones Archivar y Eliminar de un fondo activo propio, con sus diálogos de confirmación. */
export function FundLifecycleActions({ fund, onDone }: FundLifecycleActionsProps) {
  const [dialog, setDialog] = useState<'archive' | 'delete' | null>(null)
  const [error, setError] = useState(false)
  const archiveMutation = useArchiveFund()
  const deleteMutation = useDeleteFund()

  function close() {
    setDialog(null)
    setError(false)
  }

  async function run(mutateAsync: (id: string) => Promise<unknown>) {
    try {
      await mutateAsync(fund.id)
      onDone()
    } catch {
      setError(true)
    }
  }

  return (
    <>
      <Button variant="secondary" muted onClick={() => setDialog('archive')} aria-label="Archivar fondo" style={BUTTON_STYLE}>
        <ArchiveIcon size={14} />
        Archivar
      </Button>
      <Button
        variant="secondary"
        onClick={() => setDialog('delete')}
        aria-label="Eliminar fondo"
        style={{ ...BUTTON_STYLE, color: 'var(--neg)' }}
      >
        <TrashIcon color="var(--neg)" size={14} />
        Eliminar
      </Button>

      {dialog === 'archive' && (
        <ConfirmDialog
          title={`Archivar «${fund.name}»`}
          description={
            <>
              El fondo dejará de aparecer en tus listas y no podrás registrar movimientos nuevos en él. Puedes
              restaurarlo cuando quieras desde Archivados.
              {fund.balance !== '0' && (
                <span style={{ display: 'block', marginTop: 6 }}>
                  Tiene {fund.balanceFormatted}; seguirá contando en tu patrimonio.
                </span>
              )}
              {error && <span style={ERROR_STYLE}>Error al archivar. Intenta nuevamente.</span>}
            </>
          }
          confirmLabel="Archivar"
          tone="neutral"
          pendingLabel="Archivando…"
          isPending={archiveMutation.isPending}
          onConfirm={() => run(archiveMutation.mutateAsync)}
          onClose={close}
        />
      )}

      {dialog === 'delete' && (
        <ConfirmDialog
          title={`Eliminar «${fund.name}»`}
          description={
            <>
              El fondo dejará de aparecer en tus listas y no podrás restaurarlo. Sus movimientos se conservan y siguen
              contando en tu patrimonio.
              {error && <span style={ERROR_STYLE}>Error al eliminar. Intenta nuevamente.</span>}
            </>
          }
          isPending={deleteMutation.isPending}
          onConfirm={() => run(deleteMutation.mutateAsync)}
          onClose={close}
        />
      )}
    </>
  )
}
