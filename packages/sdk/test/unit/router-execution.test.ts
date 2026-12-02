import {
  AuthenticationError, ConfigurationError, InvalidRequestError, ProviderUnavailableError,
  QuotaExceededError, RateLimitError, SearchAbortedError, SearchRouter, SearchSuite,
  SearchTimeoutError,
  type SearchSuiteError, type SearchExecutionOptions, type SearchRoute,
} from '../../src/index.js'
import { createProviderRegistry } from '../../src/registry.js'
import { createTavilyProvider } from '../../src/providers/tavily.js'
import { createTinyFishProvider } from '../../src/providers/tinyfish.js'
import { tavilyResponse } from '../fixtures/tavily.js'
import { tinyfishResponse } from '../fixtures/tinyfish.js'

const routes = [
  { id: 'primary', provider: 'tavily' },
  { id: 'backup', provider: 'tinyfish' },
] as const satisfies readonly SearchRoute[]

function setup(execution: SearchExecutionOptions | undefined = undefined, configuredRoutes: readonly SearchRoute[] = routes, timeoutMs = 1000) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async url => Response.json(String(url).includes('tinyfish') ? tinyfishResponse : tavilyResponse))
  const client = new SearchSuite({ fetch, timeoutMs, providers: { tavily: { apiKey: 'test-key' }, tinyfish: { apiKey: 'test-key' } } }, createProviderRegistry({ tavily: createTavilyProvider, tinyfish: createTinyFishProvider }))
  return { fetch, client, router: new SearchRouter({ client, routes: configuredRoutes, ...(execution === undefined ? {} : { execution }) }) }
}

const pendingFetch: typeof globalThis.fetch = async (_url, init) => new Promise((_resolve, reject) => {
  if (init?.signal?.aborted) reject(init.signal.reason)
  else init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
})
afterEach(() => vi.useRealTimers())

test.each([429, 500, 503, 408])('fails over HTTP %s in declared order and reports the successful route', async status => {
  const { router, fetch } = setup()
  fetch.mockResolvedValueOnce(Response.json({}, { status }))
  const result = await router.search({ query: 'hello' })
  expect(result.provider).toBe('tinyfish')
  expect(result.routing).toMatchObject({ routeId: 'backup', requestCount: 2, attempts: [
    { routeId: 'primary', outcome: 'error', requestCount: 1 },
    { routeId: 'backup', outcome: 'success', requestCount: 1 },
  ] })
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('fails over network failures and keeps the normalized response contract', async () => {
  const { router, fetch } = setup()
  fetch.mockRejectedValueOnce(new TypeError('network disconnected'))
  const result = await router.search({ query: ' hello ', maxResults: 1 })
  expect(result).toMatchObject({ query: 'hello', engine: 'tinyfish:web', routing: { attempts: [{ errorCode: 'PROVIDER_UNAVAILABLE' }, { outcome: 'success' }] } })
  expect(result.results).toHaveLength(1)
})

test.each([[401, AuthenticationError], [403, AuthenticationError], [400, InvalidRequestError], [422, InvalidRequestError], [404, ProviderUnavailableError]] as const)('stops on terminal HTTP %s and preserves the error class/context', async (status, ErrorType) => {
  const { router, fetch } = setup()
  fetch.mockResolvedValueOnce(Response.json({}, { status }))
  const error = await router.search({ query: 'hello' }).catch(error => error as SearchSuiteError)
  expect(error).toBeInstanceOf(ErrorType)
  expect(error).toMatchObject({ provider: 'tavily', statusCode: status, routing: { routeId: 'primary', requestCount: 1, attempts: [{ outcome: 'error' }] } })
  expect(fetch).toHaveBeenCalledTimes(1)
})

test.each([true, false])('quota failover is explicitly configurable (%s)', async failoverOnQuota => {
  const selected = [
    { id: 'quota', provider: 'tinyfish' },
    { id: 'backup', provider: 'tavily' },
  ] as const
  const { router, fetch } = setup({ maxAttempts: 2, failoverOnQuota }, selected)
  fetch.mockResolvedValueOnce(Response.json({}, { status: 402 }))
  if (failoverOnQuota) expect((await router.search({ query: 'hello' })).routing.requestCount).toBe(2)
  else await expect(router.search({ query: 'hello' })).rejects.toBeInstanceOf(QuotaExceededError)
  expect(fetch).toHaveBeenCalledTimes(failoverOnQuota ? 2 : 1)
})

test('does not retry a route and propagates the last error with complete trace when candidates are exhausted', async () => {
  const { router, fetch } = setup({ maxAttempts: 8 })
  // Return a fresh body for each invocation.
  fetch.mockImplementation(async () => Response.json({}, { status: 429 }))
  const error = await router.search({ query: 'hello' }).catch(error => error as SearchSuiteError)
  expect(error).toBeInstanceOf(RateLimitError)
  expect(error.provider).toBe('tinyfish')
  expect(error.routing).toMatchObject({ routeId: 'backup', requestCount: 2 })
  expect(error.routing?.attempts?.map((attempt: { routeId: string }) => attempt.routeId)).toEqual(['primary', 'backup'])
  expect((error as SearchSuiteError).toJSON()).toMatchObject({ routing: { requestCount: 2 } })
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('maxAttempts 1 disables backup attempts', async () => {
  const { router, fetch } = setup({ maxAttempts: 1 })
  fetch.mockResolvedValueOnce(Response.json({}, { status: 503 }))
  await expect(router.search({ query: 'hello' })).rejects.toBeInstanceOf(ProviderUnavailableError)
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('first-attempt success skips backups, and separate modes of the same provider remain distinct candidates', async () => {
  const { router, fetch } = setup({ maxAttempts: 2 }, [
    { id: 'fast', engine: 'tavily:fast' },
    { id: 'basic', engine: 'tavily:basic' },
  ])
  expect((await router.search({ query: 'hello' })).routing.attempts).toHaveLength(1)
  fetch.mockResolvedValueOnce(Response.json({}, { status: 429 }))
  const result = await router.search({ query: 'hello' })
  expect(result.engine).toBe('tavily:basic')
  expect(result.routing.attempts?.map(a => a.routeId)).toEqual(['fast', 'basic'])
  expect(fetch).toHaveBeenCalledTimes(3)
})

test('local validation failures count zero upstream requests and never fail over', async () => {
  const { router, fetch } = setup()
  const error = await router.search({ query: 'hello', maxResults: 0 }).catch(error => error as SearchSuiteError)
  expect(error).toBeInstanceOf(InvalidRequestError)
  expect(error.routing).toMatchObject({ requestCount: 0, attempts: [{ outcome: 'error', requestCount: 0 }] })
  expect(fetch).not.toHaveBeenCalled()
  const missing = new SearchRouter({ client: new SearchSuite(), routes: [{ id: 'missing', provider: 'tavily' }], execution: { maxAttempts: 2 } })
  vi.stubEnv('TAVILY_API_KEY', '')
  await expect(missing.search({ query: 'hello' })).rejects.toBeInstanceOf(ConfigurationError)
  vi.unstubAllEnvs()
})

test('strict unsupported capabilities stop before HTTP and do not switch provider', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = new SearchSuite({ fetch, unsupportedParamMode: 'strict', providers: { exa: { apiKey: 'test-key' } } })
  const router = new SearchRouter({ client, execution: { maxAttempts: 2 }, routes: [
    { id: 'exa', provider: 'exa' }, { id: 'backup', provider: 'tavily' },
  ] })
  await expect(router.search({ query: 'hello', includeDomains: ['example.com'] })).rejects.toMatchObject({ code: 'UNSUPPORTED_CAPABILITY', routing: { requestCount: 0 } })
  expect(fetch).not.toHaveBeenCalled()
})

test.each([null, [], { maxAttempts: 0 }, { maxAttempts: 9 }, { maxAttempts: 1.5 }, { maxAttempts: '2' }, { maxAttempts: null }, { perAttemptTimeoutMs: 0 }, { perAttemptTimeoutMs: Infinity }, { failoverOnQuota: 'yes' }, { maxAttempt: 2 }])('rejects invalid execution options %#', execution => {
  expect(() => setup(execution as SearchExecutionOptions)).toThrow(ConfigurationError)
})

test('per-attempt timeout triggers failover while preserving total budget and error classification', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const { router, fetch } = setup({ maxAttempts: 2, perAttemptTimeoutMs: 20 }, routes, 100)
  fetch.mockImplementationOnce(pendingFetch)
  const pending = router.search({ query: 'hello' })
  await vi.advanceTimersByTimeAsync(20)
  const response = await pending
  expect(response.routing).toMatchObject({ requestCount: 2, attempts: [{ errorCode: 'SEARCH_TIMEOUT' }, { outcome: 'success' }] })
  expect(vi.getTimerCount()).toBe(0)
})

test('default attempt budgets divide remaining time amongst remaining routes', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const { router, fetch } = setup({ maxAttempts: 2 }, routes, 20)
  fetch.mockImplementationOnce(pendingFetch)
  const pending = router.search({ query: 'hello', timeoutMs: 100 })
  await vi.advanceTimersByTimeAsync(50)
  const response = await pending
  expect(response.routing).toMatchObject({ requestCount: 2, attempts: [{ latencyMs: 50, errorCode: 'SEARCH_TIMEOUT' }, { outcome: 'success' }] })
  expect(vi.getTimerCount()).toBe(0)
})

test('total deadline is shared across attempts and stops further requests with SearchTimeoutError', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const { router, fetch } = setup({ maxAttempts: 3, perAttemptTimeoutMs: 20 }, [
    { id: 'one', engine: 'tavily:fast' },
    { id: 'two', engine: 'tavily:basic' },
    { id: 'three', provider: 'tinyfish' },
  ])
  fetch.mockImplementation(pendingFetch)
  const assertion = expect(router.search({ query: 'hello', timeoutMs: 30 })).rejects.toMatchObject({ code: 'SEARCH_TIMEOUT', routing: { routeId: 'two', requestCount: 2, attempts: [
    { latencyMs: 20, errorCode: 'SEARCH_TIMEOUT' }, { latencyMs: 10, errorCode: 'SEARCH_TIMEOUT' },
  ] } })
  await vi.advanceTimersByTimeAsync(30)
  await assertion
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

test('caller abort during an attempt stops the entire loop and preserves cancellation type', async () => {
  const { router, fetch } = setup()
  fetch.mockImplementation(pendingFetch)
  const controller = new AbortController()
  const pending = router.search({ query: 'hello', signal: controller.signal })
  const assertion = expect(pending).rejects.toMatchObject({ code: 'SEARCH_ABORTED', routing: { requestCount: 1 } })
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  controller.abort()
  await assertion
  expect(fetch).toHaveBeenCalledTimes(1)
  await expect(router.search({ query: 'hello', signal: AbortSignal.abort() })).rejects.toBeInstanceOf(SearchAbortedError)
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('concurrent searches keep request counters and cached adapters isolated', async () => {
  const { router, fetch } = setup()
  fetch.mockImplementation(async (url, init) => {
    if (!String(url).includes('tinyfish') && String(init?.body).includes('failover')) return Response.json({}, { status: 429 })
    return Response.json(String(url).includes('tinyfish') ? tinyfishResponse : tavilyResponse)
  })
  const [fallback, success] = await Promise.all([router.search({ query: 'failover' }), router.search({ query: 'success' })])
  expect(fallback.routing.requestCount).toBe(2)
  expect(success.routing.requestCount).toBe(1)
  expect(fetch).toHaveBeenCalledTimes(3)
})

test('cached providers using their factory fetch count each concurrent execution separately', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({}))
  const client = new SearchSuite({ fetch }, createProviderRegistry({ tavily: context => ({
    id: 'tavily',
    capabilities: { includeDomains: false, excludeDomains: false, timeRange: false, content: false, score: false },
    async search(request) {
      await context.fetch('https://example.com/')
      return { provider: 'tavily', engine: request.engine, query: request.query, results: [], latencyMs: 0 }
    },
  }) }))
  const router = new SearchRouter({ client, execution: { maxAttempts: 1 }, routes: [{ id: 'cached', provider: 'tavily' }] })
  const responses = await Promise.all([router.search({ query: 'one' }), router.search({ query: 'two' })])
  expect(responses.map(response => response.routing.requestCount)).toEqual([1, 1])
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('core per-call timeout overrides both provider-first and engine calls without changing the client default', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const { client, fetch } = setup({}, routes, 100)
  fetch.mockImplementation(pendingFetch)
  const first = expect(client.search({ provider: 'tavily', query: 'hello', timeoutMs: 10 })).rejects.toBeInstanceOf(SearchTimeoutError)
  await vi.advanceTimersByTimeAsync(10); await first
  const second = expect(client.search({ engine: 'tavily:basic', query: 'hello', timeoutMs: 20 })).rejects.toBeInstanceOf(SearchTimeoutError)
  await vi.advanceTimersByTimeAsync(20); await second
  let settled = false
  const third = client.search({ provider: 'tavily', query: 'hello' }).catch(error => { settled = true; return error })
  await vi.advanceTimersByTimeAsync(99); expect(settled).toBe(false)
  await vi.advanceTimersByTimeAsync(1); expect(await third).toBeInstanceOf(SearchTimeoutError)
  expect(vi.getTimerCount()).toBe(0)
})

test('raw abort rejections from injected providers keep timeout and caller cancellation distinct', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const client = new SearchSuite({}, createProviderRegistry({ tavily: () => ({
    id: 'tavily',
    capabilities: { includeDomains: false, excludeDomains: false, timeRange: false, content: false, score: false },
    search: async (_request, context) => new Promise<never>((_resolve, reject) => {
      context.signal.addEventListener('abort', () => reject(context.signal.reason), { once: true })
    }),
  }) }))
  const timeout = expect(client.search({ provider: 'tavily', query: 'hello', timeoutMs: 10 })).rejects.toBeInstanceOf(SearchTimeoutError)
  await vi.advanceTimersByTimeAsync(10); await timeout
  const controller = new AbortController()
  const aborted = expect(client.search({ provider: 'tavily', query: 'hello', signal: controller.signal })).rejects.toBeInstanceOf(SearchAbortedError)
  await vi.advanceTimersByTimeAsync(0)
  controller.abort(); await aborted
  expect(vi.getTimerCount()).toBe(0)
})

test('nested direct searches do not inflate the routed attempt request count', async () => {
  const { client, router, fetch } = setup()
  fetch.mockImplementationOnce(async () => {
    await client.search({ provider: 'tavily', query: 'nested' })
    return Response.json(tavilyResponse)
  })
  const response = await router.search({ query: 'outer' })
  expect(response.routing).toMatchObject({ requestCount: 1, attempts: [{ requestCount: 1 }] })
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('late attempt completion triggers failover even if its timeout callback has not run', async () => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  try {
    const { router, fetch } = setup({ perAttemptTimeoutMs: 20 })
    fetch.mockImplementationOnce(async () => {
      clock.mockReturnValue(25)
      return Response.json(tavilyResponse)
    })
    const response = await router.search({ query: 'hello' })
    expect(response.routing).toMatchObject({ routeId: 'backup', attempts: [{ errorCode: 'SEARCH_TIMEOUT' }, { outcome: 'success' }] })
  } finally {
    clock.mockRestore()
  }
})

test('deadline errors report the same error code on the terminating attempt', async () => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
  try {
    const { router, fetch } = setup()
    fetch.mockImplementationOnce(async () => {
      clock.mockReturnValue(30)
      return Response.json({}, { status: 401 })
    })
    await expect(router.search({ query: 'hello', timeoutMs: 30 })).rejects.toMatchObject({
      code: 'SEARCH_TIMEOUT', routing: { routeId: 'primary', requestCount: 1, attempts: [{ errorCode: 'SEARCH_TIMEOUT' }] },
    })
  } finally {
    clock.mockRestore()
  }
})

test('timeouts exceeding the Node timer limit do not expire immediately', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  const { client, fetch } = setup()
  fetch.mockImplementationOnce(async () => {
    await new Promise(resolve => setTimeout(resolve, 10))
    return Response.json(tavilyResponse)
  })
  const pending = client.search({ provider: 'tavily', query: 'hello', timeoutMs: 2_147_483_648 })
  await vi.advanceTimersByTimeAsync(10)
  await expect(pending).resolves.toMatchObject({ provider: 'tavily' })
  expect(vi.getTimerCount()).toBe(0)
})

test.each([0, -1, NaN, Infinity])('rejects invalid per-call timeout %s before HTTP', async timeoutMs => {
  const { client, router, fetch } = setup()
  await expect(client.search({ provider: 'tavily', query: 'hello', timeoutMs })).rejects.toBeInstanceOf(ConfigurationError)
  await expect(router.search({ query: 'hello', timeoutMs })).rejects.toBeInstanceOf(ConfigurationError)
  expect(fetch).not.toHaveBeenCalled()
})
