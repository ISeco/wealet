import { ApiError } from '../../lib/api/client'
import type { Fund, FundClassification } from './types'

export const CLASS_ORDER: FundClassification[] = ['available', 'reserve', 'committed']

export function classColor(cls: FundClassification) {
  switch (cls) {
    case 'available':
      return { color: 'var(--disp)', bg: 'var(--disp-bg)', label: 'Disponible' }
    case 'reserve':
      return { color: 'var(--res)', bg: 'var(--res-bg)', label: 'Reserva' }
    case 'committed':
      return { color: 'var(--comp)', bg: 'var(--comp-bg)', label: 'Comprometido' }
  }
}

export function getFundChip(fund: Fund) {
  const cls = classColor(fund.classification)
  if (fund.color) {
    return { color: fund.color, bg: `${fund.color}22` }
  }
  return { color: cls.color, bg: cls.bg }
}

export function activeFunds(funds: Fund[]): Fund[] {
  return funds.filter((fund) => !fund.archivedAt)
}

export function selectableFunds(funds: Fund[], keepId: string | null): Fund[] {
  const active = activeFunds(funds)
  if (!keepId) return active
  const kept = funds.find((fund) => fund.id === keepId && fund.archivedAt)
  return kept ? [...active, kept] : active
}

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

/** Fecha de archivo en formato corto con año, p. ej. "18 dic 2026". */
export function formatArchivedDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })
}

const NAME_CLASH_MESSAGE = 'A fund with this name already exists'

export function restoreErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.statusCode === 409 && error.message === NAME_CLASH_MESSAGE) {
    return 'Ya tienes un fondo activo con este nombre. Renómbralo antes de restaurar este.'
  }
  return 'Error al restaurar. Intenta nuevamente.'
}
