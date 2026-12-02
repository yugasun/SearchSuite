# SearchSuite

[中文文档](README.zh-CN.md) · [Website](https://searchsuite.vercel.app) · [Documentation](docs/README.md)

[![CI](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml/badge.svg)](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/searchsuite?label=SDK)](https://www.npmjs.com/package/searchsuite)
![Node.js >=24](https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=node.js&logoColor=white)
![ESM only](https://img.shields.io/badge/modules-ESM--only-blue)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Unified web search and page content for AI agents and TypeScript applications.**

Connect **11 search providers** and **5 page-content providers** through one consistent interface. Use your preferred search engine, switch providers without rewriting your application, or configure an ordered backup when reliability matters.

## Choose how to use SearchSuite

| Use case | Entry point |
| --- | --- |
| Search from a TypeScript or Node.js application | [`searchsuite`](packages/sdk/README.md) — zero-runtime-dependency SDK |
| Search, retrieve pages or configure backups from a terminal | [`@searchsuite/cli`](packages/cli/README.md) — independent CLI |
| Give a shell-capable AI agent a reusable search workflow | [SearchSuite Skill](skills/searchsuite/SKILL.md) — uses the CLI |

Requires Node.js 24+. The SDK is ESM-only. The CLI examples describe the new standalone package; until its first npm release, run the local build as described below.

## Quick start

### CLI

Discover supported providers and open an official API key setup page:

```sh
npx @searchsuite/cli providers --format text
npx @searchsuite/cli auth tavily --open --format text
```

Add the key to your environment, or a `.env` file in the current working directory:

```dotenv
TAVILY_API_KEY=<your-api-key>
```

Search and retrieve content:

```sh
npx @searchsuite/cli search Node.js documentation --provider tavily --max-results 5
npx @searchsuite/cli fetch https://nodejs.org/en/learn --provider tavily --format text
```

Install globally for the shorter `searchsuite` command:

```sh
npm install -g @searchsuite/cli
searchsuite search Node.js documentation --max-results 5
```

The CLI emits normalized JSON by default, or readable text with `--format text`. With no explicit selector, it uses the command's environment default (`SEARCHSUITE_ENGINE` or `SEARCHSUITE_FETCH_PROVIDER`), then the first eligible configured provider in catalog order. Optional `--api-key` overrides the primary provider's key; prefer environment credentials to avoid exposing keys in shell history. No implicit backups or credential verification.

[CLI guide →](docs/cli.md)

### TypeScript SDK

```sh
npm install searchsuite
```

With `TAVILY_API_KEY` configured in your server environment:

```ts
import { SearchSuite } from 'searchsuite'

const client = new SearchSuite()
const response = await client.search({
  engine: 'tavily:advanced',
  query: 'Recent advances in AI agent search',
  maxResults: 5,
})

for (const result of response.results) {
  console.log(result.title, result.url)
}

const page = await client.fetch({
  provider: 'tavily',
  url: 'https://nodejs.org/en/learn',
})
```

Use `provider: 'tavily'` to select its default engine instead. The SDK infers provider-specific options and response types, while normalizing common result fields across providers.

Unlike the CLI, the SDK does not automatically load `.env` files. Use your server environment or Node's `--env-file=.env`. Keep API keys out of browser bundles and source control.

[SDK getting started →](docs/getting-started.md) · [API reference →](docs/api-reference.md)

## Supported providers

All listed providers support search. The first engine for each provider is its default; use `provider:mode` to select a specific engine.

| Provider | Search modes | Page content | Credential environment variable |
| --- | --- | :---: | --- |
| Baidu | `web`, `ai` | — | `BAIDU_API_KEY` or `QIANFAN_API_KEY` |
| Doubao | `custom`, `global` | — | `DOUBAO_API_KEY` or `DOUBAO_SEARCH_API_KEY` |
| Tavily | `basic`, `advanced`, `fast`, `ultra-fast` | Yes | `TAVILY_API_KEY` |
| Exa | `auto`, `keyword`, `neural` | Yes | `EXA_API_KEY` |
| Serper | `google` | — | `SERPER_API_KEY` |
| DeepSeek | `web` | Yes | `DEEPSEEK_API_KEY` |
| Zhipu | `web` | Yes | `ZHIPU_API_KEY` |
| Bocha | `web` | — | `BOCHA_API_KEY` |
| Alibaba | `web` | — | `DASHSCOPE_API_KEY` |
| AnySearch | `web` | — | `ANYSEARCH_API_KEY` (optional) |
| TinyFish | `web` | Yes | `TINYFISH_API_KEY` |

Alibaba additionally requires an explicit workspace origin (`baseUrl` in the SDK, `SEARCHSUITE_ALIBABA_BASE_URL` in the CLI). AnySearch supports anonymous search when explicitly selected. Provider capabilities, models, result limits and charges vary; see the [provider guide](docs/providers.md). Use `searchsuite/catalog` for programmatic provider metadata.

## Reliable search, on your terms

Choose a primary engine and explicit backups. The optional router tries routes sequentially, only when an eligible failure occurs.

```sh
npx @searchsuite/cli search Node.js documentation \
  --provider tavily --backup tinyfish --backup exa:neural \
  --max-results 5 --timeout-ms 15000
```

The same policy in TypeScript:

```ts
import { SearchRouter, SearchSuite } from 'searchsuite'

const router = new SearchRouter({
  client: new SearchSuite(),
  routes: [
    { provider: 'tavily' },
    { provider: 'tinyfish' },
    { engine: 'exa:neural' },
  ],
})

const response = await router.search({
  query: 'Node.js documentation',
  maxResults: 5,
  timeoutMs: 15_000,
})
console.log(response.results, response.routing)
```

- **Fail over:** rate limits, retryable unavailable errors, timeouts and quota exhaustion (configurable).
- **Stop:** success (including empty results), authentication, invalid configuration or input, unsupported capabilities and caller cancellation.
- **Bounded:** at most eight routes, sequential execution and a shared deadline; no same-route retry or implicit backup.
- **Observable:** `routing.attempts` and `routing.requestCount` show attempted routes and actual requests.

Requires credentials for each configured provider. [Routing guide →](docs/routing.md)

## Design principles

![SearchSuite architecture](docs/architecture.svg)

- **Provider-native, type-safe.** Preserve provider-specific options and use normalized results without pretending all engines have identical capabilities.
- **Lightweight.** Native `fetch`, `AbortSignal`, ESM and zero runtime dependencies in the SDK. Commander lives only in the separate CLI.
- **Explicit and stateless.** No hidden retries, provider probing, health tracking, caching, reranking or multi-key routing. Ordered failover is optional and sits above the single-provider client.
- **Framework-independent.** Integrate into your own agent, application or workflow without coupling the SDK to an agent framework.

[Architecture →](docs/architecture.md) · [Technical design →](TECHNICAL_DESIGN.md)

## Development

```text
packages/
├── sdk/       # searchsuite: providers, client, router, catalog, tests
└── cli/       # @searchsuite/cli: commands, output, onboarding, tests
examples/      # private workspace consumer
docs/          # public guides
skills/        # reusable agent workflow
```

From the workspace root, with Node.js 24 and pnpm 10.32.1:

```sh
pnpm install --frozen-lockfile
pnpm check
```

Build both packages and try the CLI locally without publishing or installing from npm:

```sh
pnpm build
node packages/cli/dist/cli.js --help
```

The default checks include strict TypeScript, lint, offline unit and contract tests, and clean-consumer package verification. Live tests are separate and credential-gated.

[Development and releases →](docs/development.md) · [Examples →](examples/README.md) · [Roadmap →](docs/roadmap.md)

## Contributing

See [Contributing](CONTRIBUTING.md), [Support](SUPPORT.md) and [Security](SECURITY.md). Never include API keys, authorization headers, `.env` files or unredacted provider data in issues or pull requests.

[MIT License](LICENSE)
