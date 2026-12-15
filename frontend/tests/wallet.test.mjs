import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hasDevnetAccount, supportsDevnet } from '../lib/wallet.ts'

test('accepts only the exact Solana devnet chain identifier', () => {
  assert.equal(supportsDevnet(['solana:devnet']), true)
  assert.equal(supportsDevnet(['solana:mainnet', 'solana:testnet']), false)
  assert.equal(supportsDevnet(['solana:devnet-fake']), false)
  assert.equal(supportsDevnet([]), false)
})

test('invalidates a disconnected, switched, or incompatible account', () => {
  const account = { address: 'wallet-a', chains: ['solana:devnet'] }
  assert.equal(hasDevnetAccount([account], 'wallet-a'), true)
  assert.equal(hasDevnetAccount([], 'wallet-a'), false)
  assert.equal(hasDevnetAccount([account], 'wallet-b'), false)
  assert.equal(hasDevnetAccount([{ ...account, chains: ['solana:mainnet'] }], 'wallet-a'), false)
})
