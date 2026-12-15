'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, BadgeCheck, CheckCircle2, Circle as CircleIcon, CircleDollarSign, Clock3, HandHeart, LockKeyhole, Plus, ShieldCheck, Wallet } from 'lucide-react'
import { describeError } from '@/lib/api/errors'
import { lendingApi } from '@/lib/api/lending'
import { marketContextApi } from '@/lib/api/market-context'
import type { LoanDetail, LoanOffer, LoanRequest, LoanStatus } from '@/lib/api/types'
import { previewOrLive, useCircles, useLoanDetail, useLoanRequests, useMarketContext, useOffers, usePublicConfig } from '@/lib/data/hooks'
import { canStartTransaction, isAuthenticated, isWalletConnected, stepState, TX_STEPS, type SessionState, type TxStage } from '@/lib/session'
import { useSubmit } from './circles'
import { Avatar, EmptyState, ErrorState, Field, Heading, LoadingState, Modal, PreviewBanner, PreviewTag, SuccessState } from './states'

const TABS = ['Open requests', 'My requests', 'Active loans'] as const
type Tab = (typeof TABS)[number]

const statusCopy: Record<LoanStatus, string> = {
  open: 'Open for offers', 'offer-selected': 'Offer selected', 'awaiting-funding': 'Awaiting funding', funded: 'Funded', repaying: 'Repaying', repaid: 'Repaid', defaulted: 'Overdue', cancelled: 'Cancelled',
}

export function LendingView({ preview, session, openWallet }: { preview: boolean; session: SessionState; openWallet: () => void }) {
  const requests = useLoanRequests()
  const [tab, setTab] = useState<Tab>('Open requests')
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const list = (requests.data ?? []).filter(request => tab === 'Open requests' ? !request.own && request.status === 'open' : tab === 'My requests' ? request.own : Boolean(request.loanId))
  const active = list.find(request => request.id === selected) ?? null

  return <div className="page-wrap">
    <Heading eyebrow="COMMUNITY SUPPORT" title="Lending" description="A thoughtful way to show up for one another." action={<button className="primary-button" onClick={() => setCreating(true)}><Plus size={17}/> New request</button>}/>
    {preview && <PreviewBanner>Requests, offers and amounts below are fictional examples. Nothing can be funded or repaid in preview mode.</PreviewBanner>}
    <div className="lending-intro"><div><span className="intro-icon"><HandHeart size={24}/></span><h2>Support that starts with trust.</h2><p>Make a request, compare offers, and keep a clear record of what happens next. Every transaction is confirmed by the backend on Solana Devnet.</p></div><div className="lending-intro-detail"><span><ShieldCheck size={18}/> Clear terms, before you commit</span><span><Clock3 size={18}/> Track the full lending lifecycle</span><span><LockKeyhole size={18}/> Your wallet stays in your control</span></div></div>
    <div className="lending-tabs" role="tablist" aria-label="Lending sections">{TABS.map(item => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? 'selected' : ''} onClick={() => { setTab(item); setSelected(null) }}>{item}</button>)}</div>
    {requests.isLoading ? <LoadingState rows={3} label="Loading lending requests"/> : requests.error ? <ErrorState error={requests.error} onRetry={() => requests.mutate()}/> : !list.length
      ? <EmptyState icon={<CircleDollarSign size={22}/>} title={tab === 'Open requests' ? 'No open requests right now' : tab === 'My requests' ? 'You haven’t asked for anything yet' : 'No active loans'} description={tab === 'My requests' ? 'When you need a hand, create a request and your circle can offer support.' : 'When there is something here, you’ll see it first.'} action={tab === 'My requests' ? <button className="outline-button" onClick={() => setCreating(true)}><Plus size={16}/> New request</button> : undefined}/>
      : <div className="lending-layout">
        <ul className="request-list">{list.map(request => <li key={request.id}><RequestCard request={request} preview={preview} selected={active?.id === request.id} onSelect={() => setSelected(request.id)}/></li>)}</ul>
        <div className="lending-detail">{!active ? <EmptyState icon={<ArrowRight size={22}/>} title="Choose a request" description="Select a request to compare offers or see loan details."/>
          : tab === 'Active loans' || active.loanId ? <LoanDetailsPanel loanId={active.loanId ?? active.id} preview={preview} session={session} openWallet={openWallet}/>
          : active.own ? <RequestDetailsPanel request={active} preview={preview}/>
          : <OfferComparison request={active} preview={preview}/>}</div>
      </div>}
    <p className="disclaimer"><ShieldCheck size={16}/> Transactions, balances and repayment status are never simulated as confirmed.</p>
    <RepaymentContext preview={preview} authenticated={isAuthenticated(session)}/>
    {creating && <LoanRequestDialog preview={preview} onClose={() => setCreating(false)}/>}
  </div>
}

function RequestCard({ request, preview, selected, onSelect }: { request: LoanRequest; preview: boolean; selected: boolean; onSelect: () => void }) {
  return <button className={`request-card ${selected ? 'selected' : ''}`} onClick={onSelect} aria-pressed={selected}>
    <span className="request-top"><Avatar initials={request.borrower.initials} tone={request.borrower.tone}/><span><strong>{request.own ? 'Your request' : request.borrower.name}</strong><small>{request.circleName} · {request.createdLabel}</small></span>{preview && <PreviewTag label="EXAMPLE"/>}</span>
    <span className="request-purpose">{request.purpose}</span>
    <span className="request-meta"><b>{request.amountLabel}</b><span>{request.durationLabel}</span>{request.offers != null && <span>{request.offers} offers</span>}<span className={`status-chip status-${request.status}`}>{statusCopy[request.status]}</span></span>
  </button>
}

function OfferComparison({ request, preview }: { request: LoanRequest; preview: boolean }) {
  const offers = useOffers(request.own ? request.id : null)
  const [offering, setOffering] = useState(false)
  return <section className="aside-card" aria-labelledby="offers-title">
    <div className="aside-heading"><div><h2 id="offers-title">Support for {request.borrower.name.split(' ')[0]}</h2><p>{request.purpose}</p></div><HandHeart size={19}/></div>
    <dl className="loan-facts"><div><dt>Asking for</dt><dd>{request.amountLabel}</dd></div><div><dt>Over</dt><dd>{request.durationLabel}</dd></div><div><dt>Offers so far</dt><dd>{request.offers}</dd></div></dl>
    <h3 className="subheading">What others have offered</h3>
    {!request.own ? <p className="card-copy">Only the borrower can compare and view offer details.</p> : offers.isLoading ? <LoadingState rows={2} label="Loading offers"/> : offers.error ? <ErrorState compact error={offers.error} onRetry={() => offers.mutate()}/> : !offers.data?.length
      ? <EmptyState title="No offers yet" description="Be the first to offer a hand."/>
      : <OfferTable offers={offers.data}/>}
    <button className="primary-button full" onClick={() => setOffering(true)}><HandHeart size={16}/> Offer support</button>
    {offering && <OfferDialog request={request} preview={preview} onClose={() => setOffering(false)}/>}
    {request.circleId && <DisclosedContext circleId={request.circleId} requestId={request.id}/>}
  </section>
}

function DisclosedContext({ circleId, requestId }: { circleId: string; requestId: string }) {
  const [value, setValue] = useState<any>(null), [error, setError] = useState<unknown>(null), [loading, setLoading] = useState(true)
  useEffect(() => { let active = true; void marketContextApi.getConsentedContext(circleId, requestId).then(result => { if (active) setValue(result) }).catch(err => { if (active && (err as { status?: number })?.status !== 404) setError(err) }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [circleId, requestId])
  if (loading) return <p className="card-copy">Checking for borrower-shared Repayment Context…</p>
  if (error) return <ErrorState compact error={error}/>
  const snapshot = value?.snapshots?.[0]
  if (!snapshot) return <p className="card-copy">The borrower has not shared Repayment Context for this request.</p>
  const market = snapshot.data_json
  return <section className="settings-card repayment-context"><h3 className="subheading">Borrower-shared Repayment Context</h3><dl className="loan-facts"><div><dt>Native SOL USD</dt><dd>${market.market.price.toLocaleString()}</dd></div><div><dt>Market cap</dt><dd>{market.market.marketCap == null ? 'Unavailable' : `$${market.market.marketCap.toLocaleString()}`}</dd></div><div><dt>24h volume</dt><dd>{market.market.volume24h == null ? 'Unavailable' : `$${market.market.volume24h.toLocaleString()}`}</dd></div><div><dt>24h range</dt><dd>{market.market.low24h == null || market.market.high24h == null ? 'Unavailable' : `$${market.market.low24h.toLocaleString()} – $${market.market.high24h.toLocaleString()}`}</dd></div><div><dt>24h change</dt><dd>{market.market.change24hPercent == null ? 'Unavailable' : `${market.market.change24hPercent}%`}</dd></div><div><dt>Provider timestamp</dt><dd>{market.providerUpdatedAt}</dd></div></dl><p className="context-disclaimer">Native SOL market information is not the loan settlement SPL token price. Market information is not a credit score, proof of available funds or a guarantee of repayment.</p><p className="context-footer">Market data by CoinGecko. {snapshot.source === 'CoinGecko' ? `Shared ${snapshot.captured_at}.` : ''} The backend has no revoke action.</p></section>
}

function OfferTable({ offers, onSelect, selecting }: { offers: LoanOffer[]; onSelect?: (offer: LoanOffer) => void; selecting?: string }) {
  return <ul className="offer-list">{offers.map(offer => <li key={offer.id} className="offer-card">
    <span className="offer-head"><Avatar initials={offer.lender.initials} tone={offer.lender.tone}/><strong>{offer.lender.name}</strong><small>{offer.expiresLabel}</small></span>
    <dl className="offer-terms"><div><dt>Offers</dt><dd>{offer.amountLabel}</dd></div><div><dt>You repay</dt><dd>{offer.repaymentLabel}</dd></div><div><dt>Schedule</dt><dd>{offer.termLabel}</dd></div></dl>
    {offer.note && <p className="offer-note">“{offer.note}”</p>}
    {onSelect && <button className="outline-button full" disabled={Boolean(selecting)} onClick={() => onSelect(offer)}>{selecting === offer.id ? 'Selecting…' : 'Choose this offer'}</button>}
  </li>)}</ul>
}

function RequestDetailsPanel({ request, preview }: { request: LoanRequest; preview: boolean }) {
  const offers = useOffers(request.id)
  const requests = useLoanRequests()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [context, setContext] = useState<any>(null)
  const [contextBusy, setContextBusy] = useState(false)
  const [contextError, setContextError] = useState<unknown>(null)
  async function accept(offer: LoanOffer) {
    setBusy(offer.id); setError(null)
    try { if (preview) return; await lendingApi.selectOffer(request.id, offer.id); await Promise.all([requests.mutate(), offers.mutate()]) }
    catch (e) { setError(e) } finally { setBusy('') }
  }
  async function shareContext() {
    setContextBusy(true); setContextError(null)
    try { if (preview) throw new Error('Preview mode never shares market data.'); if (!request.circleId) throw new Error('Circle details are not available for this request.'); setContext(await marketContextApi.share(request.circleId, request.id)) }
    catch (e) { setContextError(e) } finally { setContextBusy(false) }
  }
  return <section className="aside-card loan-detail">
    <div className="aside-heading"><div><h2>{request.purpose}</h2><p>{request.circleName}</p></div><span className={`status-chip status-${request.status}`}>{statusCopy[request.status]}</span></div>
    <dl className="loan-facts"><div><dt>Amount requested</dt><dd>{request.amountLabel}</dd></div><div><dt>Due date</dt><dd>{request.durationLabel}</dd></div></dl>
    {request.status === 'open' && <><h3 className="subheading">Compare offers</h3>{offers.isLoading ? <LoadingState rows={2}/> : offers.error ? <ErrorState compact error={offers.error}/> : offers.data?.length ? <OfferTable offers={offers.data} onSelect={accept} selecting={busy}/> : <EmptyState title="No offers yet" description="Your circle will see your request."/>}{error != null && <ErrorState compact error={error}/>}</>}
    <div className="repayment-context"><h3 className="subheading">Repayment Context</h3><p className="card-copy">Share native SOL CoinGecko market information voluntarily with members of this circle. It is not the loan settlement SPL token price.</p>{!context && <button className="outline-button" onClick={shareContext} disabled={contextBusy || preview}>{contextBusy ? 'Sharing…' : 'Share context for this request'}</button>}{context?.data && <dl className="loan-facts"><div><dt>Native SOL</dt><dd>${context.data.market.price.toLocaleString()}</dd></div><div><dt>Market cap</dt><dd>{context.data.market.marketCap == null ? 'Unavailable' : `$${context.data.market.marketCap.toLocaleString()}`}</dd></div><div><dt>Volume 24h</dt><dd>{context.data.market.volume24h == null ? 'Unavailable' : `$${context.data.market.volume24h.toLocaleString()}`}</dd></div><div><dt>24h change</dt><dd>{context.data.market.change24hPercent == null ? 'Unavailable' : `${context.data.market.change24hPercent}%`}</dd></div><div><dt>Provider timestamp</dt><dd>{context.data.providerUpdatedAt}</dd></div></dl>}{contextError != null && <ErrorState compact error={contextError}/>}<p className="context-disclaimer">Market information is not a credit score, proof of available funds or a guarantee of repayment.</p><p className="context-footer">Market data by CoinGecko. Shared context cannot currently be revoked.</p></div>
  </section>
}

function LoanDetailsPanel({ loanId, preview, session, openWallet }: { loanId: string; preview: boolean; session: SessionState; openWallet: () => void }) {
  const loan = useLoanDetail(loanId)

  if (loan.isLoading) return <LoadingState rows={3} label="Loading loan details"/>
  if (loan.error) return <ErrorState error={loan.error} onRetry={() => loan.mutate()}/>
  if (!loan.data) return <EmptyState title="Loan not found" description="This loan is no longer available."/>
  const data = loan.data

  return <section className="aside-card loan-detail" aria-labelledby="loan-title">
    <div className="aside-heading"><div><h2 id="loan-title">{data.purpose}</h2><p>{data.circleName}{preview ? ' · example loan' : ''}</p></div><span className={`status-chip status-${data.status}`}>{statusCopy[data.status]}</span></div>
    <LoanLifecycle status={data.status}/>
    <dl className="loan-facts"><div><dt>Amount</dt><dd>{data.amountLabel}</dd></div><div><dt>Term</dt><dd>{data.durationLabel}</dd></div>{data.lender && <div><dt>Lender</dt><dd>{data.lender.name}</dd></div>}</dl>
    {(data.status === 'awaiting-funding' || data.status === 'offer-selected') && <TransactionPanel kind="funding" preview={preview} session={session} openWallet={openWallet} loan={data}/>}
    <RepaymentSchedule loan={data} preview={preview} session={session} openWallet={openWallet}/>
  </section>
}

const LIFECYCLE: { key: LoanStatus[]; label: string }[] = [
  { key: ['open'], label: 'Requested' },
  { key: ['offer-selected'], label: 'Offer chosen' },
  { key: ['awaiting-funding'], label: 'Funding' },
  { key: ['funded', 'repaying'], label: 'Repaying' },
  { key: ['repaid'], label: 'Repaid' },
]

function LoanLifecycle({ status }: { status: LoanStatus }) {
  const current = LIFECYCLE.findIndex(step => step.key.includes(status))
  return <ol className="lifecycle" aria-label="Loan progress">{LIFECYCLE.map((step, index) => <li key={step.label} className={index < current ? 'done' : index === current ? 'current' : ''} aria-current={index === current ? 'step' : undefined}><span className="lifecycle-dot">{index < current ? <CheckCircle2 size={14}/> : <CircleIcon size={10}/>}</span>{step.label}</li>)}</ol>
}

function TransactionPanel({ kind, preview, session, openWallet, loan }: { kind: 'funding' | 'repayment'; preview: boolean; session: SessionState; openWallet: () => void; loan: LoanDetail }) {
  const [stage, setStage] = useState<TxStage>('idle')
  const [error, setError] = useState<unknown>(null)
  const config = usePublicConfig()
  const publicConfig = config.data
  const backendReady = Boolean(publicConfig?.cluster === 'devnet' && publicConfig.rpcVerified && publicConfig.token.configured && publicConfig.token.mint && publicConfig.token.decimals != null && publicConfig.token.tokenProgramId && publicConfig.capabilities.solanaTransfers)
  const gate = canStartTransaction({ session, backendReady, preview })

  async function start() {
    setError(null); setStage('preparing')
    try {
      const recipe = await (kind === 'funding' ? lendingApi.prepareFunding(loan.id) : lendingApi.prepareRepayment(loan.id))
      if (recipe.cluster !== 'devnet' || recipe.mint !== publicConfig?.token.mint || recipe.decimals !== publicConfig?.token.decimals || recipe.amountRaw !== loan.amountRaw || recipe.mint !== loan.tokenMint) throw new Error('The prepared transfer does not match this loan and verified Devnet configuration.')
      throw new Error('Transfer recipe verified. Wallet transaction construction is unavailable until the Solana transaction client is configured.')
    }
    catch (err) { setError(err); setStage('failed') }
  }

  const rows = [
    { label: 'Wallet connected', detail: isWalletConnected(session) ? 'A Solana Devnet account is connected.' : 'No wallet connected.', done: isWalletConnected(session) },
    { label: 'Wallet authenticated', detail: isAuthenticated(session) ? 'Signed in with the backend.' : 'Connected wallets are not signed in until the backend verifies a signature.', done: isAuthenticated(session) },
  ]

  return <div className="tx-panel">
    <h3 className="subheading">{kind === 'funding' ? 'Funding status' : 'Repayment status'}</h3>
    <ol className="tx-steps">
      {rows.map(row => <li key={row.label} className={row.done ? 'done' : 'pending'}><span className="tx-dot">{row.done ? <CheckCircle2 size={16}/> : <CircleIcon size={12}/>}</span><span><strong>{row.label}</strong><small>{row.detail}</small></span></li>)}
      {TX_STEPS.map(step => { const state = stepState(stage, step.stage); return <li key={step.stage} className={state}><span className="tx-dot">{state === 'done' ? <CheckCircle2 size={16}/> : <CircleIcon size={12}/>}</span><span><strong>{step.label}</strong><small>{step.detail}</small></span></li> })}
    </ol>
    {error != null && <p className="error-text" role="alert">{error instanceof Error && error.message.startsWith('Transfer recipe') ? error.message : describeError(error).description}</p>}
    {!isWalletConnected(session) && !preview
      ? <button className="outline-button full" onClick={openWallet}><Wallet size={16}/> Connect wallet</button>
      : <button className="primary-button full" disabled={!gate.allowed || stage === 'preparing'} onClick={start}>{kind === 'funding' ? 'Fund this loan' : 'Make a repayment'}</button>}
    {!gate.allowed && <p className="tx-reason"><LockKeyhole size={14}/> {gate.reason}</p>}
  </div>
}

function RepaymentSchedule({ loan, preview, session, openWallet }: { loan: LoanDetail; preview: boolean; session: SessionState; openWallet: () => void }) {
  const label = { upcoming: 'Upcoming', 'awaiting-verification': 'Awaiting verification', verified: 'Verified', late: 'Late' } as const
  return <>
    {loan.schedule.length > 0 && <><h3 className="subheading">Repayment plan</h3><ul className="schedule-list">{loan.schedule.map(item => <li key={item.id}><span><strong>{item.dueLabel}</strong><small>{item.amountLabel}{preview ? ' · example' : ''}</small></span><span className={`status-chip status-${item.status}`}>{label[item.status]}</span></li>)}</ul></>}
    {['funded', 'repaying'].includes(loan.status) && <TransactionPanel kind="repayment" preview={preview} session={session} openWallet={openWallet} loan={loan}/>}
  </>
}

function LoanRequestDialog({ preview, onClose }: { preview: boolean; onClose: () => void }) {
  const circles = useCircles()
  const config = usePublicConfig()
  const [amount, setAmount] = useState('')
  const [circleId, setCircleId] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [purpose, setPurpose] = useState('')
  const [touched, setTouched] = useState(false)
  const submit = useSubmit<unknown>()
  const value = Number(amount)
  const decimals = config.data?.token.decimals ?? 0
  const amountError = !amount ? 'Enter an amount.' : !Number.isFinite(value) || value <= 0 ? 'Enter an amount greater than zero.' : (amount.split('.')[1]?.length ?? 0) > decimals ? `Use at most ${decimals} decimal places.` : ''
  const purposeError = purpose.length > 1000 ? 'Keep it under 1000 characters.' : ''
  const configReady = preview || Boolean(config.data?.cluster === 'devnet' && config.data.rpcVerified && config.data.token.configured && config.data.token.mint && config.data.token.decimals != null)

  return <Modal title={submit.status === 'success' ? 'Request ready' : 'Ask your circle for a hand'} eyebrow="NEW REQUEST" icon={<HandHeart size={22}/>} onClose={onClose}>
    {submit.status === 'success'
      ? <SuccessState title={preview ? 'Preview only — not posted' : 'Request posted'} description={preview ? 'Nothing was shared with anyone. Requests go live once the backend is connected.' : 'Your circle can now offer support. You’ll choose the offer that suits you.'} action={<button className="primary-button" onClick={onClose}>Done</button>}/>
      : <form className="form-stack" onSubmit={event => { event.preventDefault(); setTouched(true); if (amountError || purposeError || !circleId || !dueAt || !configReady) return; void submit.run(() => previewOrLive<unknown>(null, () => lendingApi.createRequest({ circleId, amount, dueAt: new Date(dueAt).toISOString(), purpose: purpose.trim() }))) }}>
        <p>Only members of your circle will see this. Interest and repayment schedules are not supported by CircleSignal.</p>
        <Field htmlFor="loan-circle" label="Circle"><select id="loan-circle" value={circleId} onChange={event => setCircleId(event.target.value)}><option value="">Select a circle</option>{(circles.data ?? []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <Field htmlFor="loan-amount" label="How much do you need?" hint={config.data?.token.mint ? `${config.data.token.mint.slice(0, 6)}… · ${decimals} decimals` : 'Verified Devnet token not configured'} error={touched ? amountError : ''}><input id="loan-amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value.replace(/[^\d.]/g, ''))} placeholder="150" aria-invalid={touched && Boolean(amountError)}/></Field>
        <Field htmlFor="loan-due" label="Due date"><input id="loan-due" type="datetime-local" value={dueAt} onChange={event => setDueAt(event.target.value)} required/></Field>
        <Field htmlFor="loan-purpose" label="Description" hint={`${purpose.length}/1000`} error={touched ? purposeError : ''}><textarea id="loan-purpose" rows={3} maxLength={1000} value={purpose} onChange={event => setPurpose(event.target.value)} placeholder="Repair my bike so I can get to work"/></Field>
        {!configReady && <p className="tx-reason"><LockKeyhole size={14}/> The backend has not verified a Devnet settlement token. Loan creation is disabled.</p>}
        {submit.status === 'error' && <ErrorState compact error={submit.error}/>}
        <button className="primary-button full" type="submit" disabled={submit.status === 'submitting' || !configReady}>{submit.status === 'submitting' ? 'Posting…' : 'Post request'}</button>
      </form>}
  </Modal>
}

function OfferDialog({ request, preview, onClose }: { request: LoanRequest; preview: boolean; onClose: () => void }) {
  const [amount, setAmount] = useState('')
  const [dueAt, setDueAt] = useState('')
  const submit = useSubmit<unknown>()
  const decimals = request.mintDecimals ?? 0
  const amountRaw = amount ? (() => { const [whole, fractional = ''] = amount.split('.'); const scale = BigInt(`1${'0'.repeat(decimals)}`); return `${BigInt(whole || '0') * scale + BigInt((fractional + '0'.repeat(decimals)).slice(0, decimals) || '0')}` })() : ''
  const validAmountText = decimals === 0 ? /^\d+$/.test(amount) : new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`).test(amount)
  const amountOkay = Boolean(validAmountText && amountRaw && BigInt(amountRaw) > BigInt(0) && request.amountRaw && BigInt(amountRaw) <= BigInt(request.amountRaw))
  return <Modal title={submit.status === 'success' ? 'Offer ready' : `Offer to help ${request.borrower.name.split(' ')[0]}`} eyebrow="OFFER SUPPORT" icon={<HandHeart size={22}/>} onClose={onClose}>
    {submit.status === 'success'
      ? <SuccessState title={preview ? 'Preview only — not sent' : 'Offer sent'} description={preview ? 'No offer was made. Offers go live once the backend is connected.' : 'If your offer is chosen, you’ll be asked to fund it from your wallet.'} action={<button className="primary-button" onClick={onClose}>Done</button>}/>
      : <form className="form-stack" onSubmit={event => { event.preventDefault(); if (!amountOkay || !dueAt) return; void submit.run(() => previewOrLive<unknown>(null, () => lendingApi.submitOffer(request.id, { amountRaw, proposedDueAt: new Date(dueAt).toISOString() }))) }}>
        <p>Offering doesn&apos;t move any funds. If {request.borrower.name.split(' ')[0]} chooses your offer, you&apos;ll fund it separately with a verified Devnet transaction.</p>
        <Field htmlFor="offer-amount" label="Offer amount" hint={`No more than ${request.amountLabel}`}><input id="offer-amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value.replace(/[^\d.]/g, ''))} required/></Field>
        <Field htmlFor="offer-due" label="Proposed due date"><input id="offer-due" type="datetime-local" value={dueAt} onChange={event => setDueAt(event.target.value)} required/></Field>
        {submit.status === 'error' && <ErrorState compact error={submit.error}/>}
        <button className="primary-button full" type="submit" disabled={submit.status === 'submitting' || !amountOkay || !dueAt}>{submit.status === 'submitting' ? 'Sending…' : `Offer ${amount || 'support'}`}</button>
      </form>}
  </Modal>
}

export function RepaymentContext({ authenticated }: { preview: boolean; authenticated: boolean }) {
  const context = useMarketContext()
  const data = context.data
  const market = data?.raw?.data?.market
  return <section className="settings-card repayment-context" aria-labelledby="context-title">
    <div className="aside-heading"><div><h2 id="context-title">Native SOL market context</h2><p>Live CoinGecko information. Sharing it with a circle requires a separate action on a loan request.</p></div><ShieldCheck size={20}/></div>
    {context.isLoading && <LoadingState rows={1} label="Loading market context"/>}
    {context.error && <ErrorState compact error={context.error}/>}
    {!context.isLoading && !context.error && !data && <EmptyState icon={<BadgeCheck size={22}/>} title="Market data unavailable" description={authenticated ? 'The configured provider did not return current data.' : 'Sign in to load provider market information.'}/>}
    {data && <dl className="loan-facts">
      <div><dt>Asset</dt><dd>{data.token} ({data.symbol})</dd></div>
      <div><dt>Native SOL price</dt><dd>{data.estimatedUsd ?? 'Unavailable'}</dd></div>
      <div><dt>Market cap</dt><dd>{market?.marketCap == null ? 'Unavailable' : `$${Number(market.marketCap).toLocaleString()}`}</dd></div>
      <div><dt>24h volume</dt><dd>{market?.volume24h == null ? 'Unavailable' : `$${Number(market.volume24h).toLocaleString()}`}</dd></div>
      <div><dt>24h range</dt><dd>{market?.low24h == null || market?.high24h == null ? 'Unavailable' : `$${Number(market.low24h).toLocaleString()} – $${Number(market.high24h).toLocaleString()}`}</dd></div>
      <div><dt>24h change</dt><dd>{market?.change24hPercent == null ? 'Unavailable' : `${market.change24hPercent}%`}</dd></div>
      <div><dt>Provider timestamp</dt><dd>{data.observedAt ? new Date(data.observedAt).toLocaleString() : 'Unavailable'}</dd></div>
    </dl>}
    {data && <p className="context-disclaimer">{data.raw?.stale ? 'Showing stale provider data.' : 'Current provider data.'} Native SOL information does not represent the price of the loan settlement SPL token.</p>}
    <p className="context-disclaimer">Market information is not a credit score, proof of available funds or a guarantee of repayment.</p>
    <div className="context-footer"><span>{data?.raw?.attribution ?? 'Market data by CoinGecko.'}</span><span>Native SOL market figures do not describe the loan settlement SPL token.</span></div>
  </section>
}
