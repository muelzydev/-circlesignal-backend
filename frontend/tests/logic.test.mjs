import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluateApiConfig } from '../lib/api/config.ts'
import { ApiError, classifyError, describeError, kindFromStatus } from '../lib/api/errors.ts'
import { advanceTx, canStartTransaction, isAuthenticated, stepState } from '../lib/session.ts'
import { groupByDay, isContinuation, mergeMessages } from '../lib/chat/messages.ts'
import { backoffDelay, createReconnectingStream } from '../lib/chat/reconnect.ts'

const base = { previewMode: false, contractIntegrated: false, isProduction: true }

test('api config fails closed and flags unsafe deployments', () => {
  assert.equal(evaluateApiConfig({ ...base, baseUrl: '' }).mode, 'unconfigured')
  assert.equal(evaluateApiConfig({ ...base, baseUrl: 'not a url' }).mode, 'misconfigured')
  assert.equal(evaluateApiConfig({ ...base, baseUrl: 'http://api.example.com' }).mode, 'misconfigured')
  assert.equal(evaluateApiConfig({ ...base, baseUrl: 'https://localhost:4000' }).mode, 'misconfigured')
  assert.equal(evaluateApiConfig({ ...base, isProduction: false, baseUrl: 'http://api.example.com', pageProtocol: 'https:' }).mode, 'misconfigured')
  assert.equal(evaluateApiConfig({ ...base, baseUrl: 'https://api.example.com/' }).mode, 'contract-pending')
  assert.equal(evaluateApiConfig({ ...base, baseUrl: 'https://api.example.com/', contractIntegrated: true }).baseUrl, 'https://api.example.com')
  assert.equal(evaluateApiConfig({ ...base, isProduction: false, baseUrl: 'http://localhost:4000', pageHostname: 'localhost', contractIntegrated: true }).mode, 'ready')
  assert.equal(evaluateApiConfig({ ...base, previewMode: true, baseUrl: '' }).mode, 'preview')
})

test('errors classify into user-facing kinds', () => {
  assert.equal(kindFromStatus(401), 'unauthenticated')
  assert.equal(kindFromStatus(503), 'server')
  assert.equal(classifyError(new TypeError('Failed to fetch')), 'offline')
  assert.equal(classifyError(new ApiError('forbidden', 'x', 403)), 'forbidden')
  const contract = Object.assign(new Error('x'), { name: 'ContractUnavailableError' })
  assert.equal(describeError(contract).retryable, false)
})

test('wallet connection never implies authentication', () => {
  assert.equal(isAuthenticated({ walletAddress: 'abc', auth: 'unauthenticated' }), false)
  assert.equal(isAuthenticated({ walletAddress: '', auth: 'authenticated' }), false)
  assert.equal(isAuthenticated({ walletAddress: 'abc', auth: 'authenticated' }), true)
})

test('transactions are gated and never skip verification', () => {
  const session = { walletAddress: 'abc', auth: 'authenticated' }
  assert.equal(canStartTransaction({ session, backendReady: true, preview: true }).allowed, false)
  assert.equal(canStartTransaction({ session: { walletAddress: 'abc', auth: 'unauthenticated' }, backendReady: true, preview: false }).allowed, false)
  assert.equal(canStartTransaction({ session, backendReady: false, preview: false }).allowed, false)
  assert.equal(canStartTransaction({ session, backendReady: true, preview: false }).allowed, true)
  assert.throws(() => advanceTx('signed', 'verified'))
  assert.equal(advanceTx('signed', 'verifying'), 'verifying')
  assert.equal(stepState('signed', 'verified'), 'pending')
  assert.equal(stepState('verifying', 'verified'), 'active')
  assert.equal(stepState('failed', 'prepared'), 'pending')
})

test('messages merge without duplicates and replace optimistic sends', () => {
  const a = { id: '1', createdAt: '2026-01-01T10:00:00Z' }
  const pending = { id: 'tmp', clientId: 'c1', createdAt: '2026-01-01T10:01:00Z' }
  const confirmed = { id: '2', clientId: 'c1', createdAt: '2026-01-01T10:01:00Z' }
  const merged = mergeMessages([a, pending], [confirmed, a])
  assert.deepEqual(merged.map(message => message.id), ['1', '2'])
  assert.deepEqual(mergeMessages([confirmed], [a]).map(message => message.id), ['1', '2'])
  assert.equal(groupByDay([a, { id: '3', createdAt: '2026-01-03T10:00:00Z' }]).length, 2)
  assert.equal(isContinuation({ senderId: 'x', createdAt: a.createdAt }, { senderId: 'x', createdAt: '2026-01-01T10:03:00Z' }), true)
  assert.equal(isContinuation({ senderId: 'x', createdAt: a.createdAt }, { senderId: 'y', createdAt: a.createdAt }), false)
})

test('reconnecting stream backs off, gives up, and stops on fatal errors', () => {
  assert.equal(backoffDelay(0, { random: () => 1 }), 1000)
  assert.equal(backoffDelay(10, { random: () => 1 }), 30000)
  const statuses = []
  const timers = []
  let handlers
  const stream = createReconnectingStream({
    connect: h => { handlers = h; return () => {} }, onEvent: () => {}, onStatus: status => statuses.push(status),
    maxAttempts: 2, schedule: fn => timers.push(fn), cancel: () => {}, delay: () => 0,
  })
  stream.start(); handlers.onOpen()
  handlers.onError(false); timers.shift()()
  handlers.onError(false); timers.shift()()
  handlers.onError(false)
  assert.deepEqual(statuses, ['connecting', 'open', 'reconnecting', 'reconnecting', 'reconnecting', 'reconnecting', 'offline'])
  const fatal = []
  const stream2 = createReconnectingStream({ connect: h => { h.onError(true); return () => {} }, onEvent: () => {}, onStatus: s => fatal.push(s), schedule: () => {}, cancel: () => {} })
  stream2.start()
  assert.deepEqual(fatal, ['connecting', 'unavailable'])
})
