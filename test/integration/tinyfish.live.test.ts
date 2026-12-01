import { SearchSuite } from '../../src/index.js'
import { LIVE_TEST_TIMEOUT_MS } from './live-timeout.js'

const key = process.env.TINYFISH_API_KEY?.trim()

test.skipIf(!key)('TinyFish live search contract', async () => {
  const client = new SearchSuite({ timeoutMs: LIVE_TEST_TIMEOUT_MS - 5_000 })
  const response = await client.search({
    provider: 'tinyfish',
    query: 'Node.js documentation',
    maxResults: 1,
    includeDomains: ['nodejs.org'],
    providerOptions: { language: 'en', location: 'US' },
  })
  expect(response.provider).toBe('tinyfish')
  expect(response.engine).toBe('tinyfish:web')
  expect(response.results).toHaveLength(1)
  expect(response.results[0]?.title.trim()).toBeTruthy()
  expect(new URL(response.results[0]!.url).protocol).toMatch(/^https?:$/)
}, LIVE_TEST_TIMEOUT_MS)

test.skipIf(!key)('TinyFish live fetch contract', async () => {
  const client = new SearchSuite({ timeoutMs: LIVE_TEST_TIMEOUT_MS - 5_000 })
  const response = await client.fetch({
    provider: 'tinyfish',
    url: 'https://example.com/',
    providerOptions: { format: 'markdown' },
  })
  expect(response.provider).toBe('tinyfish')
  expect(response.statusCode).toBe(200)
  expect(response.body.kind).toBe('text')
  expect(response.body.content.trim().length).toBeGreaterThan(0)
}, LIVE_TEST_TIMEOUT_MS)
