import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.NEXT_PUBLIC_API_BASE_URL = 'http://localhost:8787/api/v1/'
process.env.NODE_ENV = 'test'
const storage = new Map()
globalThis.window = { sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) } }
const client = await import('../lib/api/client.ts')
const { authApi } = await import('../lib/api/auth.ts')
const { encodeBase58 } = await import('../lib/wallet.ts')

test('API URL joining keeps one canonical version prefix', () => {
  assert.equal(client.endpoint('/api/v1/me'), 'http://localhost:8787/api/v1/me')
  assert.equal(client.endpoint('circles/abc/messages'), 'http://localhost:8787/api/v1/circles/abc/messages')
})

test('wallet signature bytes are encoded as base58', () => {
  assert.equal(encodeBase58(new Uint8Array([0x61])), '2g')
  assert.equal(encodeBase58(new Uint8Array(64)), '1'.repeat(64))
})

test('wallet authentication sends exact challenge fields and stores bearer session', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    if (String(url).endsWith('/auth/challenge')) return new Response(JSON.stringify({ challenge: { walletAddress: 'wallet', nonce: 'n-1', message: 'sign this exact message' } }), { status: 201, headers: { 'content-type': 'application/json' } })
    return new Response(JSON.stringify({ token: 'session-token', tokenType: 'Bearer', member: { id: 'member-1', wallet_address: 'wallet', display_name: 'Sam', avatar_url: null } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const { challenge } = await authApi.requestChallenge('wallet')
    assert.equal(challenge.message, 'sign this exact message')
    const session = await authApi.submitSignature({ walletAddress: 'wallet', nonce: challenge.nonce, signature: encodeBase58(new Uint8Array([1, 2, 3])) })
    assert.equal(session.member.id, 'member-1')
    assert.equal(client.getSessionToken(), 'session-token')
    assert.equal(JSON.parse(calls[1].init.body).nonce, 'n-1')
    assert.equal(JSON.parse(calls[1].init.body).signature, 'Ldp')
    assert.equal(calls[0].init.headers.authorization, undefined)
  } finally { globalThis.fetch = originalFetch; client.setSessionToken(null) }
})

test('provider-specific unavailable payload is normalized without fabricating data', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ status: 'not_configured', source: 'CoinGecko', message: 'Authorized access is not configured.' }), { status: 503, headers: { 'content-type': 'application/json' } })
  try { await assert.rejects(client.request('market-context'), error => error.status === 503 && error.code === 'not_configured' && error.message.includes('not configured')) }
  finally { globalThis.fetch = originalFetch }
})

test('private requests send bearer tokens and 401 clears an expired session', async () => {
  const originalFetch = globalThis.fetch
  let authorization, expiredEvents = 0
  globalThis.window.dispatchEvent = event => { if (event.type === 'circlesignal:session-expired') expiredEvents++; return true }
  client.setSessionToken('bearer-value')
  globalThis.fetch = async (_url, init) => {
    authorization = init.headers.authorization
    return new Response(JSON.stringify({ error: { code: 'INVALID_SESSION', message: 'Session expired.' } }), { status: 401, headers: { 'content-type': 'application/json' } })
  }
  try {
    await assert.rejects(client.request('me'), error => error.status === 401 && error.code === 'INVALID_SESSION')
    assert.equal(authorization, 'Bearer bearer-value')
    assert.equal(client.getSessionToken(), null)
    assert.equal(expiredEvents, 1)
  } finally { globalThis.fetch = originalFetch }
})
