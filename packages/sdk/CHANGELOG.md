# @seekagent/sdk

The SDK continues the history of `searchsuite` under the new package name `@seekagent/sdk`, starting at 0.6.0 with the SeekAgent API names. Historical entries below are unchanged; the existing npm package remains untouched.

## 0.6.0

### Minor Changes

- 53a44bd: Add the data-only `searchsuite/catalog` subpath. `providerCatalog` lists the built-in providers in catalog order with their engine IDs, default engine, fetch support, credential environment variables, endpoint requirement and anonymous search support; `parseSearchEngine` validates engine IDs and `readProviderApiKey` resolves a provider credential from an environment record. Provider adapters now share one credential alias table without changing configuration precedence. The SDK keeps zero runtime dependencies.

## 0.5.0

### Minor Changes

- 46d2380: Add an optional SearchRouter for typed primary and backup search routes with bounded sequential failover by default on rate limits, retryable unavailable errors, timeouts, and quota exhaustion. Routed searches strictly preserve request capabilities and expose attempt traces and actual fetch counts on responses and delegated SDK errors. Execution options control the attempt limit, per-attempt timeout cap, and quota failover. Both core search APIs also accept a per-call timeout override, which sets the total deadline for routed searches.

## 0.4.0

### Minor Changes

- 9e19b17: Add TinyFish web search and page content fetching with `TINYFISH_API_KEY`, typed provider options, independent endpoint overrides, and quota error mapping.

## 0.3.0

### Minor Changes

- f6d6d8b: Add AnySearch web search with optional API keys and anonymous quota. HTTP 402 maps to `QuotaExceededError` and discards upstream error bodies that may contain credentials.

## 0.2.0

### Minor Changes

- 70022a2: Add DeepSeek, Zhipu, Bocha, and Alibaba search providers, plus DeepSeek and Zhipu page content fetching.

## Unreleased

### Added

- Add `anysearch:web` with anonymous search and optional `ANYSEARCH_API_KEY`.
  HTTP 402 raises `QuotaExceededError` without exposing the provider response body.
- Add DeepSeek, Zhipu, Bocha, and Alibaba search providers with typed options,
  environment credentials, normalized results, and provider-specific limits.
- Alibaba uses native DashScope generation with web search and source citations;
  an explicit workspace origin is required and model/token charges may apply
  alongside search charges.
- Add official DeepSeek Fetch and Zhipu Reader adapters with typed options,
  normalized text results, and credential-gated live coverage.

### Changed

- Redesign the shared landing/README architecture diagram as a horizontal
  provider map with embedded supplier icons, animated request paths, and a
  reduced-motion view. Preserve explicit single-provider request semantics.
- Share search/fetch option validation and lazy registry initialization while
  keeping adapter-specific rules, defaults, and separate provider caches.
- Centralize fetch URL policy before provider initialization and remove the
  duplicate DeepSeek URL length check from its adapter. Fetch value errors now
  use the shared `Provider option` wording with fetch operation metadata.

## 0.1.3

### Patch Changes

- de65b34: Fix provider-first searches so consumed mode selectors are not forwarded to
  provider adapters as unknown provider options.

## 0.1.2

### Patch Changes

- 0ad25e1: Validate provider-specific search and fetch option values at runtime, including
  provider mode selectors, before making upstream requests.
