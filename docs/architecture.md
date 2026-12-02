# Architecture

SearchSuite is a framework-independent compatibility layer between an
application and several search providers. Its core owns a portable search
contract; each adapter owns only the translation for one provider. It also
exports a framework-independent `WebFetchProvider` seam and a provider-first
content retrieval API.

The [shared architecture diagram](architecture.svg), used by the landing page
and both READMEs, traces one request and its normalized response through the
selected adapter (Tavily in the example). A separate catalog shows all eleven
search providers and marks the five that also fetch page content. Moving
highlights follow the selected path only; they do not represent parallel requests.
The self-contained SVG embeds provider marks and disables its flow animation
for reduced-motion preferences.

```text
Application
    │ SearchSuite.search(request) / SearchSuite.fetch(request)
    ▼
Client: Provider resolution and caller/timeout signal composition
    ▼
Explicit lazy registries: search and fetch Provider instances
    ▼
Client: normalize with provider capabilities, then apply capability policy
    ▼
Thin provider adapter: option validation and request/response mapping
    ▼
Native or injected fetch
    ▼
Normalized SearchResponse
```

## Request flow

1. `SearchSuite.search()` validates the selected Provider and resolves its
   semantic mode options to an internal engine.
2. The client combines the caller's `AbortSignal` with the request's positive
   finite `timeoutMs` override, or the configured client deadline if omitted.
3. The explicit registry dynamically imports the selected built-in provider and
   calls its factory. Provider configuration is resolved during this first
   initialization, and the registry caches the initialization promise.
4. The client checks cancellation again, then normalizes the query, result count,
   and domain lists using the initialized provider's capability declaration.
5. The client applies the selected capability policy to portable parameters.
6. The adapter validates Provider-specific `providerOptions` at runtime.
7. The adapter maps one upstream request and sends it through native or injected
   `fetch` with the combined signal.
8. HTTP errors and aborts are mapped to the public error hierarchy.
9. The adapter converts valid upstream items to normalized results and preserves
   selected safe `raw` data.
10. The client attaches the normalized query, Provider, and resolved internal
    engine and records end-to-end monotonic latency.

There is at most one upstream provider request per core `SearchSuite.search()`
or `SearchSuite.fetch()` call. Provider mode resolution, cancellation, provider configuration,
common normalization, or option validation can fail before the network request,
producing zero upstream requests.
There are no hidden retries, fallback requests, or composition calls.

`SearchSuite.fetch()` follows the same lifecycle with a separate lazy fetch
registry. Before provider initialization, `packages/sdk/src/internal/fetch-normalize.ts` owns
URL parsing, HTTP(S) validation, and provider-specific URL restrictions:
DeepSeek, Zhipu, and TinyFish reject credentials, and DeepSeek limits the serialized URL to
8192 characters. Adapters receive the normalized URL without repeating these
checks. The selected adapter maps to Tavily Extract, Exa Contents, DeepSeek Fetch,
Zhipu Reader, or TinyFetch and returns normalized content plus latency. Search and fetch
capabilities remain separate.

## Component responsibilities

### Client

[`packages/sdk/src/client.ts`](../packages/sdk/src/client.ts) owns public orchestration: Provider
validation, internal mode resolution, deadline/caller-signal composition,
provider acquisition, common normalization, capability policy, content URL
validation, and latency measurement. It does not understand provider payload
formats and does not select a Provider on the caller's behalf.

### Explicit lazy registry

[`packages/sdk/src/registry.ts`](../packages/sdk/src/registry.ts) contains an explicit factory for every
built-in provider. It uses dynamic imports so an adapter is loaded on first use,
not through directory scanning or eager imports. Initialization promises are
cached per provider. Both registries use one private lazy initialization helper,
with independent factory maps and caches. Concurrent calls share the pending
promise; synchronous factory throws become promise rejections. A rejected
initialization is removed from the cache so a later call can try configuration
again.

The registry is intentionally closed over the v0.1 provider set. Adding a
provider is an explicit source and documentation change.

### Provider adapters

[`packages/sdk/src/provider.ts`](../packages/sdk/src/provider.ts) defines the internal adapter boundary.
Each file under `packages/sdk/src/providers/` owns only its provider's:

- supported engines and capability declaration;
- configuration and runtime option validation;
- request URL, headers, and body mapping;
- response, answer, usage, and result normalization;
- provider-specific limits and warnings.

Adapters do not implement retries, fallback, routing, result fusion, caching, or
multi-key policy. Shared code remains small and functional: the HTTP boundary,
signal combination, request normalization, safe raw handling, and result helpers.

Search and fetch adapters use the same option validation loop in
`packages/sdk/src/internal/provider-utils.ts`. Each adapter keeps its allowlist and value
rules beside its request mapping. Fetch validation tags errors with
`operation: 'fetch'` and has no search engine metadata. Explicit `undefined`
fetch options retain their optional behavior; Tavily's nullable options retain
their defaults. Invalid value messages use the shared `Provider option` wording.

### Portable types

[`packages/sdk/src/types.ts`](../packages/sdk/src/types.ts) contains common concepts that apply across
providers and maps each Provider to its typed search and fetch options. Features
that cannot be expressed portably remain in provider options or safe `raw`
instead of expanding the common schema around one vendor.

### Content retrieval seam

[`WebFetchProvider`](../packages/sdk/src/types.ts) describes a provider that retrieves one
absolute HTTP(S) page URL and returns either HTML or text content, an HTTP
status, and an explicit truncation flag. Its `id`, `available()`, and
`fetch(request, signal?)` shape is compatible with dsh-web's provider contract.
Provider selection, fallback, and direct HTTP fetching remain owned by an
integration layer. SearchSuite owns the explicit Tavily, Exa, DeepSeek, Zhipu, and
TinyFish content adapters. Content fetching still requires explicit Provider selection.

### Optional search routing

[`SearchRouter`](../packages/sdk/src/router.ts) sits above the single-provider client. It
accepts one to eight configured routes, in priority order, using typed provider
or engine options. Route IDs are optional and unique; omitted IDs are generated
by position. Multiple routes enable bounded sequential failover by default.
Each unique route ID is attempted once, up to `maxAttempts` (integer 1–8,
default number of routes). Distinct routes may share a provider or engine.

Rate limits, retryable unavailable/network/5xx errors, per-attempt timeouts,
and quota exhaustion permit failover; `failoverOnQuota: false` stops on quota.
Authentication, invalid input/configuration, capability errors, caller abort,
and success (including empty results) stop. All attempts use strict common
capability validation regardless of the client's capability policy. There are
no sleeps, same-route retries, or parallel calls.

`request.timeoutMs ?? client timeout` defines the total deadline. The default
per-attempt deadline is the remaining total budget divided by remaining allowed
attempts; an explicit `execution.perAttemptTimeoutMs` is capped only by the
remaining total time. Total expiry raises `SearchTimeoutError`; caller abort is
`SearchAbortedError`. Cancellation is cooperative: adapters and injected fetch
must honor the signal. The router awaits each attempt without racing or
orphaning it, never overlaps attempts, and starts no further attempt after the
total deadline or cancellation.

All routed responses include `routing.attempts` (route, provider, engine,
latency, outcome, optional error code, actual fetch count) and aggregate
`routing.requestCount`. Validation before fetch can consume an attempt with
zero requests. Success metadata names the successful route. Delegated SDK
errors preserve class and context with additive `.routing` metadata unless
total expiry requires a timeout error; errors before selection may lack it.
See the [ordered failover guide](routing.md).

## Configuration lifecycle

Provider configuration is resolved by the factory on the provider's first
initialization, using this field-level precedence:

```text
explicit providers configuration > environment variable > provider default
```

Explicit configuration may supply an API key or HTTP(S) base URL. Environment
variables supply credentials; adapters define default endpoints and any
documented provider default such as the Baidu AI model. Missing credentials and
invalid base URLs fail with `ConfigurationError` before an upstream request is
sent.

The cached provider retains this resolved configuration snapshot. Later changes
to the environment or constructor configuration object do not affect that
provider instance. If initialization rejects, the registry removes the rejected
promise, so a later search can initialize the provider again with current
configuration.

The SDK itself does not load `.env` files. Applications and local commands own
environment loading.

## Error and cancellation boundary

[`packages/sdk/src/internal/http.ts`](../packages/sdk/src/internal/http.ts) maps shared HTTP conditions to
the public error hierarchy. Adapters may add a more specific mapping only when
the provider supplies reliable semantics. Errors include structured metadata
and a `retryable` hint, but core code does not act on that hint.

[`packages/sdk/src/internal/signal.ts`](../packages/sdk/src/internal/signal.ts) combines the caller signal
and SDK timeout while retaining which source fired first. Caller cancellation
becomes `SearchAbortedError`; the SDK deadline becomes `SearchTimeoutError`.
Cleanup removes listeners and clears the timer after every request.

## Raw data and redaction boundary

Adapters choose which upstream response fragments may enter response-, result-,
usage-, or error-level `raw`. [`packages/sdk/src/internal/redact.ts`](../packages/sdk/src/internal/redact.ts)
recursively converts retained values to JSON-compatible data and redacts known
credential-shaped keys, bearer values, authorization data, and query secrets.

The boundary guarantees that credentials and authentication headers are not
intentionally preserved. It does not make arbitrary provider content safe to
publish: queries, documents, or an unrecognized sensitive field can still be
private application data.

## Runtime and dependency direction

The package targets Node.js 24+, uses TypeScript strict mode, publishes ESM only,
and relies on Web Platform `fetch`, `Response`, and `AbortSignal`. The v0.1
published package has zero runtime dependencies.

Dependencies flow inward:

```text
application / optional integration
              ↓
       SearchSuite public API
              ↓
 client + registry + portable contracts
              ↓
       one provider adapter
              ↓
        native fetch / provider API
```

SearchSuite core must not depend on DeepSeek Harness or another agent framework.
An integration may consume SearchSuite, but the dependency never points back
from the SDK.

## v0.1 boundaries

The following describe the historical v0.1 baseline. The optional
`SearchRouter` extends this baseline with ordered sequential failover above the
core; each delegated call preserves the adapter's single-request boundary.

The remaining operational and composition concerns are non-goals:

- automatic retry, fallback, or hidden provider selection inside the core;
- quota, cost, quality, or multi-key routing;
- caching, reranking, result fusion, or federated search;
- crawl, cross-Provider routing inside adapters, or DSH-specific `web_fetch` execution;
- a gateway, operational control plane, or SaaS service;
- framework-specific plugins.

Future operational or routing behavior must remain above the adapter core and
must not change a single-provider search into hidden multi-request behavior.
New public APIs or engines require demonstrated use cases, tests, documentation,
and explicit design review; this document does not reserve speculative APIs.
