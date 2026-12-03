import { InvalidEngineError, type FetchProviderId, type ProviderId, type SearchEngine } from '@seekagent/sdk'
import { parseSearchEngine, providerCatalog, readProviderApiKey, type ProviderCatalogEntry } from '@seekagent/sdk/catalog'

export type Environment = Readonly<Record<string, string | undefined>>

/** A selected provider and the full engine ID used for the SDK request. */
export interface SelectedEngine {
  provider: ProviderId
  full: SearchEngine
}

export const providerIds: readonly ProviderId[] = providerCatalog.map(entry => entry.id)
const entries = new Map<string, ProviderCatalogEntry>(providerCatalog.map(entry => [entry.id, entry]))

export function isProviderId(value: string): value is ProviderId {
  return entries.has(value)
}

export function catalogEntry(provider: ProviderId): ProviderCatalogEntry {
  return entries.get(provider)!
}

export function isFetchProvider(value: string): value is FetchProviderId {
  return entries.get(value)?.fetch === true
}

export function credentialEnvNames(provider: ProviderId): readonly string[] {
  return catalogEntry(provider).credentialEnv
}

export function readApiKey(provider: ProviderId, env: Environment): string | undefined {
  return readProviderApiKey(provider, env)
}

/** Resolve `provider` to its default engine, or validate `provider:mode`. */
export function resolveSelector(value: string): SelectedEngine {
  if (value.includes(':')) {
    const full = parseSearchEngine(value)
    return { provider: full.slice(0, full.indexOf(':')) as ProviderId, full }
  }
  const provider = value.trim().toLowerCase()
  if (!isProviderId(provider)) throw new InvalidEngineError('Unknown search provider', { value })
  return { provider, full: catalogEntry(provider).defaultEngine }
}
