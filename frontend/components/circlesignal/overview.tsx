'use client'

import { ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronRight, Heart, MessageCircle, Plus, Users } from 'lucide-react'
import { useCircles, useLoanRequests } from '@/lib/data/hooks'
import type { View } from './app'
import { Avatar, EmptyState, ErrorState, LoadingState, PreviewBanner, PreviewTag } from './states'

type OverviewProps = { go: (view: View) => void; openCircle: (id: string) => void; openChat: (id: string) => void; preview: boolean }

export function Overview({ go, openCircle, openChat, preview }: OverviewProps) {
  const circles = useCircles()
  const requests = useLoanRequests()
  const openRequests = requests.data?.filter(request => request.status === 'open' && !request.own).length
  const mine = requests.data?.filter(request => request.own).length

  return <div className="dashboard page-wrap">
    <div className="page-heading"><div><div className="eyebrow">YOUR COMMUNITY, ALL IN ONE PLACE</div><h1>Good to see you</h1><p>Here&apos;s what&apos;s happening in your circles today.</p></div><button className="outline-button" onClick={() => go('My Circles')}><Plus size={17}/> Explore circles</button></div>
    {preview && <PreviewBanner><strong>You&apos;re exploring a preview.</strong> Names, conversations and activity below are fictional examples.</PreviewBanner>}
    <div className="dashboard-grid"><div className="dashboard-main">
      <section className="hero-card"><div className="hero-copy"><span className="hero-kicker"><span/> YOUR PEOPLE, YOUR SPACE</span><h2>Good things happen<br/>in circles.</h2><p>A little more connection. A lot more looking out for each other.</p><button onClick={() => go('My Circles')}>Find your people <ArrowRight size={17}/></button></div><div className="hero-photo" role="img" aria-label="Friends sharing a meal outdoors"/></section>
      <div className="section-title"><div><h2>Your circles</h2><p>Your people, just a little closer.</p></div><button className="text-link" onClick={() => go('My Circles')}>View all <ArrowRight size={16}/></button></div>
      {circles.isLoading ? <LoadingState variant="cards" label="Loading circles"/> : circles.error ? <ErrorState error={circles.error} onRetry={() => circles.mutate()}/> : !circles.data?.length
        ? <EmptyState icon={<Users size={22}/>} title="No circles yet" description="Create one for your people or accept an invitation." action={<button className="outline-button" onClick={() => go('My Circles')}>Get started</button>}/>
        : <div className="circle-cards">{circles.data.slice(0, 3).map(circle => <button className="circle-card" key={circle.id} onClick={() => openCircle(circle.id)}><div className="circle-card-top"><Avatar initials={circle.initials} tone={circle.tone} size="large"/>{preview && <PreviewTag label="EXAMPLE"/>}</div><h3>{circle.name}</h3><p>{circle.description}</p><div className="circle-card-bottom"><span><Users size={14}/> {circle.members} members</span><span className="activity-dot"/></div></button>)}</div>}
    </div><aside className="dashboard-aside">
      <div className="aside-card conversation-card"><div className="aside-heading"><div><h2>Latest conversations</h2><p>Pick up where you left off.</p></div><MessageCircle size={19}/></div>
        {circles.isLoading ? <LoadingState rows={3}/> : circles.error ? <p className="aside-empty">Conversations are unavailable right now.</p> : !circles.data?.length ? <p className="aside-empty">Your conversations will appear here.</p>
          : <div className="conversation-list">{circles.data.slice(0, 3).map(circle => <button key={circle.id} onClick={() => openChat(circle.id)}><Avatar initials={circle.initials} tone={circle.tone}/><span><strong>{circle.name}</strong><small>{circle.activity}</small></span><ChevronRight size={16}/></button>)}</div>}
        <button className="card-link" onClick={() => go('Messages')}>Go to messages <ArrowRight size={16}/></button></div>
      <div className="aside-card lending-card"><div className="aside-heading"><div><h2>A little support goes a long way.</h2><p>Community lending, made more human.</p></div><span className="heart-icon"><Heart size={18}/></span></div>
        <button className="lending-line" onClick={() => go('Lending')}><span className="lending-icon"><ArrowUpRight size={17}/></span><span><strong>Open requests</strong><small>{openRequests == null ? 'See who could use a hand' : `${openRequests} waiting for support${preview ? ' (example)' : ''}`}</small></span><ChevronRight size={16}/></button>
        <button className="lending-line" onClick={() => go('Lending')}><span className="lending-icon"><ArrowDownLeft size={17}/></span><span><strong>Your requests & loans</strong><small>{mine == null ? 'Keep track of your activity' : `${mine} in progress${preview ? ' (example)' : ''}`}</small></span><ChevronRight size={16}/></button>
        <button className="card-link" onClick={() => go('Lending')}>Explore lending <ArrowRight size={16}/></button></div>
      <div className="community-note"><p>Better together.<br/><span>That&apos;s what community is for.</span></p></div>
    </aside></div>
  </div>
}
