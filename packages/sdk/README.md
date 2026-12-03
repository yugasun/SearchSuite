# @seekagent/sdk

[中文文档](README.zh-CN.md) · [SeekAgent](https://github.com/yugasun/SearchSuite) · [Interactive snippet builder](https://searchsuite.vercel.app/#demo) · [Documentation](https://github.com/yugasun/SearchSuite/blob/main/docs/README.md)

[![npm](https://img.shields.io/npm/v/@seekagent/sdk)](https://www.npmjs.com/package/@seekagent/sdk)
![Node.js >=24](https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=node.js&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A type-safe, framework-independent SDK for web search across **11 providers**, page content across **5 providers**, and explicit ordered search failover. ESM-only, zero runtime dependencies, Node.js 24+.

> **Migration:** `@seekagent/sdk` 0.6.0 replaces the SDK import `searchsuite` and its `searchsuite/catalog` subpath with `@seekagent/sdk` and `@seekagent/sdk/catalog`. Rename `SearchSuite`, `SearchSuiteOptions` and `SearchSuiteError` to `SeekAgent`, `SeekAgentOptions` and `SeekAgentError`; the generic error code is `SEEK_AGENT_ERROR`. Provider API key variables are unchanged. The original `searchsuite` npm package remains untouched; no legacy aliases are provided.

## Install and search

```sh
npm install @seekagent/sdk
```

Configure `TAVILY_API_KEY` in your server environment:

```ts
import { SeekAgent } from '@seekagent/sdk'

const client = new SeekAgent()
const response = await client.search({
  engine: 'tavily:advanced',
  query: 'Node.js documentation',
  maxResults: 5,
})
console.log(response.results)
```

Select an explicit engine with `engine: 'provider:mode'`, or the provider's default with `provider: 'tavily'`. Provider-specific features are available through typed `providerOptions`. Common results, usage, timings, warnings and errors use the SDK's normalized contracts.

Explicit provider configuration overrides environment credentials. The SDK does not load `.env` automatically; use Node.js `--env-file=.env` or your deployment environment. Never embed API keys in browser bundles or commit them.

## Fetch page content

```ts
const page = await client.fetch({
  provider: 'tavily',
  url: 'https://nodejs.org/en/learn',
})
console.log(page.body.content)
```

Supported fetch providers: Tavily, Exa, DeepSeek, Zhipu and TinyFish. Search and fetch remain separate operations.

## Ordered backup search

```ts
import { SearchRouter, SeekAgent } from '@seekagent/sdk'

const router = new SearchRouter({
  client: new SeekAgent(),
  routes: [
    { provider: 'tavily' },
    { provider: 'tinyfish' },
  ],
})

const response = await router.search({
  query: 'Node.js documentation',
  maxResults: 5,
  timeoutMs: 15_000,
})
console.log(response.results, response.routing)
```

With credentials for both routes, the router tries the backup only on eligible failures. Success, including an empty result set, stops execution. Routing is sequential and bounded, with strict capability validation and actual request counts. No implicit retries, probing, health tracking, caching or provider ranking.

## Providers

| Provider | Default search mode | Fetch | Environment variable |
| --- | --- | :---: | --- |
| Baidu | `web` | — | `BAIDU_API_KEY` or `QIANFAN_API_KEY` |
| Doubao | `custom` | — | `DOUBAO_API_KEY` or `DOUBAO_SEARCH_API_KEY` |
| Tavily | `basic` | Yes | `TAVILY_API_KEY` |
| Exa | `auto` | Yes | `EXA_API_KEY` |
| Serper | `google` | — | `SERPER_API_KEY` |
| DeepSeek | `web` | Yes | `DEEPSEEK_API_KEY` |
| Zhipu | `web` | Yes | `ZHIPU_API_KEY` |
| Bocha | `web` | — | `BOCHA_API_KEY` |
| Alibaba | `web` | — | `DASHSCOPE_API_KEY` |
| AnySearch | `web` | — | `ANYSEARCH_API_KEY` (optional) |
| TinyFish | `web` | Yes | `TINYFISH_API_KEY` |

Alibaba requires an explicit workspace `baseUrl`. AnySearch permits anonymous search. The [provider guide](https://github.com/yugasun/SearchSuite/blob/main/docs/providers.md) documents all engine modes, capabilities and options.

Static provider metadata is available without initializing providers or issuing requests:

```ts
import { providerCatalog } from '@seekagent/sdk/catalog'

console.log(providerCatalog.map(({ id, engines, fetch }) => ({ id, engines, fetch })))
```

## Learn more

![SeekAgent architecture](docs/architecture.svg)

- [Getting started](https://github.com/yugasun/SearchSuite/blob/main/docs/getting-started.md)
- [API reference](https://github.com/yugasun/SearchSuite/blob/main/docs/api-reference.md)
- [Providers](https://github.com/yugasun/SearchSuite/blob/main/docs/providers.md)
- [SearchRouter](https://github.com/yugasun/SearchSuite/blob/main/docs/routing.md)
- [Standalone CLI](https://github.com/yugasun/SearchSuite/tree/main/packages/cli)
- [Examples](https://github.com/yugasun/SearchSuite/tree/main/examples)

[MIT License](LICENSE)
