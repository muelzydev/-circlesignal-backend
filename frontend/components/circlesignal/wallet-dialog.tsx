'use client'

import { useEffect, useState } from 'react'
import { getWallets } from '@wallet-standard/app'
import { AlertCircle, CheckCircle2, Circle as CircleIcon, ExternalLink, KeyRound, Wallet } from 'lucide-react'
import { authApi } from '@/lib/api/auth'
import { setSessionToken } from '@/lib/api/client'
import { getSessionToken } from '@/lib/api/client'
import { describeError } from '@/lib/api/errors'
import type { AuthStatus } from '@/lib/session'
import { encodeBase58, supportsDevnet } from '@/lib/wallet'
import { Modal } from './states'

export type WalletInfo = ReturnType<ReturnType<typeof getWallets>['get']>[number]


type WalletDialogProps = {
  address: string
  setAddress: (address: string) => void
  auth: AuthStatus
  setAuth: (status: AuthStatus) => void
  connectedWallet: WalletInfo | null
  setConnectedWallet: (wallet: WalletInfo | null) => void
  disconnect: () => void
  preview: boolean
  close: () => void
}

export function WalletDialog({ address, setAddress, auth, setAuth, connectedWallet, setConnectedWallet, disconnect, preview, close }: WalletDialogProps) {
  const [wallets, setWallets] = useState<readonly WalletInfo[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const registry = getWallets()
    const refresh = () => setWallets(registry.get().filter(wallet => supportsDevnet(wallet.chains) && 'standard:connect' in wallet.features && 'standard:events' in wallet.features))
    refresh()
    const offRegister = registry.on('register', refresh)
    const offUnregister = registry.on('unregister', refresh)
    return () => { offRegister(); offUnregister() }
  }, [])

  async function connect(wallet: WalletInfo) {
    setError(''); setBusy(true)
    try {
      const feature = wallet.features['standard:connect'] as { connect: () => Promise<{ accounts: readonly { address: string; chains: readonly string[] }[] }> }
      const { accounts } = await feature.connect()
      const account = accounts.find(item => supportsDevnet(item.chains))
      if (!account) throw new Error('This wallet did not return an account that supports Solana Devnet. Mainnet and testnet accounts are not accepted.')
      setConnectedWallet(wallet)
      setAddress(account.address)
      setAuth(getSessionToken() ? 'authenticating' : 'unauthenticated')
    } catch (err) { setError(err instanceof Error ? err.message : 'Wallet connection was cancelled or failed.') }
    finally { setBusy(false) }
  }

  async function authenticate() {
    setError('')
    if (preview) { setError('Preview mode never signs you in. Authentication requires the live backend.'); return }
    setBusy(true); setAuth('authenticating')
    try {
      if (!connectedWallet) throw new Error('Connect a Devnet wallet first.')
      const signFeature = connectedWallet.features['solana:signMessage'] as { signMessage: (input: { account: { address: string; publicKey: Uint8Array; chains: readonly string[]; features: readonly string[] }; message: Uint8Array }) => Promise<readonly { signature: Uint8Array }[]> } | undefined
      if (!signFeature?.signMessage) throw new Error('This wallet cannot sign authentication messages. Choose a wallet with Solana message-signing support.')
      const account = connectedWallet.accounts.find(item => item.address === address && supportsDevnet(item.chains))
      if (!account) throw new Error('The connected Devnet account is no longer available.')
      const { challenge } = await authApi.requestChallenge(address)
      const signed = await signFeature.signMessage({ account: account as typeof connectedWallet.accounts[number] & { publicKey: Uint8Array }, message: new TextEncoder().encode(challenge.message) })
      const signature = signed[0]?.signature
      if (!signature?.length) throw new Error('The wallet did not return a message signature.')
      await authApi.submitSignature({ walletAddress: address, nonce: challenge.nonce, signature: encodeBase58(signature) })
      setAuth('authenticated')
    } catch (err) { setAuth('unauthenticated'); setError(describeError(err).description) }
    finally { setBusy(false) }
  }

  async function disconnectWallet() {
    setError(''); setBusy(true)
    try {
      const feature = connectedWallet?.features['standard:disconnect'] as { disconnect?: () => Promise<void> } | undefined
      await feature?.disconnect?.()
      disconnect()
    } catch { setError('Could not disconnect the wallet. Please try again.') }
    finally { setBusy(false) }
  }

  const authenticated = auth === 'authenticated'

  return <Modal title={address ? 'Your wallet' : 'Connect your wallet'} eyebrow="SOLANA DEVNET" icon={<Wallet size={22}/>} onClose={close}>
    <p>Connect a Solana wallet that advertises Devnet support. Connecting and signing in are two separate steps.</p>
    <ol className="identity-status">
      <li className={address ? 'done' : ''}>{address ? <CheckCircle2 size={16}/> : <CircleIcon size={14}/>}<span><strong>1. Wallet connected</strong><small>{address ? 'Your Devnet address is visible to CircleSignal.' : 'Choose a wallet below.'}</small></span></li>
      <li className={authenticated ? 'done' : ''}>{authenticated ? <CheckCircle2 size={16}/> : <CircleIcon size={14}/>}<span><strong>2. Wallet authenticated</strong><small>{authenticated ? 'Signed in with the backend.' : auth === 'authenticating' ? 'Waiting for the backend…' : 'Not signed in. You’ll sign a message — never a transaction.'}</small></span></li>
    </ol>
    {address ? <>
      <div className="wallet-address"><span>Connected address</span><strong>{address}</strong></div>
      {!authenticated && <div className="wallet-alert"><AlertCircle size={17}/><span>Connected, not authenticated. Devnet support does not verify your wallet&apos;s selected network. Funding and repayment stay off until you are signed in and the backend verifies each transaction.</span></div>}
      {!authenticated && <button className="primary-button full" onClick={authenticate} disabled={busy}><KeyRound size={16}/> {auth === 'authenticating' ? 'Signing in…' : 'Sign in with wallet'}</button>}
      <button className="outline-button full" onClick={disconnectWallet} disabled={busy}>Disconnect wallet</button>
    </> : <>
      <div className="wallet-options">{wallets.map(wallet => <button key={wallet.name} onClick={() => connect(wallet)} disabled={busy}>{wallet.icon && <img src={wallet.icon} alt="" width={28} height={28}/>}<strong>{wallet.name}</strong><span>Connect <ExternalLink size={15}/></span></button>)}{!wallets.length && <div className="wallet-empty">No compatible Devnet wallet detected. Open a Wallet Standard wallet that advertises Solana Devnet and account-change events.</div>}</div>
      <p className="modal-footnote">No transaction or signature will be requested to connect.</p>
    </>}
    {error && <p className="error-text" role="alert">{error}</p>}
  </Modal>
}
