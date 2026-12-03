# @seekagent/cli

[SeekAgent](https://github.com/yugasun/SearchSuite) · [Interactive snippet builder](https://searchsuite.vercel.app/#demo) · [CLI guide](https://github.com/yugasun/SearchSuite/blob/main/docs/cli.md) · [Agent skill](https://github.com/yugasun/SearchSuite/blob/main/skills/seekagent/SKILL.md)

Web search, ordered backups and page-content retrieval from the terminal. Built on Commander and the `@seekagent/sdk` SDK, with normalized JSON output for scripts and AI agents. Requires Node.js 24+.

> **Migration:** This package replaces `@searchsuite/cli`; its executable is `seekagent` rather than `searchsuite`. Rename the CLI configuration prefix `SEARCHSUITE_` to `SEEKAGENT_` (provider API key variables are unchanged). It uses the new `@seekagent/sdk` package, not the old `searchsuite` package. No legacy aliases are provided.

## Quick start

Run directly with npx, without a global installation:

```sh
npx @seekagent/cli providers --format text
npx @seekagent/cli auth tavily --format text
```

These commands list supported providers and show official API key setup pages without making provider requests. Add `--open` to `auth` to request a browser launch; credential status only reflects local configuration, not actual key validity.

Set a credential in your environment or in `.env` in the current directory:

```dotenv
TAVILY_API_KEY=<your-api-key>
```

```sh
npx @seekagent/cli search Node.js documentation --provider tavily --max-results 5
```

Alternatively, install globally with `npm install -g @seekagent/cli` and run `seekagent`.

The [interactive snippet builder](https://searchsuite.vercel.app/#demo) generates CLI or TypeScript examples locally in your browser without API keys or provider requests.

## Commands

| Command | Purpose |
| --- | --- |
| `search <query...>` | Search with a provider or explicit engine; optionally configure ordered backups |
| `fetch <url>` | Retrieve page content from one provider |
| `providers` | List supported providers, setup URLs and local credential status |
| `auth <provider> [--open]` | Show official API key setup guidance or request a browser launch; does not log in or store credentials |

Use `--help` on any command for available options.

```sh
# Explicit mode
npx @seekagent/cli search Node.js documentation --engine tavily:advanced

# Ordered backups (configure credentials for each provider)
npx @seekagent/cli search Node.js documentation --provider tavily \
  --backup tinyfish --backup exa:neural --timeout-ms 15000

# Retrieve page content
npx @seekagent/cli fetch https://nodejs.org/en/learn --provider tavily --format text
```

Only `--backup` enables failover. Routes run sequentially, at most eight in total, within the shared timeout. Rate limits, retryable unavailable errors, per-attempt timeouts and quota exhaustion may trigger the next route. Success (including empty results), authentication, validation errors and caller cancellation stop execution. There are no implicit backups or same-route retries.

## Provider selection and credentials

1. Explicit `--provider` or `--engine` (search only).
2. Command-specific environment default: `SEEKAGENT_ENGINE` or `SEEKAGENT_FETCH_PROVIDER`.
3. First eligible configured provider in catalog order, as shown by `providers`.

The CLI reads recognized settings from `.env` in the current directory; existing environment variables take precedence. `--api-key` can override the selected primary provider credential when a selector is given, but environment credentials are recommended to avoid exposing keys in shell history. Backups are never inferred from configured credentials. AnySearch supports anonymous search only when selected explicitly.

Search is supported by eleven providers; fetch is supported by Tavily, Exa, DeepSeek, Zhipu and TinyFish. Alibaba additionally requires `SEEKAGENT_ALIBABA_BASE_URL`, the workspace origin. See the [provider guide](https://github.com/yugasun/SearchSuite/blob/main/docs/providers.md) for credentials, engines and capabilities.

## Install with an agent

Copy this prompt into your coding agent:

```text
Install SeekAgent for me using the skill instructions at https://github.com/yugasun/SearchSuite/blob/main/skills/seekagent/SKILL.md. Install the skill in your supported skill directory and set up the published @seekagent/cli package. Check Node.js 24+ and run npx @seekagent/cli providers to check configured providers. Guide me to configure my preferred provider if needed, without requesting API keys in chat. Confirm that the skill is ready to use.
```

## Output and exit status

For scripts and agents, keep the default JSON output: one normalized object on stdout on success, without `raw` provider data, with configured API keys redacted. Warnings and safe diagnostic objects go to stderr; check the exit status before consuming results. `routing.attempts` and `routing.requestCount` expose ordered attempts and actual request counts when backups are configured. Use `--format text` for human-readable output. Capabilities are validated strictly; cancellation never triggers failover.

| Exit status | Meaning |
| --- | --- |
| `0` | Success, including empty search results |
| `1` | Execution failure |
| `2` | Invalid arguments or configuration |
| `130` / `143` | Interrupted / terminated |

For the full command contract and routing behavior, see the [CLI guide](https://github.com/yugasun/SearchSuite/blob/main/docs/cli.md).

[MIT License](LICENSE)
