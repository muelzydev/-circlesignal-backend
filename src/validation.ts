import { z } from 'zod'

const walletAddress=z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
export const authChallengeSchema=z.object({walletAddress}).strict()
export const authVerifySchema=z.object({walletAddress,nonce:z.string().min(20).max(128),signature:z.string().min(80).max(100)}).strict()
export const profileSchema=z.object({displayName:z.string().trim().min(1).max(60).optional(),avatarUrl:z.union([z.string().url().refine(v=>v.startsWith('https://')),z.null()]).optional()}).strict()
export const circleCreateSchema=z.object({name:z.string().trim().min(2).max(80),description:z.string().max(1000).optional()}).strict()
export const invitationSchema=z.object({expiresInHours:z.number().int().min(1).max(720).optional(),maxUses:z.number().int().min(1).max(100).optional()}).strict()
export const messageSchema=z.object({clientMessageId:z.string().uuid(),content:z.string().trim().min(1).max(4000)}).strict()
export const loanRequestSchema=z.object({amountRaw:z.string().regex(/^[1-9]\d{0,19}$/),tokenMint:z.string().min(32).max(44),mintDecimals:z.number().int().min(0).max(18),dueAt:z.string().datetime({offset:true}),description:z.string().max(1000).optional()}).strict()
export const offerSchema=z.object({amountRaw:z.string().regex(/^[1-9]\d{0,19}$/),proposedDueAt:z.string().datetime({offset:true})}).strict()
export const transactionVerifySchema=z.object({signature:z.string().min(80).max(100)}).strict()
export const marketShareSchema=z.object({circleId:z.string().uuid(),loanRequestId:z.string().uuid()}).strict()

export const routeBodySchemas=new Map<string,z.ZodType>([
  ['PATCH /api/v1/me',profileSchema],
  ['POST /api/v1/circles',circleCreateSchema],
  ['POST /api/v1/circles/:circleId/invitations',invitationSchema],
  ['POST /api/v1/circles/:circleId/messages',messageSchema],
  ['POST /api/v1/circles/:circleId/loan-requests',loanRequestSchema],
  ['POST /api/v1/loan-requests/:requestId/offers',offerSchema],
  ['POST /api/v1/loans/:loanId/funding/verify',transactionVerifySchema],
  ['POST /api/v1/loans/:loanId/repayment/verify',transactionVerifySchema],
  ['POST /api/v1/market-context/share',marketShareSchema],
])
export function validationMessage(error:z.ZodError){return error.issues.map(issue=>`${issue.path.join('.')||'body'}: ${issue.message}`).join('; ')}
