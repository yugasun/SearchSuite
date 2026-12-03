# SeekAgent

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/brand/logo-dark.svg">
  <img src="site/brand/logo.svg" width="240" alt="SeekAgent">
</picture>

[中文文档](README.zh-CN.md) · [Website](https://searchsuite.vercel.app) · [Interactive snippet builder](https://searchsuite.vercel.app/#demo) · [Documentation](docs/README.md)

[![CI](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml/badge.svg)](https://github.com/yugasun/SearchSuite/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@seekagent/sdk?label=SDK)](https://www.npmjs.com/package/@seekagent/sdk)
![Node.js >=24](https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=node.js&logoColor=white)
![ESM only](https://img.shields.io/badge/modules-ESM--only-blue)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Reliable search for AI agents.**

Connect **11 search providers** and **5 page-content providers** through one consistent interface. Use your preferred search engine, switch providers without rewriting your application, or configure an ordered backup when reliability matters.

> **Migrating from SearchSuite?** SeekAgent starts with `@seekagent/sdk` 0.6.0 and `@seekagent/cli` 0.1.0. Replace the old `searchsuite` SDK import (including `searchsuite/catalog`) with `@seekagent/sdk` (or `@seekagent/sdk/catalog`), and rename `SearchSuite`, `SearchSuiteOptions` and `SearchSuiteError` to `SeekAgent`, `SeekAgentOptions` and `SeekAgentError`. The generic error code is now `SEEK_AGENT_ERROR`. Replace `@searchsuite/cli` with `@seekagent/cli`, the `searchsuite` command with `seekagent`, and the CLI configuration prefix `SEARCHSUITE_` with `SEEKAGENT_`. Provider API key variables are unchanged. The existing `searchsuite` npm package remains separate and untouched; the new packages provide no legacy aliases.

## Choose how to use SeekAgent

| Use case | Entry point |
| --- | --- |
| Search and retrieve pages from TypeScript or Node.js | [`@seekagent/sdk`](packages/sdk/README.md) — zero-runtime-dependency SDK |
| Search, retrieve pages or configure ordered backups from a terminal | [`@seekagent/cli`](packages/cli/README.md) — standalone CLI |
| Give a shell-capable AI agent a reusable search workflow | [SeekAgent Skill](skills/seekagent/SKILL.md) — uses the CLI |

Requires Node.js 24+. The SDK is ESM-only. Try the [interactive snippet builder](https://searchsuite.vercel.app/#demo) to configure search, fetch or ordered backup examples in your browser and copy a CLI or TypeScript snippet. The demo generates examples locally without making provider requests or requiring API keys.

## Quick start

### CLI

Discover supported providers and get official API key setup instructions without installing the CLI globally:

```sh
npx @seekagent/cli providers --format text
npx @seekagent/cli auth tavily --format text
```

`providers` and `auth` show local configuration and official setup URLs without calling provider APIs or verifying keys. Add `--open` to `auth` to request a browser launch.

Add the key to your environment, or a `.env` file in the current working directory:

```dotenv
TAVILY_API_KEY=<your-api-key>
```

Search and retrieve content:

```sh
npx @seekagent/cli search Node.js documentation --provider tavily --max-results 5
npx @seekagent/cli fetch https://nodejs.org/en/learn --provider tavily --format text
```

Without an explicit selector, the CLI uses the command's environment default (`SEEKAGENT_ENGINE` or `SEEKAGENT_FETCH_PROVIDER`), then the first eligible configured provider in catalog order. There are no implicit backups. Prefer environment credentials over command-line keys to avoid exposing secrets in shell history.

Alternatively, install globally with `npm install -g @seekagent/cli` and run `seekagent`.

[CLI README →](packages/cli/README.md) · [Full command reference →](docs/cli.md)

### TypeScript SDK

```sh
npm install @seekagent/sdk
```

With `TAVILY_API_KEY` configured in your server environment:

```ts
import { SeekAgent } from '@seekagent/sdk'

const client = new SeekAgent()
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
console.log(page.body.content)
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

Alibaba additionally requires an explicit workspace origin (`baseUrl` in the SDK, `SEEKAGENT_ALIBABA_BASE_URL` in the CLI). AnySearch supports anonymous search when explicitly selected. Provider capabilities, models, result limits and charges vary; see the [provider guide](docs/providers.md). Use `@seekagent/sdk/catalog` for programmatic provider metadata.

## Reliable search, on your terms

Choose a primary engine and explicit backups. The optional router tries routes sequentially, only when an eligible failure occurs.

```sh
npx @seekagent/cli search Node.js documentation \
  --provider tavily --backup tinyfish --backup exa:neural \
  --max-results 5 --timeout-ms 15000
```

The same policy in TypeScript:

```ts
import { SearchRouter, SeekAgent } from '@seekagent/sdk'

const router = new SearchRouter({
  client: new SeekAgent(),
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

## Use in an AI agent or script

Give your coding agent this installation prompt:

```text
Install SeekAgent for me using the skill instructions at https://github.com/yugasun/SearchSuite/blob/main/skills/seekagent/SKILL.md. Install the skill in your supported skill directory and set up the published @seekagent/cli package. Check Node.js 24+ and run npx @seekagent/cli providers to check configured providers. Guide me to configure my preferred provider if needed, without requesting API keys in chat. Confirm that the skill is ready to use.
```

Once configured:

1. Run `providers` to discover engines and check local credential presence; use `auth` for setup guidance.
2. Run `search` with an explicit provider or ordered backups when requested.
3. Read selected result URLs using `fetch` and a single fetch-capable provider.

The CLI validates capabilities strictly and writes normalized JSON on stdout by default, without `raw` provider data. Safe warnings and errors go to stderr; use `--format text` for human-readable output. Caller cancellation stops execution rather than triggering a backup.

| Exit status | Meaning |
| --- | --- |
| `0` | Success, including empty results |
| `1` | Execution failure |
| `2` | Invalid arguments or configuration |
| `130` / `143` | Interrupted / terminated |

[Agent workflow →](skills/seekagent/SKILL.md) · [Output and exit status reference →](docs/cli.md#output-and-exit-status)

## Design principles

![SeekAgent architecture](docs/architecture.svg)

- **Provider-native, type-safe.** Preserve provider-specific options and use normalized results without pretending all engines have identical capabilities.
- **Lightweight.** Native `fetch`, `AbortSignal`, ESM and zero runtime dependencies in the SDK. Commander lives only in the separate CLI.
- **Explicit and stateless.** No hidden retries, provider probing, health tracking, caching, reranking or multi-key routing. Ordered failover is optional and sits above the single-provider client.
- **Framework-independent.** Integrate into your own agent, application or workflow without coupling the SDK to an agent framework.

[Architecture →](docs/architecture.md) · [Technical design →](TECHNICAL_DESIGN.md)

## Development

```text
packages/
├── sdk/       # @seekagent/sdk: providers, client, router, catalog, tests
└── cli/       # @seekagent/cli: commands, output, onboarding, tests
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
