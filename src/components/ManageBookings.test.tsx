import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ManageCourtOption, ManagedBooking } from '../types'
import { ymdLocal } from '../types'

vi.mock('../lib/bookingManageApi', () => ({
  bookingManageApi: {
    options: vi.fn(),
    bookings: vi.fn(),
    findMembers: vi.fn(async () => [{ member_id: 'm1', full_name: 'Mia Member', member_code: 'RP-1', status: 'active' }]),
    create: vi.fn(async () => 'new-id'),
    markPaid: vi.fn(async () => undefined),
    move: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
  },
}))

import { bookingManageApi } from '../lib/bookingManageApi'
import { ManageBookings } from './ManageBookings'

const court: ManageCourtOption = {
  venue_id: 'v1', venue_name: 'Main', timezone: 'Asia/Manila', open_hour: 6, close_hour: 22,
  court_id: 'c1', court_name: 'Court A', court_status: 'available', hourly_rate: 500, member_rate: null,
}
const start = new Date(Date.now() + 2 * 86400000)
const base: ManagedBooking = {
  id: 'b1', venue_id: 'v1', venue_name: 'Main', court_id: 'c1', court_name: 'Court A', member_id: 'm1', member_name: 'Mia Member',
  start_at: start.toISOString(), end_at: new Date(start.getTime() + 3600000).toISOString(), hours: 1, amount: 515, service_fee: 15,
  status: 'pending_payment', payment_reference: '1234567890', payment_submitted_at: new Date(Date.now() - 80 * 3600000).toISOString(),
  confirm_by: new Date(Date.now() - 8 * 3600000).toISOString(), hold_expires_at: null, checked_in: false, created_at: new Date().toISOString(),
}

describe('ManageBookings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(bookingManageApi.options).mockResolvedValue([court])
    vi.mocked(bookingManageApi.bookings).mockResolvedValue([base, { ...base, id: 'b2', status: 'confirmed', payment_reference: null, payment_submitted_at: null, confirm_by: null }])
  })

  it('shows an unanswered payment as overdue (still waiting, not cancelled) and marks it paid', async () => {
    const user = userEvent.setup()
    render(<ManageBookings clubId="club-1" mode="admin" />)
    expect(await screen.findByText('1 payment overdue for the club')).toBeInTheDocument()
    expect(screen.getByText(/Payment sent · overdue for the club/)).toBeInTheDocument()
    expect(bookingManageApi.bookings).toHaveBeenCalledWith('club-1', null, ymdLocal(new Date()), 7)
    const [overdueRow] = screen.getAllByRole('listitem')
    await user.click(within(overdueRow).getByRole('button', { name: 'Mark as paid' }))
    expect(bookingManageApi.markPaid).toHaveBeenCalledWith('b1')
    expect(await screen.findByText('Marked paid. The booking is confirmed.')).toBeInTheDocument()
  })

  it('cancels a confirmed booking with a reason', async () => {
    const user = userEvent.setup()
    render(<ManageBookings clubId="club-1" mode="admin" />)
    await screen.findByText('Booked')
    const confirmedRow = screen.getAllByRole('listitem')[1]
    expect(within(confirmedRow).queryByRole('button', { name: 'Mark as paid' })).not.toBeInTheDocument()
    await user.click(within(confirmedRow).getByRole('button', { name: 'Cancel booking' }))
    await user.type(screen.getByLabelText('Reason (the player sees it)'), 'Court repairs')
    await user.click(screen.getByRole('button', { name: 'Cancel this booking' }))
    expect(bookingManageApi.cancel).toHaveBeenCalledWith('b2', 'Court repairs')
  })

  it('books a customer who called in and marks it paid in one step', async () => {
    const user = userEvent.setup()
    render(<ManageBookings clubId="club-9" mode="platform" />)
    expect(await screen.findByText(/Every change is written to the platform audit log/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /New phone booking/ }))
    await user.type(screen.getByLabelText('Member (name or code)'), 'Mia')
    await user.click(screen.getByRole('button', { name: 'Find' }))
    await waitFor(() => expect(bookingManageApi.findMembers).toHaveBeenCalledWith('club-9', 'Mia'))
    await user.selectOptions(await screen.findByLabelText('Start'), '9')
    await user.click(screen.getByRole('button', { name: 'Book and mark paid' }))
    expect(bookingManageApi.create).toHaveBeenCalledWith({
      club_id: 'club-9', court_id: 'c1', member_id: 'm1', date: ymdLocal(new Date()), start_hour: 9, hours: 1, mark_paid: true, note: null,
    })
    expect(await screen.findByText('Booked and marked paid.')).toBeInTheDocument()
  })
})
