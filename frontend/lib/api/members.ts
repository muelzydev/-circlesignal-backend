import { request } from './client'
import { authApi } from './auth'
import { circlesApi } from './circles'
import type { Member, Passport } from './types'
export const membersApi = {
  list: async (circleId?: string): Promise<Member[]> => {
    if (circleId) return circlesApi.members(circleId)
    const circles = await circlesApi.list()
    const grouped = await Promise.all(circles.map(circle => circlesApi.members(circle.id)))
    const unique = new Map<string, Member>(); grouped.flat().forEach(member => unique.set(member.id, member)); return [...unique.values()]
  },
  getProfile: async () => (await authApi.me()).member,
  updateProfile: async (payload: { displayName?: string; avatarUrl?: string | null }) => (await authApi.updateProfile(payload)).member,
  getPassport: async (memberId: string, circleId: string): Promise<Passport> => {
    const { passport } = await request<{ passport: any }>(`members/${encodeURIComponent(memberId)}/passport?circleId=${encodeURIComponent(circleId)}`)
    return { circleName: 'This circle', memberSince: new Date(passport.joined_at).toLocaleDateString(), loansRepaid: Number(passport.completed_repayments ?? 0), loansActive: Number(passport.outstanding_loans ?? 0), verified: true }
  },
}
