import { InvalidEngineError } from '../../src/errors.js'
import { getProviderEngines } from '../../src/internal/engine.js'
import { isFetchProvider } from '../../src/internal/fetch-normalize.js'
import { providerCredentialEnvNames } from '../../src/internal/provider-credentials.js'
import { parseSearchEngine, providerCatalog, readProviderApiKey } from '../../src/catalog.js'

describe('provider catalog', () => {
  test('lists every provider once in documented catalog order', () => {
    expect(providerCatalog.map(entry => entry.id)).toEqual([
      'baidu', 'doubao', 'tavily', 'exa', 'serper', 'deepseek', 'zhipu', 'bocha', 'alibaba', 'anysearch', 'tinyfish',
    ])
  })

  test('derives entries from the SDK engine, fetch and credential tables', () => {
    for (const entry of providerCatalog) {
      expect(entry.engines).toEqual(getProviderEngines(entry.id).map(mode => `${entry.id}:${mode}`))
      expect(entry.engines).toContain(entry.defaultEngine)
      expect(entry.fetch).toBe(isFetchProvider(entry.id))
      expect(entry.credentialEnv).toEqual(providerCredentialEnvNames[entry.id])
    }
    expect(providerCatalog.filter(entry => entry.fetch).map(entry => entry.id)).toEqual(['tavily', 'exa', 'deepseek', 'zhipu', 'tinyfish'])
    expect(providerCatalog.filter(entry => entry.endpointRequired).map(entry => entry.id)).toEqual(['alibaba'])
    expect(providerCatalog.filter(entry => entry.anonymousSearch).map(entry => entry.id)).toEqual(['anysearch'])
    expect(Object.fromEntries(providerCatalog.map(entry => [entry.id, entry.defaultEngine]))).toMatchObject({
      baidu: 'baidu:web', doubao: 'doubao:custom', tavily: 'tavily:basic', exa: 'exa:auto', serper: 'serper:google',
    })
  })

  test('is deeply frozen', () => {
    expect(Object.isFrozen(providerCatalog)).toBe(true)
    expect(Object.isFrozen(providerCatalog[0])).toBe(true)
    expect(Object.isFrozen(providerCatalog[0]!.engines)).toBe(true)
  })

  test('parses engines and reads credentials without touching process.env', () => {
    expect(parseSearchEngine(' Tavily:advanced ')).toBe('tavily:advanced')
    expect(() => parseSearchEngine('tavily:unknown')).toThrow(InvalidEngineError)
    expect(readProviderApiKey('baidu', { BAIDU_API_KEY: ' ', QIANFAN_API_KEY: ' alias ' })).toBe('alias')
    expect(readProviderApiKey('tavily', {})).toBeUndefined()
  })
})
