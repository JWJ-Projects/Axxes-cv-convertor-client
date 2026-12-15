export type AccessLevel = 'user' | 'publisher' | 'administrator'
export type Tokens = Record<AccessLevel, string>

const headers: Record<AccessLevel, string> = {
  user: 'API_USER_TOKEN',
  publisher: 'API_PUBLISHER_TOKEN',
  administrator: 'API_ADMINISTRATOR_TOKEN',
}

export async function apiRequest(
  base: string,
  tokens: Tokens,
  level: AccessLevel,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  if (!tokens[level].trim()) throw new Error(`Enter the ${level} token in Connection first.`)
  const url = `${base.trim().replace(/\/+$/, '')}${path}`
  const requestHeaders = new Headers(init.headers)
  requestHeaders.set(headers[level], tokens[level].trim())
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      headers: requestHeaders,
      signal: AbortSignal.timeout(60_000),
    })
  } catch (error) {
    throw new Error(`Cannot reach the API. Check the URL, backend, and proxy/CORS settings. ${error instanceof Error ? error.message : ''}`)
  }
  if (!response.ok) {
    const text = await response.text()
    throw new Error(`HTTP ${response.status}: ${text || response.statusText}`)
  }
  return response
}
