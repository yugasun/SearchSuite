# Command-line interface (CLI)

The SearchSuite CLI is published separately as `@searchsuite/cli`, so the
`searchsuite` SDK keeps zero runtime dependencies. It requires Node.js 24 or
newer, uses the SDK's provider adapters and normalized results, and is built on
[Commander](https://github.com/tj/commander.js). No TypeScript program is needed
to search or retrieve page content.

## Quick start

Find a provider and obtain its API key from the official site:

```sh
npx @searchsuite/cli providers --format text
npx @searchsuite/cli auth tavily --open --format text
```

Set the credentials for the providers you intend to use. The CLI selects the
first eligible configured search provider in the catalog order by default:

```sh
npx @searchsuite/cli search Node.js documentation --max-results 5
```

Or select a provider, an engine, or an ordered primary and backup list:

```sh
npx @searchsuite/cli search Node.js documentation --provider tavily
npx @searchsuite/cli search Node.js documentation --engine tavily:advanced
npx @searchsuite/cli search Node.js documentation --provider tavily --backup tinyfish --backup exa:neural --timeout-ms 15000
npx @searchsuite/cli fetch https://nodejs.org/en/learn --provider tinyfish --format text
```

You can also install the package globally with `npm install -g @searchsuite/cli`
and run `searchsuite` directly. Use `npx @searchsuite/cli --help`,
`npx @searchsuite/cli search --help`, `npx @searchsuite/cli fetch --help`, or
`npx @searchsuite/cli --version` to inspect usage and the installed version.
Help (`-h`) and global version (`-v`) do not require credentials or make network
requests.

## Commands and options

### `providers`

`searchsuite providers [--format json|text]` lists all eleven providers, full
engine IDs, search/fetch support, API key environment variable names, and official
setup URLs. Each entry includes a `credentialStatus`: `configured`, `missing`,
`anonymous` (AnySearch without a key), or `missing-endpoint` (Alibaba with a key
but no configured workspace origin). Status reflects local environment presence
only, not key validity, endpoint validity, account access, quota, or health.
No API requests are made and no credential values are printed.

### `auth <provider>`

```sh
npx @searchsuite/cli auth tavily
npx @searchsuite/cli auth exa --open --format text
```

`auth` returns the provider's setup URL, credential variable names, local status,
and instructions. `--open` requests the OS default browser on macOS, Windows,
or Linux. Without `--open`, it only prints guidance. It never logs in, collects,
creates, persists or verifies keys. If the launcher cannot start, the command
returns exit 1 with the setup URL and manual instructions on stdout; `browserLaunch`
reports `not-requested`, `requested` or `failed`, not an authentication outcome.
A started launcher may still fail in a headless environment; use the printed URL.

For all commands JSON is the default; use `--format text` for human-readable
output. Neither discovery nor automatic configuration errors open a browser.

### `search <query...>`

Unquoted positional words are joined with spaces. A quoted query also works;
use the shell `--` separator before positional text beginning with a hyphen.
A blank query is invalid.

| Option | Meaning |
| --- | --- |
| `--provider <provider>` | Use a provider's default engine. Mutually exclusive with `--engine`. |
| `--engine <provider:engine>` | Use a specific search engine. Mutually exclusive with `--provider`. |
| `--api-key <key>` | Override the selected primary provider's API key for this command. Requires an explicit or environment default selector. |
| `--backup <provider-or-engine>` | Append an explicitly ordered backup; repeat up to seven times. |
| `--max-results <integer>` | Positive safe integer; the SDK default is 10 and provider-specific limits still apply. |
| `--timeout-ms <integer>` | Positive integer up to 2147483647 ms; default 30000 ms. Total deadline when backups are configured. |
| `--time-range <range>` | `day`, `week`, `month`, or `year`. |
| `--include-domain <domain>` | Include a domain; repeat for multiple domains. |
| `--exclude-domain <domain>` | Exclude a domain; repeat for multiple domains. |
| `--format <format>` | `json` (default) or `text`. |

See the [provider guide](providers.md) for the engine list, result limits, and
capability matrix. CLI searches always use strict capability validation: an
unsupported filter fails rather than being silently ignored, even without backups.

### `fetch <url>`

Retrieve content for exactly one absolute HTTP(S) URL without embedded
credentials. Quote the URL when shell metacharacters are present.

| Option | Meaning |
| --- | --- |
| `--provider <provider>` | One of `tavily`, `exa`, `deepseek`, `zhipu`, or `tinyfish`. |
| `--api-key <key>` | Override the selected fetch provider's API key for this command. |
| `--timeout-ms <integer>` | Positive integer up to 2147483647 ms; default 30000 ms. |
| `--format <format>` | `json` (default) or `text`. |

Fetch uses the provider's content-fetch defaults and has no backups or engine
selector. The CLI rejects unknown or cross-command options, missing values,
repeated single-value options, invalid numbers, and invalid positional arguments
before making a provider request.

## Provider selection and credentials

Search and fetch select their primary provider independently:

1. An explicit selector: `--provider` or `--engine` for search, `--provider`
   for fetch.
2. A non-empty environment default: `SEARCHSUITE_ENGINE` for search (a bare
   provider name or full `provider:engine`), `SEARCHSUITE_FETCH_PROVIDER` for
   fetch (a bare fetch provider name only).
3. If neither selector is present, select the first eligible provider with a
   non-empty configured API key in the fixed catalog order (the order shown by
   `providers` and in the credential table below). File line order and environment
   variable insertion order do not affect selection. If no provider is eligible,
   report a configuration error. Other configured providers are not implicit backups.

An invalid or unconfigured explicit/default selection is an error, not a
reason to choose another provider. Aliases for the same key count as one
provider. Only providers supporting the command are eligible for auto-selection.
Alibaba also needs its workspace endpoint. No automatic provider probing or
implicit backups occur.

### Explicit API keys

Both commands accept `--api-key` to override the selected provider's environment
credential for one invocation:

```sh
npx @searchsuite/cli search Node.js documentation --provider tavily --api-key '<your-api-key>' --max-results 5
npx @searchsuite/cli fetch https://nodejs.org/en/learn --provider tinyfish --api-key '<your-api-key>'
```

When passing `--api-key`, select the provider with `--provider`, `--engine`
(search only), or the command's environment default. Credential-based automatic
selection is disabled for that invocation, so the key cannot be accidentally
associated with an inferred provider. An empty or repeated `--api-key` is invalid.
The key applies only to the selected primary provider, including backup engines
of that same provider. Other backup providers retain their own environment keys.
The CLI does not persist the key or modify environment variables.

**Prefer environment variables for credentials.** Command-line arguments can be
visible in shell history, process listings and monitoring tools. The CLI omits
credentials from diagnostics and redacts echoed key values, but cannot protect
secrets exposed through the invoking shell or operating system.

| Provider | Credential environment variables (lookup order) | Fetch support | Official key setup |
| --- | --- | --- | --- |
| `baidu` | `BAIDU_API_KEY`, `QIANFAN_API_KEY` | No | [Qianfan API keys](https://console.bce.baidu.com/qianfan/ais/console/apiKey) |
| `doubao` | `DOUBAO_API_KEY`, `DOUBAO_SEARCH_API_KEY` | No | [Search Infinity API keys](https://console.volcengine.com/search-infinity/api-key?tab=post_paid) |
| `tavily` | `TAVILY_API_KEY` | Yes | [Tavily dashboard](https://app.tavily.com) |
| `exa` | `EXA_API_KEY` | Yes | [Exa API keys](https://dashboard.exa.ai/api-keys) |
| `serper` | `SERPER_API_KEY` | No | [Serper API keys](https://serper.dev/api-keys) |
| `deepseek` | `DEEPSEEK_API_KEY` | Yes | [DeepSeek API keys](https://platform.deepseek.com/api_keys) |
| `zhipu` | `ZHIPU_API_KEY` | Yes | [Zhipu API keys](https://bigmodel.cn/usercenter/proj-mgmt/apikeys) |
| `bocha` | `BOCHA_API_KEY` | No | [Bocha API keys](https://open.bochaai.com/api-keys) |
| `alibaba` | `DASHSCOPE_API_KEY` | No | [Model Studio API keys (Beijing; choose your region)](https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key) |
| `anysearch` | `ANYSEARCH_API_KEY` (optional) | No | [AnySearch API keys](https://www.anysearch.com/console/api-keys) |
| `tinyfish` | `TINYFISH_API_KEY` | Yes | [TinyFish API keys](https://agent.tinyfish.ai/api-keys) |

These are public official console links (some require sign-in). The direct REST
APIs used here authenticate with API keys. Some providers offer browser login in
their own CLI or MCP clients, but this does not establish a public third-party
REST OAuth flow: see [Tavily CLI](https://docs.tavily.com/documentation/tavily-cli),
[Exa authentication](https://exa.ai/auth.md), [TinyFish authentication](https://docs.tinyfish.ai/authentication),
[Qianfan CLI](https://github.com/baidubce/qianfan-cli), and
[Model Studio CLI](https://help.aliyun.com/zh/model-studio/cli/installation).
SearchSuite does not reuse those clients' login sessions or OAuth credentials.

AnySearch can use its anonymous quota without a key, but must be explicitly
selected (by command argument or default selector) when no key is configured.
It is never inferred as an anonymous fallback.

```sh
npx @searchsuite/cli search Node.js documentation --provider anysearch
```

Alibaba requires `SEARCHSUITE_ALIBABA_BASE_URL` as well as an API key from `DASHSCOPE_API_KEY` or `--api-key`.
Set the URL to the workspace region origin; for example, for a mainland China
workspace:

```sh
export SEARCHSUITE_ALIBABA_BASE_URL=https://dashscope.aliyuncs.com
npx @searchsuite/cli search Node.js documentation --provider alibaba
```

The CLI passes this endpoint as explicit Alibaba SDK configuration. It is not
a new SDK base URL environment-variable convention for other providers.

To override the catalog priority when several providers have credentials, set explicit defaults:

```sh
export SEARCHSUITE_ENGINE=tavily:basic
export SEARCHSUITE_FETCH_PROVIDER=tinyfish
npx @searchsuite/cli search Node.js documentation --max-results 5
npx @searchsuite/cli fetch https://nodejs.org/en/learn
```

### Local `.env` configuration

The CLI automatically reads `.env` from the **current working directory** (not
the installation directory). For example, create a local `.env` file:

```dotenv
TAVILY_API_KEY=<your-tavily-key>
TINYFISH_API_KEY=<your-tinyfish-key>
SEARCHSUITE_ENGINE=tavily:basic
SEARCHSUITE_FETCH_PROVIDER=tinyfish
```

```sh
npx @searchsuite/cli providers --format text
npx @searchsuite/cli search Node.js documentation --max-results 5
npx @searchsuite/cli fetch https://nodejs.org/en/learn
```

Explicit command options win over environment defaults. Credentials use
`--api-key` > exported provider credentials (including aliases) > `.env`.
An existing environment variable, including an empty value, takes precedence
over the same variable in `.env`. Provider selection and Alibaba endpoint
settings use the same environment-over-file precedence.

Only the credential variables listed above and the three `SEARCHSUITE_*`
settings are read from the file. Node's native dotenv parser supports quoted
values, comments, and `export` prefixes. No variable expansion, parent-directory
search, `.env.local` loading, or mutation of `process.env` is performed. A missing
file is fine; an unreadable file is a configuration error. Help and version do
not read the file. SDK imports do not load `.env` automatically. Keep `.env`
ignored by Git. Never commit keys or expose them in logs.

## Ordered search failover

Only `--backup` enables failover. Configure credentials for the primary and
all backups. With no backups the SDK makes a direct strict search; with backups
it uses `SearchRouter`, which attempts one to eight declared routes in order.

Failover proceeds only on rate limits, retryable unavailable/network/5xx
errors, per-attempt timeout, or quota exhaustion. Success (including empty
results), authentication failure, invalid input/configuration, unsupported
capabilities, or caller cancellation stop the operation. There are no same-route
retries, overlapping attempts, or implicit fallback providers. Different
routes may use the same provider or engine.

The default timeout is 30 seconds in total. The router divides the remaining
budget among remaining allowed attempts and stops on overall expiry. For
example, with two routes and `--timeout-ms 15000`, the first route initially
receives 7500 ms; the second can use the remaining budget if failover occurs.
See [ordered search failover](routing.md) for details.

## Output and exit status

Success, help, and version output go to stdout. Warnings and errors go to
stderr. JSON is the default regardless of whether stdout is a terminal.
`--format text` produces concise search results or the fetched body and removes
terminal control characters. It does not convert the fetched content format.

In JSON mode the CLI writes one normalized JSON object on success. It excludes
`raw` at every response level and redacts configured API key values echoed in
output. Optional SDK fields may be omitted.

| Operation | JSON fields |
| --- | --- |
| Search | `provider`, `engine`, `query`, `results`, `latencyMs`; optional `answer`, `usage`, `routing` |
| Search result | `title`, `url`; optional `snippet`, `content`, `score`, `publishedAt` |
| Usage | Optional `requests`, `credits` |
| Fetch | `provider`, `url`, `statusCode`, `body` (`kind: "html"` or `"text"`, `content`), `truncated`, `latencyMs` |
| Routing | Successful `routeId`, `provider`, `engine`; aggregate `requestCount` and `attempts` (also available in traces for routed errors) |
| Route attempt | `routeId`, `provider`, `engine`, `latencyMs`, `requestCount`, `outcome`, optional `errorCode` |

Routing counters record actual fetch invocations; local pre-request failures
have a count of zero. Provider-reported usage is separate from routing counts.

Failures produce no partial stdout results. In JSON mode stderr contains
compact, machine-readable diagnostics with stable error codes and safe routing
information where available, using fixed safe messages rather than upstream
error payloads. For example:

```json
{"error":{"code":"AUTHENTICATION_ERROR","message":"Provider authentication failed. Check the API key."}}
```

Configuration and authentication errors for a known provider also include
`error.guidance` containing `setupUrl`, `credentialEnv`, `authCommand` and, when
needed, `requiredEnv`. If no eligible key exists, the CLI suggests `providers` and `auth`. Warnings use a separate
`warning` object on stderr. Neither warnings nor errors serialize raw upstream
data, causes, stacks, or credentials. The `auth --open` command is a special
case: it prints the complete manual setup guide even if browser launch fails.

| Exit status | Meaning |
| --- | --- |
| `0` | Success (including empty search results), help, or version. |
| `1` | Execution error, such as authentication failure, timeout, provider failure, an unsupported capability, or inability to start a requested browser launcher. |
| `2` | Invalid CLI arguments or configuration, including SDK local validation (such as conflicting domain filters or provider-specific input limits). Upstream HTTP 400/422 rejections remain execution errors (`1`). |
| `130` | Interrupted by SIGINT. |
| `143` | Terminated by SIGTERM. |

## When to use the SDK

The CLI intentionally exposes common search parameters, explicit ordered
backups, and single-page fetch. To use typed `providerOptions`, custom provider
endpoints, router execution settings such as `failoverOnQuota`, or injected
fetch, import `SearchSuite` and `SearchRouter` from `searchsuite` instead.
Provider metadata used by the CLI (catalog order, engines, fetch support and
credential variables) is available from the data-only `searchsuite/catalog`
subpath. See
[getting started](getting-started.md), the [API reference](api-reference.md),
and the [provider guide](providers.md).
