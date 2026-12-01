import { requestJson } from '../internal/http.js'
import { fetchProviderOptions, providerOptionRules, record, resolveProviderConfig, safeRaw } from '../internal/provider-utils.js'
import type { FetchProvider } from '../provider.js'
import type { ProviderContext, WebFetchResult } from '../types.js'

const DEFAULT_BASE_URL = 'https://api.fetch.tinyfish.ai'
const OPTION_RULES = {
  format: providerOptionRules.oneOf(['markdown', 'html']),
  purpose: { description: 'a non-empty string of at most 2000 characters', validate: (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 2000 },
  links: providerOptionRules.boolean,
  imageLinks: providerOptionRules.boolean,
  ttl: { description: 'a non-negative safe integer', validate: (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 },
  perUrlTimeoutMs: { description: 'an integer from 1 to 110000', validate: (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 110000 },
} as const

export function createTinyFishFetchProvider(context: ProviderContext): FetchProvider<'tinyfish'> {
  const config = resolveProviderConfig({
    config: { tinyfish: { ...context.config.tinyfish, baseUrl: context.config.tinyfish?.fetchBaseUrl ?? DEFAULT_BASE_URL } },
  }, 'tinyfish', ['TINYFISH_API_KEY'], DEFAULT_BASE_URL)

  return {
    id: 'tinyfish',
    async fetch(request, fetchContext): Promise<WebFetchResult> {
      const options = fetchProviderOptions(request.providerOptions, Object.keys(OPTION_RULES), 'tinyfish', OPTION_RULES)
      const format = options.format ?? 'markdown'
      const body: Record<string, unknown> = { urls: [request.url], format }
      if (options.purpose !== undefined) body.purpose = options.purpose
      if (options.links !== undefined) body.links = options.links
      if (options.imageLinks !== undefined) body.image_links = options.imageLinks
      if (options.ttl !== undefined) body.ttl = options.ttl
      if (options.perUrlTimeoutMs !== undefined) body.per_url_timeout_ms = options.perUrlTimeoutMs
      const payload = await requestJson({
        fetch: fetchContext.fetch,
        provider: 'tinyfish',
        operation: 'fetch',
        quotaExceededStatus: 402,
        url: config.baseUrl,
        signal: fetchContext.signal,
        abortSource: fetchContext.abortSource,
        init: {
          method: 'POST',
          headers: { 'X-API-Key': config.apiKey, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
      })
      const root = record(payload)
      const result = Array.isArray(root.results) ? record(root.results[0]) : {}
      if (typeof result.text === 'string' && result.text.trim()) {
        return {
          url: request.url,
          statusCode: 200,
          body: { kind: format === 'html' ? 'html' : 'text', content: result.text },
          truncated: false,
          raw: safeRaw(payload),
        }
      }
      const failed = Array.isArray(root.errors) ? record(root.errors[0]) : {}
      const statusCode = typeof failed.status === 'number' && Number.isInteger(failed.status) && failed.status >= 400 && failed.status <= 599
        ? failed.status
        : failed.error === 'timeout' ? 504 : failed.error === 'page_not_found' ? 404 : 502
      return {
        url: request.url,
        statusCode,
        body: { kind: 'text', content: 'TinyFish fetch returned no content' },
        truncated: false,
        raw: safeRaw(payload),
      }
    },
  }
}
