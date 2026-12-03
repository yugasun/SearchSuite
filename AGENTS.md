# SeekAgent Engineering Rules

## Workspace layout

- `packages/sdk` publishes `@seekagent/sdk`; `packages/cli` publishes `@seekagent/cli`. The root is a private pnpm workspace for shared tooling, documentation, and release management.
- Package-local source, tests, build configuration and changelog stay with their package. Keep `pnpm build` and `pnpm check` covering both publishable packages. The SDK builds before the CLI.

## Runtime and modules

- Target Node.js 24 or newer.
- The package is ESM-only and must keep `"type": "module"`.
- Use TypeScript strict mode and preserve accurate declaration output.
- Use native `fetch`, `AbortSignal`, and Web Platform types. The published package must have zero runtime dependencies in v0.1.
- Do not add CommonJS builds, `require` exports, or compatibility shims.

## Architecture

- Keep provider adapters thin.
- Provider adapters must not contain cross-provider routing logic.
- Do not add fallback or retries inside core calls or adapters. The optional SearchRouter may perform only bounded ordered sequential failover as described below. Quota-aware selection, health policies, multi-key selection, cost/latency/quality routing, result fusion, reranking, and caching remain excluded.
- Common types represent broadly portable search concepts only.
- Provider-specific features belong in typed `providerOptions`; provider data that cannot be normalized belongs in safe `raw`.
- Built-in providers use the explicit lazy registry. Do not add directory-scanning imports.
- Do not extract a complex shared HTTP base class before at least three providers demonstrate the same need.
- The core SDK must not depend on DeepSeek Harness or any other agent framework.

## Public API

- Public API stability and TypeScript inference matter more than internal abstraction elegance.
- Prefer `await client.search({ engine: 'provider:engine', ... })`.
- Do not add a redundant `asearch` alias; TypeScript search is asynchronous by default.
- All providers return `SearchResponse`; every normalized result has a non-empty title and absolute HTTP(S) URL.
- Provider scores keep provider-local semantics and must not be compared across providers by core code.
- Preserve JSON-compatible safe raw response data, but never preserve credentials or authentication headers.
- Use `SearchTimeoutError`, not a custom class named `TimeoutError`.
- Keep caller cancellation distinct from timeout by using `SearchAbortedError`.

## Providers

- v0.1 providers are Baidu, Doubao, Tavily, Exa, and Serper.
- v0.1 engines are documented in `TECHNICAL_DESIGN.md`; do not add speculative engines.
- Provider options require both compile-time types and runtime validation.
- Explicit provider config overrides environment variables, which override provider defaults.

## Testing

- Every provider requires mocked request, response, cancellation, and error mapping tests using injected fetch.
- Every provider must pass the common contract suite.
- Add type-inference tests when changing engines or `providerOptions`.
- Live integration tests are optional, explicitly marked, and credential-gated.
- Offline tests must not access the network or consume provider credits.
- Add regression fixtures before fixing provider compatibility bugs.
- Validate the packed ESM artifact and declarations in a clean Node.js 24 environment.

## Documentation

- Read `TECHNICAL_DESIGN.md` and the relevant file in `docs/` before changing public behavior.
- Update the provider capability matrix and relevant public documentation when provider behavior changes.
- Record changes to engine syntax, public types, default modes, cancellation semantics, or request-count behavior in `TECHNICAL_DESIGN.md` and the relevant public guide. Keep local ADR notes under the ignored `docs/adr/` directory rather than committing them.

## Scope

The historical v0.1 scope was the framework-agnostic SDK (then published as `searchsuite`) and its five initial search providers. Subsequent approved extensions include the documented search and page-content fetch providers, `SearchRouter`, and a thin separate CLI package (`@seekagent/cli` in `packages/cli`) for search, explicit ordered backups, and single-provider fetch. Do not implement a dsh plugin, `web_fetch` plugin integration, standalone Extract, Crawl, operational layer, composition layer, gateway, or SaaS features.

The CLI is a separate package above the SDK and router. The `@seekagent/sdk` SDK package keeps zero runtime dependencies; `@seekagent/cli` may depend on Commander for command parsing, and on Ink/React only for a future, lazily loaded TUI command. The CLI imports only the SDK's public entry points (`@seekagent/sdk` and the data-only `@seekagent/sdk/catalog`), never SDK internals. Selection is explicit CLI argument > command-specific environment selector > the first eligible keyed provider in catalog order. Alibaba also requires its CLI workspace endpoint; AnySearch may be anonymous only when explicitly selected. No implicit backups, probing, hidden retries, or CLI-specific provider routing logic. Use strict capability validation for direct and routed search. Preserve the normalized output contract without `raw`, safe diagnostics, cancellation, and exit statuses documented in `docs/cli.md` and `TECHNICAL_DESIGN.md`. Keep provider-specific advanced options in the SDK.

The optional `SearchRouter` is allowed as a separate layer above `SeekAgent`, using one to eight configured routes in priority order. A route selects a typed provider or engine with corresponding providerOptions; its ID is optional and generated by position if omitted. All IDs must be unique. No intent inference, matching rules, enabled flags, or route previews.

Multiple routes enable bounded sequential failover by default: attempt each unique route ID once, up to integer `maxAttempts` 1–8 (default number of routes; 1 disables backups). Distinct routes may share a provider/engine. Permit failover on rate limits, retryable unavailable/network/5xx errors, per-attempt timeout, and quota exhaustion unless `failoverOnQuota: false`. Success (including empty results), authentication, invalid input/configuration, capability errors, and caller abort stop execution. All routed attempts use strict capability validation regardless of client mode. No sleeps, same-route retries, overlapping attempts, probing, health tracking, quota-aware selection, multi-key handling, cost/latency/quality selection, or composition.

Both core search request forms may accept positive finite per-call `timeoutMs`, defaulting to the client timeout. For router execution this is a total deadline; by default each attempt receives the remaining total budget divided by remaining allowed attempts. An explicit `execution.perAttemptTimeoutMs` instead caps each attempt at its value or the remaining total time, whichever is smaller. Keep client timeout access internal, with no new public getter or exported symbols, and leave core fetch timeout unchanged. Cancellation is cooperative; adapters/fetch must honor the signal. Overall expiry is `SearchTimeoutError`; caller abort is `SearchAbortedError`.

All routed responses and delegated SDK errors must expose actual fetch counts per attempt and in aggregate; pre-fetch validation consumes an attempt with zero requests. Success metadata names the successful route. Preserve delegated SDK error class/context with additive `.routing` and safe `toJSON()` traces unless overall expiry requires a timeout error. Pre-selection errors may lack traces. Keep routing outside adapters and preserve the explicit-provider API.
