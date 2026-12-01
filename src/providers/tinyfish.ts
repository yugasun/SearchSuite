import { InvalidRequestError, ProviderUnavailableError } from '../errors.js'
import { requestJson } from '../internal/http.js'
import { clampMaxResults, normalizedResult, providerOptions, providerOptionRules, record, resolveProviderConfig, safeRaw } from '../internal/provider-utils.js'
import type { SearchProvider } from '../provider.js'
import type { ProviderContext, SearchResult } from '../types.js'

const CAPABILITIES = {
  includeDomains: true,
  excludeDomains: true,
  timeRange: true,
  content: false,
  score: false,
} as const

const OPTION_RULES = {
  purpose: { description: 'a non-empty string of at most 2000 characters', validate: (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 2000 },
  location: providerOptionRules.string,
  language: providerOptionRules.string,
  page: { description: 'an integer from 0 to 10', validate: (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10 },
  domainType: providerOptionRules.oneOf(['web', 'news', 'research_paper']),
} as const

const RECENCY_MINUTES = { day: 1440, week: 10080, month: 43200, year: 525600 } as const

export function createTinyFishProvider(context: ProviderContext): SearchProvider {
  const config = resolveProviderConfig(context, 'tinyfish', ['TINYFISH_API_KEY'], 'https://api.search.tinyfish.ai')

  return {
    id: 'tinyfish',
    capabilities: CAPABILITIES,
    async search(request, searchContext) {
      const { engine, query } = request
      const options = providerOptions(request.providerOptions, Object.keys(OPTION_RULES), searchContext, 'tinyfish', engine, OPTION_RULES)
      if (request.timeRange !== undefined && options.domainType === 'research_paper') {
        throw new InvalidRequestError('TinyFish research paper search does not support timeRange', { provider: 'tinyfish', engine })
      }
      const maxResults = clampMaxResults(request.maxResults, 10, searchContext, engine)
      const url = new URL(config.baseUrl)
      url.searchParams.set('query', query)
      for (const key of ['purpose', 'location', 'language', 'page'] as const) {
        if (options[key] !== undefined) url.searchParams.set(key, String(options[key]))
      }
      if (options.domainType !== undefined) url.searchParams.set('domain_type', String(options.domainType))
      if (request.includeDomains?.length) url.searchParams.set('include_domains', request.includeDomains.join(','))
      if (request.excludeDomains?.length) url.searchParams.set('exclude_domains', request.excludeDomains.join(','))
      if (request.timeRange !== undefined) url.searchParams.set('recency_minutes', String(RECENCY_MINUTES[request.timeRange]))

      const payload = await requestJson({
        fetch: searchContext.fetch,
        provider: 'tinyfish',
        engine,
        quotaExceededStatus: 402,
        url: url.toString(),
        signal: searchContext.signal,
        abortSource: searchContext.abortSource,
        init: { method: 'GET', headers: { 'X-API-Key': config.apiKey } },
      })
      const rows = record(payload).results
      if (!Array.isArray(rows)) {
        throw new ProviderUnavailableError('TinyFish returned an invalid search response', { provider: 'tinyfish', engine })
      }
      const results: SearchResult[] = []
      for (const row of rows) {
        const hit = record(row)
        const result = normalizedResult({ title: hit.title, url: hit.url, snippet: hit.snippet, publishedAt: hit.date, raw: row })
        if (result) results.push(result)
        if (results.length === maxResults) break
      }
      return { provider: 'tinyfish', engine, query, results, latencyMs: 0, raw: safeRaw(payload) }
    },
  }
}
