export type ApiMode = 'preview' | 'unconfigured' | 'misconfigured' | 'contract-pending' | 'ready'

export type ApiConfigInput = {
  baseUrl: string
  previewMode: boolean
  contractIntegrated: boolean
  isProduction: boolean
  pageProtocol?: string
  pageHostname?: string
}

export type ApiConfig = { mode: ApiMode; baseUrl: string; issues: string[] }

const LOOPBACK = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '::1'])

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK.has(hostname.toLowerCase())
}

export function evaluateApiConfig(input: ApiConfigInput): ApiConfig {
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, '')
  if (input.previewMode) return { mode: 'preview', baseUrl, issues: [] }
  if (!baseUrl) return { mode: 'unconfigured', baseUrl, issues: ['NEXT_PUBLIC_API_BASE_URL is not set.'] }

  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    return { mode: 'misconfigured', baseUrl, issues: ['NEXT_PUBLIC_API_BASE_URL must be an absolute http(s) URL.'] }
  }

  const issues: string[] = []
  if (url.protocol !== 'https:' && url.protocol !== 'http:') issues.push('NEXT_PUBLIC_API_BASE_URL must use http or https.')
  if (input.isProduction && url.protocol === 'http:' && !isLoopbackHost(url.hostname)) issues.push('Production builds must call the API over https.')
  if (input.pageProtocol === 'https:' && url.protocol === 'http:') issues.push('An https page cannot call an http API (mixed content is blocked by browsers).')
  if (isLoopbackHost(url.hostname) && (input.isProduction || (input.pageHostname && !isLoopbackHost(input.pageHostname)))) {
    issues.push(`${url.hostname} resolves to each visitor's own device, not the backend server.`)
  }
  if (issues.length) return { mode: 'misconfigured', baseUrl, issues }
  if (!input.contractIntegrated) return { mode: 'contract-pending', baseUrl, issues: ['The backend API contract has not been integrated yet.'] }
  return { mode: 'ready', baseUrl, issues: [] }
}
