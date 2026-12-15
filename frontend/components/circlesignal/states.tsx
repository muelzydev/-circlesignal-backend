'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, CloudOff, Inbox, RotateCw, Sparkles, X } from 'lucide-react'
import { describeError } from '@/lib/api/errors'

export function Avatar({ initials, tone = 'blue', size = '' }: { initials: string; tone?: string; size?: string }) {
  return <span className={`avatar avatar-${tone} ${size}`} aria-hidden="true">{initials}</span>
}

export function Heading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1 className="text-balance">{title}</h1><p>{description}</p></div>{action}</div>
}

export function PreviewTag({ label = 'PREVIEW DATA' }: { label?: string }) {
  return <span className="soft-badge preview-tag">{label}</span>
}

export function PreviewBanner({ children }: { children: ReactNode }) {
  return <div className="demo-banner"><Sparkles size={16}/><span>{children}</span></div>
}

export function LoadingState({ rows = 3, label = 'Loading', variant = 'rows' }: { rows?: number; label?: string; variant?: 'rows' | 'cards' }) {
  return <div className={`skeleton-${variant}`} role="status" aria-live="polite">
    <span className="sr-only">{label}…</span>
    {Array.from({ length: rows }, (_, index) => <div key={index} className="skeleton-item" aria-hidden="true"><span className="skeleton-circle"/><span className="skeleton-lines"><span/><span/></span></div>)}
  </div>
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description: string; action?: ReactNode }) {
  return <div className="state-card"><span className="state-icon">{icon ?? <Inbox size={22}/>}</span><h3>{title}</h3><p>{description}</p>{action}</div>
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const info = describeError(error)
  const pending = info.kind === 'contract-unavailable' || info.kind === 'not-configured'
  return <div className={`state-card ${pending ? 'state-pending' : 'state-error'} ${compact ? 'state-compact' : ''}`} role={pending ? 'status' : 'alert'}>
    <span className="state-icon">{pending ? <CloudOff size={22}/> : <AlertCircle size={22}/>}</span>
    <h3>{info.title}</h3><p>{info.description}</p>
    {onRetry && info.retryable && <button className="outline-button" onClick={onRetry}><RotateCw size={15}/> Try again</button>}
  </div>
}

export function SuccessState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="state-card state-success" role="status"><span className="state-icon"><CheckCircle2 size={22}/></span><h3>{title}</h3><p>{description}</p>{action}</div>
}

export function Modal({ title, eyebrow, icon, onClose, children }: { title: string; eyebrow?: string; icon?: ReactNode; onClose: () => void; children: ReactNode }) {
  const id = useId()
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not(.modal-close)')?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); previous?.focus() }
  }, [onClose])
  return <div className="modal-backdrop" onMouseDown={onClose}><section ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby={id} onMouseDown={event => event.stopPropagation()}>
    <button className="modal-close icon-button" onClick={onClose} aria-label="Close"><X size={20}/></button>
    {icon && <span className="modal-icon">{icon}</span>}
    {eyebrow && <div className="eyebrow">{eyebrow}</div>}
    <h2 id={id}>{title}</h2>
    {children}
  </section></div>
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: ReactNode; htmlFor: string }) {
  return <div className="field"><label htmlFor={htmlFor}>{label}</label>{children}{error ? <small className="field-error" role="alert">{error}</small> : hint && <small>{hint}</small>}</div>
}
