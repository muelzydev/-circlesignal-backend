import { evaluateApiConfig } from './config'

export const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || ''
export const previewMode = process.env.NEXT_PUBLIC_PREVIEW_MODE === 'true'

/**
 * Flip to true only after the authoritative backend contract (API_CONTRACT.md, openapi.yaml,
 * frontend-integration.md and the TypeScript API types) has been integrated into lib/api/*.
 */
export const contractIntegrated = false

export const apiConfig = evaluateApiConfig({
  baseUrl: apiBaseUrl,
  previewMode,
  contractIntegrated,
  isProduction: process.env.NODE_ENV === 'production',
})

export class ContractUnavailableError extends Error {
  constructor() {
    super('The backend API contract has not been provided. This action is unavailable.')
    this.name = 'ContractUnavailableError'
  }
}

// Endpoints and response schemas must be supplied by the backend contract before requests are made.
export function requireContract(..._args: unknown[]): never {
  throw new ContractUnavailableError()
}
