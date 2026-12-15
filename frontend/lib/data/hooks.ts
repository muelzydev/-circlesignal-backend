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
import { publicConfigApi, type PublicConfig } from '@/lib/api/public-config'
import type { ChatMessage, Circle, LoanDetail, LoanOffer, LoanRequest, MarketContext, Member, MessagePage, Passport } from '@/lib/api/types'
import * as fixtures from '@/components/circlesignal/fixtures'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Each loader is split into an explicit preview branch and a live API branch. Live failures remain
 * visible and never fall back to preview data.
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

export function usePublicConfig() {
  return useSWR<PublicConfig | null>(previewMode ? null : 'public-config', () => publicConfigApi.get(), { ...options, refreshInterval: 60_000 })
}

export function useCircle(circleId: string) {
  return useSWR<Circle | null>(['circle', circleId], () => load(() => fixtures.circles.find(circle => circle.id === circleId) ?? null, () => circlesApi.get(circleId)), options)
}

export function useMembers(circleId?: string) {
  return useSWR<Member[]>(['members', circleId ?? 'all'], () => load(() => fixtures.members, () => membersApi.list(circleId)), options)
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
  return useSWR<LoanOffer[]>(requestId ? ['offers', requestId] : null, () => load(() => fixtures.offers, () => lendingApi.listOffers(requestId!)), options)
}

export function useLoanDetail(loanId: string | null) {
  return useSWR<LoanDetail | null>(loanId ? ['loan', loanId] : null, () => load(() => fixtures.loanDetail, () => lendingApi.getLoan(loanId!)), options)
}

export function usePassport(enabled: boolean) {
  return useSWR<Passport | null>(enabled ? 'passport' : null, () => load(() => fixtures.passport, async () => {
    const profile = await membersApi.getProfile(); const circles = await circlesApi.list();
    if (!circles.length) return null
    return membersApi.getPassport(profile.id, circles[0].id)
  }), options)
}

export function useMarketContext() {
  // Market figures are never fabricated, not even in preview mode.
  return useSWR<MarketContext | null>('market-context', () => load(() => null, async () => {
    const result = await marketContextApi.getMarket()
    if (!result?.data) return null
    return { token: result.data.token.name, symbol: result.data.token.symbol, estimatedUsd: `$${result.data.market.price}`, observedAt: result.capturedAt, raw: result }
  }), options)
}

/** Preview mutations resolve locally and are never persisted. Live mutations fail closed. */
export async function previewOrLive<T>(previewResult: T, live: () => Promise<T> | T): Promise<T> {
  return load(() => previewResult, live)
}

export const api = { authApi, chatApi, circlesApi, lendingApi, marketContextApi, membersApi }
