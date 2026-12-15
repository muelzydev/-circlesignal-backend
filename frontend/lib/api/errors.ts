export type ApiErrorKind = 'contract-unavailable' | 'not-configured' | 'offline' | 'unauthenticated' | 'forbidden' | 'not-found' | 'server' | 'unknown'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number
  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

export function kindFromStatus(status: number): ApiErrorKind {
  if (status === 401) return 'unauthenticated'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not-found'
  if (status >= 500) return 'server'
  return 'unknown'
}

export function classifyError(error: unknown): ApiErrorKind {
  if (error instanceof ApiError) return error.kind
  if (error && typeof error === 'object' && 'status' in error) {
    const status = Number((error as { status: unknown }).status)
    if (status === 0) return 'offline'
    if (status === 401) return 'unauthenticated'
    if (status === 403) return 'forbidden'
    if (status === 404) return 'not-found'
    if (status >= 500) return 'server'
  }
  if (error instanceof Error && error.name === 'ContractUnavailableError') return 'contract-unavailable'
  // fetch() rejects with a TypeError when the server is unreachable or CORS blocks the response.
  if (error instanceof TypeError) return 'offline'
  return 'unknown'
}

const copy: Record<ApiErrorKind, { title: string; description: string; retryable: boolean }> = {
  'contract-unavailable': { title: 'Waiting on the backend', description: 'This feature turns on once the CircleSignal backend contract is connected. Nothing was loaded or changed.', retryable: false },
  'not-configured': { title: 'Backend not configured', description: 'The API address for this deployment has not been set up yet.', retryable: false },
  offline: { title: 'Can’t reach CircleSignal', description: 'The server could not be reached. Check your connection and try again.', retryable: true },
  unauthenticated: { title: 'Please sign in again', description: 'Your session is missing or has expired. Authenticate your wallet to continue.', retryable: false },
  forbidden: { title: 'You don’t have access', description: 'Only members of this circle can see this.', retryable: false },
  'not-found': { title: 'Not found', description: 'This item no longer exists or was never shared with you.', retryable: false },
  server: { title: 'Something went wrong on our side', description: 'The server had a problem. Please try again in a moment.', retryable: true },
  unknown: { title: 'Something went wrong', description: 'An unexpected error occurred. Please try again.', retryable: true },
}

export function describeError(error: unknown) {
  const kind = classifyError(error)
  return { kind, ...copy[kind] }
}
