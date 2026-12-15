import { describe, expect, it } from 'vitest'
import nacl from 'tweetnacl'
import bs58 from 'bs58'
import { makeChallenge, verifyWalletMessage } from '../src/auth.js'
import { decimalToRaw, rawToDecimal } from '../src/money.js'
import { canTransitionLoan, offerRule } from '../src/rules.js'

describe('wallet challenge signature verification',()=>{
  it('accepts the matching Ed25519 key and rejects tampering',()=>{
    const pair=nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(7)),wallet=bs58.encode(pair.publicKey),message=makeChallenge(wallet,'http://localhost:3000','one-time-nonce',new Date('2026-12-09T00:00:00Z'),new Date('2026-12-09T00:05:00Z')),signature=bs58.encode(nacl.sign.detached(new TextEncoder().encode(message),pair.secretKey))
    expect(verifyWalletMessage(wallet,message,signature)).toBe(true)
    expect(verifyWalletMessage(wallet,`${message} altered`,signature)).toBe(false)
    expect(verifyWalletMessage(wallet,message,'not-base58')).toBe(false)
  })
  it('binds domain, origin, nonce, timestamps and Devnet label into the signed message',()=>{
    const message=makeChallenge('wallet','https://circle.example','nonce-123',new Date('2026-12-09T00:00:00Z'),new Date('2026-12-09T00:05:00Z'))
    expect(message).toContain('circle.example wants you to sign in')
    expect(message).toContain('URI: https://circle.example')
    expect(message).toContain('Chain ID: solana:devnet')
    expect(message).toContain('Nonce: nonce-123')
    expect(message).toContain('Expiration Time: 2026-12-09T00:05:00.000Z')
  })
})
describe('integer token amounts',()=>{
  it('converts decimal strings exactly with BigInt semantics',()=>{
    expect(decimalToRaw('1.000001',6)).toBe('1000001')
    expect(decimalToRaw('9007199254740993.01',2)).toBe('900719925474099301')
    expect(rawToDecimal('900719925474099301',2)).toBe('9007199254740993.01')
  })
  it('rejects excess precision, signs and malformed strings',()=>{
    expect(()=>decimalToRaw('0.0000001',6)).toThrow()
    expect(()=>decimalToRaw('-1',6)).toThrow()
    expect(()=>decimalToRaw('1e4',6)).toThrow()
  })
})
describe('lending state rules',()=>{
  it('rejects self lending, excessive offers, closed requests and past dates',()=>{
    const base={requestStatus:'REQUESTED',borrowerId:'a',lenderId:'b',requestedRaw:'1000',offeredRaw:'500',proposedDueAt:new Date('2027-01-01'),now:new Date('2026-12-09')}
    expect(offerRule({...base,lenderId:'a'})).toBe('self_lending')
    expect(offerRule({...base,offeredRaw:'1001'})).toBe('amount')
    expect(offerRule({...base,requestStatus:'ACCEPTED'})).toBe('closed')
    expect(offerRule({...base,proposedDueAt:new Date('2026-01-01')})).toBe('due_date')
  })
  it('only permits one funding then one repayment transition',()=>{
    expect(canTransitionLoan('ACCEPTED','FUNDING')).toEqual({allowed:true,next:'FUNDED'})
    expect(canTransitionLoan('FUNDED','FUNDING').allowed).toBe(false)
    expect(canTransitionLoan('FUNDED','REPAYMENT')).toEqual({allowed:true,next:'REPAID'})
    expect(canTransitionLoan('REPAID','REPAYMENT').allowed).toBe(false)
  })
})
