import { request, setSessionToken } from './client.ts'
import { setChatMemberId } from './chat.ts'
export type Profile = { id: string; wallet_address: string; display_name: string; avatar_url: string | null; created_at?: string }
export const authApi = {
  requestChallenge: (walletAddress: string) => request<{ challenge: { walletAddress: string; nonce: string; message: string; expiresAt: string } }>('auth/challenge', { method: 'POST', auth: false, body: { walletAddress } }),
  submitSignature: async (payload: { walletAddress: string; nonce: string; signature: string }) => {
    const result = await request<{ token: string; member: Profile }>('auth/verify', { method: 'POST', auth: false, body: payload })
    setSessionToken(result.token); setChatMemberId(result.member.id); return result
  },
  me: async () => { const result = await request<{ member: Profile }>('me'); setChatMemberId(result.member.id); return result },
  logout: async () => { try { await request<void>('auth/logout', { method: 'POST' }) } finally { setSessionToken(null); setChatMemberId('') } },
  updateProfile: (payload: { displayName?: string; avatarUrl?: string | null }) => request<{ member: Profile }>('me', { method: 'PATCH', body: payload }),
}
