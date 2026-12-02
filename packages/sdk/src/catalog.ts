import { getProviderEngines, parseEngine, resolveProviderEngine } from './internal/engine.js'
import { isFetchProvider } from './internal/fetch-normalize.js'
import { providerCredentialEnvNames, readEnvApiKey } from './internal/provider-credentials.js'
import type { ProviderId, SearchEngine } from './types.js'

/** Static, side-effect-free description of one built-in provider. */
export interface ProviderCatalogEntry {
  readonly id: ProviderId
  /** Engine IDs in `provider:mode` form, in documented order. */
  readonly engines: readonly SearchEngine[]
  /** Engine used when only the provider is selected. */
  readonly defaultEngine: SearchEngine
  /** Whether the provider supports page-content fetch. */
  readonly fetch: boolean
  /** Credential environment variables in lookup priority order. */
  readonly credentialEnv: readonly string[]
  /** Whether a provider endpoint must be configured explicitly. */
  readonly endpointRequired: boolean
  /** Whether search can be used without a credential. */
  readonly anonymousSearch: boolean
}

/** Built-in providers in documented catalog order. Contains no credentials and performs no I/O. */
export const providerCatalog: readonly ProviderCatalogEntry[] = Object.freeze(
  (Object.keys(providerCredentialEnvNames) as ProviderId[]).map(id => Object.freeze({
    id,
    engines: Object.freeze(getProviderEngines(id).map(mode => `${id}:${mode}` as SearchEngine)),
    defaultEngine: resolveProviderEngine(id).full,
    fetch: isFetchProvider(id),
    credentialEnv: Object.freeze([...providerCredentialEnvNames[id]]),
    endpointRequired: id === 'alibaba',
    anonymousSearch: id === 'anysearch',
  })),
)

/** Validate and normalize a `provider:mode` engine ID. Throws `InvalidEngineError`. */
export function parseSearchEngine(value: string): SearchEngine {
  return parseEngine(value).full
}

/** Read the first nonblank credential for a provider from an environment record. */
export function readProviderApiKey(provider: ProviderId, env: Readonly<Record<string, string | undefined>>): string | undefined {
  return readEnvApiKey(provider, env)
}
