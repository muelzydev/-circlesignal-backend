/**
 * Frontend view models. These are NOT the backend schema. When the authoritative TypeScript API
 * types arrive, add adapters in lib/api/adapters.ts that map contract responses onto these shapes.
 */
export type Tone = 'blue' | 'sand' | 'green' | 'slate'

export type Circle = { id: string; name: string; description: string; members: number; initials: string; tone: Exclude<Tone, 'slate'>; activity: string; role?: 'admin' | 'member'; createdAt?: string }
export type Member = { id: string; name: string; initials: string; role: string; tone: Tone; joinedAt?: string }
export type ChatMessage = { id: string; clientId?: string; sender: Member; text: string; createdAt: string; own?: boolean; status?: 'pending' | 'sent' | 'failed' }
export type MessagePage = { messages: ChatMessage[]; hasOlder: boolean }

export type Invitation = { id: string; circleName: string; invitedBy: string; expiresLabel: string; direction: 'received' | 'sent'; status: 'pending' | 'accepted' | 'declined' | 'expired' }

export type LoanStatus = 'open' | 'offer-selected' | 'awaiting-funding' | 'funded' | 'repaying' | 'repaid' | 'defaulted' | 'cancelled'
export type LoanRequest = { id: string; circleName: string; borrower: Member; purpose: string; amountLabel: string; durationLabel: string; status: LoanStatus; offers: number; createdLabel: string; own?: boolean }
export type LoanOffer = { id: string; lender: Member; amountLabel: string; repaymentLabel: string; termLabel: string; note?: string; expiresLabel: string }
export type RepaymentItem = { id: string; dueLabel: string; amountLabel: string; status: 'upcoming' | 'awaiting-verification' | 'verified' | 'late' }
export type LoanDetail = LoanRequest & { lender?: Member; schedule: RepaymentItem[] }

export type LoanRecord = { id: string; borrower: string; amountRaw: string; token: string; status: string }
export type MarketContext = { token: string; symbol: string; estimatedUsd?: string; observedAt?: string }
export type Passport = { circleName: string; memberSince: string; loansRepaid: number; loansActive: number; onTimeRate?: string; verified: boolean }
