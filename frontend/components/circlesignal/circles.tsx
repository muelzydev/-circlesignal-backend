'use client'

import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, CreditCard, Mail, MessageCircle, Plus, Search, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { circlesApi } from '@/lib/api/circles'
import { describeError } from '@/lib/api/errors'
import type { Circle } from '@/lib/api/types'
import { previewOrLive, useCircle, useCircles, useMembers } from '@/lib/data/hooks'
import { Avatar, EmptyState, ErrorState, Field, Heading, LoadingState, Modal, PreviewBanner, PreviewTag, SuccessState } from './states'

type CirclesProps = { preview: boolean; openCircle: (id: string) => void; openChat: (id: string) => void }

export function CirclesView({ preview, openCircle, openChat }: CirclesProps) {
  const { data, error, isLoading, mutate } = useCircles()
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [inviting, setInviting] = useState(false)
  const filtered = useMemo(() => (data ?? []).filter(circle => `${circle.name} ${circle.description}`.toLowerCase().includes(query.trim().toLowerCase())), [data, query])

  return <div className="page-wrap">
    <Heading eyebrow="FIND YOUR PEOPLE" title="My circles" description="The people and places that make your world feel smaller." action={<button className="primary-button" onClick={() => setCreating(true)}><Plus size={17}/> Create a circle</button>}/>
    {preview && <PreviewBanner>These are fictional example circles. Creating, joining and inviting are not saved in preview mode.</PreviewBanner>}
    <div className="section-title"><div><h2>Your communities</h2><p>A place for every part of your life.</p></div>
      {data && data.length > 0 && <label className="search-field"><Search size={16}/><span className="sr-only">Search circles</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search circles"/></label>}
    </div>
    {isLoading ? <LoadingState variant="cards" label="Loading circles"/> : error ? <ErrorState error={error} onRetry={() => mutate()}/> : !data?.length
      ? <EmptyState icon={<Users size={22}/>} title="No circles yet" description="Create a circle for your people, or accept an invitation to join one." action={<button className="outline-button" onClick={() => setCreating(true)}><Plus size={16}/> Create a circle</button>}/>
      : !filtered.length ? <EmptyState icon={<Search size={22}/>} title="No matching circles" description={`Nothing matches “${query}”.`} action={<button className="text-link" onClick={() => setQuery('')}>Clear search</button>}/>
      : <div className="circles-directory">{filtered.map(circle => <CircleCard key={circle.id} circle={circle} preview={preview} openCircle={openCircle} openChat={openChat}/>)}</div>}
    <InvitationsPanel preview={preview}/>
    <div className="invite-strip"><span className="invite-icon"><UserPlus size={22}/></span><div><h3>Good company is worth sharing.</h3><p>Create a one-time code for a circle you own.</p></div><button className="outline-button" disabled={!data?.length} onClick={() => setInviting(true)}>Create invite code <ArrowRight size={16}/></button></div>
    {creating && <CreateCircleDialog preview={preview} onClose={() => setCreating(false)}/>}
    {inviting && data?.[0] && <InviteDialog preview={preview} circleId={data[0].id} circleName={data[0].name} onClose={() => setInviting(false)}/>}
  </div>
}

function CircleCard({ circle, preview, openCircle, openChat }: { circle: Circle; preview: boolean; openCircle: (id: string) => void; openChat: (id: string) => void }) {
  return <article className="directory-card">
    <div className="circle-card-top"><Avatar initials={circle.initials} tone={circle.tone} size="large"/>{preview ? <PreviewTag label="EXAMPLE"/> : circle.role === 'admin' && <span className="soft-badge">ADMIN</span>}</div>
    <h3>{circle.name}</h3><p>{circle.description}</p>
    <div className="directory-meta"><Users size={15}/>{circle.members == null ? ' Member details load in the circle view' : ` ${circle.members} members`}{circle.activity && <> <span>·</span> {circle.activity}</>}</div>
    <div className="directory-actions"><button className="text-link" onClick={() => openCircle(circle.id)}>View circle <ArrowRight size={16}/></button><button className="subtle-button" onClick={() => openChat(circle.id)}><MessageCircle size={15}/> Chat</button></div>
  </article>
}

export function CircleDetails({ circleId, preview, back, openChat, openLending }: { circleId: string; preview: boolean; back: () => void; openChat: (id: string) => void; openLending: () => void }) {
  const circle = useCircle(circleId)
  const members = useMembers(circleId)
  const [inviting, setInviting] = useState(false)

  return <div className="page-wrap">
    <button className="back-link" onClick={back}><ArrowLeft size={16}/> All circles</button>
    {circle.isLoading ? <LoadingState rows={2} label="Loading circle"/> : circle.error ? <ErrorState error={circle.error} onRetry={() => circle.mutate()}/> : !circle.data
      ? <EmptyState title="Circle not found" description="This circle no longer exists, or it was never shared with you." action={<button className="outline-button" onClick={back}>Back to circles</button>}/>
      : <>
        <section className="circle-hero">
          <Avatar initials={circle.data.initials} tone={circle.data.tone} size="profile-avatar"/>
          <div className="circle-hero-copy"><div className="eyebrow">{preview ? 'EXAMPLE CIRCLE · PREVIEW' : circle.data.role === 'admin' ? 'YOU MANAGE THIS CIRCLE' : 'YOUR CIRCLE'}</div><h1 className="text-balance">{circle.data.name}</h1><p>{circle.data.description}</p>
            <div className="circle-facts">{circle.data.members != null && <span><Users size={15}/> {circle.data.members} members</span>}{circle.data.createdAt && <span><CalendarDays size={15}/> Since {circle.data.createdAt}</span>}<span><ShieldCheck size={15}/> Private · invite only</span></div>
          </div>
          <div className="circle-hero-actions"><button className="primary-button" onClick={() => openChat(circle.data!.id)}><MessageCircle size={16}/> Open chat</button><button className="outline-button" onClick={() => setInviting(true)}><UserPlus size={16}/> Invite</button></div>
        </section>
        <div className="detail-grid">
          <section className="aside-card"><div className="aside-heading"><div><h2>Members</h2><p>The people who make this circle.</p></div><Users size={19}/></div>
            {members.isLoading ? <LoadingState rows={3} label="Loading members"/> : members.error ? <ErrorState compact error={members.error} onRetry={() => members.mutate()}/> : !members.data?.length
              ? <EmptyState title="Just you so far" description="Invite someone you trust to get things started."/>
              : <ul className="compact-members">{members.data.map(member => <li key={member.id}><Avatar initials={member.initials} tone={member.tone}/><span><strong>{member.name}</strong><small>{member.role}{member.joinedAt ? ` · joined ${member.joinedAt}` : ''}</small></span></li>)}</ul>}
          </section>
          <section className="aside-card"><div className="aside-heading"><div><h2>Support in this circle</h2><p>Requests and offers stay between members.</p></div><CreditCard size={19}/></div>
            <p className="card-copy">Ask for a hand or offer one. Terms are agreed before anything moves, and every transaction is verified by the backend on Solana Devnet.</p>
            <button className="card-link" onClick={openLending}>Go to lending <ArrowRight size={16}/></button>
          </section>
        </div>
      </>}
    {inviting && circle.data && <InviteDialog preview={preview} circleId={circleId} circleName={circle.data.name} onClose={() => setInviting(false)}/>}
  </div>
}

export function InvitationsPanel({ preview }: { preview: boolean }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState<unknown>(null)
  const { mutate } = useCircles()
  async function join(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setFeedback(''); setError(null)
    try { if (preview) throw new Error('Joining a circle is unavailable in preview mode.'); await circlesApi.join(code.trim()); await mutate(); setFeedback('You joined the circle. It is now in your circle list.'); setCode('') }
    catch (err) { setError(err) } finally { setBusy(false) }
  }
  return <section className="settings-card invitations-card" aria-labelledby="invitations-title">
    <div className="aside-heading"><div><h2 id="invitations-title">Join a circle</h2><p>Enter the one-time invitation code shared by a circle owner.</p></div><Mail size={19}/></div>
    <form className="form-stack" onSubmit={join}><Field htmlFor="join-code" label="Invitation code"><input id="join-code" value={code} onChange={event => setCode(event.target.value)} autoComplete="off" required/></Field><button className="primary-button" disabled={busy || !code.trim()}>{busy ? 'Joining…' : 'Join circle'}</button></form>
    {feedback && <p className="success-text" role="status">{feedback}</p>}{error != null && <p className="error-text" role="alert">{describeError(error).description}</p>}
  </section>
}

function useSubmit<T>() {
  const [state, setState] = useState<{ status: 'idle' | 'submitting' | 'success' | 'error'; error?: unknown; result?: T }>({ status: 'idle' })
  const run = async (task: () => Promise<T>) => {
    setState({ status: 'submitting' })
    try { setState({ status: 'success', result: await task() }) } catch (error) { setState({ status: 'error', error }) }
  }
  return { ...state, run, reset: () => setState({ status: 'idle' }) }
}

export function CreateCircleDialog({ preview, onClose }: { preview: boolean; onClose: () => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [touched, setTouched] = useState(false)
  const submit = useSubmit<Circle | null>()
  const nameError = name.trim().length < 3 ? 'Give your circle a name of at least 3 characters.' : name.trim().length > 60 ? 'Keep the name under 60 characters.' : ''
  const descriptionError = description.length > 200 ? 'Keep the description under 200 characters.' : ''

  return <Modal title={submit.status === 'success' ? 'Circle ready' : 'Create a circle'} eyebrow="A NEW SPACE FOR YOUR PEOPLE" icon={<Users size={22}/>} onClose={onClose}>
    {submit.status === 'success'
      ? <SuccessState title={preview ? 'Preview only — not saved' : `${name.trim()} is ready`} description={preview ? 'In preview mode nothing is created. Connect the backend to create real circles.' : 'Invite the people you trust to get started.'} action={<button className="primary-button" onClick={onClose}>Done</button>}/>
      : <form className="form-stack" onSubmit={event => { event.preventDefault(); setTouched(true); if (nameError || descriptionError) return; void submit.run(() => previewOrLive<Circle | null>(null, () => circlesApi.create({ name: name.trim(), description: description.trim() }))) }}>
        <p>Circles are private and invite only. You&apos;ll be the admin.</p>
        <Field htmlFor="circle-name" label="Circle name" error={touched ? nameError : ''}><input id="circle-name" value={name} onChange={event => setName(event.target.value)} maxLength={80} placeholder="e.g. Sunday People" aria-invalid={touched && Boolean(nameError)}/></Field>
        <Field htmlFor="circle-description" label="What is it for?" hint={`${description.length}/200`} error={descriptionError}><textarea id="circle-description" value={description} onChange={event => setDescription(event.target.value)} rows={3} placeholder="A little space for our favorite people."/></Field>
        {submit.status === 'error' && <ErrorState compact error={submit.error}/>}
        <button className="primary-button full" type="submit" disabled={submit.status === 'submitting'}>{submit.status === 'submitting' ? 'Creating…' : 'Create circle'}</button>
      </form>}
  </Modal>
}

export function InviteDialog({ preview, circleId, circleName, onClose }: { preview: boolean; circleId: string; circleName?: string; onClose: () => void }) {
  const submit = useSubmit<{ inviteCode: string; expires_at: string }>()

  return <Modal title={submit.status === 'success' ? 'Invitation ready' : 'Invite someone'} eyebrow={circleName ? circleName.toUpperCase() : 'YOUR CIRCLE'} icon={<UserPlus size={22}/>} onClose={onClose}>
    {submit.status === 'success'
      ? preview ? <SuccessState title="Preview only" description="No invitation code was created in preview mode." action={<button className="primary-button" onClick={onClose}>Done</button>}/> : <div className="form-stack"><p>Share this one-time code with someone you trust. It expires {new Date(submit.result!.expires_at).toLocaleString()}.</p><Field htmlFor="invite-code" label="Invitation code"><input id="invite-code" readOnly value={submit.result!.inviteCode} onFocus={event => event.currentTarget.select()}/></Field><button className="outline-button" onClick={() => void navigator.clipboard.writeText(submit.result!.inviteCode)}>Copy code</button><button className="primary-button" onClick={onClose}>Done</button></div>
      : <form className="form-stack" onSubmit={event => { event.preventDefault(); void submit.run(() => previewOrLive({ inviteCode: 'preview-only', expires_at: new Date(Date.now() + 3600000).toISOString() }, () => circlesApi.invite(circleId))) }}>
        <p>The backend creates a one-time invitation code. Share the code directly; email delivery and an invitations inbox are not available.</p>
        {submit.status === 'error' && <ErrorState compact error={submit.error}/>}
        <button className="primary-button full" type="submit" disabled={submit.status === 'submitting'}>{submit.status === 'submitting' ? 'Creating…' : 'Create invitation code'}</button>
      </form>}
  </Modal>
}

export { useSubmit }
