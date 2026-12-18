import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

function renderDialog(tone?: 'danger' | 'neutral') {
  render(<ConfirmDialog title="Título" description="Texto" tone={tone} onConfirm={vi.fn()} onClose={vi.fn()} />)
}

describe('ConfirmDialog — tono', () => {
  it('por defecto es peligro: icono de papelera y botón rojo', () => {
    renderDialog()
    const icon = screen.getByTestId('confirm-dialog-icon')
    expect(icon).toHaveAttribute('data-tone', 'danger')
    expect(icon.querySelector('path[d^="M3 6h18"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Eliminar' }).style.background).toBe('var(--neg)')
  })

  it('neutral: sin papelera y con botón no rojo', () => {
    renderDialog('neutral')
    const icon = screen.getByTestId('confirm-dialog-icon')
    expect(icon).toHaveAttribute('data-tone', 'neutral')
    expect(icon.querySelector('path[d^="M3 6h18"]')).toBeNull()
    expect(icon.querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Eliminar' }).style.background).toBe('var(--info)')
  })
})
