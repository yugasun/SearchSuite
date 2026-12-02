# Getting started

SearchSuite requires Node.js 24 or newer and an ESM application. It does not
provide CommonJS or `require()` exports.

## Installation

```sh
npm install searchsuite
```

## Configure a provider

SearchSuite resolves credentials when a provider is first used:

| Provider | Environment variables, in lookup order |
| --- | --- |
| Baidu | `BAIDU_API_KEY`, `QIANFAN_API_KEY` |
| Doubao | `DOUBAO_API_KEY`, `DOUBAO_SEARCH_API_KEY` |
| Tavily | `TAVILY_API_KEY` |
| Exa | `EXA_API_KEY` |
| Serper | `SERPER_API_KEY` |
| AnySearch | `ANYSEARCH_API_KEY` (optional) |
| TinyFish | `TINYFISH_API_KEY` |

Configuration is resolved independently for each field:

```text
explicit provider configuration > corresponding environment variable > provider default
```

For example, an explicit `providers.tavily.apiKey` overrides
`TAVILY_API_KEY`, while omitting `providers.tavily.baseUrl` still selects the
Tavily default endpoint:

```js
import { SearchSuite } from 'searchsuite'

const client = new SearchSuite({
  providers: {
    tavily: {
      apiKey: '<server-side-api-key>',
      baseUrl: 'https://api.tavily.com',
    },
  },
})
```

Every provider accepts explicit `apiKey` and `baseUrl` fields. Doubao remaps one
exact legacy Ark endpoint for compatibility; Baidu also accepts an explicit
default `model`. See the [provider guide](providers.md) for those provider-specific
details.

For a first search without an API key, use
`new SearchSuite().search({ provider: 'anysearch', query: 'Node.js ESM' })`.
AnySearch applies its daily anonymous quota when no key is set.

## Optional ordered search failover

Pass your configured client to `SearchRouter` and list the primary and backup
routes in priority order:

```ts
import { SearchRouter, SearchSuite } from 'searchsuite'

const router = new SearchRouter({
  client: new SearchSuite(),
  routes: [
    { provider: 'tavily' },
    { provider: 'tinyfish' },
  ],
})

const response = await router.search({ query: 'TypeScript documentation', maxResults: 5 })
console.log(response.routing, response.results)
```

Configure credentials for both providers. The router tries the next route only
on eligible failures: rate limits, retryable unavailable errors, timeouts, and
quota exhaustion. Authentication, invalid input or configuration, unsupported
capabilities, caller cancellation, and success (even empty results) stop.
All routed attempts enforce strict capability validation.

The default attempt limit is the number of configured routes; set
`execution: { maxAttempts: 1 }` to disable backup attempts. By default the
remaining total timeout is divided among remaining allowed attempts (e.g. the
primary gets up to 15 seconds with two routes and a 30-second budget). Set
`execution.perAttemptTimeoutMs` for a fixed per-attempt cap or request
`timeoutMs` to override the total budget. The response and routed SDK errors
include routing diagnostics with attempted routes and actual request counts.
See the [ordered failover guide](routing.md) for configuration and error policy.

## Use a `.env` file locally

Create `.env` in your application project:

```dotenv
TAVILY_API_KEY=your-api-key
```

Node.js 24 can load it without adding a dependency:

```sh
node --env-file=.env app.mjs
```

SearchSuite reads provider environment variables from `process.env`, but it does
**not** find or load `.env` files itself. Keep `.env` ignored by Git.

## Run the first search

Create `app.mjs` in your project. No constructor configuration is needed when
the matching environment variable is present:

```js
import { SearchSuite } from 'searchsuite'

const client = new SearchSuite()

const response = await client.search({
  provider: 'tavily',
  query: 'Node.js ESM package design',
  maxResults: 5,
})

console.log(`Completed in ${response.latencyMs} ms`)
for (const result of response.results) {
  console.log(result.title, result.url)
}
```

Run it with either an exported environment variable or the `.env` file:

```sh
node --env-file=.env app.mjs
```

The same request shape works with any implemented Provider once its credential
is available. See [Providers](providers.md) for defaults and typed
`providerOptions`. Tavily, Exa, DeepSeek, Zhipu, and TinyFish support
`client.fetch({ provider, url })`.

## Troubleshooting

- `ConfigurationError`: the selected provider has no usable API key, or its
  explicit `baseUrl` is not a valid HTTP(S) URL. Check the provider's recognized
  environment variable and the field-level precedence above.
- `AuthenticationError`: the upstream service returned HTTP 401 or 403. Verify
  the key, account permissions, and access to the selected product or engine.
- `RateLimitError`: the upstream service returned HTTP 429. Core calls do not
  retry; an optional router may try the next configured route.
- `SearchTimeoutError`: the SDK deadline expired or the provider returned HTTP
  408. Search requests accept a positive finite `timeoutMs` override on both
  provider and engine forms. Otherwise the client timeout applies (30 seconds
  by default). For routed searches this is the total budget, shared among
  remaining allowed attempts by default; an explicit `perAttemptTimeoutMs`
  caps each attempt. Core `fetch()` timeout is unchanged.

Errors expose safe metadata such as `code`, `provider`, `engine`, `statusCode`,
and `retryable`. Do not publish full upstream payloads without reviewing them.

## Credential safety

- Store keys in server-side environment variables or a secret manager.
- Never commit `.env`, paste credentials into examples, or send them to a browser
  bundle.
- Remove authorization headers and keys before sharing logs or provider fixtures.
- Treat `raw` as sensitive application data even though SearchSuite redacts known
  credential fields.

Continue with the [API reference](api-reference.md) or the
[provider guide](providers.md). Contributors should continue with the
[development guide](development.md).
