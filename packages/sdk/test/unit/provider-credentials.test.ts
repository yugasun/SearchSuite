import { SearchSuite } from '../../src/index.js'
import { providerCredentialEnvNames, readEnvApiKey } from '../../src/internal/provider-credentials.js'
import { alibabaResponse } from '../fixtures/alibaba.js'
import { baiduWebResponse } from '../fixtures/baidu.js'
import { doubaoCustomResponse } from '../fixtures/doubao.js'

afterEach(() => vi.unstubAllEnvs())

test('lists the current providers and their exact environment aliases in precedence order', () => {
  expect(providerCredentialEnvNames).toEqual({
    baidu: ['BAIDU_API_KEY', 'QIANFAN_API_KEY'],
    doubao: ['DOUBAO_API_KEY', 'DOUBAO_SEARCH_API_KEY'],
    tavily: ['TAVILY_API_KEY'],
    exa: ['EXA_API_KEY'],
    serper: ['SERPER_API_KEY'],
    deepseek: ['DEEPSEEK_API_KEY'],
    zhipu: ['ZHIPU_API_KEY'],
    bocha: ['BOCHA_API_KEY'],
    alibaba: ['DASHSCOPE_API_KEY'],
    anysearch: ['ANYSEARCH_API_KEY'],
    tinyfish: ['TINYFISH_API_KEY'],
  })
})

test('resolves trimmed keys in alias order from only the supplied environment', () => {
  vi.stubEnv('BAIDU_API_KEY', 'process-key')
  const env = { BAIDU_API_KEY: ' first ', QIANFAN_API_KEY: ' second ', DOUBAO_API_KEY: '  ', DOUBAO_SEARCH_API_KEY: ' third ' }
  expect(readEnvApiKey('baidu', env)).toBe('first')
  expect(readEnvApiKey('doubao', env)).toBe('third')
  expect(readEnvApiKey('baidu', { BAIDU_API_KEY: '  ' })).toBeUndefined()
  expect(readEnvApiKey('baidu', {})).toBeUndefined()
  expect(readEnvApiKey('alibaba', { ALIBABA_API_KEY: 'unrecognized' })).toBeUndefined()
  expect(readEnvApiKey('baidu')).toBe('process-key')
  vi.stubEnv('BAIDU_API_KEY', ' new-key ')
  expect(readEnvApiKey('baidu')).toBe('new-key')
})

test.each([
  ['baidu', 'BAIDU_API_KEY', 'QIANFAN_API_KEY', baiduWebResponse],
  ['doubao', 'DOUBAO_API_KEY', 'DOUBAO_SEARCH_API_KEY', doubaoCustomResponse],
] as const)('%s lazily resolves environment aliases with explicit configuration taking precedence', async (provider, primary, secondary, payload) => {
  vi.stubEnv(primary, '')
  vi.stubEnv(secondary, '')
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json(payload))
  const client = new SearchSuite({ fetch, providers: { [provider]: { apiKey: '  ' } } })
  const request = { provider, query: 'example' }

  await expect(client.search(request)).rejects.toMatchObject({
    code: 'CONFIGURATION_ERROR',
    message: `Provider '${provider}' requires an API key; configure ${primary} or ${secondary}`,
  })
  expect(fetch).not.toHaveBeenCalled()

  vi.stubEnv(secondary, ' secondary-key ')
  await client.search(request)
  vi.stubEnv(primary, ' primary-key ')
  await client.search(request)
  await new SearchSuite({ fetch }).search(request)
  await new SearchSuite({ fetch, providers: { [provider]: { apiKey: ' explicit-key ' } } }).search(request)
  expect(fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get('authorization'))).toEqual([
    'Bearer secondary-key', 'Bearer secondary-key', 'Bearer primary-key', 'Bearer explicit-key',
  ])
})

test('Alibaba uses DashScope credentials and still requires an explicit base URL', async () => {
  vi.stubEnv('DASHSCOPE_API_KEY', '')
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json(alibabaResponse))
  const request = { provider: 'alibaba', query: 'example' } as const
  await expect(new SearchSuite({ fetch }).search(request)).rejects.toMatchObject({
    code: 'CONFIGURATION_ERROR', message: "Provider 'alibaba' requires an API key; configure DASHSCOPE_API_KEY",
  })
  vi.stubEnv('DASHSCOPE_API_KEY', ' dashscope-key ')
  await expect(new SearchSuite({ fetch }).search(request)).rejects.toMatchObject({
    code: 'CONFIGURATION_ERROR', message: "Provider 'alibaba' requires an explicit baseUrl",
  })
  expect(fetch).not.toHaveBeenCalled()
  await new SearchSuite({ fetch, providers: { alibaba: { baseUrl: 'https://workspace.example.com' } } }).search(request)
  expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer dashscope-key')
})
