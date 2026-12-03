import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { loadCliEnvironment } from '../../src/environment.js'
import { runCli } from '../../src/run.js'
import { readProviderApiKey as readEnvApiKey } from '@seekagent/sdk/catalog'

let cwd: string
beforeEach(() => { cwd = mkdtempSync(join(tmpdir(), 'seekagent-env-')) })
afterEach(() => { rmSync(cwd, { recursive: true, force: true }) })

function file(content: string) { writeFileSync(join(cwd, '.env'), content) }

function harness(env: Record<string, string> = {}) {
  const stdout = vi.fn<(value: string) => void>()
  const stderr = vi.fn<(value: string) => void>()
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({ results: [{ title: 'Example', url: 'https://example.com/' }] }))
  return { stdout, stderr, fetch, run: (args: string[]) => runCli(args, { env, cwd, version: '0.5.0', stdout, stderr, fetch }) }
}

describe('CLI local .env loading', () => {
  test('missing file is optional; never walks parent directories', () => {
    file('TAVILY_API_KEY=fixture-parent-key\n')
    const child = join(cwd, 'child')
    mkdirSync(child)
    expect(loadCliEnvironment(child, {})).toEqual({})
  })

  test('only the new product prefix is recognized in dotenv settings', () => {
    file('SEARCHSUITE_ENGINE=exa:neural\nSEARCHSUITE_FETCH_PROVIDER=exa\nSEARCHSUITE_ALIBABA_BASE_URL=https://dashscope.aliyuncs.com\nSEEKAGENT_ENGINE=tavily:basic\n')
    expect(loadCliEnvironment(cwd, {})).toEqual({ SEEKAGENT_ENGINE: 'tavily:basic' })
  })

  test('parses native dotenv syntax and only recognizes CLI-related values', () => {
    file('export TAVILY_API_KEY="fixture # quoted"\nSEEKAGENT_ENGINE=tavily:advanced # comment\nSEEKAGENT_FETCH_PROVIDER=tavily\nSEEKAGENT_ALIBABA_BASE_URL=https://dashscope.aliyuncs.com\nNODE_OPTIONS=--invalid\nUNRELATED=ignored\n')
    const env = loadCliEnvironment(cwd, {})
    expect(env).toEqual({ TAVILY_API_KEY: 'fixture # quoted', SEEKAGENT_ENGINE: 'tavily:advanced', SEEKAGENT_FETCH_PROVIDER: 'tavily', SEEKAGENT_ALIBABA_BASE_URL: 'https://dashscope.aliyuncs.com' })
  })

  test('exported credentials take priority across aliases, and selectors override file values', () => {
    file('BAIDU_API_KEY=fixture-file-key\nDOUBAO_API_KEY=fixture-doubao-file\nTAVILY_API_KEY=fixture-file-tavily\nSEEKAGENT_ENGINE=baidu\n')
    const env = { QIANFAN_API_KEY: 'fixture-exported-baidu', DOUBAO_SEARCH_API_KEY: 'fixture-exported-doubao', TAVILY_API_KEY: 'fixture-exported-tavily', SEEKAGENT_ENGINE: 'tavily', UNRELATED: 'preserved' }
    const merged = loadCliEnvironment(cwd, env)
    expect(readEnvApiKey('baidu', merged)).toBe(env.QIANFAN_API_KEY)
    expect(readEnvApiKey('doubao', merged)).toBe(env.DOUBAO_SEARCH_API_KEY)
    expect(readEnvApiKey('tavily', merged)).toBe(env.TAVILY_API_KEY)
    expect(merged.SEEKAGENT_ENGINE).toBe('tavily')
    expect(merged.UNRELATED).toBe('preserved')
    expect(env).not.toHaveProperty('BAIDU_API_KEY')
  })

  test('explicitly empty environment values do not get replaced by the same file variable', () => {
    file('TAVILY_API_KEY=fixture-file\nSEEKAGENT_ENGINE=tavily\n')
    expect(loadCliEnvironment(cwd, { TAVILY_API_KEY: '', SEEKAGENT_ENGINE: '' })).toEqual({ TAVILY_API_KEY: '', SEEKAGENT_ENGINE: '' })
  })

  test('search infers a sole file credential, does not mutate process.env, and redacts echoed key', async () => {
    const key = 'fixture-dotenv-search-key'
    const previous = process.env.TAVILY_API_KEY
    file(`TAVILY_API_KEY=${key}\n`)
    const cli = harness()
    cli.fetch.mockResolvedValueOnce(Response.json({ results: [{ title: key, url: 'https://example.com/' }] }))
    expect(await cli.run(['search', 'example'])).toBe(0)
    expect(new Headers(cli.fetch.mock.calls[0]![1]?.headers).get('authorization')).toBe(`Bearer ${key}`)
    expect(JSON.parse(cli.stdout.mock.calls[0]![0]).results[0].title).toBe('[REDACTED]')
    expect(process.env.TAVILY_API_KEY).toBe(previous)
  })

  test('multiple file credentials select the first catalog provider independent of file order', async () => {
    file('EXA_API_KEY=fixture-exa-key\nTAVILY_API_KEY=fixture-tavily-key\n')
    const cli = harness()
    expect(await cli.run(['search', 'example'])).toBe(0)
    expect(JSON.parse(cli.stdout.mock.calls[0]![0]).provider).toBe('tavily')
    expect(cli.fetch).toHaveBeenCalledTimes(1)
  })

  test('explicit CLI options override file defaults and key', async () => {
    file('TAVILY_API_KEY=fixture-file-key\nSEEKAGENT_ENGINE=exa\n')
    const cli = harness()
    expect(await cli.run(['search', 'example', '--provider', 'tavily', '--api-key', 'fixture-cli-key'])).toBe(0)
    expect(new Headers(cli.fetch.mock.calls[0]![1]?.headers).get('authorization')).toBe('Bearer fixture-cli-key')
  })

  test('fetch uses file default provider and credential', async () => {
    file('TAVILY_API_KEY=fixture-fetch-key\nEXA_API_KEY=fixture-exa-key\nSEEKAGENT_FETCH_PROVIDER=tavily\n')
    const cli = harness()
    cli.fetch.mockResolvedValueOnce(Response.json({ results: [{ url: 'https://example.com/', raw_content: 'Example body' }] }))
    expect(await cli.run(['fetch', 'https://example.com/'])).toBe(0)
    expect(new Headers(cli.fetch.mock.calls[0]![1]?.headers).get('authorization')).toBe('Bearer fixture-fetch-key')
  })

  test('discovery and auth use local file configuration without showing values', async () => {
    file('TAVILY_API_KEY=fixture-discovery-key\n')
    const providers = harness()
    expect(await providers.run(['providers'])).toBe(0)
    expect(JSON.parse(providers.stdout.mock.calls[0]![0]).providers.find((p: { provider: string }) => p.provider === 'tavily').credentialStatus).toBe('configured')
    expect(providers.stdout.mock.calls[0]![0]).not.toContain('fixture-discovery-key')
    const auth = harness()
    expect(await auth.run(['auth', 'tavily'])).toBe(0)
    expect(JSON.parse(auth.stdout.mock.calls[0]![0]).credentialStatus).toBe('configured')
    expect(auth.fetch).not.toHaveBeenCalled()
  })

  test('reports unreadable file safely, while help/version do not attempt to read it', async () => {
    mkdirSync(join(cwd, '.env'))
    const cli = harness()
    expect(await cli.run(['search', 'example'])).toBe(2)
    expect(JSON.parse(cli.stderr.mock.calls[0]![0]).error.message).toMatch(/Unable to read .env/)
    expect(cli.fetch).not.toHaveBeenCalled()
    expect(await cli.run(['--help'])).toBe(0)
    expect(await cli.run(['--version'])).toBe(0)
  })
})
