import { useMemo, useState } from 'react'
import { formatMonthLabel, monthDateRange } from '../dashboard/utils'
import { MonthSelector } from '../dashboard/components/MonthSelector'
import { Button } from '../../components/ui/Button'
import { Pagination } from '../../components/ui/Pagination'
import { useCategories } from '../categories'
import { useTransactions } from '../transactions/hooks'
import { TransactionFormModal } from '../transactions/TransactionFormModal'
import type { Transaction } from '../transactions/types'
import { useFundHistory, useFundMonths, useFundsAll } from './hooks'
import { ArchivedFundBanner } from './components/ArchivedFundBanner'
import { FrameworkFundNotice } from './components/FrameworkFundNotice'
import { FundFormDrawer } from './components/FundFormDrawer'
import { FundHeaderCard } from './components/FundHeaderCard'
import { FundLifecycleActions } from './components/FundLifecycleActions'
import { FundStatsColumn } from './components/FundStatsColumn'
import { FundTransactionsList } from './components/FundTransactionsList'

const RECENT_TX_LIMIT = 10

interface FundDetailProps {
  fundId: string
  onBack: () => void
}

export function FundDetail({ fundId, onBack }: FundDetailProps) {
  const [showEdit, setShowEdit] = useState(false)
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null)
  const [recentTxPage, setRecentTxPage] = useState(1)
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null)
  const [prevFundId, setPrevFundId] = useState(fundId)
  const { data: funds = [] } = useFundsAll()
  const { data: history = [] } = useFundHistory(fundId)
  const { data: months = [] } = useFundMonths(fundId)
  const { data: categories = [] } = useCategories()

  const fund = funds.find((f) => f.id === fundId)

  if (fundId !== prevFundId) {
    setPrevFundId(fundId)
    setRecentTxPage(1)
    setSelectedMonth(null)
  }

  const currentMonth = new Date().toISOString().slice(0, 7)
  const activeMonth = selectedMonth ?? months[0] ?? currentMonth
  const { from: monthStart, to: monthEnd } = monthDateRange(activeMonth)

  const { data: monthTxData } = useTransactions({ fundId, from: monthStart, to: monthEnd, limit: 500 })
  const { data: recentTxData } = useTransactions({ fundId, from: monthStart, to: monthEnd, page: recentTxPage, limit: RECENT_TX_LIMIT })

  const monthIncome = useMemo(
    () => (monthTxData?.data ?? []).filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0),
    [monthTxData],
  )

  const monthExpense = useMemo(
    () => (monthTxData?.data ?? []).filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0),
    [monthTxData],
  )

  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories],
  )

  if (!fund) return null

  const recentTxTotal = recentTxData?.total ?? 0
  const recentTxTotalPages = Math.max(1, Math.ceil(recentTxTotal / RECENT_TX_LIMIT))

  function handleMonthChange(month: string) {
    setSelectedMonth(month)
    setRecentTxPage(1)
  }

  const isFrameworkFund = fund.frameworkSlot !== null

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        <Button
          variant="secondary"
          muted
          onClick={onBack}
          style={{ height: 32, padding: '0 12px 0 8px', fontSize: 13, whiteSpace: 'nowrap' }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          Todos los fondos
        </Button>
        {!fund.archivedAt && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {!isFrameworkFund && <FundLifecycleActions fund={fund} onDone={onBack} />}
            <Button
              variant="secondary"
              muted
              onClick={() => setShowEdit(true)}
              style={{ height: 32, padding: '0 12px 0 10px', fontSize: 13 }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
              Editar
            </Button>
          </div>
        )}
      </div>

      {fund.archivedAt ? (
        <ArchivedFundBanner
          fundId={fund.id}
          archivedAt={fund.archivedAt}
          canRestore={fund.archiveReason === 'archived'}
        />
      ) : (
        isFrameworkFund && <FrameworkFundNotice />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginBottom: 16 }}>
        <FundHeaderCard fund={fund} history={history} />
        <FundStatsColumn
          fund={fund}
          monthLabel={formatMonthLabel(activeMonth).toLowerCase()}
          monthIncome={monthIncome}
          monthExpense={monthExpense}
        />
      </div>

      <FundTransactionsList
        transactions={recentTxData?.data ?? []}
        categoryMap={categoryMap}
        headerRight={<MonthSelector months={months} value={activeMonth} onChange={handleMonthChange} />}
        onTransactionClick={setSelectedTransaction}
      />

      {recentTxTotal > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 4px' }}>
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            Mostrando <b style={{ color: 'var(--text)' }}>{recentTxData?.data.length ?? 0}</b> de {recentTxTotal} movimientos
          </div>
          <Pagination page={recentTxPage} totalPages={recentTxTotalPages} onPageChange={setRecentTxPage} />
        </div>
      )}

      {showEdit && (
        <FundFormDrawer
          fund={fund}
          onClose={() => setShowEdit(false)}
        />
      )}

      {selectedTransaction && (
        <TransactionFormModal
          transaction={selectedTransaction}
          onClose={() => setSelectedTransaction(null)}
        />
      )}
    </div>
  )
}
