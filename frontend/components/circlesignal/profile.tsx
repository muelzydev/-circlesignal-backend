'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, BadgeCheck, CheckCircle2, Circle as CircleIcon, Server, ShieldCheck, Wallet } from 'lucide-react'
import { apiConfig, apiBaseUrl, contractIntegrated } from '@/lib/api/client'
import { evaluateApiConfig, type ApiConfig } from '@/lib/api/config'
import { usePassport } from '@/lib/data/hooks'
import { membersApi } from '@/lib/api/members'
import type { Profile } from '@/lib/api/auth'
import { isAuthenticated, isWalletConnected, type SessionState } from '@/lib/session'
import { Avatar, EmptyState, ErrorState, Field, Heading, LoadingState, PreviewTag } from './states'
import { RepaymentContext } from './lending'

const short = (address: string, head = 6, tail = 4) => `${address.slice(0, head)}…${address.slice(-tail)}`

function IdentityStatus({ session }: { session: SessionState }) {
  const rows = [
    { label: 'Wallet connected', done: isWalletConnected(session), detail: isWalletConnected(session) ? short(session.walletAddress) : 'No Solana Devnet wallet connected' },
    { label: 'Wallet authenticated', done: isAuthenticated(session), detail: isAuthenticated(session) ? 'Signed in with the backend' : 'Not signed in — connecting a wallet is not authentication' },
  ]
  return <ul className="identity-status">{rows.map(row => <li key={row.label} className={row.done ? 'done' : ''}>{row.done ? <CheckCircle2 size={16}/> : <CircleIcon size={14}/>}<span><strong>{row.label}</strong><small>{row.detail}</small></span></li>)}</ul>
}

export function ProfileView({ preview, session, openWallet }: { preview: boolean; session: SessionState; openWallet: () => void }) {
  const authenticated = isAuthenticated(session)
  const passport = usePassport(authenticated || preview)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [profileError, setProfileError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => { let active = true; if (authenticated) void membersApi.getProfile().then(member => { if (active) { setProfile(member); setDisplayName(member.display_name) } }).catch(() => { if (active) setProfileError('Could not load your profile.') }); return () => { active = false } }, [authenticated])
  async function saveProfile(event: React.FormEvent) { event.preventDefault(); setSaving(true); setProfileError(''); try { const updated = await membersApi.updateProfile({ displayName }); setProfile(updated) } catch (error) { setProfileError(error instanceof Error ? error.message : 'Could not update your profile.') } finally { setSaving(false) } }
  return <div className="page-wrap">
    <Heading eyebrow="YOUR SPACE" title="Your profile" description="A little bit about you, for the people in your circles."/>
    <div className="profile-card"><Avatar initials={profile?.display_name ? profile.display_name.slice(0, 2).toUpperCase() : session.walletAddress ? session.walletAddress.slice(0, 2).toUpperCase() : 'YO'} tone="slate" size="profile-avatar"/>
      <div><h2>{authenticated ? profile?.display_name || 'Your profile' : 'Not signed in'}</h2><p>{session.walletAddress ? short(session.walletAddress, 8, 6) : 'Connect a wallet to get started.'}</p><span className={`soft-badge ${authenticated ? 'badge-ok' : ''}`}>{authenticated ? 'AUTHENTICATED' : session.walletAddress ? 'CONNECTED · NOT AUTHENTICATED' : 'NOT CONNECTED'}</span></div>
      <button className="outline-button" onClick={openWallet}><Wallet size={16}/> {session.walletAddress ? 'Manage wallet' : 'Connect wallet'}</button>
    </div>
    {authenticated && <form className="settings-card form-stack" onSubmit={saveProfile}><h2>Profile details</h2><Field htmlFor="profile-display-name" label="Display name"><input id="profile-display-name" value={displayName} onChange={event => setDisplayName(event.target.value)} maxLength={60} required/></Field>{profileError && <p className="error-text" role="alert">{profileError}</p>}<button className="primary-button" disabled={saving || displayName.trim().length < 1}>{saving ? 'Saving…' : 'Save profile'}</button></form>}
    <div className="profile-grid">
      <section className="aside-card passport-card" aria-labelledby="passport-title"><div className="aside-heading"><div><h2 id="passport-title">Repayment passport</h2><p>Your record within one community — not a universal credit score.</p></div><BadgeCheck size={20}/></div>
        {!authenticated && !preview ? <EmptyState icon={<BadgeCheck size={22}/>} title="Sign in to see your passport" description="Your passport is built only from verified repayments in your circles."/>
          : passport.isLoading ? <LoadingState rows={2} label="Loading passport"/> : passport.error ? <ErrorState compact error={passport.error} onRetry={() => passport.mutate()}/> : !passport.data
          ? <EmptyState title="No passport yet" description="Your passport begins after your first verified repayment."/>
          : <><div className="passport-head"><strong>{passport.data.circleName}</strong>{preview ? <PreviewTag/> : passport.data.verified && <span className="soft-badge badge-ok">VERIFIED</span>}</div>
            <dl className="loan-facts"><div><dt>Member since</dt><dd>{passport.data.memberSince}</dd></div><div><dt>Loans repaid</dt><dd>{passport.data.loansRepaid}</dd></div><div><dt>Active</dt><dd>{passport.data.loansActive}</dd></div>{passport.data.onTimeRate && <div><dt>On time</dt><dd>{passport.data.onTimeRate}</dd></div>}</dl>
            {passport.data.loansRepaid === 0 && <p className="card-copy">No verified repayments yet. Nothing here is estimated.</p>}</>}
      </section>
      <section className="aside-card" aria-labelledby="wallet-status-title"><div className="aside-heading"><div><h2 id="wallet-status-title">Wallet & sign-in</h2><p>Two separate steps, always shown separately.</p></div><Wallet size={20}/></div>
        <IdentityStatus session={session}/>
        <button className="card-link" onClick={openWallet}>{session.walletAddress ? 'View wallet' : 'Connect wallet'} <ArrowRight size={16}/></button>
      </section>
    </div>
  </div>
}

export function SettingsView({ preview, session, openWallet, signOut }: { preview: boolean; session: SessionState; openWallet: () => void; signOut: () => void }) {
  const [runtime, setRuntime] = useState<ApiConfig>(apiConfig)
  useEffect(() => {
    setRuntime(evaluateApiConfig({ baseUrl: apiBaseUrl, previewMode: preview, contractIntegrated, isProduction: process.env.NODE_ENV === 'production', pageProtocol: window.location.protocol, pageHostname: window.location.hostname }))
  }, [preview])
  const modeCopy: Record<ApiConfig['mode'], string> = { preview: 'Preview mode — fictional data, nothing is saved', unconfigured: 'No backend address set', misconfigured: 'Backend address needs attention', 'contract-pending': 'Backend address set · waiting on API contract', ready: 'Connected' }

  return <div className="page-wrap narrow-page">
    <Heading eyebrow="YOUR PREFERENCES" title="Settings" description="Make your CircleSignal experience your own."/>
    <section className="settings-card"><h2>Account</h2><p>Your wallet and sign-in status.</p>
      <IdentityStatus session={session}/>
      <div className="settings-row"><span><strong>Wallet connection</strong><small>{session.walletAddress ? `${short(session.walletAddress)} · Solana Devnet` : 'No wallet connected'}</small></span><button className="outline-button" onClick={openWallet}>{session.walletAddress ? 'Manage' : 'Connect'}</button></div>
      <div className="settings-row"><span><strong>Session</strong><small>{isAuthenticated(session) ? 'Signed in with the backend.' : 'You are not signed in to a backend account.'}</small></span><button className="outline-button" onClick={signOut} disabled={!session.walletAddress}>Sign out</button></div>
    </section>
    <RepaymentContext preview={preview} authenticated={isAuthenticated(session)}/>
    <section className="settings-card" aria-labelledby="connection-title"><div className="aside-heading"><div><h2 id="connection-title">Connection</h2><p>How this deployment reaches the CircleSignal backend.</p></div><Server size={20}/></div>
      <div className="settings-row"><span><strong>Status</strong><small>{modeCopy[runtime.mode]}</small></span><span className={`status-chip ${runtime.mode === 'ready' ? 'status-verified' : runtime.mode === 'misconfigured' ? 'status-late' : ''}`}>{runtime.mode.replace('-', ' ')}</span></div>
      <div className="settings-row"><span><strong>API address</strong><small className="mono">{runtime.baseUrl || 'Not set'}</small></span></div>
      {runtime.issues.length > 0 && <ul className="config-issues">{runtime.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      <p className="context-disclaimer"><ShieldCheck size={14}/> Network: Solana Devnet only. Mainnet and testnet accounts are rejected.</p>
    </section>
  </div>
}
