import { request } from './client'
import type { Circle, Member } from './types'
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase()
const tone = (id: string): Circle['tone'] => (['blue', 'sand', 'green'] as const)[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 3]
function circleView(row: any): Circle { return { id: row.id, name: row.name, description: row.description ?? '', initials: initials(row.name), tone: tone(row.id), role: row.role === 'OWNER' ? 'admin' : 'member', createdAt: row.created_at ? new Date(row.created_at).toLocaleDateString() : undefined } }
function memberView(row: any): Member { const name = row.display_name || row.wallet_address; return { id: row.id, name, initials: initials(name), role: row.role === 'OWNER' ? 'Owner' : 'Member', tone: 'slate', joinedAt: row.joined_at ? new Date(row.joined_at).toLocaleDateString() : undefined } }
export const circlesApi = {
  list: async () => (await request<{ circles: any[] }>('circles')).circles.map(circleView),
  get: async (id: string) => circleView((await request<{ circle: any }>(`circles/${encodeURIComponent(id)}`)).circle),
  create: async (body: { name: string; description?: string }) => circleView((await request<{ circle: any }>('circles', { method: 'POST', body })).circle),
  members: async (id: string) => (await request<{ members: any[] }>(`circles/${encodeURIComponent(id)}/members`)).members.map(memberView),
  invite: async (id: string, payload: { expiresInHours?: number; maxUses?: number } = {}) => (await request<{ invitation: { inviteCode: string; expires_at: string } }>(`circles/${encodeURIComponent(id)}/invitations`, { method: 'POST', body: payload })).invitation,
  join: async (code: string) => circleView((await request<{ circle: any }>(`invitations/${encodeURIComponent(code)}/join`, { method: 'POST', body: {} })).circle),
}
export { memberView }
