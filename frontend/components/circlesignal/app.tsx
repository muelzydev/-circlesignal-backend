'use client'

import { useCallback, useEffect, useState } from 'react'
import { getWallets } from '@wallet-standard/app'
import { hasDevnetAccount, supportsDevnet } from '@/lib/wallet'
import { ChevronDown, CircleHelp, Compass, CreditCard, LayoutGrid, Menu, MessageCircle, Plus, Settings, Users, Wallet, X } from 'lucide-react'
import { previewMode } from '@/lib/api/client'
import { getSessionToken, setSessionToken } from '@/lib/api/client'
import { authApi } from '@/lib/api/auth'
import { useCircles, usePublicConfig } from '@/lib/data/hooks'
import { isAuthenticated, type AuthStatus, type SessionState } from '@/lib/session'
import { Overview } from './overview'
import { Chat } from './chat'
import { CircleDetails, CirclesView } from './circles'
import { LendingView } from './lending'
import { MembersView } from './members'
import { ProfileView, SettingsView } from './profile'
import { Avatar, Modal } from './states'
import { WalletDialog, type WalletInfo } from './wallet-dialog'

export { Avatar }

export type View = 'Overview' | 'My Circles' | 'Circle' | 'Messages' | 'Lending' | 'Members' | 'Profile' | 'Settings'
const navigation = [
  { label: 'Overview', icon: LayoutGrid }, { label: 'My Circles', icon: Compass }, { label: 'Messages', icon: MessageCircle },
  { label: 'Lending', icon: CreditCard }, { label: 'Members', icon: Users },
] as const

export function CircleSignalApp() {
  const [view, setView] = useState<View>('Overview')
  const [circleId, setCircleId] = useState('')
  const [walletOpen, setWalletOpen] = useState(false)
  const [walletAddress, setWalletAddress] = useState('')
  const [auth, setAuth] = useState<AuthStatus>('unauthenticated')
  const [connectedWallet, setConnectedWallet] = useState<WalletInfo | null>(null)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const circles = useCircles()
  const publicConfig = usePublicConfig()
  const session: SessionState = { walletAddress, auth }

  const disconnect = useCallback(() => { if (getSessionToken()) void authApi.logout().catch(() => undefined); setSessionToken(null); setWalletAddress(''); setConnectedWallet(null); setAuth('unauthenticated') }, [])

  useEffect(() => {
    if (!walletAddress || !getSessionToken()) return
    let active = true
    void authApi.me().then(({ member }) => { if (active && member.wallet_address === walletAddress) setAuth('authenticated'); else if (active) { setSessionToken(null); setAuth('expired') } }).catch(() => { if (active) setAuth('expired') })
    return () => { active = false }
  }, [walletAddress])

  useEffect(() => {
    const expired = () => { setAuth('expired'); setNotice('Your backend session expired. Sign in again to continue.') }
    window.addEventListener('circlesignal:session-expired', expired)
    return () => window.removeEventListener('circlesignal:session-expired', expired)
  }, [])

  useEffect(() => {
    if (!connectedWallet || !walletAddress) return
    const clearConnection = () => { disconnect(); setNotice('The wallet account changed or disconnected. Connect again to continue.') }
    const events = connectedWallet.features['standard:events'] as {
      on: (event: 'change', listener: (change: { accounts?: readonly { address: string; chains: readonly string[] }[]; chains?: readonly string[] }) => void) => () => void
    }
    const unsubscribe = events.on('change', change => {
      if ((change.accounts && !hasDevnetAccount(change.accounts, walletAddress)) || (change.chains && !supportsDevnet(change.chains))) clearConnection()
    })
    const unregister = getWallets().on('unregister', (...wallets) => { if (wallets.includes(connectedWallet)) clearConnection() })
    return () => { unsubscribe(); unregister() }
  }, [connectedWallet, walletAddress, disconnect])

  const go = (next: View) => { setView(next); setMobileMenu(false); window.scrollTo(0, 0) }
  const openCircle = (id: string) => { setCircleId(id); go('Circle') }
  const openChat = (id: string) => { setCircleId(id); go('Messages') }
  const closeWelcome = useCallback(() => setWelcomeOpen(false), [])
  const closeWallet = useCallback(() => setWalletOpen(false), [])
  const activeNav = view === 'Circle' ? 'My Circles' : view

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <div className="brand-row"><button className="brand" onClick={() => go('Overview')} aria-label="CircleSignal home"><span className="brand-mark"><span /><span /><span /></span><span>circle<span className="brand-light">signal</span><i>.</i></span></button><button className="icon-button mobile-close" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={19}/></button></div>
      <div className="sidebar-label">WORKSPACE</div>
      <button className="workspace-switch" onClick={() => go('My Circles')}><span className="workspace-icon">C</span><span className="workspace-text"><strong>My workspace</strong><small>{previewMode ? 'Sample workspace' : isAuthenticated(session) ? 'Signed in' : 'Not signed in'}</small></span><ChevronDown size={16}/></button>
      <div className="sidebar-label nav-label">MENU</div>
      <nav className="side-nav" aria-label="Main navigation">{navigation.map(({ label, icon: Icon }) => <button key={label} className={`nav-link ${activeNav === label ? 'active' : ''}`} aria-current={activeNav === label ? 'page' : undefined} onClick={() => go(label)}><Icon size={19} strokeWidth={1.8}/><span>{label}</span></button>)}</nav>
      <div className="sidebar-label circle-label"><span>YOUR CIRCLES</span><button onClick={() => go('My Circles')} aria-label="View circles"><Plus size={16}/></button></div>
      <div className="side-circles">{circles.data?.length ? circles.data.map(circle => <button key={circle.id} className="side-circle" onClick={() => openCircle(circle.id)}><Avatar initials={circle.initials} tone={circle.tone}/><span>{circle.name}</span></button>) : <span className="sidebar-empty">{circles.isLoading ? 'Loading…' : 'Your circles will appear here.'}</span>}</div>
      <div className="sidebar-bottom"><button className="nav-link" onClick={() => go('Settings')}><Settings size={19}/><span>Settings</span></button><button className="nav-link" onClick={() => setWelcomeOpen(true)}><CircleHelp size={19}/><span>How it works</span></button><button className="sidebar-profile" onClick={() => go('Profile')}><Avatar initials={walletAddress ? walletAddress.slice(0, 2).toUpperCase() : 'YO'} tone="slate"/><span><strong>{isAuthenticated(session) ? 'Signed in' : walletAddress ? 'Wallet connected' : 'Your profile'}</strong><small>{walletAddress ? `${walletAddress.slice(0, 5)}…${walletAddress.slice(-4)} · ${isAuthenticated(session) ? 'authenticated' : 'not signed in'}` : 'Not signed in'}</small></span><ChevronDown size={16}/></button></div>
    </aside>
    {mobileMenu && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileMenu(false)}/>}
    <div className="main-shell">
      <header className="topbar"><div className="topbar-left"><button className="icon-button menu-button" aria-label="Open navigation" onClick={() => setMobileMenu(true)}><Menu size={21}/></button><span className="breadcrumb">Workspace <span>/</span> <strong>{view === 'Circle' ? 'Circle details' : view}</strong></span></div><div className="topbar-actions"><span className="preview-pill">{previewMode ? 'PREVIEW MODE' : publicConfig.isLoading ? 'CHECKING BACKEND' : publicConfig.error ? 'BACKEND UNAVAILABLE' : publicConfig.data?.cluster === 'devnet' ? 'DEVNET BACKEND READY' : 'BACKEND CONFIG INVALID'}</span><button className="wallet-button" onClick={() => setWalletOpen(true)}><Wallet size={16}/><span>{walletAddress ? `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}` : 'Connect wallet'}</span>{walletAddress && <span className={`auth-dot ${isAuthenticated(session) ? 'ok' : ''}`} aria-label={isAuthenticated(session) ? 'Authenticated' : 'Not authenticated'}/>}</button></div></header>
      {notice && <div className="notice" role="status"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={16}/></button></div>}
      <main className={`main-content ${view === 'Messages' ? 'chat-content' : ''}`}>
        {view === 'Overview' && <Overview go={go} openCircle={openCircle} openChat={openChat} preview={previewMode}/>}
        {view === 'My Circles' && <CirclesView preview={previewMode} openCircle={openCircle} openChat={openChat}/>}
        {view === 'Circle' && <CircleDetails circleId={circleId} preview={previewMode} back={() => go('My Circles')} openChat={openChat} openLending={() => go('Lending')}/>}
        {view === 'Messages' && <Chat circleId={circleId} selectCircle={setCircleId} preview={previewMode}/>}
        {view === 'Lending' && <LendingView preview={previewMode} session={session} openWallet={() => setWalletOpen(true)}/>}
        {view === 'Members' && <MembersView preview={previewMode}/>}
        {view === 'Profile' && <ProfileView preview={previewMode} session={session} openWallet={() => setWalletOpen(true)}/>}
        {view === 'Settings' && <SettingsView preview={previewMode} session={session} openWallet={() => setWalletOpen(true)} signOut={disconnect}/>}
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">{navigation.map(({ label, icon: Icon }) => <button key={label} className={activeNav === label ? 'active' : ''} aria-current={activeNav === label ? 'page' : undefined} onClick={() => go(label)} aria-label={label}><Icon size={20}/><span>{label === 'My Circles' ? 'Circles' : label}</span></button>)}</nav>
    </div>
    {walletOpen && <WalletDialog address={walletAddress} setAddress={setWalletAddress} auth={auth} setAuth={setAuth} connectedWallet={connectedWallet} setConnectedWallet={setConnectedWallet} disconnect={disconnect} preview={previewMode} close={closeWallet}/>}
    {welcomeOpen && <Modal title="A little closer, together." eyebrow="WELCOME TO CIRCLESIGNAL" onClose={closeWelcome}><p>Make a private space for your people, share the everyday moments, and support one another when it matters.</p><div className="welcome-list"><div><MessageCircle size={19}/><span><strong>Stay in the conversation</strong><small>Chat and share ideas in private circles.</small></span></div><div><Users size={19}/><span><strong>Build community trust</strong><small>Keep a clear record of community lending and repayments.</small></span></div></div><button className="primary-button full" onClick={() => { setWelcomeOpen(false); setWalletOpen(true) }}><Wallet size={17}/> Connect a wallet</button><p className="modal-footnote">Connecting a wallet does not sign you in. Authentication is a separate step verified by the backend.</p></Modal>}
  </div>
}
