import { getSessionToken, request, endpoint } from './client.ts'
import type { ChatMessage, Member } from './types.ts'
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase()
const cursors = new Map<string, string>()
let currentMemberId = ''
export const setChatMemberId = (id: string) => { currentMemberId = id }
function adapt(row: any): ChatMessage { const name = row.display_name || row.wallet_address || 'Circle member'; const createdAt = row.created_at; return { id: String(row.id), clientId: row.client_message_id, sender: { id: row.sender_id, name, initials: initials(name), role: '', tone: 'slate' } as Member, text: row.content, createdAt, own: row.sender_id === currentMemberId } }
export const chatApi = {
  listMessages: async (circleId: string, query: { before?: string; after?: string } = {}) => {
    const params = new URLSearchParams({ limit: '50' }); if (query.before) params.set('before', query.before); if (query.after) params.set('after', query.after)
    const result = await request<{ messages: any[]; nextCursor: string | null }>(`circles/${encodeURIComponent(circleId)}/messages?${params}`)
    return { messages: result.messages.map(adapt), hasOlder: Boolean(query.before ? result.nextCursor : result.nextCursor) }
  },
  sendMessage: async (circleId: string, payload: { text: string; clientId: string }) => {
    const result = await request<{ message: any }>(`circles/${encodeURIComponent(circleId)}/messages`, { method: 'POST', body: { content: payload.text, clientMessageId: payload.clientId } })
    return { ...adapt(result.message), own: true }
  },
  subscribe: (circleId: string, handlers: { onOpen: () => void; onEvent: (data: string) => void; onError: (fatal: boolean) => void }, initialCursor = '0') => {
    let stopped = false, controller: AbortController | null = null
    if (!cursors.has(circleId) && initialCursor !== '0') cursors.set(circleId, initialCursor)
    async function run() {
      if (stopped) return
      try {
        const lastId = cursors.get(circleId) ?? '0'
        const missed = await request<{ messages: any[] }>(`circles/${encodeURIComponent(circleId)}/messages?after=${encodeURIComponent(lastId)}&limit=100`)
        missed.messages.forEach(message => { cursors.set(circleId, String(message.id)); handlers.onEvent(JSON.stringify(message)) })
        controller = new AbortController()
        const token = getSessionToken()
        if (!token) throw new Error('Session expired')
        const response = await fetch(endpoint(`circles/${encodeURIComponent(circleId)}/messages/stream`), { headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' }, cache: 'no-store', signal: controller.signal })
        if (response.status === 401 || response.status === 404) { handlers.onError(true); return }
        if (!response.ok || !response.body) { handlers.onError(false); return }
        handlers.onOpen()
        const reader = response.body.getReader(), decoder = new TextDecoder(); let buffer = ''
        while (!stopped) {
          const { done, value } = await reader.read(); if (done) break
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
          let boundary: number
          while ((boundary = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2)
            const data = block.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
            const id = block.split('\n').find(line => line.startsWith('id:'))?.slice(3).trim()
            if (data) { if (id) cursors.set(circleId, id); handlers.onEvent(data) }
          }
        }
        if (!stopped) handlers.onError(false)
      } catch (error) { if (!stopped) handlers.onError(error instanceof Error && error.message === 'Session expired') }
    }
    void run()
    return () => { stopped = true; controller?.abort() }
  },
}
export { adapt as adaptMessage }
