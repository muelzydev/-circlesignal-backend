'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowDown, ChevronDown, Loader2, MessageCircle, RotateCw, Send, Users, WifiOff } from 'lucide-react'
import { adaptMessage, chatApi } from '@/lib/api/chat'
import { describeError } from '@/lib/api/errors'
import type { ChatMessage, Circle } from '@/lib/api/types'
import { dayLabel, formatClock, groupByDay, isContinuation, mergeMessages } from '@/lib/chat/messages'
import { createReconnectingStream, type StreamStatus } from '@/lib/chat/reconnect'
import { loadOlderMessages, sendChatMessage, useCircles, useMessages } from '@/lib/data/hooks'
import { Avatar, EmptyState, ErrorState, LoadingState, PreviewTag } from './states'
import { previewSelf } from './fixtures'

type ChatProps = { circleId: string; selectCircle: (id: string) => void; preview: boolean }

export function Chat({ circleId, selectCircle, preview }: ChatProps) {
  const circles = useCircles()
  const circle = circles.data?.find(item => item.id === circleId) ?? circles.data?.[0]
  const [showCircles, setShowCircles] = useState(false)

  return <div className="chat-page">
    <div className="chat-header"><div><div className="eyebrow">YOUR CONVERSATIONS</div><h1>Messages</h1><p>A place for the everyday and everything in between.</p></div></div>
    <div className="chat-layout">
      <aside className="chat-sidebar" aria-label="Circle conversations">
        <div className="chat-sidebar-heading"><strong>Circles</strong><span>{circles.data?.length ?? 0}</span></div>
        {circles.isLoading ? <LoadingState rows={3} label="Loading conversations"/> : circles.error ? <ErrorState compact error={circles.error} onRetry={() => circles.mutate()}/> : !circles.data?.length
          ? <p className="aside-empty">Join or create a circle to start chatting.</p>
          : circles.data.map(item => <button key={item.id} className={`chat-circle ${circle?.id === item.id ? 'selected' : ''}`} aria-current={circle?.id === item.id ? 'true' : undefined} onClick={() => selectCircle(item.id)}><Avatar initials={item.initials} tone={item.tone}/><span><strong>{item.name}</strong><small>{item.activity}</small></span></button>)}
      </aside>
      <section className="chat-panel" aria-label="Conversation">
        {circles.isLoading ? <div className="chat-panel-state"><LoadingState rows={4} label="Loading conversation"/></div>
          : circles.error ? <div className="chat-panel-state"><ErrorState error={circles.error} onRetry={() => circles.mutate()}/></div>
          : !circle ? <div className="chat-panel-state"><EmptyState icon={<MessageCircle size={22}/>} title="No conversations yet" description="When you join a circle, its chat appears here."/></div>
          : <>
            <header className="conversation-header">
              <button className="circle-picker" onClick={() => setShowCircles(!showCircles)} aria-expanded={showCircles} aria-haspopup="listbox"><Avatar initials={circle.initials} tone={circle.tone}/><span><strong>{circle.name}</strong><small><Users size={12}/> {circle.members} members{preview ? ' · sample conversation' : ''}</small></span><ChevronDown size={16}/></button>
              {preview && <PreviewTag label="PREVIEW · NOT SENT"/>}
            </header>
            {showCircles && <div className="circle-dropdown" role="listbox">{circles.data?.map(item => <button key={item.id} role="option" aria-selected={item.id === circle.id} onClick={() => { selectCircle(item.id); setShowCircles(false) }}>{item.name}</button>)}</div>}
            <Conversation key={circle.id} circle={circle} preview={preview}/>
          </>}
      </section>
    </div>
  </div>
}

function Conversation({ circle, preview }: { circle: Circle; preview: boolean }) {
  const history = useMessages(circle.id)
  const [local, setLocal] = useState<ChatMessage[]>([])
  const [hasOlder, setHasOlder] = useState<boolean | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderError, setOlderError] = useState<unknown>(null)
  const [draft, setDraft] = useState('')
  const [nearBottom, setNearBottom] = useState(true)
  const [stream, setStream] = useState<StreamStatus>('idle')
  const streamRef = useRef<ReturnType<typeof createReconnectingStream> | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const bottom = useRef<HTMLDivElement>(null)

  const messages = useMemo(() => mergeMessages(history.data?.messages ?? [], local), [history.data, local])
  const groups = useMemo(() => groupByDay(messages), [messages])
  const canLoadOlder = hasOlder ?? history.data?.hasOlder ?? false

  useEffect(() => {
    if (preview || !history.data) return
    const live = createReconnectingStream({
      connect: handlers => {
        try { return chatApi.subscribe(circle.id, handlers, messages.at(-1)?.id ?? '0') }
        catch { queueMicrotask(() => handlers.onError(true)); return () => {} }
      },
      onEvent: data => {
        try { const row = JSON.parse(data); setLocal(current => mergeMessages(current, [adaptMessage(row)])) }
        catch { /* Ignore malformed stream frames; the reconnect cursor recovers persisted messages. */ }
      },
      onStatus: status => setStream(status),
    })
    streamRef.current = live
    live.start()
    const online = () => live.retry()
    window.addEventListener('online', online)
    return () => { window.removeEventListener('online', online); live.stop(); streamRef.current = null }
  }, [circle.id, preview, history.data, history.mutate])

  useEffect(() => {
    if (nearBottom) bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, nearBottom])

  async function loadOlder() {
    const el = scroller.current
    const oldest = messages[0]
    if (!el || !oldest || loadingOlder) return
    const previousHeight = el.scrollHeight
    setLoadingOlder(true); setOlderError(null)
    try {
      const page = await loadOlderMessages(circle.id, oldest.id)
      setLocal(current => mergeMessages(current, page.messages))
      setHasOlder(page.hasOlder)
      requestAnimationFrame(() => { el.scrollTop += el.scrollHeight - previousHeight })
    } catch (error) { setOlderError(error) } finally { setLoadingOlder(false) }
  }

  async function deliver(text: string, clientId: string) {
    try {
      const sent = await sendChatMessage(circle.id, text, clientId)
      setLocal(current => mergeMessages(current, [{ ...sent, clientId, own: true, status: 'sent' }]))
    } catch {
      setLocal(current => current.map(message => message.clientId === clientId ? { ...message, status: 'failed' } : message))
    }
  }

  function send() {
    const text = draft.trim()
    if (!text) return
    const clientId = crypto.randomUUID()
    setLocal(current => mergeMessages(current, [{ id: clientId, clientId, sender: previewSelf, text, createdAt: new Date().toISOString(), own: true, status: 'pending' }]))
    setDraft(''); setNearBottom(true)
    void deliver(text, clientId)
  }

  function retry(message: ChatMessage) {
    if (!message.clientId) return
    setLocal(current => current.map(item => item.clientId === message.clientId ? { ...item, status: 'pending' } : item))
    void deliver(message.text, message.clientId)
  }

  const composerDisabled = !preview && (Boolean(history.error) || !history.data)

  return <>
    <StreamBanner status={stream} preview={preview} retry={() => streamRef.current?.retry()}/>
    <div className="message-scroll" ref={scroller} onScroll={event => { const el = event.currentTarget; setNearBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 120) }} aria-live="polite" aria-relevant="additions">
      {history.isLoading ? <LoadingState rows={4} label="Loading messages"/>
        : history.error ? <ErrorState error={history.error} onRetry={() => history.mutate()}/>
        : <>
          {canLoadOlder && <div className="older-row"><button className="subtle-button" onClick={loadOlder} disabled={loadingOlder}>{loadingOlder ? <><Loader2 size={14} className="spin"/> Loading…</> : 'Load earlier messages'}</button></div>}
          {olderError != null && <p className="error-text center" role="alert">{describeError(olderError).description}</p>}
          {!canLoadOlder && messages.length > 0 && <div className="chat-start">This is the beginning of {circle.name}{preview ? ' · sample conversation' : ''}.</div>}
          {!messages.length ? <div className="chat-empty"><span><MessageCircle size={23}/></span><h3>A little quiet in here</h3><p>{preview ? 'Say hello below. Preview messages stay in this tab and are never sent.' : 'Be the first to say hello.'}</p></div>
            : groups.map(group => <div key={group.key} className="message-day">
              <div className="chat-date"><span>{dayLabel(group.iso).toUpperCase()}{preview ? ' · PREVIEW' : ''}</span></div>
              <div className="messages">{group.messages.map((message, index) => {
                const previous = group.messages[index - 1]
                const continued = isContinuation(previous && { senderId: previous.sender.id, createdAt: previous.createdAt }, { senderId: message.sender.id, createdAt: message.createdAt })
                return <MessageRow key={message.id} message={message} continued={continued} retry={() => retry(message)}/>
              })}</div>
            </div>)}
        </>}
      <div ref={bottom}/>
    </div>
    {!nearBottom && <button className="jump-button" onClick={() => bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })}><ArrowDown size={16}/> Latest messages</button>}
    <form className="composer" onSubmit={event => { event.preventDefault(); send() }}>
      <div className="composer-input">
        <label className="sr-only" htmlFor="chat-message">Message {circle.name}</label>
        <textarea id="chat-message" rows={1} value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} disabled={composerDisabled}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey) return
            event.preventDefault()
            if (event.nativeEvent.isComposing || event.keyCode === 229) return
            send()
          }}
          placeholder={composerDisabled ? 'Messaging unavailable until the backend is connected' : `Message ${circle.name}…`}/>
        <button className="send-button" type="submit" disabled={composerDisabled || !draft.trim()} aria-label="Send message"><Send size={18}/></button>
      </div>
      <div className="composer-foot"><span>{preview ? 'Preview only · messages are not sent or saved' : composerDisabled ? 'Not connected to live chat' : 'Visible to members of this circle'}</span><span className="composer-hint">Enter to send · Shift+Enter for a new line</span></div>
    </form>
  </>
}

function MessageRow({ message, continued, retry }: { message: ChatMessage; continued: boolean; retry: () => void }) {
  return <div className={`message-row ${message.own ? 'own' : ''} ${continued ? 'continued' : ''} ${message.status ?? ''}`}>
    {continued ? <span className="avatar-spacer" aria-hidden="true"/> : <Avatar initials={message.sender.initials} tone={message.sender.tone}/>}
    <div className="message-body">
      {!continued && <div className="message-meta"><strong>{message.own ? 'You' : message.sender.name}</strong><time dateTime={message.createdAt}>{formatClock(message.createdAt)}</time></div>}
      <div className="message-bubble">{message.text}</div>
      {message.status === 'pending' && <span className="message-status">Sending…</span>}
      {message.status === 'failed' && <span className="message-status failed"><AlertCircle size={13}/> Not sent · <button onClick={retry}>Retry</button></span>}
    </div>
  </div>
}

function StreamBanner({ status, preview, retry }: { status: StreamStatus; preview: boolean; retry: () => void }) {
  if (preview) return <div className="stream-banner"><span className="stream-dot idle"/> Sample conversation · live updates are off in preview</div>
  if (status === 'open') return <div className="stream-banner"><span className="stream-dot live"/> Live</div>
  if (status === 'connecting') return <div className="stream-banner"><Loader2 size={13} className="spin"/> Connecting to live updates…</div>
  if (status === 'reconnecting') return <div className="stream-banner warn" role="status"><Loader2 size={13} className="spin"/> Reconnecting… new messages may be delayed</div>
  if (status === 'offline') return <div className="stream-banner warn" role="alert"><WifiOff size={13}/> Live updates disconnected <button onClick={retry}><RotateCw size={12}/> Reconnect</button></div>
  if (status === 'unavailable') return <div className="stream-banner" role="status"><WifiOff size={13}/> Live updates turn on once the backend is connected</div>
  return null
}
