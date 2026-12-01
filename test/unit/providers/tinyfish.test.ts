import { SearchSuite, AuthenticationError, ConfigurationError, InvalidRequestError, ProviderUnavailableError, QuotaExceededError, RateLimitError, SearchAbortedError, SearchTimeoutError } from '../../../src/index.js'
import { tinyfishResponse, tinyfishFetchResponse } from '../../fixtures/tinyfish.js'

const search = { provider: 'tinyfish', query: 'example & test' } as const
const page = { provider: 'tinyfish', url: 'https://example.com/article' } as const
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
const config = { tinyfish: { apiKey: 'tinyfish-example' } }

afterEach(() => vi.unstubAllEnvs())

test('maps one search page, filters, options, results and local limit', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(json(tinyfishResponse))
  const client = new SearchSuite({ fetch, providers: config })
  const response = await client.search({ ...search, maxResults: 1, includeDomains: ['EXAMPLE.com'], excludeDomains: ['example.org'], timeRange: 'week', providerOptions: { purpose: 'Find examples', location: 'US', language: 'en', page: 2, domainType: 'news' } })
  const [url, init] = fetch.mock.calls[0]!
  expect(new URL(String(url)).origin).toBe('https://api.search.tinyfish.ai')
  expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({ query: search.query, purpose: 'Find examples', location: 'US', language: 'en', page: '2', domain_type: 'news', include_domains: 'example.com', exclude_domains: 'example.org', recency_minutes: '10080' })
  expect(init).toMatchObject({ method: 'GET', headers: { 'X-API-Key': 'tinyfish-example' }, signal: expect.any(AbortSignal) })
  expect(response).toMatchObject({ provider: 'tinyfish', engine: 'tinyfish:web', results: [{ title: 'Example', url: page.url, snippet: 'Example snippet', publishedAt: '2026-01-01T00:00:00.000Z' }] })
  expect(response.results).toHaveLength(1)
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('clamps one page locally, drops invalid URLs, and rejects malformed responses', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(json(tinyfishResponse)).mockResolvedValueOnce(json({ unexpected: true }))
  const onWarning = vi.fn()
  const client = new SearchSuite({ fetch, providers: config, onWarning })
  const response = await client.search({ ...search, maxResults: 20 })
  expect(response.results.map((result) => result.title)).toEqual(['Example', 'example.org'])
  expect(onWarning).toHaveBeenCalledWith(expect.objectContaining({ code: 'PROVIDER_LIMIT', parameter: 'maxResults' }))
  expect(fetch).toHaveBeenCalledTimes(1)
  await expect(client.search(search)).rejects.toBeInstanceOf(ProviderUnavailableError)
})

test('uses env authentication and independent endpoint overrides', async () => {
  vi.stubEnv('TINYFISH_API_KEY', 'env-key')
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => json(tinyfishResponse))
  const client = new SearchSuite({ fetch, providers: { tinyfish: { baseUrl: 'https://search.example/api', fetchBaseUrl: 'https://fetch.example/api' } } })
  await client.search({ engine: 'tinyfish:web', query: 'test' })
  expect(fetch).toHaveBeenCalledWith('https://search.example/api?query=test', expect.objectContaining({ headers: { 'X-API-Key': 'env-key' } }))
  fetch.mockResolvedValueOnce(json(tinyfishFetchResponse))
  await client.fetch(page)
  expect(fetch).toHaveBeenLastCalledWith('https://fetch.example/api', expect.objectContaining({ headers: { 'X-API-Key': 'env-key', 'content-type': 'application/json' } }))
  const explicit = new SearchSuite({ fetch, providers: { tinyfish: { apiKey: 'explicit', baseUrl: 'https://search.example' } } })
  fetch.mockResolvedValueOnce(json(tinyfishFetchResponse))
  await explicit.fetch(page)
  expect(fetch).toHaveBeenLastCalledWith('https://api.fetch.tinyfish.ai', expect.objectContaining({ headers: { 'X-API-Key': 'explicit', 'content-type': 'application/json' } }))
})

test('fetch maps HTML and options while preserving the requested URL', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(json({ results: [{ url: page.url, final_url: 'https://example.org/', text: '<h1>Article</h1>', api_key: 'secret' }], errors: [] }))
  const result = await new SearchSuite({ fetch, providers: config }).fetch({ ...page, providerOptions: { format: 'html', purpose: 'Read article', ttl: 0, links: true, imageLinks: false, perUrlTimeoutMs: 5000 } })
  expect(fetch).toHaveBeenCalledWith('https://api.fetch.tinyfish.ai', expect.objectContaining({ method: 'POST', body: JSON.stringify({ urls: [page.url], format: 'html', purpose: 'Read article', links: true, image_links: false, ttl: 0, per_url_timeout_ms: 5000 }) }))
  expect(result).toMatchObject({ provider: 'tinyfish', url: page.url, statusCode: 200, body: { kind: 'html', content: '<h1>Article</h1>' }, truncated: false })
  expect(JSON.stringify(result)).not.toContain('secret')
})

test.each([['page_not_found', 404], ['timeout', 504], ['empty_content', 502]])('maps per-URL %s to %s', async (error, statusCode) => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(json({ results: [], errors: [{ url: page.url, error }] }))
  await expect(new SearchSuite({ fetch, providers: config }).fetch(page)).resolves.toMatchObject({ statusCode })
})

test('validates options before HTTP and requires a key', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = new SearchSuite({ fetch, providers: config })
  await expect(client.search({ ...search, providerOptions: { page: 11 } })).rejects.toBeInstanceOf(InvalidRequestError)
  await expect(client.search({ ...search, timeRange: 'day', providerOptions: { domainType: 'research_paper' } })).rejects.toBeInstanceOf(InvalidRequestError)
  await expect(client.fetch({ ...page, url: 'https://user:pass@example.com/' })).rejects.toBeInstanceOf(InvalidRequestError)
  await expect(client.fetch({ ...page, providerOptions: { ttl: -1 } })).rejects.toBeInstanceOf(InvalidRequestError)
  await expect(client.fetch({ ...page, providerOptions: { perUrlTimeoutMs: 110001 } })).rejects.toBeInstanceOf(InvalidRequestError)
  vi.stubEnv('TINYFISH_API_KEY', '')
  await expect(new SearchSuite({ fetch }).search(search)).rejects.toBeInstanceOf(ConfigurationError)
  expect(fetch).not.toHaveBeenCalled()
})

test.each(['search', 'fetch'] as const)('%s maps HTTP errors and distinguishes caller abort from timeout', async (operation) => {
  for (const [status, ErrorType] of [[401, AuthenticationError], [402, QuotaExceededError], [429, RateLimitError], [500, ProviderUnavailableError]] as const) {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(json({}, status))
    const client = new SearchSuite({ fetch, providers: config })
    await expect(operation === 'search' ? client.search(search) : client.fetch(page)).rejects.toBeInstanceOf(ErrorType)
  }
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
  }))
  const controller = new AbortController()
  const client = new SearchSuite({ fetch, providers: config })
  const pending = operation === 'search' ? client.search({ ...search, signal: controller.signal }) : client.fetch({ ...page, signal: controller.signal })
  const assertion = expect(pending).rejects.toBeInstanceOf(SearchAbortedError)
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
  controller.abort()
  await assertion
  const timed = new SearchSuite({ fetch, providers: config, timeoutMs: 10 })
  await expect(operation === 'search' ? timed.search(search) : timed.fetch(page)).rejects.toBeInstanceOf(SearchTimeoutError)
})
