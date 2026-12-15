import { requireContract } from './client'

// Operation names only. Paths, payloads and responses come from the backend contract.
export const lendingApi = {
  listRequests: requireContract,
  createRequest: requireContract,
  listOffers: requireContract,
  submitOffer: requireContract,
  selectOffer: requireContract,
  getLoan: requireContract,
  prepareFunding: requireContract,
  verifyFunding: requireContract,
  prepareRepayment: requireContract,
  verifyRepayment: requireContract,
}
