import { requireContract } from './client'

// Operation names only. Paths, payloads and responses come from the backend contract.
export const circlesApi = {
  list: requireContract,
  get: requireContract,
  create: requireContract,
  join: requireContract,
  invite: requireContract,
  listInvitations: requireContract,
  respondToInvitation: requireContract,
}
