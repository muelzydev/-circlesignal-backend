'use client'

import { useState } from 'react'
import { ArrowRight, BadgeCheck, CheckCircle2, Circle as CircleIcon, CircleDollarSign, Clock3, HandHeart, LockKeyhole, Plus, ShieldCheck, Wallet } from 'lucide-react'
import { describeError } from '@/lib/api/errors'
import { lendingApi } from '@/lib/api/lending'
import { marketContextApi } from '@/lib/api/market-context'
import type { LoanDetail, LoanOffer, LoanRequest, LoanStatus } from '@/lib/api/types'
import { previewOrLive, useLoanDetail, useLoanRequests, useMarketContext, useOffers } from '@/lib/data/hooks'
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
  const list = (requests.data ?? []).filter(request => tab === 'Open requests' ? !request.own && request.status === 'open' : tab === 'My requests' ? request.own : ['awaiting-funding', 'funded', 'repaying'].includes(request.status) || (request.own && request.status === 'offer-selected'))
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
          : tab === 'Active loans' || active.own ? <LoanDetailsPanel loanId={active.id} preview={preview} session={session} openWallet={openWallet}/>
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
    <span className="request-meta"><b>{request.amountLabel}</b><span>{request.durationLabel}</span><span className={`status-chip status-${request.status}`}>{statusCopy[request.status]}</span></span>
  </button>
}

function OfferComparison({ request, preview }: { request: LoanRequest; preview: boolean }) {
  const offers = useOffers(request.id)
  const [offering, setOffering] = useState(false)
  return <section className="aside-card" aria-labelledby="offers-title">
    <div className="aside-heading"><div><h2 id="offers-title">Support for {request.borrower.name.split(' ')[0]}</h2><p>{request.purpose}</p></div><HandHeart size={19}/></div>
    <dl className="loan-facts"><div><dt>Asking for</dt><dd>{request.amountLabel}</dd></div><div><dt>Over</dt><dd>{request.durationLabel}</dd></div><div><dt>Offers so far</dt><dd>{request.offers}</dd></div></dl>
    <h3 className="subheading">What others have offered</h3>
    {offers.isLoading ? <LoadingState rows={2} label="Loading offers"/> : offers.error ? <ErrorState compact error={offers.error} onRetry={() => offers.mutate()}/> : !offers.data?.length
      ? <EmptyState title="No offers yet" description="Be the first to offer a hand."/>
      : <OfferTable offers={offers.data}/>}
    <button className="primary-button full" onClick={() => setOffering(true)}><HandHeart size={16}/> Offer support</button>
    {offering && <OfferDialog request={request} preview={preview} onClose={() => setOffering(false)}/>}
  </section>
}

function OfferTable({ offers, onSelect, selecting }: { offers: LoanOffer[]; onSelect?: (offer: LoanOffer) => void; selecting?: string }) {
  return <ul className="offer-list">{offers.map(offer => <li key={offer.id} className="offer-card">
    <span className="offer-head"><Avatar initials={offer.lender.initials} tone={offer.lender.tone}/><strong>{offer.lender.name}</strong><small>{offer.expiresLabel}</small></span>
    <dl className="offer-terms"><div><dt>Offers</dt><dd>{offer.amountLabel}</dd></div><div><dt>You repay</dt><dd>{offer.repaymentLabel}</dd></div><div><dt>Schedule</dt><dd>{offer.termLabel}</dd></div></dl>
    {offer.note && <p className="offer-note">“{offer.note}”</p>}
    {onSelect && <button className="outline-button full" disabled={Boolean(selecting)} onClick={() => onSelect(offer)}>{selecting === offer.id ? 'Selecting…' : 'Choose this offer'}</button>}
  </li>)}</ul>
}

function LoanDetailsPanel({ loanId, preview, session, openWallet }: { loanId: string; preview: boolean; session: SessionState; openWallet: () => void }) {
  const loan = useLoanDetail(loanId)
  const offers = useOffers(loanId)
  const [selecting, setSelecting] = useState('')
  const [selectError, setSelectError] = useState<unknown>(null)
  const [selectedNote, setSelectedNote] = useState('')

  if (loan.isLoading) return <LoadingState rows={3} label="Loading loan details"/>
  if (loan.error) return <ErrorState error={loan.error} onRetry={() => loan.mutate()}/>
  if (!loan.data) return <EmptyState title="Loan not found" description="This loan is no longer available."/>
  const data = loan.data
  const choosing = data.status === 'open'

  async function choose(offer: LoanOffer) {
    setSelecting(offer.id); setSelectError(null)
    try { await previewOrLive(null, () => lendingApi.selectOffer(data.id, offer.id)); setSelectedNote(preview ? `Preview only — ${offer.lender.name}'s offer was not actually selected.` : `You chose ${offer.lender.name}'s offer.`) }
    catch (error) { setSelectError(error) } finally { setSelecting('') }
  }

  return <section className="aside-card loan-detail" aria-labelledby="loan-title">
    <div className="aside-heading"><div><h2 id="loan-title">{data.purpose}</h2><p>{data.circleName}{preview ? ' · example loan' : ''}</p></div><span className={`status-chip status-${data.status}`}>{statusCopy[data.status]}</span></div>
    <LoanLifecycle status={data.status}/>
    <dl className="loan-facts"><div><dt>Amount</dt><dd>{data.amountLabel}</dd></div><div><dt>Term</dt><dd>{data.durationLabel}</dd></div>{data.lender && <div><dt>Lender</dt><dd>{data.lender.name}</dd></div>}</dl>
    {choosing && <>
      <h3 className="subheading">Compare offers</h3>
      {offers.isLoading ? <LoadingState rows={2}/> : offers.error ? <ErrorState compact error={offers.error}/> : offers.data?.length ? <OfferTable offers={offers.data} onSelect={choose} selecting={selecting}/> : <EmptyState title="No offers yet" description="Your circle will see your request."/>}
    </>}
    {selectedNote && <SuccessState title="Offer chosen" description={selectedNote}/>}
    {selectError != null && <ErrorState compact error={selectError}/>}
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
  const gate = canStartTransaction({ session, backendReady: false, preview })

  async function start() {
    setError(null); setStage('preparing')
    try { await (kind === 'funding' ? lendingApi.prepareFunding(loan.id) : lendingApi.prepareRepayment(loan.id)) }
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
    {error != null && <p className="error-text" role="alert">{describeError(error).description}</p>}
    {!isWalletConnected(session) && !preview
      ? <button className="outline-button full" onClick={openWallet}><Wallet size={16}/> Connect wallet</button>
      : <button className="primary-button full" disabled={!gate.allowed || stage === 'preparing'} onClick={start}>{kind === 'funding' ? 'Fund this loan' : 'Make a repayment'}</button>}
    {!gate.allowed && <p className="tx-reason"><LockKeyhole size={14}/> {gate.reason}</p>}
  </div>
}

function RepaymentSchedule({ loan, preview, session, openWallet }: { loan: LoanDetail; preview: boolean; session: SessionState; openWallet: () => void }) {
  if (!loan.schedule.length) return null
  const label = { upcoming: 'Upcoming', 'awaiting-verification': 'Awaiting verification', verified: 'Verified', late: 'Late' } as const
  return <>
    <h3 className="subheading">Repayment plan</h3>
    <ul className="schedule-list">{loan.schedule.map(item => <li key={item.id}><span><strong>{item.dueLabel}</strong><small>{item.amountLabel}{preview ? ' · example' : ''}</small></span><span className={`status-chip status-${item.status}`}>{label[item.status]}</span></li>)}</ul>
    {['funded', 'repaying'].includes(loan.status) && <TransactionPanel kind="repayment" preview={preview} session={session} openWallet={openWallet} loan={loan}/>}
  </>
}

function LoanRequestDialog({ preview, onClose }: { preview: boolean; onClose: () => void }) {
  const [amount, setAmount] = useState('')
  const [weeks, setWeeks] = useState('8')
  const [purpose, setPurpose] = useState('')
  const [touched, setTouched] = useState(false)
  const submit = useSubmit<null>()
  const value = Number(amount)
  const amountError = !amount ? 'Enter an amount.' : !Number.isFinite(value) || value <= 0 ? 'Enter an amount greater than zero.' : !/^\d+(\.\d{1,2})?$/.test(amount) ? 'Use at most two decimal places.' : ''
  const purposeError = purpose.trim().length < 10 ? 'Tell your circle a little more (at least 10 characters).' : purpose.length > 280 ? 'Keep it under 280 characters.' : ''

  return <Modal title={submit.status === 'success' ? 'Request ready' : 'Ask your circle for a hand'} eyebrow="NEW REQUEST" icon={<HandHeart size={22}/>} onClose={onClose}>
    {submit.status === 'success'
      ? <SuccessState title={preview ? 'Preview only — not posted' : 'Request posted'} description={preview ? 'Nothing was shared with anyone. Requests go live once the backend is connected.' : 'Your circle can now offer support. You’ll choose the offer that suits you.'} action={<button className="primary-button" onClick={onClose}>Done</button>}/>
      : <form className="form-stack" onSubmit={event => { event.preventDefault(); setTouched(true); if (amountError || purposeError) return; void submit.run(() => previewOrLive(null, () => lendingApi.createRequest({ amount, weeks: Number(weeks), purpose: purpose.trim() }))) }}>
        <p>Only members of your circle will see this. Supported tokens and limits are confirmed by the backend.</p>
        <Field htmlFor="loan-amount" label="How much do you need?" hint="Devnet USDC" error={touched ? amountError : ''}><input id="loan-amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value.replace(/[^\d.]/g, ''))} placeholder="150" aria-invalid={touched && Boolean(amountError)}/></Field>
        <Field htmlFor="loan-weeks" label="Over how long?"><select id="loan-weeks" value={weeks} onChange={event => setWeeks(event.target.value)}>{['2', '4', '6', '8', '10', '12'].map(option => <option key={option} value={option}>{option} weeks</option>)}</select></Field>
        <Field htmlFor="loan-purpose" label="What’s it for?" hint={`${purpose.length}/280`} error={touched ? purposeError : ''}><textarea id="loan-purpose" rows={3} value={purpose} onChange={event => setPurpose(event.target.value)} placeholder="Repair my bike so I can get to work"/></Field>
        {submit.status === 'error' && <ErrorState compact error={submit.error}/>}
        <button className="primary-button full" type="submit" disabled={submit.status === 'submitting'}>{submit.status === 'submitting' ? 'Posting…' : 'Post request'}</button>
      </form>}
  </Modal>
}

function OfferDialog({ request, preview, onClose }: { request: LoanRequest; preview: boolean; onClose: () => void }) {
  const [note, setNote] = useState('')
  const submit = useSubmit<null>()
  return <Modal title={submit.status === 'success' ? 'Offer ready' : `Offer to help ${request.borrower.name.split(' ')[0]}`} eyebrow="OFFER SUPPORT" icon={<HandHeart size={22}/>} onClose={onClose}>
    {submit.status === 'success'
      ? <SuccessState title={preview ? 'Preview only — not sent' : 'Offer sent'} description={preview ? 'No offer was made. Offers go live once the backend is connected.' : 'If your offer is chosen, you’ll be asked to fund it from your wallet.'} action={<button className="primary-button" onClick={onClose}>Done</button>}/>
      : <form className="form-stack" onSubmit={event => { event.preventDefault(); void submit.run(() => previewOrLive(null, () => lendingApi.submitOffer(request.id, { note: note.trim() }))) }}>
        <p>Offering doesn&apos;t move any funds. If {request.borrower.name.split(' ')[0]} chooses your offer, you&apos;ll fund it separately with a verified Devnet transaction.</p>
        <Field htmlFor="offer-note" label="A kind word (optional)" hint={`${note.length}/200`}><textarea id="offer-note" rows={2} maxLength={200} value={note} onChange={event => setNote(event.target.value)} placeholder="Happy to help — no rush."/></Field>
        {submit.status === 'error' && <ErrorState compact error={submit.error}/>}
        <button className="primary-button full" type="submit" disabled={submit.status === 'submitting'}>{submit.status === 'submitting' ? 'Sending…' : `Offer ${request.amountLabel.replace(' (example)', '')}`}</button>
      </form>}
  </Modal>
}

export function RepaymentContext({ preview, authenticated }: { preview: boolean; authenticated: boolean }) {
  const context = useMarketContext()
  const [consentError, setConsentError] = useState<unknown>(null)
  const [note, setNote] = useState('')

  async function manage() {
    setConsentError(null); setNote('')
    if (preview) { setNote('Preview mode never shares or fetches market information.'); return }
    try { await marketContextApi.updateConsent() } catch (error) { setConsentError(error) }
  }

  return <section className="settings-card repayment-context" aria-labelledby="context-title">
    <div className="aside-heading"><div><h2 id="context-title">Repayment Context</h2><p>Optional market information, shared only with your explicit consent.</p></div><ShieldCheck size={20}/></div>
    {context.isLoading ? <LoadingState rows={1} label="Loading Repayment Context"/> : context.error ? <ErrorState compact error={context.error}/> : !context.data
      ? <EmptyState icon={<BadgeCheck size={22}/>} title="Nothing shared" description={authenticated ? 'You haven’t chosen to share any market context.' : 'Sign in with your wallet to choose what, if anything, to share.'}/>
      : <dl className="loan-facts"><div><dt>Token</dt><dd>{context.data.symbol}</dd></div>{context.data.estimatedUsd && <div><dt>Estimated value</dt><dd>{context.data.estimatedUsd}</dd></div>}{context.data.observedAt && <div><dt>Observed</dt><dd>{context.data.observedAt}</dd></div>}</dl>}
    <p className="context-disclaimer">Market information is not a credit score, proof of available funds or a guarantee of repayment.</p>
    {note && <p className="context-disclaimer" role="status">{note}</p>}
    {consentError != null && <p className="error-text" role="alert">{describeError(consentError).description}</p>}
    <div className="context-footer"><span>Powered by CoinGecko</span><button className="text-link" onClick={manage}>Manage disclosure <ArrowRight size={16}/></button></div>
  </section>
}
