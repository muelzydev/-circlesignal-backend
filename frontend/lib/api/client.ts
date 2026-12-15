import { evaluateApiConfig } from './config.ts'

export const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || ''
export const previewMode = process.env.NEXT_PUBLIC_PREVIEW_MODE === 'true'
export const contractIntegrated = true
export const apiConfig = evaluateApiConfig({ baseUrl: apiBaseUrl, previewMode, contractIntegrated, isProduction: process.env.NODE_ENV === 'production' })

const TOKEN_KEY = 'circlesignal.session.token'
export function getSessionToken(): string | null {
  if (typeof window === 'undefined') return null
  return window.sessionStorage.getItem(TOKEN_KEY)
}
export function setSessionToken(token: string | null): void {
  if (typeof window === 'undefined') return
  if (token) window.sessionStorage.setItem(TOKEN_KEY, token)
  else window.sessionStorage.removeItem(TOKEN_KEY)
}

export class ApiRequestError extends Error {
  readonly status: number
  readonly code: string
  readonly body?: unknown
  constructor(status: number, code: string, message: string, body?: unknown) {
    super(message); this.name = 'ApiRequestError'; this.status = status; this.code = code; this.body = body
  }
}

export function endpoint(path: string): string {
  const root = apiBaseUrl.replace(/\/+$/, '').replace(/\/api\/v1$/i, '')
  return `${root}/api/v1/${path.replace(/^\/+/, '').replace(/^api\/v1\//i, '')}`
}

export async function request<T>(path: string, options: { method?: string; body?: unknown; auth?: boolean; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
  if (!apiConfig.baseUrl || apiConfig.mode !== 'ready') throw new ApiRequestError(0, 'API_UNAVAILABLE', apiConfig.issues.join(' ') || 'The backend is not configured.')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), options.timeoutMs ?? 15000)
  const abort = () => controller.abort(options.signal?.reason)
  options.signal?.addEventListener('abort', abort, { once: true })
  try {
    const token = options.auth === false ? null : getSessionToken()
    const response = await fetch(endpoint(path), {
      method: options.method ?? 'GET',
      headers: { ...(options.body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'omit', cache: 'no-store', signal: controller.signal,
    })
    if (response.status === 204) return undefined as T
    const contentType = response.headers.get('content-type') ?? ''
    const payload: unknown = contentType.includes('json') ? await response.json() : await response.text()
    if (!response.ok) {
      const object = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {}
      const wrapped = object.error && typeof object.error === 'object' ? object.error as Record<string, unknown> : null
      const code = String(wrapped?.code ?? object.status ?? `HTTP_${response.status}`)
      const message = String(wrapped?.message ?? object.message ?? `Backend request failed (${response.status}).`)
      if (response.status === 401 && typeof window !== 'undefined') { setSessionToken(null); window.dispatchEvent(new Event('circlesignal:session-expired')) }
      throw new ApiRequestError(response.status, code, message, payload)
    }
    return payload as T
  } catch (error) {
    if (error instanceof ApiRequestError) throw error
    if (controller.signal.aborted) throw new ApiRequestError(0, 'REQUEST_TIMEOUT', 'The backend request timed out. Check your connection and try again.')
    throw new ApiRequestError(0, 'NETWORK_ERROR', 'Could not reach the backend. Check the API address, backend status and CORS settings.')
  } finally {
    clearTimeout(timeout); options.signal?.removeEventListener('abort', abort)
  }
}

export async function publicRequest<T>(path: string): Promise<T> { return request<T>(path, { auth: false }) }
