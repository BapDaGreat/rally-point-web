import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlatformFeeBill } from '../types'
import { AdminPlatformFee } from './AdminPlatformFee'

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', email: 'admin@example.com', full_name: 'Ada Admin', role: 'admin', created_at: '2026-09-01T00:00:00.000Z' },
    activeClub: { club_id: 'club-1', slug: 'club-one', name: 'Club One', role: 'admin' },
    clubs: [],
    switchClub: vi.fn(),
    signOut: vi.fn(),
  }),
}))

vi.mock('../lib/api', () => ({ api: { notifications: vi.fn(async () => []) } }))

vi.mock('../lib/platformFeeApi', () => ({
  platformFeeApi: {
    bills: vi.fn(),
    currentWeek: vi.fn(async () => ({ week_start: '2026-12-07', week_end: '2026-12-13', due_on: '2026-12-19', amount: 15, booking_count: 1 })),
    payTo: vi.fn(async () => ({ pay_to_method: null, pay_to_name: null, pay_to_account: null, qr_image_url: null, instructions: null, updated_at: null })),
    reminder: vi.fn(async () => null),
    setReminder: vi.fn(async () => undefined),
    submitPayment: vi.fn(async () => 'pay-1'),
  },
}))

import { platformFeeApi } from '../lib/platformFeeApi'

const unpaid: PlatformFeeBill = {
  id: 'bill-1', week_start: '2026-11-30', week_end: '2026-12-06', due_on: '2026-12-12', amount: 30, booking_count: 2,
  status: 'unpaid', is_closed: false, closed_at: null, close_reason: null, is_overdue: false,
  payment_id: null, payment_status: null, payment_reference: null, payment_submitted_at: null, payment_decision_reason: null,
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminPlatformFee />
    </MemoryRouter>,
  )
}

describe('AdminPlatformFee', () => {
  beforeEach(() => {
    vi.mocked(platformFeeApi.bills).mockResolvedValue([
      unpaid,
      { ...unpaid, id: 'bill-0', week_start: '2026-11-23', week_end: '2026-11-29', due_on: '2026-12-05', amount: 45, status: 'paid', is_closed: true },
    ])
    vi.mocked(platformFeeApi.submitPayment).mockClear()
  })

  it('shows what is owed, each week with its status, and the QR placeholder', async () => {
    renderPage()
    expect(await screen.findByText('Weekly bills')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'To pay now' }).parentElement).toHaveTextContent('1 unpaid week')
    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByText('Closed')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: "Brinely's payment QR code is not available yet" })).toBeInTheDocument()
    expect(screen.getByText(/online bookings only/i)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Pay this week' })).toHaveLength(1)
  })

  it('sends the payment reference for an unpaid week', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Pay this week' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/not set up yet/i)).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Payment reference number'), 'GC12345678')
    await user.click(within(dialog).getByRole('button', { name: 'Send reference' }))
    await waitFor(() => expect(platformFeeApi.submitPayment).toHaveBeenCalledWith('bill-1', 'GC12345678', ''))
    expect(await screen.findByRole('status')).toHaveTextContent('Payment reference sent')
  })

  it('shows why a payment was not approved', async () => {
    vi.mocked(platformFeeApi.bills).mockResolvedValue([{ ...unpaid, payment_status: 'rejected', payment_decision_reason: 'Reference not found', is_overdue: true }])
    renderPage()
    expect(await screen.findByText('Not approved: Reference not found')).toBeInTheDocument()
    expect(screen.getByText('Overdue')).toBeInTheDocument()
  })
})
