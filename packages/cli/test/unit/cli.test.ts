import { parseCliArguments } from '../../src/arguments.js'
import { runCli } from '../../src/run.js'
import { providerCatalog } from 'searchsuite/catalog'
const providerCredentialEnvNames = Object.fromEntries(providerCatalog.map(entry => [entry.id, entry.credentialEnv]))
import { alibabaResponse } from '../../../sdk/test/fixtures/alibaba.js'
import { anysearchResponse } from '../../../sdk/test/fixtures/anysearch.js'
import { baiduWebResponse } from '../../../sdk/test/fixtures/baidu.js'
import { exaResponse } from '../../../sdk/test/fixtures/exa.js'
import { tavilyResponse } from '../../../sdk/test/fixtures/tavily.js'

const tavilyKey = 'mock-tavily-key'
const exaKey = 'mock-exa-key'
const bothKeys = { TAVILY_API_KEY: tavilyKey, EXA_API_KEY: exaKey }
const article = 'https://example.com/article'
const credentialVariables = Object.values(providerCredentialEnvNames).flat()

beforeEach(() => {
  for (const name of [...credentialVariables, 'SEARCHSUITE_ENGINE', 'SEARCHSUITE_FETCH_PROVIDER', 'SEARCHSUITE_ALIBABA_BASE_URL']) {
    vi.stubEnv(name, undefined)
  }
})
afterEach(() => vi.unstubAllEnvs())

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

function harness(env: Record<string, string> = {}, signal?: AbortSignal) {
  const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('Unexpected mocked request'))
  const stdout = vi.fn<(value: string) => void>()
  const stderr = vi.fn<(value: string) => void>()
  return {
    fetcher, stdout, stderr,
    run: (argv: readonly string[]) => runCli(argv, {
      env, version: '1.2.3-test', fetch: fetcher, stdout, stderr,
      ...(signal === undefined ? {} : { signal }),
    }),
    result: () => JSON.parse(stdout.mock.calls[0]![0]),
    error: () => JSON.parse(stderr.mock.calls.at(-1)![0]).error,
  }
}

describe('CLI argument parsing', () => {
  test('joins query words and preserves ordered repeatable options', () => {
    expect(parseCliArguments([
      'search', 'Node.js', 'documentation', '--engine=tavily:advanced',
      '--backup', 'exa:neural', '--backup', 'tavily', '--max-results', '5',
      '--timeout-ms=1000', '--time-range', 'week', '--include-domain', 'nodejs.org',
      '--include-domain', 'example.org', '--exclude-domain', 'example.com', '--format', 'text',
    ], '1.2.3-test')).toEqual({
      command: 'search', query: 'Node.js documentation', engine: 'tavily:advanced',
      backups: ['exa:neural', 'tavily'], maxResults: 5, timeoutMs: 1000,
      timeRange: 'week', includeDomains: ['nodejs.org', 'example.org'],
      excludeDomains: ['example.com'], format: 'text',
    })
  })

  test('supports quoted keywords, -- and the default JSON format', () => {
    expect(parseCliArguments(['search', '--provider', 'tavily', '--', '--flag like query'], '1.2.3-test')).toEqual({
      command: 'search', query: '--flag like query', provider: 'tavily', backups: [], format: 'json',
    })
    expect(parseCliArguments(['fetch', article], '1.2.3-test')).toEqual({ command: 'fetch', url: article, format: 'json' })
  })

  test.each([
    ['unknown'], ['search'], ['search', '  '], ['search', 'q', '--unknown'],
    ['search', 'q', '--provider'], ['search', 'q', '--provider', ' '],
    ['search', 'q', '--provider', 'tavily', '--engine', 'exa:auto'],
    ['search', 'q', '--provider', 'tavily', '--provider', 'exa'],
    ['search', 'q', '--provider', 'tavily:advanced'],
    ['search', 'q', '--engine', 'tavily'],
    ['search', 'q', '--engine', 'tavily', '--backup', 'exa:neural'],
    ['search', 'q', '--provider', 'tavily:advanced', '--backup', 'exa'],
    ['search', 'q', '--format', 'xml'], ['search', 'q', '--time-range', 'today'],
    ['search', 'q', '--backup', ' '], ['search', 'q', '--include-domain', ' '],
    ['search', 'q', '--max-results', '0'], ['search', 'q', '--max-results', '1.5'],
    ['search', 'q', '--max-results', '1e2'], ['search', 'q', '--timeout-ms', '2147483648'],
    ['search', 'q', '--timeout-ms=0'], ['fetch'], ['fetch', article, article],
    ['fetch', '/relative'], ['fetch', 'ftp://example.com'], ['fetch', 'https://user:pass@example.com'],
    ['fetch', article, '--engine', 'tavily:basic'], ['fetch', article, '--backup', 'exa'],
    ['fetch', article, '--max-results', '2'],
    ['search', 'q', ...Array.from({ length: 8 }, () => ['--backup', 'exa']).flat()],
  ].map(argv => ({ argv })))('rejects invalid argument list $argv without fetching', async ({ argv }) => {
    const cli = harness(bothKeys)
    expect(await cli.run(argv)).toBe(2)
    expect(cli.error()).toMatchObject({ code: 'CLI_USAGE_ERROR' })
    expect(cli.stdout).not.toHaveBeenCalled()
    expect(cli.fetcher).not.toHaveBeenCalled()
  })
})

describe('CLI Commander integration', () => {
  test('never echoes rejected arguments, including secret-like values', async () => {
    const cli = harness(bothKeys)
    for (const argv of [['search', 'q', '--api-key=sk-leak-1', '--bogus=sk-leak-2'], ['serch', 'sk-leak-3'], ['search', 'q', '--max-results', 'sk-leak-4']]) {
      expect(await cli.run(argv)).toBe(2)
    }
    expect(cli.stderr.mock.calls.flat().join('')).not.toMatch(/sk-leak/)
    expect(cli.stdout).not.toHaveBeenCalled()
  })

  test('accepts options before and after positional query words', () => {
    expect(parseCliArguments(['search', '--max-results', '3', 'Node.js', '--provider', 'tavily', 'docs'], '1.2.3-test'))
      .toMatchObject({ command: 'search', query: 'Node.js docs', maxResults: 3, provider: 'tavily' })
  })

  test('renders Commander help for each command to stdout only', async () => {
    for (const command of ['search', 'fetch', 'providers', 'auth']) {
      const cli = harness()
      expect(await cli.run([command, '--help'])).toBe(0)
      expect(cli.stdout.mock.calls.join('')).toContain(`Usage: searchsuite ${command}`)
      expect(cli.stderr).not.toHaveBeenCalled()
    }
  })
})

describe('CLI invalid-request exit status', () => {
  test.each([false, true])('classifies conflicting normalized domain filters as usage errors (routed: %s)', async routed => {
    const cli = harness(bothKeys)
    expect(await cli.run([
      'search', 'query', '--provider', 'tavily',
      '--include-domain', 'https://EXAMPLE.com/path', '--exclude-domain', 'example.com',
      ...(routed ? ['--backup', 'exa'] : []),
    ])).toBe(2)
    expect(cli.error()).toMatchObject({ code: 'INVALID_REQUEST' })
    expect(cli.error()).not.toHaveProperty('statusCode')
    if (routed) expect(cli.error().routing).toMatchObject({ requestCount: 0, attempts: [{ requestCount: 0, errorCode: 'INVALID_REQUEST' }] })
    expect(cli.stdout).not.toHaveBeenCalled()
    expect(cli.fetcher).not.toHaveBeenCalled()
  })

  test('classifies provider-specific local query validation as a usage error', async () => {
    const cli = harness({ DEEPSEEK_API_KEY: 'mock-deepseek-key' })
    expect(await cli.run(['search', 'q'.repeat(129), '--provider', 'deepseek'])).toBe(2)
    expect(cli.error()).toMatchObject({ code: 'INVALID_REQUEST' })
    expect(cli.fetcher).not.toHaveBeenCalled()
  })

  test.each([
    { status: 400, routed: false }, { status: 422, routed: false },
    { status: 400, routed: true }, { status: 422, routed: true },
  ])('keeps upstream $status rejection as execution failure (routed: $routed)', async ({ status, routed }) => {
    const cli = harness(bothKeys)
    cli.fetcher.mockResolvedValueOnce(response({ error: 'Invalid provider request' }, status))
    expect(await cli.run(['search', 'query', '--provider', 'tavily', ...(routed ? ['--backup', 'exa'] : [])])).toBe(1)
    expect(cli.error()).toMatchObject({ code: 'INVALID_REQUEST', statusCode: status })
    if (routed) expect(cli.error().routing).toMatchObject({ requestCount: 1, attempts: [{ requestCount: 1, errorCode: 'INVALID_REQUEST' }] })
    expect(cli.stdout).not.toHaveBeenCalled()
    expect(cli.fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('CLI provider selection', () => {
  test.each([
    { flags: ['--provider', 'tavily'], env: { ...bothKeys, SEARCHSUITE_ENGINE: 'exa:neural' }, engine: 'tavily:basic' },
    { flags: ['--engine', 'tavily:advanced'], env: { ...bothKeys, SEARCHSUITE_ENGINE: 'exa:neural' }, engine: 'tavily:advanced' },
    { flags: [], env: { ...bothKeys, SEARCHSUITE_ENGINE: 'tavily:fast' }, engine: 'tavily:fast' },
    { flags: [], env: { ...bothKeys, SEARCHSUITE_ENGINE: 'tavily' }, engine: 'tavily:basic' },
    { flags: [], env: bothKeys, engine: 'tavily:basic' },
    { flags: [], env: { EXA_API_KEY: exaKey, TAVILY_API_KEY: bothKeys.TAVILY_API_KEY }, engine: 'tavily:basic' },
    { flags: [], env: { TAVILY_API_KEY: ` ${tavilyKey} ` }, engine: 'tavily:basic' },
  ])('selects $engine by flag, environment default, then first eligible key', async ({ flags, env, engine }) => {
    const cli = harness(env)
    cli.fetcher.mockResolvedValueOnce(response(tavilyResponse))
    expect(await cli.run(['search', 'test query', ...flags])).toBe(0)
    expect(cli.result()).toMatchObject({ provider: 'tavily', engine })
    expect(cli.fetcher).toHaveBeenCalledTimes(1)
    expect(cli.fetcher.mock.calls[0]![0]).toBe('https://api.tavily.com/search')
    expect(new Headers(cli.fetcher.mock.calls[0]![1]?.headers).get('authorization')).toBe(`Bearer ${tavilyKey}`)
  })

  test.each([
    { env: {}, message: /No eligible provider credentials/ },
    { env: { TAVILY_API_KEY: '   ' }, message: /No eligible provider credentials/ },
    { env: { DASHSCOPE_API_KEY: 'mock-alibaba-key' }, message: /SEARCHSUITE_ALIBABA_BASE_URL/ },
  ])('rejects missing eligible credentials', async ({ env, message }) => {
    const cli = harness(env)
    expect(await cli.run(['search', 'query'])).toBe(2)
    expect(cli.error()).toMatchObject({ code: 'CLI_USAGE_ERROR', message: expect.stringMatching(message) })
    expect(cli.fetcher).not.toHaveBeenCalled()
    expect(cli.stdout).not.toHaveBeenCalled()
  })

  test('recognizes a legacy Baidu credential alias, preferring the primary alias if both exist', async () => {
    for (const [env, expectedKey] of [
      [{ QIANFAN_API_KEY: 'mock-qianfan-key' }, 'mock-qianfan-key'],
      [{ BAIDU_API_KEY: 'mock-baidu-key', QIANFAN_API_KEY: 'mock-qianfan-key' }, 'mock-baidu-key'],
    ] as const) {
      const cli = harness(env)
      cli.fetcher.mockResolvedValueOnce(response(baiduWebResponse))
      expect(await cli.run(['search', 'query'])).toBe(0)
      expect(cli.result()).toMatchObject({ provider: 'baidu', engine: 'baidu:web' })
      expect(new Headers(cli.fetcher.mock.calls[0]![1]?.headers).get('authorization')).toBe(`Bearer ${expectedKey}`)
    }
  })

  test('allows explicitly selected anonymous AnySearch but does not infer it without a key', async () => {
    const cli = harness()
    cli.fetcher.mockResolvedValueOnce(response(anysearchResponse))
    expect(await cli.run(['search', 'query', '--provider', 'anysearch'])).toBe(0)
    expect(cli.result()).toMatchObject({ provider: 'anysearch', engine: 'anysearch:web', results: [{ title: 'Example source', url: article }, { title: 'example.org', url: 'https://example.org/' }] })
    expect(cli.fetcher.mock.calls[0]![0]).toBe('https://api.anysearch.com/v1/search')
    expect(new Headers(cli.fetcher.mock.calls[0]![1]?.headers).has('authorization')).toBe(false)
  })

  test('requires an explicit Alibaba endpoint and forwards it when configured', async () => {
    const key = { DASHSCOPE_API_KEY: 'mock-alibaba-key' }
    const unconfigured = harness(key)
    expect(await unconfigured.run(['search', 'query', '--provider', 'alibaba'])).toBe(2)
    expect(unconfigured.error()).toMatchObject({ code: 'CONFIGURATION_ERROR' })
    expect(unconfigured.fetcher).not.toHaveBeenCalled()

    const cli = harness({ ...key, SEARCHSUITE_ALIBABA_BASE_URL: ' https://dashscope-intl.example.com/ ' })
    cli.fetcher.mockResolvedValueOnce(response(alibabaResponse))
    expect(await cli.run(['search', 'query', '--max-results', '1'])).toBe(0)
    expect(cli.result()).toMatchObject({ provider: 'alibaba', engine: 'alibaba:web', results: [{ title: 'Alibaba result' }] })
    expect(cli.fetcher.mock.calls[0]![0]).toBe('https://dashscope-intl.example.com/api/v1/services/aigc/text-generation/generation')
  })

  test('invalid explicit or environment selections never infer a different provider', async () => {
    for (const [flags, env] of [
      [['--engine', 'tavily:unknown'], bothKeys],
      [[], { TAVILY_API_KEY: tavilyKey, SEARCHSUITE_ENGINE: 'unknown' }],
    ] as const) {
      const cli = harness(env)
      expect(await cli.run(['search', 'query', ...flags])).toBe(2)
      expect(cli.error()).toMatchObject({ code: 'INVALID_ENGINE' })
      expect(cli.fetcher).not.toHaveBeenCalled()
    }
  })
})

describe('CLI search execution', () => {
  test('passes filters to a direct search and writes normalized JSON only', async () => {
    const cli = harness(bothKeys)
    cli.fetcher.mockResolvedValueOnce(response(tavilyResponse))
    expect(await cli.run([
      'search', 'test', 'query', '--engine', 'tavily:advanced', '--max-results', '3',
      '--include-domain', 'example.com', '--include-domain', 'example.org', '--exclude-domain', 'other.com',
      '--time-range', 'week', '--timeout-ms', '1000',
    ])).toBe(0)
    expect(cli.fetcher).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(cli.fetcher.mock.calls[0]![1]?.body))).toMatchObject({
      query: 'test query', search_depth: 'advanced', max_results: 3,
      include_domains: ['example.com', 'example.org'], exclude_domains: ['other.com'], time_range: 'week',
    })
    expect(cli.result()).toMatchObject({
      provider: 'tavily', engine: 'tavily:advanced', query: 'test query', answer: 'A concise answer.',
      results: [{ title: 'Example result', url: article, snippet: 'A useful snippet.', score: 0.91 }],
      usage: { credits: 1 },
    })
    expect(cli.result()).not.toHaveProperty('raw')
    expect(cli.result().results[0]).not.toHaveProperty('raw')
    expect(cli.result()).not.toHaveProperty('routing')
    expect(cli.stdout).toHaveBeenCalledTimes(1)
    expect(cli.stderr).not.toHaveBeenCalled()
  })

  test('does not implicitly fail over to another configured key', async () => {
    const cli = harness(bothKeys)
    cli.fetcher.mockResolvedValueOnce(response({ error: 'busy' }, 503))
    expect(await cli.run(['search', 'query', '--provider', 'tavily'])).toBe(1)
    expect(cli.error()).toMatchObject({ code: 'PROVIDER_UNAVAILABLE' })
    expect(cli.fetcher).toHaveBeenCalledTimes(1)
    expect(cli.stdout).not.toHaveBeenCalled()
  })

  test('attempts explicit backups in order and reports actual request counts', async () => {
    const cli = harness(bothKeys)
    cli.fetcher.mockResolvedValueOnce(response({ error: 'rate limit' }, 429))
      .mockResolvedValueOnce(response({ error: 'unavailable' }, 503))
      .mockResolvedValueOnce(response(exaResponse))
    expect(await cli.run(['search', 'query', '--provider', 'tavily', '--backup', 'tavily:advanced', '--backup', 'exa:neural'])).toBe(0)
    expect(cli.fetcher.mock.calls.map(([url]) => url)).toEqual([
      'https://api.tavily.com/search', 'https://api.tavily.com/search', 'https://api.exa.ai/search',
    ])
    expect(JSON.parse(String(cli.fetcher.mock.calls[1]![1]?.body))).toMatchObject({ search_depth: 'advanced' })
    expect(cli.result()).toMatchObject({
      provider: 'exa', engine: 'exa:neural', routing: { provider: 'exa', engine: 'exa:neural', requestCount: 3, attempts: [
        { engine: 'tavily:basic', outcome: 'error', errorCode: 'RATE_LIMIT_ERROR', requestCount: 1 },
        { engine: 'tavily:advanced', outcome: 'error', errorCode: 'PROVIDER_UNAVAILABLE', requestCount: 1 },
        { engine: 'exa:neural', outcome: 'success', requestCount: 1 },
      ] },
    })
    expect(cli.result().routing.routeId).toBe(cli.result().routing.attempts[2].routeId)
    expect(cli.stderr).not.toHaveBeenCalled()
  })

  test('stops on successful empty results', async () => {
    const cli = harness(bothKeys)
    cli.fetcher.mockResolvedValueOnce(response({ results: [] }))
    expect(await cli.run(['search', 'query', '--provider', 'tavily', '--backup', 'exa'])).toBe(0)
    expect(cli.result()).toMatchObject({ results: [], routing: { requestCount: 1, attempts: [{ outcome: 'success' }] } })
    expect(cli.fetcher).toHaveBeenCalledTimes(1)
  })

  test('stops on authentication error and emits a safe routing trace on stderr', async () => {
    const cli = harness(bothKeys)
    cli.fetcher.mockResolvedValueOnce(response({ error: `Rejected ${tavilyKey}` }, 401))
    expect(await cli.run(['search', 'query', '--provider', 'tavily', '--backup', 'exa'])).toBe(1)
    expect(cli.error()).toMatchObject({ code: 'AUTHENTICATION_ERROR', provider: 'tavily', statusCode: 401,
      routing: { requestCount: 1, attempts: [{ engine: 'tavily:basic', outcome: 'error', errorCode: 'AUTHENTICATION_ERROR', requestCount: 1 }] },
    })
    expect(cli.stderr.mock.calls.flat().join('')).not.toContain(tavilyKey)
    expect(cli.stdout).not.toHaveBeenCalled()
    expect(cli.fetcher).toHaveBeenCalledTimes(1)
  })

  test.each([false, true])('strictly rejects unsupported filters before making requests (routed: %s)', async (routed) => {
    const cli = harness({ DASHSCOPE_API_KEY: 'mock-alibaba-key', SEARCHSUITE_ALIBABA_BASE_URL: 'https://dashscope.example.com', TAVILY_API_KEY: tavilyKey })
    expect(await cli.run(['search', 'query', '--provider', 'alibaba', '--include-domain', 'example.com', ...(routed ? ['--backup', 'tavily'] : [])])).toBe(1)
    expect(cli.error()).toMatchObject({ code: 'UNSUPPORTED_CAPABILITY', provider: 'alibaba' })
    if (routed) expect(cli.error().routing).toMatchObject({ requestCount: 0, attempts: [{ requestCount: 0, outcome: 'error' }] })
    expect(cli.fetcher).not.toHaveBeenCalled()
    expect(cli.stdout).not.toHaveBeenCalled()
  })
})

describe('CLI explicit API key', () => {
  const explicitKey = 'fixture-cli-key-123'

  test.each([
    { env: {}, flags: ['--provider', 'tavily'] },
    { env: bothKeys, flags: ['--engine', 'tavily:advanced'] },
    { env: { ...bothKeys, SEARCHSUITE_ENGINE: 'tavily' }, flags: [] },
  ])('uses the explicit key instead of the selected provider environment key', async ({ env, flags }) => {
    const cli = harness(env)
    cli.fetcher.mockResolvedValueOnce(response({ results: [{ title: explicitKey, url: article }] }))
    expect(await cli.run(['search', 'query', ...flags, '--api-key', ` ${explicitKey} `])).toBe(0)
    expect(new Headers(cli.fetcher.mock.calls[0]![1]?.headers).get('authorization')).toBe(`Bearer ${explicitKey}`)
    expect(cli.result().results[0].title).toBe('[REDACTED]')
    expect(cli.stdout.mock.calls.flat().join('')).not.toContain(explicitKey)
  })

  test('reuses the primary key for the same provider but never forwards it to another provider', async () => {
    const cli = harness(bothKeys)
    cli.fetcher.mockResolvedValueOnce(response({}, 429)).mockResolvedValueOnce(response({}, 503)).mockResolvedValueOnce(response(exaResponse))
    expect(await cli.run(['search', 'query', '--provider', 'tavily', '--api-key', explicitKey, '--backup', 'tavily:advanced', '--backup', 'exa'])).toBe(0)
    for (const call of cli.fetcher.mock.calls.slice(0, 2)) {
      expect(new Headers(call[1]?.headers).get('authorization')).toBe(`Bearer ${explicitKey}`)
    }
    expect(new Headers(cli.fetcher.mock.calls[2]![1]?.headers).get('authorization')).toBe(`Bearer ${exaKey}`)
    expect(JSON.stringify(cli.fetcher.mock.calls[2])).not.toContain(explicitKey)
  })

  test.each([
    { env: {}, flags: ['--provider', 'tavily'] },
    { env: { ...bothKeys, SEARCHSUITE_FETCH_PROVIDER: 'tavily' }, flags: [] },
  ])('accepts explicit credentials for fetch and redacts echoed content', async ({ env, flags }) => {
    const cli = harness(env)
    cli.fetcher.mockResolvedValueOnce(response({ results: [{ url: article, raw_content: explicitKey }] }))
    expect(await cli.run(['fetch', article, ...flags, '--api-key', explicitKey])).toBe(0)
    expect(new Headers(cli.fetcher.mock.calls[0]![1]?.headers).get('authorization')).toBe(`Bearer ${explicitKey}`)
    expect(cli.result().body.content).toBe('[REDACTED]')
  })

  test.each([['search', 'query'], ['fetch', article]])('requires an explicit/default selector with a command key: %s', async (...args) => {
    const cli = harness({ TAVILY_API_KEY: 'fixture-env-key' })
    expect(await cli.run([...args, '--api-key', explicitKey])).toBe(2)
    expect(cli.error().message).toMatch(/--api-key requires/)
    expect(cli.fetcher).not.toHaveBeenCalled()
    expect(cli.stderr.mock.calls.flat().join('')).not.toContain(explicitKey)
  })

  test.each([['--api-key'], ['--api-key', ' '], ['--api-key', explicitKey, '--api-key', 'other-key']])('rejects invalid key arguments: %j', async (...flags) => {
    const cli = harness()
    expect(await cli.run(['search', 'query', '--provider', 'tavily', ...flags])).toBe(2)
    expect(cli.fetcher).not.toHaveBeenCalled()
    expect(cli.stderr.mock.calls.flat().join('')).not.toContain(explicitKey)
  })

  test('does not leak the explicit key in provider authentication errors', async () => {
    const cli = harness()
    cli.fetcher.mockResolvedValueOnce(response({ error: `Rejected ${explicitKey}` }, 401))
    expect(await cli.run(['search', 'query', '--provider', 'tavily', '--api-key', explicitKey])).toBe(1)
    expect(cli.error().code).toBe('AUTHENTICATION_ERROR')
    expect(cli.stderr.mock.calls.flat().join('')).not.toContain(explicitKey)
    expect(cli.stdout).not.toHaveBeenCalled()
  })
})

describe('CLI fetch execution', () => {
  const fetchBody = { results: [{ url: article, raw_content: '# Article' }] }

  test('infers only fetch-eligible credentials and emits normalized JSON', async () => {
    const cli = harness({ TAVILY_API_KEY: tavilyKey, SERPER_API_KEY: 'mock-serper-key', ANYSEARCH_API_KEY: 'mock-anysearch-key', SEARCHSUITE_ENGINE: 'serper:google' })
    cli.fetcher.mockResolvedValueOnce(response(fetchBody))
    expect(await cli.run(['fetch', article])).toBe(0)
    expect(cli.result()).toMatchObject({ provider: 'tavily', url: article, statusCode: 200, body: { kind: 'text', content: '# Article' }, truncated: false })
    expect(cli.result()).not.toHaveProperty('raw')
    expect(cli.fetcher.mock.calls[0]![0]).toBe('https://api.tavily.com/extract')
    expect(JSON.parse(String(cli.fetcher.mock.calls[0]![1]?.body))).toMatchObject({ urls: [article] })
    expect(cli.stderr).not.toHaveBeenCalled()
  })

  test.each([
    { env: { ...bothKeys, SEARCHSUITE_FETCH_PROVIDER: 'exa' }, flags: ['--provider', 'tavily'] },
    { env: { ...bothKeys, SEARCHSUITE_FETCH_PROVIDER: 'tavily' }, flags: [] },
    { env: { ...bothKeys, BAIDU_API_KEY: 'fixture-search-only-key' }, flags: [] },
  ])('prefers explicit fetch provider then fetch environment default then first eligible provider', async ({ env, flags }) => {
    const cli = harness(env)
    cli.fetcher.mockResolvedValueOnce(response(fetchBody))
    expect(await cli.run(['fetch', article, ...flags, '--format', 'text'])).toBe(0)
    expect(cli.stdout).toHaveBeenCalledExactlyOnceWith('# Article\n')
    expect(cli.fetcher.mock.calls[0]![0]).toBe('https://api.tavily.com/extract')
  })

  test.each([
    { env: { SERPER_API_KEY: 'mock-serper-key' }, flags: [] },
    { env: bothKeys, flags: ['--provider', 'anysearch'] },
    { env: { ...bothKeys, SEARCHSUITE_FETCH_PROVIDER: 'serper' }, flags: [] },
  ])('rejects ineligible fetch selection', async ({ env, flags }) => {
    const cli = harness(env)
    expect(await cli.run(['fetch', article, ...flags])).toBe(2)
    expect(cli.error()).toMatchObject({ code: 'CLI_USAGE_ERROR' })
    expect(cli.fetcher).not.toHaveBeenCalled()
  })
})

describe('CLI output and cancellation', () => {
  test.each(['json', 'text'])('redacts echoed credentials in %s search output', async (format) => {
    const cli = harness(bothKeys)
    cli.fetcher.mockResolvedValueOnce(response({
      ...tavilyResponse, answer: `Answer ${exaKey}`, results: [{ title: `Title ${tavilyKey}\u001b[31m`, url: `${article}?key=${tavilyKey}`, content: `Snippet ${exaKey}` }], rawSecret: 'raw-only',
    }))
    expect(await cli.run(['search', `query ${tavilyKey}`, '--provider', 'tavily', '--format', format])).toBe(0)
    const output = cli.stdout.mock.calls[0]![0]
    expect(output).toContain('[REDACTED]')
    expect(output).not.toContain(tavilyKey)
    expect(output).not.toContain(exaKey)
    expect(output).not.toContain('raw-only')
    if (format === 'text') expect(output).not.toContain('\u001b')
  })

  test.each(['json', 'text'])('redacts fetch content in %s output', async (format) => {
    const cli = harness({ TAVILY_API_KEY: tavilyKey })
    cli.fetcher.mockResolvedValueOnce(response({ results: [{ url: article, raw_content: `Content ${tavilyKey}\u001b[31m` }] }))
    expect(await cli.run(['fetch', article, '--format', format])).toBe(0)
    const output = cli.stdout.mock.calls[0]![0]
    expect(output).toContain('[REDACTED]')
    expect(output).not.toContain(tavilyKey)
    if (format === 'text') expect(output).not.toContain('\u001b')
  })

  test('sanitizes text errors without printing raw provider details', async () => {
    const cli = harness({ TAVILY_API_KEY: tavilyKey })
    cli.fetcher.mockResolvedValueOnce(response({ error: `raw failure ${tavilyKey}` }, 401))
    expect(await cli.run(['search', 'query', '--format', 'text'])).toBe(1)
    expect(cli.stderr).toHaveBeenCalledExactlyOnceWith('AUTHENTICATION_ERROR: Provider authentication failed. Check the API key.\nGet a key: https://app.tavily.com\nSet TAVILY_API_KEY or use --api-key.\nsearchsuite auth tavily --open\n')
    expect(cli.stdout).not.toHaveBeenCalled()
  })

  test('uses the supplied timeout and distinguishes it from caller abort', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    try {
      const cli = harness({ TAVILY_API_KEY: 'mock-key' })
      cli.fetcher.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
        const signal = init?.signal
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
      }))
      const pending = cli.run(['search', 'query', '--timeout-ms', '25'])
      await vi.advanceTimersByTimeAsync(25)
      expect(await pending).toBe(1)
      expect(cli.error()).toMatchObject({ code: 'SEARCH_TIMEOUT' })
      expect(cli.fetcher).toHaveBeenCalledTimes(1)
      expect(cli.stdout).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  test('a pre-aborted signal prevents all requests', async () => {
    const cli = harness(bothKeys, AbortSignal.abort())
    expect(await cli.run(['search', 'query', '--provider', 'tavily', '--backup', 'exa'])).toBe(1)
    expect(cli.error()).toMatchObject({ code: 'SEARCH_ABORTED' })
    expect(cli.fetcher).not.toHaveBeenCalled()
    expect(cli.stdout).not.toHaveBeenCalled()
  })

  test('caller cancellation during an attempt does not start a backup', async () => {
    const controller = new AbortController()
    const cli = harness(bothKeys, controller.signal)
    cli.fetcher.mockImplementationOnce(async (_url, init) => {
      controller.abort()
      expect(init?.signal?.aborted).toBe(true)
      throw init?.signal?.reason
    })
    expect(await cli.run(['search', 'query', '--provider', 'tavily', '--backup', 'exa'])).toBe(1)
    expect(cli.error()).toMatchObject({ code: 'SEARCH_ABORTED' })
    expect(cli.fetcher).toHaveBeenCalledTimes(1)
    expect(cli.stdout).not.toHaveBeenCalled()
  })

  test.each([
    { args: [], match: /Usage: searchsuite/ },
    { args: ['--help'], match: /Usage: searchsuite/ },
    { args: ['search', '-h'], match: /--backup/ },
    { args: ['fetch', '--help'], match: /SEARCHSUITE_FETCH_PROVIDER/ },
    { args: ['--version'], match: /^1\.2\.3-test\n$/ },
    { args: ['-v'], match: /^1\.2\.3-test\n$/ },
  ])('returns help/version without credentials or requests', async ({ args, match }) => {
    const cli = harness()
    expect(await cli.run(args)).toBe(0)
    expect(cli.stdout).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(match))
    expect(cli.stderr).not.toHaveBeenCalled()
    expect(cli.fetcher).not.toHaveBeenCalled()
  })
})
