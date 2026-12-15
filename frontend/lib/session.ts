export type AuthStatus = 'unauthenticated' | 'authenticating' | 'authenticated' | 'expired'

export type SessionState = {
  walletAddress: string
  auth: AuthStatus
}

export type TxStage = 'idle' | 'preparing' | 'prepared' | 'signing' | 'signed' | 'verifying' | 'verified' | 'failed'

export const TX_STEPS = [
  { stage: 'prepared', label: 'Transaction prepared', detail: 'The backend builds the exact Devnet transaction.' },
  { stage: 'signed', label: 'Transaction signed', detail: 'You approve it in your wallet. A signature alone is not success.' },
  { stage: 'verified', label: 'Transaction verified', detail: 'The backend confirms it independently on Solana Devnet.' },
] as const

export function isWalletConnected(session: SessionState): boolean {
  return session.walletAddress.length > 0
}

/** A wallet connection never implies authentication: both must hold. */
export function isAuthenticated(session: SessionState): boolean {
  return isWalletConnected(session) && session.auth === 'authenticated'
}

export type TxGate = { allowed: boolean; reason: string }

export function canStartTransaction(input: { session: SessionState; backendReady: boolean; preview: boolean }): TxGate {
  if (input.preview) return { allowed: false, reason: 'Preview mode never prepares, signs or verifies real transactions.' }
  if (!isWalletConnected(input.session)) return { allowed: false, reason: 'Connect a Solana Devnet wallet first.' }
  if (!isAuthenticated(input.session)) return { allowed: false, reason: 'A connected wallet is not signed in. Authenticate with the backend first.' }
  if (!input.backendReady) return { allowed: false, reason: 'Funding and repayment require a verified Devnet mint, token program and RPC capability.' }
  return { allowed: true, reason: '' }
}

const transitions: Record<TxStage, TxStage[]> = {
  idle: ['preparing'],
  preparing: ['prepared', 'failed'],
  prepared: ['signing', 'failed'],
  signing: ['signed', 'failed'],
  signed: ['verifying', 'failed'],
  verifying: ['verified', 'failed'],
  verified: [],
  failed: ['idle'],
}

export function advanceTx(current: TxStage, next: TxStage): TxStage {
  if (!transitions[current].includes(next)) throw new Error(`Invalid transaction transition: ${current} → ${next}`)
  return next
}

const order: TxStage[] = ['idle', 'preparing', 'prepared', 'signing', 'signed', 'verifying', 'verified']

export function stepState(current: TxStage, step: 'prepared' | 'signed' | 'verified'): 'done' | 'active' | 'pending' {
  if (current === 'failed') return 'pending'
  const currentIndex = order.indexOf(current)
  const stepIndex = order.indexOf(step)
  if (currentIndex >= stepIndex) return 'done'
  if (currentIndex === stepIndex - 1) return 'active'
  return 'pending'
}
