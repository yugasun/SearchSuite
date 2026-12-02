import { SearchSuite } from './client.js'
import { ConfigurationError, SearchAbortedError, SearchRoutingError, SearchSuiteError, SearchTimeoutError, type SearchErrorCode } from './errors.js'
import { clientTimeout, routedSearch } from './internal/router-execution.js'
import { parseEngine, resolveProviderEngine } from './internal/engine.js'
import type { ProviderId, ProviderOptionsFor, SearchEngine, SearchOptionsFor, SearchRequest, SearchResponse } from './types.js'

type ProviderRoute = {
  [P in ProviderId]: { readonly provider: P; readonly engine?: never; readonly providerOptions?: SearchOptionsFor<P> }
}[ProviderId]
type EngineRoute = {
  [E in SearchEngine]: { readonly engine: E; readonly provider?: never; readonly providerOptions?: ProviderOptionsFor<E> }
}[SearchEngine]

/** A primary or backup route. Array order determines priority. */
export type SearchRoute = (ProviderRoute | EngineRoute) & { readonly id?: string }
export type RoutedSearchRequest = Omit<SearchRequest, 'engine' | 'providerOptions'> & {
  readonly provider?: never
  readonly engine?: never
  readonly providerOptions?: never
}

export interface RouteAttempt {
  readonly routeId: string
  readonly provider: ProviderId
  readonly engine: SearchEngine
  readonly latencyMs: number
  /** Actual fetch invocations, including zero for pre-request failures. */
  readonly requestCount: number
  readonly outcome: 'success' | 'error'
  readonly errorCode?: SearchErrorCode
}

export interface SearchExecutionOptions {
  /** Maximum attempted routes; defaults to all configured routes. */
  readonly maxAttempts?: number
  /** Optional per-attempt deadline, capped by remaining total time. */
  readonly perAttemptTimeoutMs?: number
  /** Switch providers after quota exhaustion; defaults to true. */
  readonly failoverOnQuota?: boolean
}

export interface SearchRouteDecision {
  readonly routeId: string
  readonly provider: ProviderId
  readonly engine: SearchEngine
  readonly attempts: readonly RouteAttempt[]
  readonly requestCount: number
}

export interface RoutedSearchResponse extends SearchResponse {
  readonly routing: SearchRouteDecision
}

export interface SearchRouterOptions {
  readonly client: SearchSuite
  /** One to eight routes, in priority order. Multiple routes enable failover. */
  readonly routes: readonly SearchRoute[]
  readonly execution?: SearchExecutionOptions
}

interface ResolvedRoute {
  id: string
  provider: ProviderId
  engine: SearchEngine
  providerOptions?: ProviderOptionsFor<SearchEngine>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveRoute(value: unknown, index: number): ResolvedRoute {
  if (!isRecord(value) || Object.keys(value).some(key => !['id', 'provider', 'engine', 'providerOptions'].includes(key))) {
    throw new ConfigurationError('Each route must contain only id, provider or engine, and providerOptions')
  }
  if (value.id !== undefined && (typeof value.id !== 'string' || !value.id.trim())) {
    throw new ConfigurationError('Route id must be a non-empty string')
  }
  const providerSelected = value.provider !== undefined
  const engineSelected = value.engine !== undefined
  if (providerSelected === engineSelected || (providerSelected && typeof value.provider !== 'string') || (engineSelected && typeof value.engine !== 'string')) {
    throw new ConfigurationError('Each route requires exactly one provider or engine')
  }
  if (value.providerOptions !== undefined && !isRecord(value.providerOptions)) {
    throw new ConfigurationError('Route providerOptions must be an object')
  }
  try {
    const parsed = providerSelected ? resolveProviderEngine(value.provider as string, value.providerOptions) : parseEngine(value.engine as string)
    const providerOptions = providerSelected && 'providerOptions' in parsed ? parsed.providerOptions : providerSelected ? undefined : value.providerOptions
    return {
      id: typeof value.id === 'string' ? value.id.trim() : `route-${index + 1}`,
      provider: parsed.provider,
      engine: parsed.full,
      ...(providerOptions === undefined ? {} : { providerOptions: structuredClone(providerOptions) as ProviderOptionsFor<SearchEngine> }),
    }
  } catch (cause) {
    throw new ConfigurationError('Route contains an invalid provider, engine or providerOptions', { cause })
  }
}

/** Sequential primary/backup search. No background state or health probes. */
export class SearchRouter {
  private readonly client: SearchSuite
  private readonly routes: readonly ResolvedRoute[]
  private readonly execution: SearchExecutionOptions

  constructor(options: SearchRouterOptions) {
    if (!options || !(options.client instanceof SearchSuite)) throw new ConfigurationError('SearchRouter requires a SearchSuite client')
    if (!Array.isArray(options.routes) || options.routes.length < 1 || options.routes.length > 8) throw new ConfigurationError('SearchRouter requires between one and eight routes')
    this.client = options.client
    this.routes = Array.from(options.routes, resolveRoute)
    const ids = new Set(this.routes.map(route => route.id))
    if (ids.size !== this.routes.length) throw new ConfigurationError('Route ids must be unique')
    const execution = options.execution === undefined ? {} : options.execution
    if (!isRecord(execution) || Object.keys(execution).some(key => !['maxAttempts', 'perAttemptTimeoutMs', 'failoverOnQuota'].includes(key))) {
      throw new ConfigurationError('execution must contain only maxAttempts, perAttemptTimeoutMs and failoverOnQuota')
    }
    const maxAttempts = execution.maxAttempts === undefined ? this.routes.length : execution.maxAttempts
    if (typeof maxAttempts !== 'number' || !Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 8) throw new ConfigurationError('maxAttempts must be an integer from 1 to 8')
    if (execution.perAttemptTimeoutMs !== undefined && (typeof execution.perAttemptTimeoutMs !== 'number' || !Number.isFinite(execution.perAttemptTimeoutMs) || execution.perAttemptTimeoutMs <= 0)) throw new ConfigurationError('perAttemptTimeoutMs must be a positive finite number')
    if (execution.failoverOnQuota !== undefined && typeof execution.failoverOnQuota !== 'boolean') throw new ConfigurationError('failoverOnQuota must be a boolean')
    this.execution = { ...execution }
  }

  async search(request: RoutedSearchRequest): Promise<RoutedSearchResponse> {
    if (!isRecord(request)) throw new SearchRoutingError('A routed search request is required')
    if (request.signal?.aborted) throw new SearchAbortedError()
    if (typeof request.query !== 'string' || !request.query.trim()) throw new SearchRoutingError('A non-empty query is required')
    if ('provider' in request || 'engine' in request || 'providerOptions' in request || 'intent' in request) throw new SearchRoutingError('Configure provider, engine and providerOptions on routes, not routed requests')
    const totalTimeout = request.timeoutMs === undefined ? this.client[clientTimeout]() : request.timeoutMs
    if (typeof totalTimeout !== 'number' || !Number.isFinite(totalTimeout) || totalTimeout <= 0) throw new ConfigurationError('timeoutMs must be a positive finite number')
    const deadline = performance.now() + totalTimeout
    const attempts: RouteAttempt[] = []
    let requestCount = 0
    const trace = (route: ResolvedRoute): SearchRouteDecision => ({ routeId: route.id, provider: route.provider, engine: route.engine, attempts: [...attempts], requestCount })
    const tracedError = (error: unknown, route: ResolvedRoute): unknown => {
      if (error instanceof SearchSuiteError) Object.defineProperty(error, 'routing', { value: trace(route), enumerable: true, configurable: true })
      return error
    }
    const eligible = this.routes.slice(0, this.execution.maxAttempts ?? this.routes.length)
    for (const [index, route] of eligible.entries()) {
      const previous = eligible[index - 1]
      if (request.signal?.aborted) throw previous ? tracedError(new SearchAbortedError(), previous) : new SearchAbortedError()
      const started = performance.now()
      const remaining = deadline - started
      if (remaining <= 0) {
        const error = new SearchTimeoutError('Routed search deadline exceeded', previous && { provider: previous.provider, engine: previous.engine })
        throw previous ? tracedError(error, previous) : error
      }
      const attemptTimeout = Math.min(this.execution.perAttemptTimeoutMs ?? remaining / (eligible.length - index), remaining)
      const attemptDeadline = started + attemptTimeout
      let attemptRequests = 0
      try {
        const response = await this.client[routedSearch]({
          ...request,
          engine: route.engine,
          ...(route.providerOptions === undefined ? {} : { providerOptions: structuredClone(route.providerOptions) }),
          timeoutMs: attemptTimeout,
        }, () => { requestCount++; attemptRequests++ })
        if (request.signal?.aborted) throw new SearchAbortedError()
        if (performance.now() >= attemptDeadline) throw new SearchTimeoutError('Routed search attempt deadline exceeded', { provider: route.provider, engine: route.engine })
        attempts.push({ routeId: route.id, provider: route.provider, engine: route.engine, outcome: 'success', latencyMs: Math.max(0, Math.round(performance.now() - started)), requestCount: attemptRequests })
        return { ...response, routing: trace(route) }
      } catch (caught) {
        const ended = performance.now()
        const error = request.signal?.aborted && !(caught instanceof SearchAbortedError) ? new SearchAbortedError()
          : ended >= attemptDeadline && !(caught instanceof SearchAbortedError) && !(caught instanceof SearchTimeoutError)
            ? new SearchTimeoutError('Routed search attempt deadline exceeded', { provider: route.provider, engine: route.engine, cause: caught })
            : caught
        attempts.push({ routeId: route.id, provider: route.provider, engine: route.engine, outcome: 'error', latencyMs: Math.max(0, Math.round(ended - started)), requestCount: attemptRequests, ...(error instanceof SearchSuiteError ? { errorCode: error.code } : {}) })
        if (error instanceof SearchAbortedError) throw tracedError(error, route)
        if (ended >= deadline) throw tracedError(error instanceof SearchTimeoutError ? error : new SearchTimeoutError('Routed search deadline exceeded', { provider: route.provider, engine: route.engine, cause: error }), route)
        const failover = error instanceof SearchSuiteError && (
          error.code === 'RATE_LIMIT_ERROR' || error.code === 'SEARCH_TIMEOUT'
          || (error.code === 'PROVIDER_UNAVAILABLE' && error.retryable)
          || (error.code === 'QUOTA_EXCEEDED' && this.execution.failoverOnQuota !== false)
        )
        if (!failover || index === eligible.length - 1) throw tracedError(error, route)
      }
    }
    throw new SearchRoutingError('No search route was attempted')
  }
}
