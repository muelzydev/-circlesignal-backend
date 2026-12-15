/** UI view models populated by adapters in the API modules from the backend's snake_case responses. */
export type Tone = 'blue' | 'sand' | 'green' | 'slate'

export type Circle = { id: string; name: string; description: string; members?: number; initials: string; tone: Exclude<Tone, 'slate'>; activity?: string; role?: 'admin' | 'member'; createdAt?: string }
export type Member = { id: string; name: string; initials: string; role: string; tone: Tone; joinedAt?: string }
export type ChatMessage = { id: string; clientId?: string; sender: Member; text: string; createdAt: string; own?: boolean; status?: 'pending' | 'sent' | 'failed' }
export type MessagePage = { messages: ChatMessage[]; hasOlder: boolean }

export type Invitation = { id: string; circleName: string; invitedBy: string; expiresLabel: string; direction: 'received' | 'sent'; status: 'pending' | 'accepted' | 'declined' | 'expired' }

export type LoanStatus = 'open' | 'offer-selected' | 'awaiting-funding' | 'funded' | 'repaying' | 'repaid' | 'defaulted' | 'cancelled'
export type LoanRequest = { id: string; loanId?: string; circleId?: string; circleName: string; borrower: Member; purpose: string; amountLabel: string; durationLabel: string; amountRaw?: string; mintDecimals?: number; tokenMint?: string; dueAt?: string; status: LoanStatus; offers?: number; createdLabel: string; own?: boolean }
export type LoanOffer = { id: string; lender: Member; amountLabel: string; repaymentLabel: string; termLabel: string; note?: string; expiresLabel: string }
export type RepaymentItem = { id: string; dueLabel: string; amountLabel: string; status: 'upcoming' | 'awaiting-verification' | 'verified' | 'late' }
export type LoanDetail = LoanRequest & { requestId?: string; lender?: Member; schedule: RepaymentItem[] }

export type LoanRecord = { id: string; borrower: string; amountRaw: string; token: string; status: string }
export type TransferRecipe = { loanId: string; operation: 'funding' | 'repayment'; cluster: 'devnet'; rpcUrl: string; fromWallet: string; toWallet: string; mint: string; decimals: number; amountRaw: string; memo: string; instructions: { type: 'SPL_TOKEN_TRANSFER_CHECKED'; includeMemo: boolean }; note: string }
export type MarketContext = { token: string; symbol: string; estimatedUsd?: string; observedAt?: string; raw?: any }
export type Passport = { circleName: string; memberSince: string; loansRepaid: number; loansActive: number; onTimeRate?: string; verified: boolean }
