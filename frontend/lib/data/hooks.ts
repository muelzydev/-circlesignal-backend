'use client'

import useSWR, { type SWRConfiguration } from 'swr'
import { previewMode } from '@/lib/api/client'
import { describeError } from '@/lib/api/errors'
import { authApi } from '@/lib/api/auth'
import { chatApi } from '@/lib/api/chat'
import { circlesApi } from '@/lib/api/circles'
import { lendingApi } from '@/lib/api/lending'
import { marketContextApi } from '@/lib/api/market-context'
import { membersApi } from '@/lib/api/members'
import type { ChatMessage, Circle, Invitation, LoanDetail, LoanOffer, LoanRequest, MarketContext, Member, MessagePage, Passport } from '@/lib/api/types'
import * as fixtures from '@/components/circlesignal/fixtures'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Every loader is split into a preview branch (fixtures, only when explicitly enabled) and a live
 * branch that calls the fail-closed API modules. Live branches throw ContractUnavailableError until
 * the backend contract is integrated; they must never fall back to preview data.
 */
async function load<T>(preview: () => T, live: () => Promise<T> | T): Promise<T> {
  if (previewMode) {
    await wait(350)
    return structuredClone(preview())
  }
  return live()
}

const options: SWRConfiguration = {
  revalidateOnFocus: false,
  shouldRetryOnError: error => describeError(error).retryable,
  errorRetryCount: 3,
}

export function useCircles() {
  return useSWR<Circle[]>('circles', () => load(() => fixtures.circles, () => circlesApi.list()), options)
}

export function useCircle(circleId: string) {
  return useSWR<Circle | null>(['circle', circleId], () => load(() => fixtures.circles.find(circle => circle.id === circleId) ?? null, () => circlesApi.get(circleId)), options)
}

export function useMembers(circleId?: string) {
  return useSWR<Member[]>(['members', circleId ?? 'all'], () => load(() => fixtures.members, () => membersApi.list(circleId)), options)
}

export function useInvitations() {
  return useSWR<Invitation[]>('invitations', () => load(() => fixtures.invitations, () => circlesApi.listInvitations()), options)
}

export function useMessages(circleId: string) {
  return useSWR<MessagePage>(['messages', circleId], () => load(() => {
    const page = fixtures.messagePages[circleId]
    return { messages: page?.recent ?? [], hasOlder: Boolean(page?.older.length) }
  }, () => chatApi.listMessages(circleId)), { ...options, revalidateIfStale: false })
}

export async function loadOlderMessages(circleId: string, before: string): Promise<MessagePage> {
  return load(() => ({ messages: fixtures.messagePages[circleId]?.older ?? [], hasOlder: false }), () => chatApi.listMessages(circleId, { before }))
}

export async function sendChatMessage(circleId: string, text: string, clientId: string): Promise<ChatMessage> {
  return load(() => ({ id: `preview-${clientId}`, clientId, sender: fixtures.previewSelf, text, createdAt: new Date().toISOString(), own: true, status: 'sent' as const }), () => chatApi.sendMessage(circleId, { text, clientId }))
}

export function useLoanRequests() {
  return useSWR<LoanRequest[]>('loan-requests', () => load(() => fixtures.loanRequests, () => lendingApi.listRequests()), options)
}

export function useOffers(requestId: string | null) {
  return useSWR<LoanOffer[]>(requestId ? ['offers', requestId] : null, () => load(() => fixtures.offers, () => lendingApi.listOffers(requestId)), options)
}

export function useLoanDetail(loanId: string | null) {
  return useSWR<LoanDetail | null>(loanId ? ['loan', loanId] : null, () => load(() => fixtures.loanDetail, () => lendingApi.getLoan(loanId)), options)
}

export function usePassport(enabled: boolean) {
  return useSWR<Passport | null>(enabled ? 'passport' : null, () => load(() => fixtures.passport, () => membersApi.getPassport()), options)
}

export function useMarketContext() {
  // Market figures are never fabricated, not even in preview mode.
  return useSWR<MarketContext | null>('market-context', () => load(() => null, () => marketContextApi.getConsentedContext()), options)
}

/** Preview mutations resolve locally and are never persisted. Live mutations fail closed. */
export async function previewOrLive<T>(previewResult: T, live: () => Promise<T> | T): Promise<T> {
  return load(() => previewResult, live)
}

export const api = { authApi, chatApi, circlesApi, lendingApi, marketContextApi, membersApi }
