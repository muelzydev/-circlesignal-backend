'use client'

import { useMemo, useState } from 'react'
import { Plus, Search, Users } from 'lucide-react'
import { useCircles, useMembers } from '@/lib/data/hooks'
import { InvitationsPanel, InviteDialog } from './circles'
import { Avatar, EmptyState, ErrorState, Heading, LoadingState, PreviewBanner } from './states'

export function MembersView({ preview }: { preview: boolean }) {
  const { data, error, isLoading, mutate } = useMembers()
  const circles = useCircles()
  const [query, setQuery] = useState('')
  const [inviting, setInviting] = useState(false)
  const filtered = useMemo(() => (data ?? []).filter(member => member.name.toLowerCase().includes(query.trim().toLowerCase())), [data, query])

  return <div className="page-wrap">
    <Heading eyebrow="BETTER TOGETHER" title="Members" description="The people who make your community feel like home." action={<button className="outline-button" disabled={!circles.data?.length} onClick={() => setInviting(true)}><Plus size={17}/> Create invite code</button>}/>
    {preview && <PreviewBanner>These members are fictional examples shown for preview only.</PreviewBanner>}
    <div className="section-title"><div><h2>Community members</h2><p>Get to know the people in your circles.</p></div>
      {data && data.length > 0 && <label className="search-field"><Search size={16}/><span className="sr-only">Search members</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search members"/></label>}
    </div>
    {isLoading ? <LoadingState rows={4} label="Loading members"/> : error ? <ErrorState error={error} onRetry={() => mutate()}/> : !data?.length
      ? <EmptyState icon={<Users size={22}/>} title="No members yet" description="Members of your circles will appear here."/>
      : !filtered.length ? <EmptyState icon={<Search size={22}/>} title="No one by that name" description={`Nobody matches “${query}”.`} action={<button className="text-link" onClick={() => setQuery('')}>Clear search</button>}/>
      : <ul className="member-list">{filtered.map(member => <li key={member.id}><Avatar initials={member.initials} tone={member.tone} size="large"/><span><strong>{member.name}</strong><small>{member.role}{member.joinedAt ? ` · since ${member.joinedAt}` : ''}</small></span></li>)}</ul>}
    <InvitationsPanel preview={preview}/>
    {inviting && circles.data?.[0] && <InviteDialog preview={preview} circleId={circles.data[0].id} circleName={circles.data[0].name} onClose={() => setInviting(false)}/>}
  </div>
}
