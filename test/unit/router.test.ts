import { ConfigurationError, InvalidRequestError, RateLimitError, SearchRouter, SearchRoutingError, SearchSuite, UnsupportedCapabilityError, type RoutedSearchRequest, type SearchRoute } from '../../src/index.js'
import { createProviderRegistry } from '../../src/registry.js'
import { tavilyResponse } from '../fixtures/tavily.js'
import { tinyfishResponse } from '../fixtures/tinyfish.js'

function setup(routes: readonly SearchRoute[] = [{ provider: 'tavily' }, { provider: 'tinyfish' }]) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async url => Response.json(String(url).includes('tinyfish') ? tinyfishResponse : tavilyResponse))
  const client = new SearchSuite({ fetch, providers: { tavily: { apiKey: 'test-key' }, tinyfish: { apiKey: 'test-key' }, exa: { apiKey: 'test-key' } } })
  return { router: new SearchRouter({ client, routes }), fetch, client }
}

test('construction accepts simple provider routes without credentials or adapter initialization', () => {
  const factory = vi.fn(() => { throw new Error('must not initialize') })
  const client = new SearchSuite({}, createProviderRegistry({ tavily: factory }))
  expect(() => new SearchRouter({ client, routes: [{ provider: 'tavily' }, { provider: 'exa' }] })).not.toThrow()
  expect(factory).not.toHaveBeenCalled()
})

test.each(['latest research papers', '今日新闻', 'TypeScript API docs', 'weather'])('query %s never reorders configured providers', async query => {
  const { router, fetch } = setup()
  const response = await router.search({ query })
  expect(response.routing).toMatchObject({ routeId: 'route-1', provider: 'tavily', requestCount: 1, attempts: [{ outcome: 'success' }] })
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('a single configured provider never retries, and has useful error metadata', async () => {
  const { router, fetch } = setup([{ provider: 'tavily' }])
  fetch.mockResolvedValueOnce(Response.json({}, { status: 429 }))
  await expect(router.search({ query: 'hello' })).rejects.toMatchObject({ code: 'RATE_LIMIT_ERROR', routing: { routeId: 'route-1', requestCount: 1 } })
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('empty results are a successful search and never trigger a backup', async () => {
  const { router, fetch } = setup()
  fetch.mockResolvedValueOnce(Response.json({ results: [] }))
  expect(await router.search({ query: 'no matches' })).toMatchObject({ results: [], routing: { requestCount: 1 } })
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('three routes fail over in order and always restart at primary on a new search', async () => {
  const { router, fetch } = setup([{ provider: 'tavily' }, { engine: 'tavily:fast' }, { provider: 'tinyfish' }])
  fetch.mockResolvedValueOnce(Response.json({}, { status: 429 })).mockResolvedValueOnce(Response.json({}, { status: 503 }))
  const result = await router.search({ query: 'hello' })
  expect(result.routing.attempts.map(a => a.routeId)).toEqual(['route-1', 'route-2', 'route-3'])
  expect(result.routing.requestCount).toBe(3)
  expect((await router.search({ query: 'other' })).routing.routeId).toBe('route-1')
  expect(fetch).toHaveBeenCalledTimes(4)
})

test('normalizes portable fields and preserves engine-specific options for the primary', async () => {
  const { router, fetch, client } = setup([{ engine: 'tavily:advanced', providerOptions: { chunksPerSource: 2 } }, { provider: 'tinyfish' }])
  const response = await router.search({ query: '  Node.js docs  ', maxResults: 2, includeDomains: ['EXAMPLE.com'], timeRange: 'month' })
  expect(response).toMatchObject({ query: 'Node.js docs', provider: 'tavily', engine: 'tavily:advanced', routing: { routeId: 'route-1' } })
  expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body))).toMatchObject({ query: 'Node.js docs', max_results: 2, search_depth: 'advanced', chunks_per_source: 2, include_domains: ['example.com'], time_range: 'month' })
  expect(await client.search({ provider: 'tavily', query: 'hello' })).not.toHaveProperty('routing')
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('uses the backup options rather than leaking primary options into it', async () => {
  const { router, fetch } = setup([{ provider: 'tavily', providerOptions: { searchDepth: 'advanced', chunksPerSource: 2 } }, { provider: 'tinyfish', providerOptions: { domainType: 'research_paper' } }])
  fetch.mockResolvedValueOnce(Response.json({}, { status: 429 }))
  const result = await router.search({ query: 'papers', maxResults: 1 })
  expect(result.routing.routeId).toBe('route-2')
  const params = Object.fromEntries(new URL(String(fetch.mock.calls[1]![0])).searchParams)
  expect(params).toMatchObject({ query: 'papers', domain_type: 'research_paper' })
  expect(params).not.toHaveProperty('chunksPerSource')
})

test('route configuration is snapshotted', async () => {
  const providerOptions = { searchDepth: 'basic' as const, includeAnswer: true }
  const route = { id: 'first', provider: 'tavily' as const, providerOptions }
  const routes: SearchRoute[] = [route, { provider: 'tinyfish' }]
  const { router, fetch } = setup(routes)
  route.id = 'mutated'; providerOptions.includeAnswer = false; routes.reverse()
  expect((await router.search({ query: 'hello' })).routing.routeId).toBe('first')
  expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body))).toMatchObject({ include_answer: true })
})

test.each([
  [], new Array(1), Array.from({ length: 9 }, () => ({ provider: 'tavily' })),
  [{ id: ' ', provider: 'tavily' }], [{ id: null, provider: 'tavily' }],
  [{ provider: 'unknown' }], [{ engine: 'tavily:invalid' }],
  [{ engine: 'tavily:basic', provider: 'tavily' }], [{ id: 'missing' }],
  [{ provider: 'tavily', providerOptions: [] }], [{ provider: 'tavily', providerOptions: { searchDepth: 'bad' } }],
  [{ provider: 'tavily', when: {} }], [{ provider: 'exa', enabled: false }],
  [{ id: 'x', provider: 'tavily' }, { id: 'x', provider: 'tinyfish' }],
  [{ provider: 'tavily' }, { id: 'route-1', provider: 'tinyfish' }],
].map(invalid => ({ invalid })))('rejects invalid route configuration %#', ({ invalid }) => {
  expect(() => setup(invalid as unknown as SearchRoute[])).toThrow(ConfigurationError)
})

test('invalid routed requests fail before upstream calls', async () => {
  const { router, fetch } = setup()
  for (const request of [{ query: ' ' }, { query: 'test', intent: 'research' }, { query: 'test', provider: 'exa' }, { query: 'test', provider: undefined }, { query: 'test', engine: 'exa:auto' }, { query: 'test', providerOptions: {} }]) {
    await expect(router.search(request as RoutedSearchRequest)).rejects.toBeInstanceOf(SearchRoutingError)
  }
  expect(fetch).not.toHaveBeenCalled()
})

test('unsupported backup filters stop rather than silently broadening the search in default warn mode', async () => {
  const { router, fetch } = setup([{ provider: 'tavily' }, { provider: 'exa' }])
  fetch.mockResolvedValueOnce(Response.json({}, { status: 429 }))
  await expect(router.search({ query: 'hello', includeDomains: ['example.com'] })).rejects.toMatchObject({ code: 'UNSUPPORTED_CAPABILITY', routing: { routeId: 'route-2', requestCount: 1, attempts: [{ requestCount: 1, errorCode: 'RATE_LIMIT_ERROR' }, { requestCount: 0, errorCode: 'UNSUPPORTED_CAPABILITY' }] } })
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('direct client warn mode remains unchanged and router does not override client configuration globally', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ results: [] }))
  const client = new SearchSuite({ fetch, providers: { exa: { apiKey: 'test-key' } }, unsupportedParamMode: 'ignore' })
  const router = new SearchRouter({ client, routes: [{ provider: 'exa' }] })
  await expect(router.search({ query: 'hello', includeDomains: ['example.com'] })).rejects.toBeInstanceOf(UnsupportedCapabilityError)
  await expect(client.search({ provider: 'exa', query: 'hello', includeDomains: ['example.com'] })).resolves.toMatchObject({ results: [] })
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('adapter option validation still stops before upstream calls', async () => {
  const { router, fetch } = setup([{ provider: 'tinyfish', providerOptions: { page: 11 } }, { provider: 'tavily' }])
  await expect(router.search({ query: 'test' })).rejects.toBeInstanceOf(InvalidRequestError)
  expect(fetch).not.toHaveBeenCalled()
})

test('terminal primary error does not call an unused backup', async () => {
  const { router, fetch } = setup()
  fetch.mockResolvedValueOnce(Response.json({}, { status: 429 }))
  fetch.mockResolvedValueOnce(Response.json({}, { status: 429 }))
  await expect(router.search({ query: 'test' })).rejects.toBeInstanceOf(RateLimitError)
  expect(fetch).toHaveBeenCalledTimes(2)
})
