import { SearchSuiteError, type FetchResponse, type RoutedSearchResponse, type SearchRouteDecision, type SearchResponse, type SearchWarning } from 'searchsuite'
import { CliUsageError, type OutputFormat } from './errors.js'
import { setupGuidance } from './onboarding.js'

type SearchErrorCode = SearchSuiteError['code']
const messages: Record<SearchErrorCode, string> = {
  SEARCH_SUITE_ERROR: 'SearchSuite execution failed.',
  CONFIGURATION_ERROR: 'Provider configuration is missing or invalid. Check the credential and endpoint settings.',
  INVALID_ENGINE: 'Unknown or invalid search provider or engine. See search --help.',
  UNSUPPORTED_CAPABILITY: 'The selected provider does not support a requested capability.',
  SEARCH_ABORTED: 'The operation was aborted.',
  AUTHENTICATION_ERROR: 'Provider authentication failed. Check the API key.',
  RATE_LIMIT_ERROR: 'Provider rate limit exceeded.',
  QUOTA_EXCEEDED: 'Provider quota exhausted.',
  INVALID_REQUEST: 'The provider rejected the request or its parameters.',
  PROVIDER_UNAVAILABLE: 'The provider is unavailable.',
  SEARCH_TIMEOUT: 'The operation timed out.',
  SEARCH_ROUTING_ERROR: 'Invalid search route configuration.',
}

function safeText(value: string, secrets: readonly string[]): string {
  // Replace all configured key values in untrusted data, including keys echoed by a provider.
  if (secrets.length === 0) return value
  const pattern = new RegExp(secrets.map(secret => secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g')
  return value.replace(pattern, '[REDACTED]')
}

function terminalText(value: string): string {
  // Prevent content from issuing terminal control commands; retain tabs and line breaks.
  // oxlint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
}

function routingTrace(routing: SearchRouteDecision | undefined) {
  if (routing === undefined) return undefined
  return {
    routeId: routing.routeId, provider: routing.provider, engine: routing.engine, requestCount: routing.requestCount,
    attempts: routing.attempts.map(attempt => ({
      routeId: attempt.routeId, provider: attempt.provider, engine: attempt.engine, outcome: attempt.outcome,
      latencyMs: attempt.latencyMs, requestCount: attempt.requestCount, errorCode: attempt.errorCode,
    })),
  }
}

function json(value: unknown): string { return `${JSON.stringify(value)}\n` }

export function formatSearch(response: SearchResponse | RoutedSearchResponse, format: OutputFormat, secrets: readonly string[]): string {
  const text = (value: string | undefined) => value === undefined ? undefined : safeText(value, secrets)
  const normalized = {
    provider: response.provider, engine: response.engine, query: text(response.query), answer: text(response.answer),
    results: response.results.map(result => ({
      title: text(result.title), url: text(result.url), snippet: text(result.snippet), content: text(result.content),
      score: result.score, publishedAt: text(result.publishedAt),
    })),
    usage: response.usage === undefined ? undefined : { requests: response.usage.requests, credits: response.usage.credits },
    latencyMs: response.latencyMs,
    routing: 'routing' in response ? routingTrace(response.routing) : undefined,
  }
  if (format === 'json') return json(normalized)
  const lines = normalized.results.map((result, index) => `${index + 1}. ${result.title}\n${result.url}${result.snippet || result.content ? `\n${result.snippet || result.content}` : ''}`)
  if (normalized.answer) lines.unshift(normalized.answer)
  return `${terminalText(lines.length ? lines.join('\n\n') : 'No results.')}\n`
}

export function formatFetch(response: FetchResponse, format: OutputFormat, secrets: readonly string[]): string {
  const content = safeText(response.body.content, secrets)
  if (format === 'text') return `${terminalText(content)}${content.endsWith('\n') ? '' : '\n'}`
  return json({
    provider: response.provider, url: safeText(response.url, secrets), statusCode: response.statusCode,
    body: { kind: response.body.kind, content }, truncated: response.truncated, latencyMs: response.latencyMs,
  })
}

export function formatWarning(warning: SearchWarning, format: OutputFormat): string {
  const message = warning.code === 'PROVIDER_LIMIT' ? 'A provider limit was applied.' : 'A requested capability is unsupported.'
  if (format === 'json') return json({ warning: { code: warning.code, provider: warning.provider, engine: warning.engine, message } })
  return `Warning [${warning.code}]: ${message}\n`
}

export function formatError(error: unknown, format: OutputFormat): { output: string; exitCode: number } {
  const sdk = error instanceof SearchSuiteError ? error : undefined
  const usage = error instanceof CliUsageError
  const code = sdk?.code ?? (usage ? 'CLI_USAGE_ERROR' : 'CLI_ERROR')
  const message = sdk ? messages[sdk.code] : usage ? error.message : 'Unexpected CLI failure.'
  // SDK local validation has no HTTP status; upstream 400/422 rejections retain theirs.
  const localInvalidRequest = sdk?.code === 'INVALID_REQUEST' && sdk.statusCode === undefined
  const exitCode = usage || localInvalidRequest || sdk?.code === 'CONFIGURATION_ERROR' || sdk?.code === 'INVALID_ENGINE' || sdk?.code === 'SEARCH_ROUTING_ERROR' ? 2 : 1
  const guidance = sdk?.provider && (code === 'CONFIGURATION_ERROR' || code === 'AUTHENTICATION_ERROR') ? setupGuidance(sdk.provider) : undefined
  if (format === 'json') return { exitCode, output: json({ error: { code, message, provider: sdk?.provider, engine: sdk?.engine, statusCode: sdk?.statusCode, retryable: sdk?.retryable, routing: routingTrace(sdk?.routing), guidance } }) }
  return { exitCode, output: `${code}: ${message}\n${guidance ? `Get a key: ${guidance.setupUrl}\nSet ${guidance.credentialEnv.join(' or ')} or use --api-key.${guidance.requiredEnv ? ` Also configure ${guidance.requiredEnv.join(', ')}.` : ''}\n${guidance.authCommand}\n` : ''}` }
}
