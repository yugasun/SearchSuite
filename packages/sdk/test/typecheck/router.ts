import {
  SearchRouter,
  SearchSuite,
  type RoutedSearchResponse,
  type SearchRoute,
  type SearchRouteDecision,
  type SearchResponse,
  type RouteAttempt,
  type SearchExecutionOptions,
} from '../../src/index.js'

const client = new SearchSuite()
const routes = [
  { id: 'research', provider: 'exa', providerOptions: { searchType: 'neural', highlightsPerUrl: 2 } },
  { id: 'technical', engine: 'tavily:advanced', providerOptions: { chunksPerSource: 2 } },
  { provider: 'anysearch' },
] as const satisfies readonly SearchRoute[]
const router = new SearchRouter({ client, routes })
const response: RoutedSearchResponse = await router.search({ query: 'paper', maxResults: 2 })
const normalized: SearchResponse = response
const decision: SearchRouteDecision = response.routing
void decision
void normalized

// @ts-expect-error invalid provider ID
const invalidProvider: SearchRoute = { id: 'unknown', provider: 'auto' }
// @ts-expect-error invalid engine mode
const invalidEngine: SearchRoute = { id: 'unknown', engine: 'exa:fast' }
// @ts-expect-error Exa does not support Tavily options
const wrongOptions: SearchRoute = { id: 'unknown', provider: 'exa', providerOptions: { includeAnswer: true } }
// @ts-expect-error chunksPerSource requires the advanced engine
const wrongMode: SearchRoute = { id: 'unknown', engine: 'tavily:basic', providerOptions: { chunksPerSource: 2 } }
// @ts-expect-error route must choose either provider or engine
const twoSelectors: SearchRoute = { id: 'unknown', engine: 'exa:auto', provider: 'exa' }
// @ts-expect-error options belong to the configured route
await router.search({ query: 'test', providerOptions: { searchDepth: 'advanced' } })
// @ts-expect-error selector belongs to the configured route
await router.search({ query: 'test', provider: 'exa' })
// @ts-expect-error intent classification is not part of failover
await router.search({ query: 'test', intent: 'research' })
// @ts-expect-error rules are not part of failover
const obsoleteRule: SearchRoute = { provider: 'tavily', when: { intents: ['news'] } }
void obsoleteRule
void [invalidProvider, invalidEngine, wrongOptions, wrongMode, twoSelectors]

const execution: SearchExecutionOptions = { maxAttempts: 2, perAttemptTimeoutMs: 500, failoverOnQuota: false }
const bounded = new SearchRouter({ client, routes, execution })
const boundedResponse = await bounded.search({ query: 'papers', timeoutMs: 1000 })
const attempts: readonly RouteAttempt[] = boundedResponse.routing.attempts
const requestCount: number = boundedResponse.routing.requestCount
await client.search({ engine: 'exa:neural', query: 'papers', timeoutMs: 1000 })
await client.search({ provider: 'tavily', query: 'docs', timeoutMs: 1000 })
// @ts-expect-error maxAttempts must be numeric
const badExecution: SearchExecutionOptions = { maxAttempts: '2' }
// @ts-expect-error per-call deadline must be numeric
await client.search({ provider: 'tavily', query: 'docs', timeoutMs: '1000' })
// @ts-expect-error this phase does not add a per-call timeout to content fetching
await client.fetch({ provider: 'tavily', url: 'https://example.com/', timeoutMs: 1000 })
void [attempts, requestCount, badExecution]
