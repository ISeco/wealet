import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { ChevronLeftIcon } from '../../components/ui/icons'
import { useArchivedFunds } from './hooks'
import type { Fund } from './types'
import { useRestoreFundAction } from './useRestoreFundAction'
import { classColor, formatArchivedDate, getFundChip, getInitials } from './utils'

export function ArchivedFundsPage() {
  const navigate = useNavigate()
  const { data: funds = [], isLoading } = useArchivedFunds()

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <Button
          variant="secondary"
          muted
          onClick={() => navigate('/fondos')}
          style={{ height: 32, padding: '0 12px 0 8px', fontSize: 13 }}
        >
          <ChevronLeftIcon />
          Todos los fondos
        </Button>
      </div>

      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>
        Fondos archivados
      </div>

      {isLoading ? null : funds.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 0', fontSize: 14, color: 'var(--muted)' }}>
          No tienes fondos archivados.
        </div>
      ) : (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
          {funds.map((fund, i) => (
            <ArchivedFundRow key={fund.id} fund={fund} isFirst={i === 0} />
          ))}
        </div>
      )}
    </div>
  )
}

function ArchivedFundRow({ fund, isFirst }: { fund: Fund; isFirst: boolean }) {
  const { restore, error, isPending } = useRestoreFundAction(fund.id)
  const chip = getFundChip(fund)
  const cls = classColor(fund.classification)

  return (
    <div style={{ padding: '12px 16px', borderTop: isFirst ? 'none' : '1px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Link
          to={`/fondos/${fund.id}`}
          style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4, color: 'inherit', textDecoration: 'none' }}
        >
          <span style={{ flex: '1 1 140px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 34, height: 34, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, fontFamily: "'Geist Mono', monospace", background: chip.bg, color: chip.color, textTransform: 'uppercase', flexShrink: 0 }}>
              {getInitials(fund.name)}
            </span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fund.name}</span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{cls.label}</span>
            </span>
          </span>
          <span style={{ textAlign: 'right', flexShrink: 0, marginLeft: 'auto' }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fund.balanceFormatted}</span>
            {fund.archivedAt && (
              <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                {`Archivado el ${formatArchivedDate(fund.archivedAt)}`}
              </span>
            )}
          </span>
        </Link>
        <Button
          variant="secondary"
          onClick={restore}
          disabled={isPending}
          style={{ height: 32, padding: '0 12px', fontSize: 13, flexShrink: 0 }}
        >
          Restaurar
        </Button>
      </div>
      {error && <div style={{ fontSize: 12.5, color: 'var(--neg)', marginTop: 6 }}>{error}</div>}
    </div>
  )
}
