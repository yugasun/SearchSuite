# SearchSuite

[中文文档](README.zh-CN.md)

[![CI](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml/badge.svg)](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml)
![Node.js >=24](https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=node.js&logoColor=white)
![ESM only](https://img.shields.io/badge/modules-ESM--only-blue)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[![npm version](https://img.shields.io/npm/v/searchsuite)](https://www.npmjs.com/package/searchsuite) · [Project website](https://searchsuite.vercel.app)

One typed API for Baidu, Doubao, Tavily, Exa, Serper, DeepSeek, Zhipu, Bocha,
Alibaba, AnySearch, and TinyFish, with Tavily, Exa, DeepSeek, Zhipu, and TinyFish page content fetching.

SearchSuite is a framework-independent TypeScript SDK. Choose a Provider by
name, then use the operation you need:

![SearchSuite architecture](docs/architecture.svg)

See the [architecture guide](docs/architecture.md) for the request lifecycle and component responsibilities.

```ts
import { SearchSuite } from 'searchsuite'

const client = new SearchSuite()
const response = await client.search({
  provider: 'tavily',
  query: 'Recent advances in AI agent search',
  maxResults: 5,
})

const page = await client.fetch({
  provider: 'deepseek',
  url: 'https://example.com/article',
})
```

## Highlights

- Provider-aware TypeScript inference for `providerOptions` and responses.
- Normalized results, usage, latency, warnings, and stable error classes.
- Native `fetch` and `AbortSignal`; ESM-only and zero runtime dependencies.
- Thin provider adapters with no hidden retries, fallback, routing, or caching.
- A `fetch()` API for provider-backed page content, plus an exported
  `WebFetchProvider` contract compatible with dsh-web.

## Requirements

- Node.js 24 or newer
- An ESM project; CommonJS and `require()` are not supported

## Installation

Install SearchSuite from npm:

```sh
npm install searchsuite
```

## Quick start

Set the provider credential in the server environment, then use the SDK:

```js
import { SearchSuite } from 'searchsuite'

// searchsuite reads the configured TAVILY_API_KEY
const client = new SearchSuite()
const response = await client.search({
  provider: 'tavily',
  query: 'Recent advances in AI agent search',
  maxResults: 5,
})

for (const result of response.results) {
  console.log(result.title, result.url)
}
```

SearchSuite reads environment variables when a provider is first used. It does
not load `.env` files itself; use Node.js `--env-file=.env` or your deployment
environment. Never expose provider credentials in browser bundles or source
control.

## Ordered search failover

Use the optional `SearchRouter` to configure a primary search provider and
backups in priority order:

```ts
import { SearchRouter, SearchSuite } from 'searchsuite'

const router = new SearchRouter({
  client: new SearchSuite(),
  routes: [
    { provider: 'tavily' },
    { provider: 'tinyfish' },
  ],
})

const response = await router.search({ query: 'research papers on batteries' })
console.log(response.routing, response.results)
```

Configure credentials for the selected providers. The router proceeds to the
next route only on rate limits, retryable unavailable errors, timeouts, or quota
exhaustion. Success (even empty results), authentication, invalid input or
configuration, unsupported capabilities, and caller cancellation stop execution.
All routed attempts preserve capabilities strictly. Set `execution.maxAttempts`
to `1` to disable backup attempts; by default every configured route is eligible.
The total timeout defaults to the client timeout and is shared among remaining
allowed attempts unless `execution.perAttemptTimeoutMs` is set.
`routing.attempts` and `routing.requestCount` expose execution diagnostics on
responses and routed SDK errors. See the [routing guide](docs/routing.md).

## Providers

| Provider | Default search mode | Environment variable |
| --- | --- | --- |
| Baidu | `baidu:web`, `baidu:ai` | `BAIDU_API_KEY` or `QIANFAN_API_KEY` |
| Doubao | `doubao:custom`, `doubao:global` | `DOUBAO_API_KEY` or `DOUBAO_SEARCH_API_KEY` |
| Tavily | `tavily:basic`, `tavily:advanced`, `tavily:fast`, `tavily:ultra-fast` | `TAVILY_API_KEY` |
| Exa | `exa:auto`, `exa:keyword`, `exa:neural` | `EXA_API_KEY` |
| Serper | `serper:google` | `SERPER_API_KEY` |
| DeepSeek | `deepseek:web` | `DEEPSEEK_API_KEY` |
| Zhipu | `zhipu:web` | `ZHIPU_API_KEY` |
| Bocha | `bocha:web` | `BOCHA_API_KEY` |
| Alibaba | `alibaba:web` | `DASHSCOPE_API_KEY`; explicit workspace `baseUrl` required |
| AnySearch | `anysearch:web` | `ANYSEARCH_API_KEY` (optional for anonymous search) |
| TinyFish | `tinyfish:web` | `TINYFISH_API_KEY` |

Switching providers only requires changing `provider`:

```ts
const response = await client.search({
  provider: 'exa',
  query: 'Recent advances in AI agent search',
})
```

Explicit provider configuration takes precedence over environment variables,
which take precedence over provider defaults. See the [provider guide](docs/providers.md)
for capabilities, limits, options, and normalized fields.

Alibaba requires an explicit workspace region origin in addition to its API key:

```ts
const alibaba = new SearchSuite({
  providers: { alibaba: { baseUrl: 'https://dashscope.aliyuncs.com' } },
})
const response = await alibaba.search({
  provider: 'alibaba',
  query: 'Recent AI research',
  providerOptions: { model: 'qwen-plus' },
})
```

Choose the origin matching your workspace. Alibaba generates an answer with
search sources; model/token and search charges may both apply. `maxResults`
only caps the returned sources locally. Tavily, Exa, DeepSeek, Zhipu, and TinyFish also
provide page content fetching.

## Scope

The framework-agnostic SDK includes eleven search Provider adapters, five
page-content fetch adapters, and an optional `SearchRouter` above
the single-provider client, with bounded ordered failover. Implicit core
fallback, retries of the same route, multi-key selection, quota/cost/quality
routing, result fusion, reranking, caching, Crawl, a gateway,
SaaS features, and a DeepSeek Harness plugin remain outside its scope.

## Documentation

- [Getting started](docs/getting-started.md)
- [Providers and capability matrix](docs/providers.md)
- [Ordered search failover](docs/routing.md)
- [API reference](docs/api-reference.md)
- [Development and release checks](docs/development.md)
- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md)

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and review guidelines,
[SUPPORT.md](SUPPORT.md) for questions and bug reports, and
[SECURITY.md](SECURITY.md) for private vulnerability reports. Do not include
API keys, authorization headers, `.env` files, or unredacted provider data in
issues or pull requests.

## License

SearchSuite is released under the [MIT License](LICENSE).
