import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../categories/types'
import type { Fund } from '../funds/types'
import { TransactionFormModal } from './TransactionFormModal'
import type { Transaction } from './types'

const mocks = vi.hoisted(() => ({
  funds: [] as unknown[],
  categories: [] as unknown[],
  createMutateAsync: vi.fn(),
  updateMutateAsync: vi.fn(),
  deleteMutateAsync: vi.fn(),
  rateMutateAsync: vi.fn(),
}))

vi.mock('../funds/hooks', () => ({
  useFunds: () => ({ data: (mocks.funds as Fund[]).filter((fund) => !fund.archivedAt) }),
  useFundsAll: () => ({ data: mocks.funds }),
}))

vi.mock('../categories', () => ({
  useCategories: () => ({ data: mocks.categories }),
}))

vi.mock('./hooks', () => ({
  useCreateTransaction: () => ({ mutateAsync: mocks.createMutateAsync, isPending: false }),
  useUpdateTransaction: () => ({ mutateAsync: mocks.updateMutateAsync, isPending: false }),
  useDeleteTransaction: () => ({ mutateAsync: mocks.deleteMutateAsync, isPending: false }),
  useExchangeRate: () => ({ mutateAsync: mocks.rateMutateAsync, isPending: false, data: undefined }),
}))

function makeFund(overrides: Partial<Fund> & Pick<Fund, 'id' | 'name'>): Fund {
  return {
    classification: 'available',
    color: null,
    isOperative: false,
    countsForRunway: false,
    frameworkSlot: null,
    targetPercentage: null,
    archivedAt: null,
    archiveReason: null,
    balance: '0',
    balanceFormatted: '$0',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeCategory(overrides: Partial<Category> & Pick<Category, 'id' | 'name' | 'type'>): Category {
  return {
    color: null,
    isSystem: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const necesidades = makeFund({ id: 'f-nec', name: 'Necesidades', balance: '958000', balanceFormatted: '$958.000' })
const ahorro = makeFund({ id: 'f-aho', name: 'Ahorro', classification: 'reserve', balance: '10000', balanceFormatted: '$10.000' })
const viejo = makeFund({
  id: 'f-old',
  name: 'Viaje 2025',
  classification: 'committed',
  balance: '120000',
  balanceFormatted: '$120.000',
  archivedAt: '2026-06-01T00:00:00.000Z',
})

const supermercado = makeCategory({ id: 'c-sup', name: 'Supermercado', type: 'expense' })
const sueldo = makeCategory({ id: 'c-sue', name: 'Sueldo', type: 'income' })

function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    fundId: necesidades.id,
    categoryId: supermercado.id,
    type: 'expense',
    amount: '42000',
    amountFormatted: '$42.000',
    currency: 'CLP',
    originalAmount: null,
    originalCurrency: null,
    exchangeRate: null,
    description: 'Compra semanal',
    occurredOn: '2026-12-10',
    source: 'manual',
    createdAt: '2026-12-10T12:00:00.000Z',
    updatedAt: '2026-12-10T12:00:00.000Z',
    ...overrides,
  }
}

type User = ReturnType<typeof userEvent.setup>

function renderForm(transaction: Transaction | null = null) {
  const user = userEvent.setup()
  const onClose = vi.fn()
  render(<TransactionFormModal transaction={transaction} onClose={onClose} />)
  return { user, onClose }
}

/** Única interacción que depende del control de fondo. */
async function pickFund(user: User, name: string) {
  await user.click(fundCombobox())
  await user.click(screen.getByRole('option', { name: new RegExp(name) }))
}

function fundCombobox() {
  return screen.getByRole('combobox', { name: 'Fondo de origen' })
}

/** Busca el elemento más interno cuyo texto completo coincide (el texto puede estar repartido en varios nodos). */
function getByFullText(text: string) {
  return screen.getByText((_, element) => {
    if (!element || element.textContent !== text) return false
    return Array.from(element.children).every((child) => child.textContent !== text)
  })
}

async function pickCategory(user: User, name: string) {
  await user.click(screen.getByText('Selecciona una categoría'))
  await user.click(screen.getByText(name))
}

function amountInput() {
  return screen.getByPlaceholderText('0')
}

async function submit(user: User) {
  await user.click(screen.getByRole('button', { name: 'Guardar transacción' }))
}

beforeAll(() => {
  // jsdom no implementa scrollIntoView; useFormFieldErrors lo llama al validar.
  Element.prototype.scrollIntoView = vi.fn()
})

beforeEach(() => {
  mocks.funds = [necesidades, ahorro, viejo]
  mocks.categories = [supermercado, sueldo]
  mocks.createMutateAsync.mockReset().mockResolvedValue({})
  mocks.updateMutateAsync.mockReset().mockResolvedValue({})
  mocks.deleteMutateAsync.mockReset().mockResolvedValue(undefined)
  mocks.rateMutateAsync.mockReset().mockResolvedValue(null)
})

describe('TransactionFormModal — comportamiento actual', () => {
  it('en crear envía el payload con fondo, categoría y monto', async () => {
    const { user, onClose } = renderForm()
    expect(screen.getByText('Nueva transacción')).toBeInTheDocument()

    await user.type(amountInput(), '42000')
    await pickFund(user, 'Necesidades')
    await pickCategory(user, 'Supermercado')
    await submit(user)

    expect(mocks.createMutateAsync).toHaveBeenCalledTimes(1)
    expect(mocks.createMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        fundId: necesidades.id,
        categoryId: supermercado.id,
        amount: '42000',
        currency: 'CLP',
        type: 'expense',
      }),
    )
    expect(onClose).toHaveBeenCalled()
  })

  it('en editar precarga los campos y guarda con el mismo fondo', async () => {
    const { user, onClose } = renderForm(makeTransaction())
    expect(screen.getByText('Editar transacción')).toBeInTheDocument()
    expect(amountInput()).toHaveValue('42.000')
    expect(screen.getAllByText('Necesidades').length).toBeGreaterThan(0)
    expect(screen.getByText('Supermercado')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Compra semanal')).toBeInTheDocument()

    await submit(user)

    expect(mocks.updateMutateAsync).toHaveBeenCalledTimes(1)
    expect(mocks.updateMutateAsync).toHaveBeenCalledWith({
      id: 'tx-1',
      payload: expect.objectContaining({
        fundId: necesidades.id,
        categoryId: supermercado.id,
        amount: '42000',
        currency: 'CLP',
        type: 'expense',
        description: 'Compra semanal',
        occurredOn: '2026-12-10',
      }),
    })
    expect(mocks.createMutateAsync).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('enviar sin fondo muestra el error de campos requeridos y no envía', async () => {
    const { user } = renderForm()
    await user.type(amountInput(), '42000')
    await pickCategory(user, 'Supermercado')
    await submit(user)

    expect(screen.getByText('Completa todos los campos requeridos.')).toBeInTheDocument()
    expect(mocks.createMutateAsync).not.toHaveBeenCalled()
  })

  it('con fondo elegido muestra el aviso de origen del gasto', async () => {
    const { user } = renderForm()
    expect(screen.queryByText(/Este gasto saldrá de/)).not.toBeInTheDocument()

    await pickFund(user, 'Necesidades')

    expect(screen.getByText(/Este gasto saldrá de/)).toHaveTextContent(
      'Este gasto saldrá de Necesidades, reduciendo su saldo disponible.',
    )
  })
})

describe('TransactionFormModal — selector de fondos con saldo y proyección', () => {
  it('el control de fondo es un combobox con nombre y saldo; el archivado no aparece en crear', async () => {
    const { user } = renderForm()
    await user.click(fundCombobox())

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(2)
    const nec = screen.getByRole('option', { name: /Necesidades/ })
    expect(nec).toHaveTextContent('$958.000')
    expect(screen.getByRole('option', { name: /Ahorro/ })).toHaveTextContent('$10.000')
    expect(screen.queryByRole('option', { name: /Viaje 2025/ })).not.toBeInTheDocument()
  })

  it('en crear proyecta el saldo del fondo tras el gasto', async () => {
    const { user } = renderForm()
    await user.type(amountInput(), '42000')
    await pickFund(user, 'Necesidades')

    expect(getByFullText('Saldo actual $958.000 → Quedará $916.000')).toBeInTheDocument()
    expect(screen.getByText('$916.000')).toHaveStyle({ color: 'var(--neg)' })
    expect(screen.queryByText('El fondo quedará en negativo')).not.toBeInTheDocument()
    expect(screen.getByText(/Este gasto saldrá de/)).toHaveTextContent(
      'Este gasto saldrá de Necesidades, reduciendo su saldo disponible.',
    )
  })

  it('en crear un ingreso proyecta el saldo hacia arriba', async () => {
    const { user } = renderForm()
    await user.click(screen.getByRole('button', { name: 'Ingreso' }))
    await user.type(amountInput(), '42000')
    await pickFund(user, 'Necesidades')

    expect(getByFullText('Saldo actual $958.000 → Quedará $1.000.000')).toBeInTheDocument()
    expect(screen.getByText('$1.000.000')).toHaveStyle({ color: 'var(--pos)' })
  })

  it('un gasto mayor al saldo avisa que quedará en negativo y no bloquea el envío', async () => {
    const { user } = renderForm()
    await user.type(amountInput(), '25000')
    await pickFund(user, 'Ahorro')
    await pickCategory(user, 'Supermercado')

    expect(getByFullText('Saldo actual $10.000 → Quedará $-15.000')).toBeInTheDocument()
    expect(screen.getByText('El fondo quedará en negativo')).toHaveStyle({ color: 'var(--neg)' })

    await submit(user)
    expect(mocks.createMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ fundId: ahorro.id, amount: '25000', type: 'expense' }),
    )
  })

  it('en editar una transacción de un fondo archivado muestra ese fondo con la etiqueta Archivado', () => {
    renderForm(makeTransaction({ fundId: viejo.id }))
    const trigger = fundCombobox()
    expect(within(trigger).getByText('Viaje 2025')).toBeInTheDocument()
    expect(within(trigger).getByText('Archivado')).toBeInTheDocument()
    expect(within(trigger).queryByText('Selecciona un fondo')).not.toBeInTheDocument()
  })

  it('en editar ofrece el fondo archivado de la transacción junto a los activos', async () => {
    const { user } = renderForm(makeTransaction({ fundId: viejo.id }))
    await user.click(fundCombobox())
    expect(screen.getAllByRole('option')).toHaveLength(3)
    expect(screen.getByRole('option', { name: /Viaje 2025/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('en editar el mismo fondo descuenta el efecto original antes de proyectar', async () => {
    mocks.funds = [{ ...necesidades, balance: '916000', balanceFormatted: '$916.000' }, ahorro, viejo]
    const { user } = renderForm(makeTransaction())
    await user.clear(amountInput())
    await user.type(amountInput(), '50000')

    expect(getByFullText('Saldo actual $916.000 → Quedará $908.000')).toBeInTheDocument()
  })

  it('en moneda extranjera sin tipo de cambio no muestra proyección', async () => {
    const { user } = renderForm()
    await user.click(screen.getByText('CLP (peso chileno)'))
    await user.click(screen.getByText('USD'))
    await user.type(amountInput(), '100')
    await pickFund(user, 'Necesidades')

    expect(screen.getByText(/Este gasto saldrá de/)).toBeInTheDocument()
    expect(screen.queryByText(/Quedará/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Saldo actual/)).not.toBeInTheDocument()
  })

  it('en moneda extranjera con tipo de cambio proyecta el monto convertido', async () => {
    const { user } = renderForm()
    await user.click(screen.getByText('CLP (peso chileno)'))
    await user.click(screen.getByText('USD'))
    await user.type(amountInput(), '10')
    await user.type(screen.getByPlaceholderText('948.95'), '1000')
    await pickFund(user, 'Necesidades')

    expect(getByFullText('Saldo actual $958.000 → Quedará $948.000')).toBeInTheDocument()
  })

  it('con un monto que no se puede interpretar no muestra proyección ni rompe el render', async () => {
    const { user } = renderForm()
    await user.click(screen.getByText('CLP (peso chileno)'))
    await user.click(screen.getByText('USD'))
    // El input de USD deja pasar dígitos y comas: "1,2,3" se normaliza a "1.2.3" y parseMoney falla.
    await user.type(amountInput(), '1,2,3')
    await user.type(screen.getByPlaceholderText('948.95'), '1000')
    await pickFund(user, 'Necesidades')

    expect(amountInput()).toHaveValue('1,2,3')
    expect(screen.getByText(/Este gasto saldrá de/)).toBeInTheDocument()
    expect(screen.queryByText(/Quedará/)).not.toBeInTheDocument()
  })

  it('sin fondos muestra "Sin fondos disponibles" y el submit marca el campo requerido', async () => {
    mocks.funds = []
    const { user } = renderForm()
    await user.click(fundCombobox())
    expect(screen.getByText('Sin fondos disponibles')).toBeInTheDocument()
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    await user.click(fundCombobox())

    await user.type(amountInput(), '42000')
    await pickCategory(user, 'Supermercado')
    await submit(user)

    expect(screen.getByText('Completa todos los campos requeridos.')).toBeInTheDocument()
    expect(fundCombobox()).toHaveAttribute('aria-invalid', 'true')
    expect(fundCombobox()).toHaveFocus()
    expect(mocks.createMutateAsync).not.toHaveBeenCalled()
  })
})
