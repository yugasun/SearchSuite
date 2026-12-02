# @searchsuite/cli

[SearchSuite](https://github.com/yugasun/SearchSuite) · [CLI guide](https://github.com/yugasun/SearchSuite/blob/main/docs/cli.md) · [Agent skill](https://github.com/yugasun/SearchSuite/blob/main/skills/searchsuite/SKILL.md)

Web search, ordered backups and page-content retrieval from the terminal. Built on Commander and the `searchsuite` SDK, with normalized JSON output for scripts and AI agents. Requires Node.js 24+.

## Quick start

Discover providers and their official API key setup pages:

```sh
npx @searchsuite/cli providers --format text
npx @searchsuite/cli auth tavily --open --format text
```

Set a credential in your environment or in `.env` in the current directory:

```dotenv
TAVILY_API_KEY=<your-api-key>
```

```sh
npx @searchsuite/cli search Node.js documentation --max-results 5
```

To use the shorter command name, install globally:

```sh
npm install -g @searchsuite/cli
searchsuite --help
```

## Commands

| Command | Purpose |
| --- | --- |
| `searchsuite search <query...>` | Search with a provider or explicit engine; optionally configure ordered backups |
| `searchsuite fetch <url>` | Retrieve page content from one provider |
| `searchsuite providers` | List supported providers, setup URLs and local credential status |
| `searchsuite auth <provider> --open` | Open the official API key setup page; does not log in or store credentials |

Use `--help` on any command for available options.

```sh
# Explicit mode
searchsuite search Node.js documentation --engine tavily:advanced

# Ordered backups (configure credentials for each provider)
searchsuite search Node.js documentation --provider tavily --backup exa:neural --timeout-ms 15000

# Retrieve page content
searchsuite fetch https://nodejs.org/en/learn --provider tavily --format text
```

## Provider selection and credentials

1. Explicit `--provider` or `--engine` (search only).
2. Command-specific environment default: `SEARCHSUITE_ENGINE` or `SEARCHSUITE_FETCH_PROVIDER`.
3. First eligible configured provider in catalog order, as shown by `providers`.

The CLI reads recognized settings from `.env` in the current directory; existing environment variables take precedence. `--api-key` can override the selected primary provider credential when a selector is given, but environment credentials are recommended to avoid exposing keys in shell history. Backups are never inferred from configured credentials. AnySearch supports anonymous search only when selected explicitly.

Search is supported by eleven providers; fetch is supported by Tavily, Exa, DeepSeek, Zhipu and TinyFish. See the [provider guide](https://github.com/yugasun/SearchSuite/blob/main/docs/providers.md) for credentials, engines and capabilities.

## Output and exit status

The default output is normalized JSON on stdout, without `raw` provider data; diagnostics go to stderr. Use `--format text` for human-readable output. Capabilities are validated strictly.

| Exit status | Meaning |
| --- | --- |
| `0` | Success, including empty search results |
| `1` | Execution failure |
| `2` | Invalid arguments or configuration |
| `130` / `143` | Interrupted / terminated |

For the full command contract and routing behavior, see the [CLI guide](https://github.com/yugasun/SearchSuite/blob/main/docs/cli.md).

[MIT License](LICENSE)
