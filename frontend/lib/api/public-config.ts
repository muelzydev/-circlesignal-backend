import { publicRequest } from './client'
export type PublicConfig = { cluster: string; rpcUrl: string; rpcVerified: boolean; token: { configured: boolean; mint: string | null; decimals: number | null; tokenProgramId: string | null }; capabilities: { walletChallengeAuth: boolean; circleChat: boolean; chatRealtime: string; lending: boolean; solanaTransfers: boolean; coinGecko: 'live' | 'unavailable' } }
export const publicConfigApi = { get: () => publicRequest<PublicConfig>('config/public') }
