export type StreamStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'offline' | 'unavailable' | 'closed'

export function backoffDelay(attempt: number, options: { baseMs?: number; maxMs?: number; random?: () => number } = {}): number {
  const base = options.baseMs ?? 1000
  const max = options.maxMs ?? 30_000
  const random = options.random ?? Math.random
  const exponential = Math.min(max, base * 2 ** Math.max(0, attempt))
  return Math.round(exponential / 2 + random() * (exponential / 2))
}

export type StreamHandlers = { onOpen: () => void; onEvent: (data: string) => void; onError: (fatal: boolean) => void }

/**
 * Transport-agnostic reconnecting stream. `connect` opens the real transport (an EventSource
 * built from the backend contract) and returns a close function. Nothing here assumes a URL.
 */
export function createReconnectingStream(options: {
  connect: (handlers: StreamHandlers) => () => void
  onEvent: (data: string) => void
  onStatus: (status: StreamStatus, attempt: number) => void
  maxAttempts?: number
  schedule?: (fn: () => void, ms: number) => unknown
  cancel?: (handle: unknown) => void
  delay?: (attempt: number) => number
}) {
  const maxAttempts = options.maxAttempts ?? 8
  const schedule = options.schedule ?? ((fn, ms) => setTimeout(fn, ms))
  const cancel = options.cancel ?? (handle => clearTimeout(handle as ReturnType<typeof setTimeout>))
  const delay = options.delay ?? (attempt => backoffDelay(attempt))
  let attempt = 0
  let close: (() => void) | null = null
  let timer: unknown = null
  let stopped = false

  const open = () => {
    if (stopped) return
    options.onStatus(attempt === 0 ? 'connecting' : 'reconnecting', attempt)
    close = options.connect({
      onOpen: () => { attempt = 0; options.onStatus('open', 0) },
      onEvent: options.onEvent,
      onError: fatal => {
        close?.(); close = null
        if (stopped) return
        if (fatal) { stopped = true; options.onStatus('unavailable', attempt); return }
        if (attempt >= maxAttempts) { options.onStatus('offline', attempt); return }
        const wait = delay(attempt)
        attempt += 1
        options.onStatus('reconnecting', attempt)
        timer = schedule(open, wait)
      },
    })
  }

  return {
    start: () => { stopped = false; attempt = 0; open() },
    retry: () => { if (timer) cancel(timer); stopped = false; attempt = 0; close?.(); open() },
    stop: () => { stopped = true; if (timer) cancel(timer); close?.(); close = null; options.onStatus('closed', attempt) },
  }
}
