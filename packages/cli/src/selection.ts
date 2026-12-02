import type { FetchProviderId, ProviderConfigMap, ProviderId } from 'searchsuite'
import type { Command, FetchArguments, SearchArguments } from './arguments.js'
import { CliUsageError } from './errors.js'
import { catalogEntry, credentialEnvNames, isFetchProvider, providerIds, readApiKey, resolveSelector, type Environment, type SelectedEngine } from './providers.js'

function alibabaBaseUrl(env: Environment): string | undefined {
  return env.SEARCHSUITE_ALIBABA_BASE_URL?.trim() || undefined
}

function inferProvider(command: Command, env: Environment): ProviderId {
  // Follow the documented provider catalog order, independent of environment insertion order.
  const first = providerIds.find(provider =>
    (command === 'search' || isFetchProvider(provider)) &&
    readApiKey(provider, env) &&
    (!catalogEntry(provider).endpointRequired || alibabaBaseUrl(env)),
  )
  if (first !== undefined) return first
  const guidance = providerIds.filter(provider => command === 'search' || isFetchProvider(provider))
    .map(provider => `${provider}: ${credentialEnvNames(provider).join(' or ')}`)
    .join('; ')
  throw new CliUsageError(`No eligible provider credentials found. Configure ${guidance}.${command === 'search' ? ' Alibaba also requires SEARCHSUITE_ALIBABA_BASE_URL; use --provider anysearch for anonymous search.' : ''} Run searchsuite providers for official setup URLs, or searchsuite auth <provider> --open to open the key setup page.`)
}

export function selectSearchRoutes(args: SearchArguments, env: Environment): [SelectedEngine, ...SelectedEngine[]] {
  if (args.apiKey !== undefined && args.provider === undefined && args.engine === undefined && !env.SEARCHSUITE_ENGINE?.trim()) {
    throw new CliUsageError('--api-key requires --provider, --engine or SEARCHSUITE_ENGINE.')
  }
  const primary = args.engine !== undefined ? resolveSelector(args.engine)
    : args.provider !== undefined ? resolveSelector(args.provider)
      : env.SEARCHSUITE_ENGINE?.trim() ? resolveSelector(env.SEARCHSUITE_ENGINE.trim())
        : resolveSelector(inferProvider('search', env))
  return [primary, ...args.backups.map(resolveSelector)]
}

export function selectFetchProvider(args: FetchArguments, env: Environment): FetchProviderId {
  if (args.apiKey !== undefined && args.provider === undefined && !env.SEARCHSUITE_FETCH_PROVIDER?.trim()) {
    throw new CliUsageError('--api-key requires --provider or SEARCHSUITE_FETCH_PROVIDER.')
  }
  const provider = (args.provider ?? (env.SEARCHSUITE_FETCH_PROVIDER?.trim() || inferProvider('fetch', env))).trim().toLowerCase()
  if (!isFetchProvider(provider)) throw new CliUsageError('fetch supports tavily, exa, deepseek, zhipu and tinyfish only.')
  return provider
}

/** Build explicit SDK configuration from the same environment used for discovery. */
export function selectedProviderConfig(providers: readonly [ProviderId, ...ProviderId[]], env: Environment, primaryApiKey?: string): ProviderConfigMap {
  const config: ProviderConfigMap = {}
  for (const provider of providers) {
    const apiKey = (provider === providers[0] ? primaryApiKey : undefined) ?? readApiKey(provider, env)
    const baseUrl = provider === 'alibaba' ? alibabaBaseUrl(env) : undefined
    config[provider] = { ...(apiKey ? { apiKey } : {}), ...(baseUrl ? { baseUrl } : {}) }
  }
  return config
}

export function configuredSecrets(env: Environment, explicitApiKey?: string): string[] {
  const keys = providerIds.flatMap(provider => credentialEnvNames(provider).map(name => env[name]?.trim()).filter((key): key is string => Boolean(key)))
  if (explicitApiKey !== undefined) keys.push(explicitApiKey)
  return [...new Set(keys)].sort((a, b) => b.length - a.length)
}
