import { SearchAbortedError, SearchRouter, SearchSuite, type SearchWarning } from 'searchsuite'
import { parseCliArguments } from './arguments.js'
import { loadCliEnvironment } from './environment.js'
import type { OutputFormat } from './errors.js'
import { formatProviderList, prepareProviderAuth } from './onboarding.js'
import { formatError, formatFetch, formatSearch, formatWarning } from './output.js'
import { configuredSecrets, selectFetchProvider, selectedProviderConfig, selectSearchRoutes } from './selection.js'

export interface CliDependencies {
  env: Readonly<Record<string, string | undefined>>
  cwd?: string
  stdout: (value: string) => void
  stderr: (value: string) => void
  version: string
  fetch?: typeof globalThis.fetch
  openBrowser?: (url: string) => Promise<void>
  signal?: AbortSignal
}

/** Execute one CLI command without mutating process state. */
export async function runCli(argv: readonly string[], deps: CliDependencies): Promise<number> {
  let format: OutputFormat = 'json'
  try {
    const args = parseCliArguments(argv, deps.version)
    if (args.command === 'output') { deps.stdout(args.text); return 0 }
    format = args.format
    if (deps.signal?.aborted) throw new SearchAbortedError()
    const env = deps.cwd === undefined ? deps.env : loadCliEnvironment(deps.cwd, deps.env)
    if (args.command === 'providers') {
      deps.stdout(formatProviderList(env, format))
      return 0
    }
    if (args.command === 'auth') {
      const result = await prepareProviderAuth(args, env, deps.openBrowser)
      deps.stdout(result.output)
      return result.exitCode
    }
    const secrets = configuredSecrets(env, args.apiKey)
    const requestSignal = deps.signal === undefined ? {} : { signal: deps.signal }
    const options = {
      unsupportedParamMode: 'strict' as const,
      ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
      ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }),
      onWarning: (warning: SearchWarning) => deps.stderr(formatWarning(warning, format)),
    }
    if (args.command === 'fetch') {
      const provider = selectFetchProvider(args, env)
      const client = new SearchSuite({ ...options, providers: selectedProviderConfig([provider], env, args.apiKey) })
      const response = await client.fetch({ provider, url: args.url, ...requestSignal })
      if (deps.signal?.aborted) throw new SearchAbortedError()
      deps.stdout(formatFetch(response, format, secrets))
    } else {
      const [primary, ...backups] = selectSearchRoutes(args, env)
      const client = new SearchSuite({ ...options, providers: selectedProviderConfig([primary.provider, ...backups.map(route => route.provider)], env, args.apiKey) })
      const request = {
        query: args.query,
        ...(args.maxResults === undefined ? {} : { maxResults: args.maxResults }),
        ...(args.timeRange === undefined ? {} : { timeRange: args.timeRange }),
        ...(args.includeDomains === undefined ? {} : { includeDomains: args.includeDomains }),
        ...(args.excludeDomains === undefined ? {} : { excludeDomains: args.excludeDomains }),
        ...requestSignal,
      }
      const response = backups.length === 0
        ? await client.search({ engine: primary.full, ...request })
        : await new SearchRouter({ client, routes: [primary, ...backups].map(route => ({ engine: route.full })) }).search(request)
      if (deps.signal?.aborted) throw new SearchAbortedError()
      deps.stdout(formatSearch(response, format, secrets))
    }
    return 0
  } catch (error) {
    const failure = formatError(error, format)
    deps.stderr(failure.output)
    return failure.exitCode
  }
}
