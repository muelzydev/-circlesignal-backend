import { request } from './client'
import { circlesApi } from './circles'
import { authApi } from './auth'
import type { LoanDetail, LoanOffer, LoanRequest, TransferRecipe } from './types'
import { publicConfigApi } from './public-config'
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase()
const person = (id: string, name: string) => ({ id, name: name || 'Circle member', initials: initials(name || 'Circle member'), role: '', tone: 'slate' as const })
const powerOfTen = (decimals: number) => BigInt(`1${'0'.repeat(decimals)}`)
const amountLabel = (raw: string, decimals: number) => { const value = BigInt(raw), scale = powerOfTen(decimals); const whole = (value / scale).toLocaleString(); const fraction = decimals ? (value % scale).toString().padStart(decimals, '0').replace(/0+$/, '') : ''; return `${whole}${fraction ? `.${fraction}` : ''} token units` }
const statusMap: Record<string, LoanRequest['status']> = { REQUESTED: 'open', OFFERED: 'open', ACCEPTED: 'offer-selected', FUNDED: 'funded', REPAID: 'repaid', CANCELLED: 'cancelled', EXPIRED: 'cancelled', OVERDUE: 'defaulted' }
function requestView(row: any, circle: { id: string; name: string }, selfId?: string): LoanRequest { const own = row.borrower_id === selfId; return { id: row.id, circleId: circle.id, circleName: circle.name, borrower: person(row.borrower_id, row.borrower_name), purpose: row.description || 'Loan request', amountRaw: String(row.amount_raw), mintDecimals: row.mint_decimals, tokenMint: row.token_mint, dueAt: row.due_at, amountLabel: amountLabel(String(row.amount_raw), row.mint_decimals), durationLabel: `Due ${new Date(row.due_at).toLocaleDateString()}`, status: statusMap[row.derived_status ?? row.status] ?? 'open', createdLabel: new Date(row.created_at).toLocaleDateString(), own } }
function loanView(row: any, circleName = 'Circle'): LoanDetail { const rawStatus = row.derivedStatus ?? row.derived_status ?? row.status; const status = statusMap[rawStatus] ?? 'open'; return { id: row.id, requestId: row.request_id, circleId: row.circle_id, circleName, borrower: person(row.borrower_id, row.borrower_name), purpose: row.description ?? 'Community loan', amountRaw: String(row.amount_raw), tokenMint: row.token_mint, mintDecimals: row.mint_decimals, amountLabel: amountLabel(String(row.amount_raw), row.mint_decimals), durationLabel: `Due ${new Date(row.due_at).toLocaleDateString()}`, status, createdLabel: new Date(row.accepted_at ?? row.created_at).toLocaleDateString(), own: false, schedule: [], lender: row.lender_id ? person(row.lender_id, row.lender_name) : undefined } }
export const lendingApi = {
  listRequests: async (): Promise<LoanRequest[]> => { const [circles, profile, ownLoans] = await Promise.all([circlesApi.list(), authApi.me(), request<{ loans: any[] }>('/me/loans')]); const loanByRequest = new Map(ownLoans.loans.map(loan => [loan.request_id, loan.id])); const results = await Promise.all(circles.map(async c => { const r = await request<{ requests: any[] }>(`circles/${c.id}/loan-requests`); return r.requests.map(row => ({ ...requestView(row, c, profile.member.id), loanId: loanByRequest.get(row.id) })) })); return results.flat() },
  createRequest: async (payload: { circleId: string; amount: string; dueAt: string; purpose: string }) => {
    const cfg = await publicConfigApi.get(); if (cfg.cluster !== 'devnet' || !cfg.rpcVerified || !cfg.token.configured || !cfg.token.mint || cfg.token.decimals == null) throw new Error('Verified Devnet settlement token is not configured. Loan requests are disabled.')
    const [whole = '0', fraction = ''] = payload.amount.split('.')
    const amountRaw = String(BigInt(whole || '0') * powerOfTen(cfg.token.decimals) + BigInt((fraction + '0'.repeat(cfg.token.decimals)).slice(0, cfg.token.decimals) || '0'))
    return request<{ request: any }>(`circles/${payload.circleId}/loan-requests`, { method: 'POST', body: { amountRaw, tokenMint: cfg.token.mint, mintDecimals: cfg.token.decimals, dueAt: payload.dueAt, description: payload.purpose } })
  },
  listOffers: async (requestId: string): Promise<LoanOffer[]> => { const [{ offers }, { request: req }] = await Promise.all([request<{ offers: any[] }>(`loan-requests/${requestId}/offers`), request<{ request: any }>(`loan-requests/${requestId}`)]); return offers.map(row => ({ id: row.id, lender: person(row.lender_id, row.lender_name), amountLabel: amountLabel(String(row.amount_raw), req.mint_decimals), repaymentLabel: 'No interest terms', termLabel: `Due ${new Date(row.proposed_due_at).toLocaleDateString()}`, expiresLabel: row.status })) },
  submitOffer: async (requestId: string, payload: { amountRaw: string; proposedDueAt: string }) => request(`loan-requests/${requestId}/offers`, { method: 'POST', body: payload }),
  selectOffer: async (_requestId: string, offerId: string) => request(`offers/${offerId}/accept`, { method: 'POST', body: {} }),
  getLoan: async (id: string) => { const [{ loan }, circles] = await Promise.all([request<{ loan: any }>(`loans/${id}`), circlesApi.list()]); return loanView(loan, circles.find(circle => circle.id === loan.circle_id)?.name ?? 'Circle') },
  listMemberLoans: async () => (await request<{ loans: any[] }>('/me/loans')).loans.map(loan => loanView(loan)),
  prepareFunding: (id: string) => request<TransferRecipe>(`loans/${id}/funding/transaction`, { method: 'POST', body: {} }),
  verifyFunding: (id: string, signature: string) => request(`loans/${id}/funding/verify`, { method: 'POST', body: { signature } }),
  prepareRepayment: (id: string) => request<TransferRecipe>(`loans/${id}/repayment/transaction`, { method: 'POST', body: {} }),
  verifyRepayment: (id: string, signature: string) => request(`loans/${id}/repayment/verify`, { method: 'POST', body: { signature } }),
}
