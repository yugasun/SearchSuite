import {
  SearchSuite,
  type SearchResponse,
  type SearchResponseFor,
  type WebFetchProvider,
} from '../../src/index.js'

const client = new SearchSuite()
const response = await client.search({
  engine: 'tavily:advanced',
  query: 'type inference',
  providerOptions: { chunksPerSource: 2 },
})
const typed: SearchResponse<'tavily:advanced'> = response
void typed

const providerResponse = await client.search({
  provider: 'exa',
  query: 'provider-first API',
  providerOptions: { searchType: 'neural', highlightsPerUrl: 2 },
})
const providerTyped: SearchResponseFor<'exa'> = providerResponse
void providerTyped

const anysearch = await new SearchSuite({ providers: { anysearch: {} } }).search({
  provider: 'anysearch',
  query: 'anonymous web search',
})
const anysearchTyped: SearchResponse<'anysearch:web'> = anysearch
void anysearchTyped

const baiduWeb = await client.search({
  provider: 'baidu',
  query: 'ordinary web search',
  providerOptions: { mode: 'web' },
})
const baiduAi = await client.search({
  provider: 'baidu',
  query: 'AI search',
  providerOptions: { mode: 'ai', model: 'ernie-4.5-turbo-32k' },
})
void baiduWeb
void baiduAi

await client.search({
  provider: 'baidu',
  query: 'ordinary web search',
  providerOptions: {
    mode: 'web',
    // @ts-expect-error model is only valid for Baidu AI search.
    model: 'not-valid-for-web',
  },
})

const doubaoCustom = await client.search({
  provider: 'doubao',
  query: 'custom search',
  providerOptions: { mode: 'custom', needSummary: true },
})
const doubaoGlobal = await client.search({
  provider: 'doubao',
  query: 'global search',
  providerOptions: { mode: 'global', maxSnippetLength: 800 },
})
void doubaoCustom
void doubaoGlobal

await client.search({
  provider: 'doubao',
  query: 'custom search',
  providerOptions: {
    mode: 'custom',
    // @ts-expect-error maxSnippetLength is only valid for Doubao global search.
    maxSnippetLength: 800,
  },
})

const fetched = await client.fetch({
  provider: 'exa',
  url: 'https://example.com/article',
  providerOptions: { maxCharacters: 10_000 },
})
void fetched
await client.fetch({ provider: 'deepseek', url: 'https://example.com/article' })
await client.fetch({ provider: 'zhipu', url: 'https://example.com/article', providerOptions: { format: 'text', noCache: true } })
// @ts-expect-error DeepSeek's official fetch endpoint defines no provider options.
await client.fetch({ provider: 'deepseek', url: 'https://example.com/article', providerOptions: { format: 'text' } })
// @ts-expect-error unsupported Zhipu format values are rejected by the public type.
await client.fetch({ provider: 'zhipu', url: 'https://example.com/article', providerOptions: { format: 'html' } })

const fetchProvider: WebFetchProvider = {
  id: 'exa',
  available: () => true,
  async fetch(request, signal) {
    void request
    void signal
    return {
      url: 'https://example.com',
      statusCode: 200,
      body: { kind: 'text', content: 'example' },
      truncated: false,
    }
  },
}
void fetchProvider

// @ts-expect-error chunksPerSource is only available for tavily:advanced.
await client.search({
  engine: 'tavily:basic',
  query: 'invalid option example',
  providerOptions: {
    chunksPerSource: 2,
  },
})

const tinyfishSearch: SearchResponse<'tinyfish:web'> = await new SearchSuite({ providers: { tinyfish: { apiKey: 'test', fetchBaseUrl: 'https://example.com' } } }).search({ provider: 'tinyfish', query: 'test', providerOptions: { page: 0, domainType: 'news' } })
const tinyfishFetch = await new SearchSuite().fetch({ provider: 'tinyfish', url: 'https://example.com', providerOptions: { format: 'html', ttl: 0 } })
const tinyfishId: 'tinyfish' = tinyfishFetch.provider
void tinyfishSearch
void tinyfishId
// @ts-expect-error TinyFish search does not support Tavily options.
await new SearchSuite().search({ provider: 'tinyfish', query: 'test', providerOptions: { includeAnswer: true } })
// @ts-expect-error TinyFish fetch only supports text and HTML representations.
await new SearchSuite().fetch({ provider: 'tinyfish', url: 'https://example.com', providerOptions: { format: 'json' } })

import { parseSearchEngine, providerCatalog, readProviderApiKey, type ProviderCatalogEntry } from '../../src/catalog.js'
import type { SearchEngine as CatalogSearchEngine } from '../../src/index.js'
const catalogEntry: ProviderCatalogEntry | undefined = providerCatalog[0]
const catalogEngine: CatalogSearchEngine | undefined = catalogEntry?.defaultEngine
const parsedEngine: CatalogSearchEngine = parseSearchEngine('exa:neural')
const catalogKey: string | undefined = readProviderApiKey('tavily', {})
// @ts-expect-error catalog entries are readonly
if (catalogEntry) catalogEntry.fetch = true
void [catalogEngine, parsedEngine, catalogKey]
