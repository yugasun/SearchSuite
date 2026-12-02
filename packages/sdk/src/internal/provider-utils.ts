import { ConfigurationError, InvalidRequestError } from '../errors.js'
import type { ProviderSearchContext } from '../provider.js'
import { providerCredentialEnvNames, readEnvApiKey } from './provider-credentials.js'
import { redactSecrets } from './redact.js'
import type {
  FetchProviderId,
  ProviderConfig,
  ProviderId,
  SearchEngine,
  SearchResult,
  SearchUsage,
} from '../types.js'

export interface ResolvedProviderConfig {
  apiKey: string
  baseUrl: string
}

interface ProviderOptionRule {
  description: string
  validate(value: unknown): boolean
}

function optionRule(description: string, validate: (value: unknown) => boolean): ProviderOptionRule {
  return { description, validate }
}

export const providerOptionRules = {
  boolean: optionRule('a boolean', (value) => typeof value === 'boolean'),
  string: optionRule('a string', (value) => typeof value === 'string'),
  positiveSafeInteger: optionRule(
    'a positive safe integer',
    (value) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0,
  ),
  oneOf: <T extends string | number>(values: readonly T[]) => optionRule(
    `one of ${values.map((value) => JSON.stringify(value)).join(', ')}`,
    (value) => values.includes(value as T),
  ),
  nullable: (rule: ProviderOptionRule) => optionRule(rule.description, (value) => value === null || rule.validate(value)),
  oneOfOrBoolean: <T extends string>(values: readonly T[]) => optionRule(
    `a boolean or one of ${values.map((value) => JSON.stringify(value)).join(', ')}`,
    (value) => typeof value === 'boolean' || values.includes(value as T),
  ),
}

export function resolveProviderConfig(
  context: ProviderSearchContext | { config: ProviderSearchContext['config'] },
  provider: ProviderId,
  defaultBaseUrl: string,
): ResolvedProviderConfig {
  const configured = context.config[provider] as ProviderConfig | undefined
  const apiKey = configured?.apiKey?.trim() || readEnvApiKey(provider)
  if (!apiKey) {
    throw new ConfigurationError(
      `Provider '${provider}' requires an API key; configure ${providerCredentialEnvNames[provider].join(' or ')}`,
      { provider },
    )
  }

  return { apiKey, baseUrl: resolveProviderBaseUrl(provider, configured?.baseUrl, defaultBaseUrl) }
}

export function resolveProviderBaseUrl(provider: ProviderId, configured: string | undefined, defaultBaseUrl: string): string {
  const baseUrl = (configured?.trim() || defaultBaseUrl).replace(/\/$/, '')
  let parsed: URL
  try {
    parsed = new URL(baseUrl)
  } catch (error) {
    throw new ConfigurationError(`Provider '${provider}' baseUrl is invalid`, {
      provider,
      cause: error,
    })
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ConfigurationError(`Provider '${provider}' baseUrl must use http or https`, { provider })
  }
  return baseUrl
}

function validateProviderOptions(
  value: unknown,
  allowed: readonly string[],
  provider: ProviderId | FetchProviderId,
  metadata: { engine?: SearchEngine; operation?: 'fetch' },
  rules: Readonly<Record<string, ProviderOptionRule>> = {},
): Record<string, unknown> {
  const errorMetadata = { provider, ...metadata }
  if (value === undefined) return {}
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvalidRequestError('providerOptions must be an object', errorMetadata)
  }
  const options = value as Record<string, unknown>
  for (const key of Object.keys(options)) {
    if (!allowed.includes(key)) {
      throw new InvalidRequestError(`Unknown provider option '${key}'`, errorMetadata)
    }
    const rule = rules[key]
    if (rule !== undefined && !(metadata.operation === 'fetch' && options[key] === undefined) && !rule.validate(options[key])) {
      throw new InvalidRequestError(`Provider option '${key}' must be ${rule.description}`, errorMetadata)
    }
  }
  return options
}

export function providerOptions(
  value: unknown,
  allowed: readonly string[],
  _context: ProviderSearchContext,
  provider: ProviderId,
  engine: SearchEngine,
  rules: Readonly<Record<string, ProviderOptionRule>> = {},
): Record<string, unknown> {
  return validateProviderOptions(value, allowed, provider, { engine }, rules)
}

export function fetchProviderOptions(
  value: unknown,
  allowed: readonly string[],
  provider: FetchProviderId,
  rules: Readonly<Record<string, ProviderOptionRule>> = {},
): Record<string, unknown> {
  return validateProviderOptions(value, allowed, provider, { operation: 'fetch' }, rules)
}

export function clampMaxResults(
  value: number,
  limit: number,
  context: ProviderSearchContext,
  engine: SearchEngine,
): number {
  if (value <= limit) return value
  context.warn({
    code: 'PROVIDER_LIMIT',
    provider: engine.split(':')[0] as ProviderId,
    engine,
    parameter: 'maxResults',
    message: `Provider limit is ${limit}; maxResults was reduced from ${value}`,
  })
  return limit
}

export function truncateByUnits(
  value: string,
  limit: number,
  unitWeight: (char: string) => number = () => 1,
): string {
  let units = 0
  let output = ''
  for (const char of value) {
    const weight = unitWeight(char)
    if (units + weight > limit) break
    units += weight
    output += char
  }
  return output
}

export function warnTruncation(
  context: ProviderSearchContext,
  engine: SearchEngine,
  parameter: string,
  limit: number,
): void {
  context.warn({
    code: 'PROVIDER_LIMIT',
    provider: engine.split(':')[0] as ProviderId,
    engine,
    parameter,
    message: `${parameter} was truncated to the provider limit of ${limit}`,
  })
}

export function toIsoDate(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined
  const timestamp = Date.parse(String(value))
  return Number.isNaN(timestamp) ? undefined : new Date(timestamp).toISOString()
}

export function safeRaw(value: unknown): unknown {
  return redactSecrets(value)
}

export function normalizedResult(input: {
  url?: unknown
  title?: unknown
  snippet?: unknown
  content?: unknown
  score?: unknown
  publishedAt?: unknown
  raw?: unknown
}): SearchResult | undefined {
  if (typeof input.url !== 'string' || input.url.trim().length === 0) return undefined
  let url: URL
  try {
    url = new URL(input.url.trim())
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  const title = typeof input.title === 'string' && input.title.trim().length > 0
    ? input.title.trim()
    : url.hostname || url.toString()
  const result: SearchResult = { title, url: url.toString() }
  if (typeof input.snippet === 'string' && input.snippet.trim()) result.snippet = input.snippet.trim()
  if (typeof input.content === 'string' && input.content.trim()) result.content = input.content.trim()
  if (typeof input.score === 'number' && Number.isFinite(input.score)) result.score = input.score
  const publishedAt = toIsoDate(input.publishedAt)
  if (publishedAt !== undefined) result.publishedAt = publishedAt
  if (input.raw !== undefined) result.raw = safeRaw(input.raw)
  return result
}

export function mapUsage(value: unknown): SearchUsage | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const usage: SearchUsage = {}
  if (typeof record.requests === 'number') usage.requests = record.requests
  if (typeof record.credits === 'number') usage.credits = record.credits
  if (Object.keys(usage).length === 0) return undefined
  usage.raw = safeRaw(value)
  return usage
}

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
