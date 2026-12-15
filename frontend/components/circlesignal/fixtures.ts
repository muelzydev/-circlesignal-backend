import type { ChatMessage, Circle, Invitation, LoanDetail, LoanOffer, LoanRequest, Member, Passport } from '@/lib/api/types'

// Fictional development-only examples, used ONLY when NEXT_PUBLIC_PREVIEW_MODE=true.
// They are never sent to, merged with, or presented as live backend records.
export const circles: Circle[] = [
  { id: 'hillside', name: 'The Good Circle', description: 'A little space for our favorite people.', members: 12, initials: 'GC', tone: 'blue', activity: 'New messages today', role: 'admin', createdAt: 'March 2026' },
  { id: 'sunday', name: 'Sunday People', description: 'Good friends, good plans, good energy.', members: 8, initials: 'SP', tone: 'sand', activity: 'Active yesterday', role: 'member', createdAt: 'June 2026' },
  { id: 'neighbors', name: 'The Neighborhood', description: 'Looking out for each other, always.', members: 24, initials: 'TN', tone: 'green', activity: 'New announcement', role: 'member', createdAt: 'January 2026' },
]

export const members: Member[] = [
  { id: 'maya', name: 'Maya Chen', initials: 'MC', role: 'Circle admin', tone: 'sand', joinedAt: 'Mar 2026' },
  { id: 'jordan', name: 'Jordan Lee', initials: 'JL', role: 'Member', tone: 'blue', joinedAt: 'Apr 2026' },
  { id: 'sam', name: 'Sam Rivera', initials: 'SR', role: 'Member', tone: 'green', joinedAt: 'May 2026' },
  { id: 'alex', name: 'Alex Morgan', initials: 'AM', role: 'Member', tone: 'slate', joinedAt: 'Jul 2026' },
  { id: 'priya', name: 'Priya Nair', initials: 'PN', role: 'Member', tone: 'sand', joinedAt: 'Aug 2026' },
  { id: 'tomi', name: 'Tomi Ade', initials: 'TA', role: 'Member', tone: 'green', joinedAt: 'Sep 2026' },
]

export const previewSelf: Member = { id: 'preview-self', name: 'You (preview)', initials: 'YO', role: 'Member', tone: 'slate' }

const at = (daysAgo: number, hours: number, minutes: number) => {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  date.setHours(hours, minutes, 0, 0)
  return date.toISOString()
}

const older: ChatMessage[] = [
  { id: 'h1', sender: members[2], text: 'Thanks again for helping with the move last week, everyone.', createdAt: at(3, 18, 5) },
  { id: 'h2', sender: members[4], text: 'Anytime! The new place looks lovely.', createdAt: at(3, 18, 9) },
  { id: 'h3', sender: members[1], text: 'Who has the photos from the picnic? I want to print one for the fridge.', createdAt: at(2, 12, 30) },
  { id: 'h4', sender: members[0], text: 'I’ll drop them in here tonight.', createdAt: at(2, 12, 41) },
]

const recent: ChatMessage[] = [
  { id: 'm1', sender: members[0], text: 'Hey everyone! Hope you’re all having a good week. Anyone up for a little catch-up this weekend?', createdAt: at(0, 9, 41) },
  { id: 'm2', sender: members[1], text: 'Yes please! I’ve been meaning to see everyone. Saturday afternoon?', createdAt: at(0, 9, 48) },
  { id: 'm3', sender: members[1], text: 'I can host if the weather is bad.', createdAt: at(0, 9, 49) },
  { id: 'm4', sender: members[2], text: 'Count me in! I can bring something for the table.', createdAt: at(0, 10, 2) },
  { id: 'm5', sender: members[0], text: 'Love it. I’ll send a few ideas in here later today.', createdAt: at(0, 10, 14) },
]

export const messagePages: Record<string, { recent: ChatMessage[]; older: ChatMessage[] }> = {
  hillside: { recent, older },
  sunday: { recent: [{ id: 's1', sender: members[1], text: 'That sounds perfect!', createdAt: at(1, 19, 20) }], older: [] },
  neighbors: { recent: [{ id: 'n1', sender: members[2], text: 'Thanks for sharing this.', createdAt: at(2, 8, 15) }], older: [] },
}

export const invitations: Invitation[] = [
  { id: 'inv1', circleName: 'Book Club Friends', invitedBy: 'Priya Nair', expiresLabel: 'Expires in 5 days', direction: 'received', status: 'pending' },
  { id: 'inv2', circleName: 'The Good Circle', invitedBy: 'You', expiresLabel: 'Sent to tomi@example.com', direction: 'sent', status: 'pending' },
]

export const loanRequests: LoanRequest[] = [
  { id: 'lr1', circleName: 'The Good Circle', borrower: members[2], purpose: 'Repair my bike so I can get to work', amountLabel: '150 USDC (example)', durationLabel: '8 weeks', status: 'open', offers: 3, createdLabel: '2 days ago' },
  { id: 'lr2', circleName: 'The Neighborhood', borrower: members[4], purpose: 'School supplies for the new term', amountLabel: '80 USDC (example)', durationLabel: '6 weeks', status: 'open', offers: 1, createdLabel: '5 days ago' },
  { id: 'lr3', circleName: 'The Good Circle', borrower: previewSelf, purpose: 'Deposit for a community stall', amountLabel: '200 USDC (example)', durationLabel: '10 weeks', status: 'offer-selected', offers: 2, createdLabel: '1 week ago', own: true },
]

export const offers: LoanOffer[] = [
  { id: 'of1', lender: members[0], amountLabel: '150 USDC', repaymentLabel: '150 USDC total', termLabel: '8 weekly repayments', note: 'Happy to help — no rush.', expiresLabel: 'Offer expires in 3 days' },
  { id: 'of2', lender: members[1], amountLabel: '150 USDC', repaymentLabel: '153 USDC total', termLabel: '4 fortnightly repayments', expiresLabel: 'Offer expires in 2 days' },
  { id: 'of3', lender: members[3], amountLabel: '100 USDC', repaymentLabel: '100 USDC total', termLabel: '1 repayment at the end', note: 'I can cover part of it.', expiresLabel: 'Offer expires tomorrow' },
]

export const loanDetail: LoanDetail = {
  ...loanRequests[2],
  status: 'awaiting-funding',
  lender: members[0],
  schedule: [
    { id: 'r1', dueLabel: 'Week 2', amountLabel: '50 USDC', status: 'upcoming' },
    { id: 'r2', dueLabel: 'Week 5', amountLabel: '50 USDC', status: 'upcoming' },
    { id: 'r3', dueLabel: 'Week 7', amountLabel: '50 USDC', status: 'upcoming' },
    { id: 'r4', dueLabel: 'Week 10', amountLabel: '50 USDC', status: 'upcoming' },
  ],
}

export const passport: Passport = { circleName: 'The Good Circle', memberSince: 'March 2026', loansRepaid: 0, loansActive: 0, verified: false }
