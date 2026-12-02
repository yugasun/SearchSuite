# API reference

SearchSuite exposes one asynchronous search operation and a small set of typed
contracts. This guide summarizes the stable public surface; use the linked
source declarations as the authority for exact TypeScript shapes.

## `SearchSuite`

```ts
import { SearchSuite } from 'searchsuite'

const client = new SearchSuite({
  providers: {
    tavily: { apiKey: process.env.TAVILY_API_KEY },
  },
  timeoutMs: 30_000,
  unsupportedParamMode: 'warn',
  onWarning: (warning) => console.warn(warning),
})
```

The constructor accepts [`SearchSuiteOptions`](../packages/sdk/src/types.ts):

| Option | Default | Purpose |
| --- | --- | --- |
| `providers` | `{}` | Explicit API keys, base URLs, and supported provider configuration. Explicit values override environment variables, which override provider defaults. |
| `timeoutMs` | `30_000` | Default end-to-end SDK deadline in milliseconds. Positive finite number; search requests may override it per call. |
| `unsupportedParamMode` | `'warn'` | Controls unsupported common search parameters: `'strict'`, `'warn'`, or `'ignore'`. |
| `onWarning` | none | Receives structured `SearchWarning` objects. |
| `fetch` | `globalThis.fetch` | Injects a Fetch-compatible implementation for tests, proxies, or controlled runtimes. |

The package uses native `fetch` and does not hold a persistent connection pool,
so there is no `close()` method.

## `search(request)`

```ts
const response = await client.search({
  provider: 'tavily',
  query: 'Typed search SDK design',
  maxResults: 5,
  includeDomains: ['typescriptlang.org'],
  timeRange: 'month',
  providerOptions: {
    includeAnswer: true,
    chunksPerSource: 2,
  },
})
```

`search<P extends ProviderId>()` returns a provider-specific
`Promise<SearchResponseFor<P>>`. The Provider selects the adapter; Provider
modes are represented by semantic `providerOptions`, not upstream endpoint
names. For example, `searchDepth` selects Tavily's search depth while the
request still uses `provider: 'tavily'`.

[`ProviderSearchRequest`](../packages/sdk/src/types.ts) contains:

- `provider`: one of `baidu`, `doubao`, `tavily`, `exa`, `serper`, `deepseek`,
  `zhipu`, `bocha`, `alibaba`, `anysearch`, or `tinyfish`.
- `query`: the search query.
- `maxResults`: requested result count; defaults to `10`.
- `includeDomains` and `excludeDomains`: optional domain filters.
- `timeRange`: `'day'`, `'week'`, `'month'`, or `'year'`.
- `providerOptions`: Provider-specific typed options such as `searchDepth` or
  `searchType`.
- `signal`: an optional caller-owned `AbortSignal`.
- `timeoutMs`: optional positive finite milliseconds, overriding the client's
  deadline for this search only. Supported on both `ProviderSearchRequest`
  (`provider`) and `SearchRequest` (`engine`); invalid values throw
  `ConfigurationError`. Omitting it uses the client timeout.

Before an adapter runs, SearchSuite trims the query and rejects a blank value.
`maxResults` must be a positive safe integer. Domains are trimmed, reduced to
lowercase hostnames, stripped of a final dot, de-duplicated, and rejected when
the same normalized hostname is both included and excluded. Provider adapters
may clamp valid values to their upstream limits and emit a warning.

TypeScript only protects typed callers. Adapters also validate
`providerOptions` at runtime and reject unknown keys or invalid values. See
[Providers](providers.md) for each Provider's options and defaults.

There is no `asearch` alias: `search()` is already asynchronous.

The older `engine: 'provider:mode'` request form remains accepted for
compatibility, but new integrations should use the Provider-first form above.

DeepSeek, Zhipu, Bocha, and Alibaba resolve to `deepseek:web`, `zhipu:web`,
`bocha:web`, and `alibaba:web`. Their typed `providerOptions` and configuration
requirements are documented in the [provider guide](providers.md#deepseek).
Alibaba requires `providers.alibaba.baseUrl` for the workspace origin; no region
or workspace is inferred from `DASHSCOPE_API_KEY`. Its `maxResults` limits the
returned source list locally, not the generated answer, token use, or search cost.

AnySearch resolves to `anysearch:web` and supports anonymous search when
`providers.anysearch.apiKey` and `ANYSEARCH_API_KEY` are unset. See the
[AnySearch provider guide](providers.md#anysearch) for its limits.
TinyFish resolves to `tinyfish:web`; see the [TinyFish guide](providers.md#tinyfish)
for search filters, content options and independent endpoint configuration.

## `fetch(request)`

```ts
const page = await client.fetch({
  provider: 'exa',
  url: 'https://example.com/article',
  providerOptions: { maxCharacters: 100_000 },
})
```

`fetch<P extends FetchProviderId>()` supports `tavily`, `exa`, `deepseek`,
`zhipu`, and `tinyfish`. The Provider adapter chooses the upstream content endpoint internally.
The response contains `provider`, the requested URL, `statusCode`, text or HTML
`body`, `truncated`, and `latencyMs`.

Fetch uses the same configured timeout, caller cancellation, injected fetch,
safe `raw` handling, and shared Provider error mapping as search. SearchSuite
does not select a Provider, retry, or fail over automatically. `SearchRouter` is
an explicit, opt-in selection layer for search only.

## `SearchRouter`

```ts
const router = new SearchRouter({
  client,
  routes: [
    { provider: 'tavily' },
    { provider: 'tinyfish' },
  ],
})
const response = await router.search({ query: 'academic papers' })
```

| Export | Purpose |
| --- | --- |
| `SearchRouterOptions` | Existing `SearchSuite` client, ordered `SearchRoute[]` (1–8 routes), and optional `execution: SearchExecutionOptions`. |
| `SearchRoute` | One typed `provider` or `engine` with corresponding optional `providerOptions`; optional unique `id`, generated as `route-1`, etc. if omitted. |
| `RoutedSearchRequest` | Common search fields including `signal` and `timeoutMs`; no engine/provider/providerOptions. |
| `SearchRouteDecision` | `routeId`, `provider`, `engine`, `attempts`, and `requestCount`. |
| `SearchExecutionOptions` | `maxAttempts?: number` (integer 1–8, default number of routes), `perAttemptTimeoutMs?: number` (positive finite), `failoverOnQuota?: boolean` (default true). |
| `RouteAttempt` | `routeId`, `provider`, `engine`, `latencyMs`, `outcome: 'success' \| 'error'`, `requestCount`, optional `errorCode: SearchErrorCode`. |
| `RoutedSearchResponse` | Normalized `SearchResponse` plus required `routing: SearchRouteDecision`. |

`search(request)` attempts routes in configured order, once per unique route ID,
up to `maxAttempts` or the available routes. Multiple routes enable sequential
failover by default; set `maxAttempts: 1` to disable backup attempts. Success,
including empty results, stops execution. Only rate limits, retryable unavailable
errors, timeouts, and quota exhaustion (unless `failoverOnQuota: false`) permit
failover. Authentication, invalid input/configuration, unsupported capabilities,
and caller cancellation stop execution.

Routed searches always use strict capability validation, independent of the
client's configured capability policy. Unsupported capabilities stop before an
upstream request is made for that attempt.

The total budget is `request.timeoutMs ?? client timeout`. Each attempt gets
remaining total time divided by remaining allowed attempts by default; an
explicit `perAttemptTimeoutMs` caps an attempt at the smaller of that value and
remaining total time. With a 30-second budget and two routes, the primary gets
up to 15 seconds and the backup receives whatever time remains. Total expiry
raises `SearchTimeoutError`; caller cancellation raises `SearchAbortedError`.
In-flight cancellation is cooperative; attempts never overlap.

Every routed response and delegated SDK error carries the routing trace, with
actual fetch counts per attempt and in aggregate (validation before fetch counts
as zero). On success it names the successful route; on failure it names the
terminating route. Errors before route selection may lack metadata. See the
[ordered failover guide](routing.md) for details.

## `WebFetchProvider`

SearchSuite exports a framework-independent contract for providers that retrieve
content from one page URL:

```ts
import type {
  WebFetchProvider,
  WebFetchRequest,
  WebFetchResult,
} from 'searchsuite'

const provider: WebFetchProvider = {
  id: 'tavily',
  available: () => true,
  async fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult> {
    // Provider or integration-specific implementation.
    throw new Error(`Not implemented: ${request.url}`)
  },
}
```

`WebFetchResult.body` is either `{ kind: 'html', content }` or
`{ kind: 'text', content }`; `truncated` makes any content limit explicit.
The shape is intentionally compatible with dsh-web's `WebFetchProvider`, so
`dsh-web-search` can reuse the contract without adding a DeepSeek Harness
dependency to SearchSuite's core.

## Responses and results

Every provider returns [`SearchResponse`](../packages/sdk/src/types.ts):

| Field | Meaning |
| --- | --- |
| `provider` | The selected Provider. |
| `query` | The common normalized query passed to the adapter. An adapter may further truncate its upstream query. |
| `engine` | The resolved internal Provider mode, retained for diagnostics and compatibility. |
| `answer?` | A provider-supplied top-level answer; SearchSuite does not synthesize one from snippets. |
| `results` | Normalized `SearchResult[]`. |
| `usage?` | Portable request or credit counts when the provider reports them, plus optional safe `raw`. |
| `latencyMs` | Rounded end-to-end client latency measured with a monotonic clock. |
| `raw?` | Optional JSON-compatible, redacted provider response data. |

Every retained `SearchResult` has a non-empty `title` and an absolute HTTP(S)
`url`. Invalid URLs are discarded, and a missing title receives a stable
hostname or URL fallback. Results may also contain `snippet`, `content`,
`score`, ISO 8601 `publishedAt`, and safe `raw` fields.

Scores preserve provider-local semantics. Core code does not normalize or
compare scores across providers.

`response.query` is not guaranteed to equal the final upstream query. Baidu and
Doubao may truncate a query to their provider limits inside the adapter and emit
a `PROVIDER_LIMIT` warning; the response retains the common normalized value.

## Warnings and capability policy

[`SearchWarning`](../packages/sdk/src/types.ts) has one of two codes:

- `UNSUPPORTED_CAPABILITY`: a common parameter is not mapped by the selected
  adapter.
- `PROVIDER_LIMIT`: an otherwise valid request was clamped or truncated to an
  upstream limit.

`unsupportedParamMode` applies only to unsupported common parameters in direct
client calls:

- `'strict'` throws `UnsupportedCapabilityError`.
- `'warn'` calls `onWarning` and removes the unsupported parameter.
- `'ignore'` removes the unsupported parameter silently.

Routed searches always enforce the strict policy.

Provider-limit warnings are independent of this mode and are still delivered to
`onWarning`. The current common capability policy covers `includeDomains`,
`excludeDomains`, and `timeRange`.

## Errors

All exported error classes are defined in [`packages/sdk/src/errors.ts`](../packages/sdk/src/errors.ts).
Each instance has a stable `code`, a redacted `message`, `retryable`, and optional
`provider`, `engine`, `statusCode`, and safe `raw` metadata. `toJSON()` returns
the serializable public metadata and excludes the non-enumerable `cause`.
Routed SDK errors carry `routing` attempt metadata when a route was selected;
`toJSON()` includes its safe trace. Core errors are unchanged.

| Export | Stable code | Notes |
| --- | --- | --- |
| `SearchSuiteError` | `SEARCH_SUITE_ERROR` is the reserved generic code | Base SDK error; built-in subclasses assign the specific codes below. |
| `ConfigurationError` | `CONFIGURATION_ERROR` | Invalid SDK/provider configuration or missing credentials. |
| `InvalidEngineError` | `INVALID_ENGINE` | Invalid engine syntax, provider, or engine name. |
| `UnsupportedCapabilityError` | `UNSUPPORTED_CAPABILITY` | Unsupported common parameter in strict mode (always used by routed search). |
| `SearchAbortedError` | `SEARCH_ABORTED` | Cancellation initiated by the caller; not retryable. |
| `SearchRoutingError` | `SEARCH_ROUTING_ERROR` | Invalid routed search input; not retryable. |
| `ProviderError` | No independent code | Base class; a subclass or direct constructor supplies one of the provider error codes below. |
| `AuthenticationError` | `AUTHENTICATION_ERROR` | Authentication or authorization failure; not retryable. |
| `RateLimitError` | `RATE_LIMIT_ERROR` | Provider rate limit; marked retryable. |
| `QuotaExceededError` | `QUOTA_EXCEEDED` | Public quota-exhaustion type; not retryable. |
| `InvalidRequestError` | `INVALID_REQUEST` | Invalid common input or provider rejection; not retryable. |
| `ProviderUnavailableError` | `PROVIDER_UNAVAILABLE` | Network, upstream, or unclassified HTTP failure. |
| `SearchTimeoutError` | `SEARCH_TIMEOUT` | SDK deadline or upstream HTTP 408; marked retryable. |

The shared HTTP boundary currently maps:

| Condition | Error |
| --- | --- |
| HTTP 401 or 403 | `AuthenticationError` |
| HTTP 402 from AnySearch or TinyFish | `QuotaExceededError` |
| HTTP 429 | `RateLimitError` |
| HTTP 400 or 422 | `InvalidRequestError` |
| HTTP 408 | `SearchTimeoutError` |
| HTTP 5xx or another unclassified non-success status | `ProviderUnavailableError` |
| Caller abort | `SearchAbortedError` |
| SDK deadline | `SearchTimeoutError` |
| Other fetch/network failure | `ProviderUnavailableError` |

For AnySearch and TinyFish HTTP 402, the SDK discards the upstream body to avoid
preserving potential credentials.

The `retryable` flag is metadata only for direct core calls; the optional
`SearchRouter` uses it for unavailable errors when deciding whether to fail over.

## Cancellation and timeout

```ts
const controller = new AbortController()

const pending = client.search({
  provider: 'exa',
  query: 'AbortSignal patterns',
  signal: controller.signal,
})

controller.abort()
await pending // rejects with SearchAbortedError
```

SearchSuite combines the caller signal with its own deadline. The first source
to abort determines the error class: caller cancellation remains distinct from
`SearchTimeoutError`. The combined signal is passed to the injected or global
fetch implementation.

## Raw data and fetch injection

Response, result, usage, and error paths preserve only data selected by
the adapter. Known credential-shaped keys, authorization values, bearer tokens,
and URL query secrets are redacted before safe `raw` or error metadata is
exposed. Authentication headers are never intentionally copied.

Redaction is a defense in depth, not a classification system. Provider payloads
may contain user queries, source content, or new secret field names, so review
`raw` before logging or forwarding it. An injected `fetch` implementation must
honor the supplied `AbortSignal` and return standard `Response` objects.

Core search and fetch calls do not retry or switch providers. The optional
`SearchRouter` enables sequential failover and tracing through configured routes.
Result fusion, caching, `asearch`, and lifecycle methods are not implemented.
