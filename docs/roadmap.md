# Roadmap

This roadmap distinguishes implemented behavior from possible directions.
Future items are not commitments, dates, or reserved public APIs.

## Current: maintain release readiness

The repository already contains the framework-independent TypeScript SDK, eleven
search provider adapters, typed Provider options, normalized results, structured errors,
cancellation, offline tests, credential-gated live tests, examples, and an ESM
build.

Release validation includes:

- complete the public documentation and community-file review;
- run the full offline quality suite on Node.js 24;
- create and inspect the npm tarball;
- install that tarball in a clean Node.js 24 ESM and TypeScript consumer;
- confirm repository security and release settings;
- publish to npm and verify installation from the registry.

## Later: provider coverage and portability

After v0.1 is stable, provider coverage can grow in response to concrete user
needs. Work in this phase should improve the portable search contract and
adapter quality without adding speculative engines or vendor-specific fields to
common types.

Possible work includes:

- compatibility fixtures for real provider response changes;
- clearer capability discovery based on implemented adapter behavior;
- additional providers or engines backed by maintained contract tests;
- stronger portability guidance for safe `raw` and provider options.

Each addition must preserve thin adapters, explicit lazy registration, offline
tests, and zero core routing behavior.

## Implemented: optional ordered search failover

The [SearchRouter](routing.md) tries configured routes in priority order, once
per route ID, up to `maxAttempts` (integer 1–8, default number of routes).
Multiple routes enable sequential failover by default; `maxAttempts: 1` disables
backup attempts. Eligible failures are rate limits, retryable unavailable
errors, timeouts, and quota exhaustion (configurable). Success (including empty
results), authentication, invalid input/configuration, unsupported capabilities,
and caller cancellation stop. Every attempt strictly preserves common request
capabilities, irrespective of client mode. There are no same-route retries or
parallel attempts.

Core search supports a per-call `timeoutMs` override. For routed searches it
sets the total deadline, defaulting to the client timeout; each attempt receives
an equal share of remaining total time among remaining allowed attempts unless
an explicit per-attempt cap is set. Core fetch timeout is unchanged. Routing
traces expose actual fetch counts on routed responses and delegated SDK errors.

## Out of scope: operational routing

Selection policies, passive health tracking, cooldowns, multi-key handling, and
cost/latency/quality selection are outside the router scope. Adapters retain one
selected provider and at most one upstream request per delegated call.

## Later: composition

Federated search, parallel queries, result fusion, reranking, extraction, and
crawling are separate composition concerns. They should be considered only
after the single-provider contracts are stable and there are concrete use cases
for their cost, cancellation, provenance, and partial-failure semantics.

No composition API is implemented or promised today.

## Later: ecosystem consumers

`dsh-web-search` consumes SearchSuite so its DeepSeek Harness integration can
reuse provider compatibility work. SearchSuite exports a `WebFetchProvider`
contract that is structurally compatible with dsh-web's content provider seam,
while `SearchSuite.fetch({ provider, url })` handles Tavily, Exa, DeepSeek, Zhipu, and
TinyFish content retrieval behind the provider-neutral API.
That dependency should point from the integration to SearchSuite; SearchSuite
core must remain independent of dsh and other agent frameworks.

A dsh plugin is not part of this package or the v0.1 release; the integration
remains a separate consumer.

## How roadmap items become work

A roadmap idea becomes a candidate only when it has a demonstrated user need,
a clear ownership boundary, testable behavior, and an understood impact on the
public contract. Accepted behavior changes must be recorded in
[`TECHNICAL_DESIGN.md`](../TECHNICAL_DESIGN.md) and the relevant public guide.
The roadmap itself does not confer support or compatibility guarantees.
