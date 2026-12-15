import { request } from './client'
export const marketContextApi = {
  getConsentedContext: (circleId: string, loanRequestId?: string) => request<any>(`circles/${circleId}/market-context${loanRequestId ? `?loanRequestId=${encodeURIComponent(loanRequestId)}` : ''}`),
  getMarket: () => request<any>('market-context'),
  share: (circleId: string, loanRequestId: string) => request<any>('market-context/share', { method: 'POST', body: { circleId, loanRequestId } }),
}
