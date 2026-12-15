export type MessageLike = { id: string; createdAt: string; clientId?: string }

/** Merge history pages, optimistic sends and live events without duplicates, oldest first. */
export function mergeMessages<T extends MessageLike>(existing: readonly T[], incoming: readonly T[]): T[] {
  const byKey = new Map<string, T>()
  const key = (message: T) => message.id
  for (const message of existing) byKey.set(key(message), message)
  for (const message of incoming) {
    if (message.clientId) {
      for (const [id, previous] of byKey) if (previous.clientId === message.clientId && id !== message.id) byKey.delete(id)
    }
    byKey.set(key(message), message)
  }
  return [...byKey.values()].sort((a, b) => {
    const time = Date.parse(a.createdAt) - Date.parse(b.createdAt)
    if (time) return time
    if (/^\d+$/.test(a.id) && /^\d+$/.test(b.id)) return BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0
    return a.id.localeCompare(b.id)
  })
}

export function dayKey(iso: string): string {
  const date = new Date(iso)
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

export function dayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  const startOf = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const diff = Math.round((startOf(now) - startOf(date)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
}

export function groupByDay<T extends MessageLike>(messages: readonly T[]): { key: string; iso: string; messages: T[] }[] {
  const groups: { key: string; iso: string; messages: T[] }[] = []
  for (const message of messages) {
    const key = dayKey(message.createdAt)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.messages.push(message)
    else groups.push({ key, iso: message.createdAt, messages: [message] })
  }
  return groups
}

export function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

/** Consecutive messages from the same sender within five minutes are visually grouped. */
export function isContinuation(previous: { senderId: string; createdAt: string } | undefined, current: { senderId: string; createdAt: string }): boolean {
  if (!previous || previous.senderId !== current.senderId) return false
  return Date.parse(current.createdAt) - Date.parse(previous.createdAt) < 5 * 60_000
}
