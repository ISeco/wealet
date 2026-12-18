// apps/web/src/features/funds/components/FundSelect.tsx
import { forwardRef, useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { computeFloatingPosition } from '../../../components/ui/floatingPosition'
import { ChevronDownIcon, PlusIcon } from '../../../components/ui/icons'
import { formatMoney } from '../../../lib/money'
import type { Fund } from '../types'
import { classColor, getFundChip, getInitials } from '../utils'

export interface FundSelectProps {
  variant: 'card' | 'compact'
  label: string
  options: Fund[]              // ya filtradas por quien llama
  selected: Fund | null        // se resuelve aparte: puede no estar en options
  onChange: (id: string) => void
  placeholder: string
  projectedBalance?: bigint | null
  projectedTone?: 'pos' | 'neg'
  disabled?: boolean
  error?: string               // solo compact
  emptyMessage?: string
}

const PANEL_MAX_HEIGHT = 320
const ROW_ESTIMATE = 56

const resetButton: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  width: '100%',
  textAlign: 'left',
  font: 'inherit',
  color: 'inherit',
  cursor: 'pointer',
}

function ArchivedBadge() {
  return (
    <span style={{ flexShrink: 0, fontSize: 10.5, fontWeight: 600, color: 'var(--muted)', background: 'var(--card-2)', border: '1px solid var(--border)', borderRadius: 999, padding: '1px 7px' }}>
      Archivado
    </span>
  )
}

export const FundSelect = forwardRef<HTMLButtonElement, FundSelectProps>(function FundSelect(
  {
    variant,
    label,
    options,
    selected,
    onChange,
    placeholder,
    projectedBalance = null,
    projectedTone = 'pos',
    disabled,
    error,
    emptyMessage = 'Sin fondos disponibles',
  },
  ref,
) {
  const uid = useId()
  const listboxId = `${uid}-listbox`
  const labelId = `${uid}-label`
  const optionId = (idx: number) => `${uid}-opt-${idx}`
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 })
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const compact = variant === 'compact'

  const setTriggerRef = useCallback((node: HTMLButtonElement | null) => {
    triggerRef.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [ref])

  const updatePosition = useCallback(() => {
    // card: el panel abarca toda la tarjeta y se abre bajo ella; compact: el disparador
    const anchor = variant === 'compact' ? triggerRef.current : (containerRef.current ?? triggerRef.current)
    if (!anchor) return
    const r = anchor.getBoundingClientRect()
    const height = Math.min(PANEL_MAX_HEIGHT, Math.max(options.length, 1) * ROW_ESTIMATE)
    const { top, left } = computeFloatingPosition(r, r.width, height)
    setPos({ top, left, width: r.width })
  }, [options.length, variant])

  function openPanel() {
    if (disabled) return
    const idx = options.findIndex((f) => f.id === selected?.id)
    setActiveIdx(idx >= 0 ? idx : 0)
    updatePosition()
    setOpen(true)
  }

  function closePanel(restoreFocus = false) {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  function choose(idx: number) {
    const fund = options[idx]
    if (!fund) return
    onChange(fund.id)
    closePanel(true)
  }

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return
    document.getElementById(optionId(activeIdx))?.scrollIntoView?.({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeIdx])

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        openPanel()
      }
      return
    }
    const last = options.length - 1
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setActiveIdx((i) => Math.min(i + 1, last))
        break
      case 'ArrowUp':
        e.preventDefault()
        setActiveIdx((i) => Math.max(i - 1, 0))
        break
      case 'Home':
        e.preventDefault()
        setActiveIdx(0)
        break
      case 'End':
        e.preventDefault()
        setActiveIdx(Math.max(last, 0))
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        choose(activeIdx)
        break
      case 'Escape':
        e.preventDefault()
        e.stopPropagation() // evita cerrar el Modal anfitrión (escucha Escape en document)
        closePanel(true)
        break
      case 'Tab':
        setOpen(false)
        break
    }
  }

  const selectedId = selected?.id ?? null
  const chip = selected ? getFundChip(selected) : null
  const cls = selected ? classColor(selected.classification) : null
  const projectedColor = projectedTone === 'neg' ? 'var(--neg)' : 'var(--pos)'
  const chevron = (
    <span style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s', display: 'flex' }}>
      <ChevronDownIcon />
    </span>
  )

  const triggerProps = {
    ref: setTriggerRef,
    type: 'button' as const,
    role: 'combobox' as const,
    'aria-labelledby': labelId,
    disabled,
    'aria-haspopup': 'listbox' as const,
    'aria-expanded': open,
    'aria-controls': open ? listboxId : undefined,
    'aria-activedescendant': open && options.length > 0 ? optionId(activeIdx) : undefined,
    'aria-invalid': compact && error ? true : undefined,
    onClick: () => (open ? closePanel() : openPanel()),
    onKeyDown: handleKeyDown,
  }

  const panel = open ? createPortal(
    <div
      ref={panelRef}
      id={listboxId}
      role="listbox"
      aria-label={label}
      style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, maxHeight: PANEL_MAX_HEIGHT, overflowY: 'auto', zIndex: 9999, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: 'var(--shadow-lg)' }}
    >
      {options.length === 0 ? (
        <div style={{ padding: '12px 16px', fontSize: 13, color: 'var(--muted)' }}>{emptyMessage}</div>
      ) : (
        options.map((fund, idx) => {
          const fChip = getFundChip(fund)
          const fCls = classColor(fund.classification)
          const isSelected = fund.id === selectedId
          const isActive = idx === activeIdx
          return (
            <div
              key={fund.id}
              id={optionId(idx)}
              role="option"
              aria-selected={isSelected}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(idx)}
              onMouseEnter={() => setActiveIdx(idx)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', cursor: 'pointer', background: isSelected ? 'var(--tint)' : isActive ? 'var(--card-2)' : 'transparent', borderBottom: idx < options.length - 1 ? '1px solid var(--border)' : 'none' }}
            >
              <span style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600, fontFamily: "'Geist Mono', monospace", background: fChip.bg, color: fChip.color }}>
                {getInitials(fund.name)}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fund.name}</span>
                  {fund.archivedAt !== null && <ArchivedBadge />}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{fCls.label}</div>
              </div>
              <div style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums', color: 'var(--muted)', flexShrink: 0 }}>{fund.balanceFormatted}</div>
            </div>
          )
        })
      )}
    </div>,
    document.body,
  ) : null

  if (compact) {
    return (
      <div>
        <div id={labelId} style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', marginBottom: 7 }}>{label}</div>
        <button
          {...triggerProps}
          style={{ ...resetButton, height: 44, border: `1px solid ${error ? 'var(--neg)' : 'var(--border-strong)'}`, borderRadius: 10, background: 'var(--field)', padding: '0 14px', display: 'flex', alignItems: 'center', gap: 10, opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
        >
          {chip && selected ? (
            <span style={{ width: 24, height: 24, borderRadius: 6, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 600, fontFamily: "'Geist Mono', monospace", background: chip.bg, color: chip.color }}>
              {getInitials(selected.name)}
            </span>
          ) : null}
          <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 14, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: selected ? 'var(--text)' : 'var(--muted)' }}>
              {selected ? selected.name : placeholder}
            </span>
            {selected && selected.archivedAt !== null && <ArchivedBadge />}
          </span>
          {selected && (
            <span style={{ flexShrink: 0, fontSize: 13, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{selected.balanceFormatted}</span>
          )}
          {chevron}
        </button>
        {error && <div style={{ fontSize: 12.5, color: 'var(--neg)', marginTop: 6 }}>{error}</div>}
        {panel}
      </div>
    )
  }

  return (
    <div ref={containerRef} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 16, background: disabled ? 'var(--card)' : 'var(--card-2)', position: 'relative', opacity: disabled ? 0.45 : 1, pointerEvents: disabled ? 'none' : 'auto' }}>
      <div id={labelId} style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 12 }}>
        {label}
      </div>

      <button {...triggerProps} style={{ ...resetButton, display: 'flex', alignItems: 'center', gap: 10 }}>
        {chip && selected ? (
          <span style={{ width: 36, height: 36, borderRadius: 9, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, fontFamily: "'Geist Mono', monospace", background: chip.bg, color: chip.color }}>
            {getInitials(selected.name)}
          </span>
        ) : (
          <span style={{ width: 36, height: 36, borderRadius: 9, flexShrink: 0, background: 'var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <PlusIcon color="var(--muted)" size={16} />
          </span>
        )}

        <span style={{ minWidth: 0, flex: 1, display: 'block' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {selected ? selected.name : placeholder}
            </span>
            {selected && selected.archivedAt !== null && <ArchivedBadge />}
          </span>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
            {cls ? cls.label : '—'}
          </span>
        </span>

        {chevron}
      </button>

      {selected && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Saldo actual</div>
          <div style={{ fontSize: 16, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{selected.balanceFormatted}</div>
          {projectedBalance !== null && (
            <div style={{ fontSize: 12, color: projectedColor, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
              → {formatMoney(String(projectedBalance), 'CLP')} después
            </div>
          )}
        </div>
      )}
      {panel}
    </div>
  )
})
