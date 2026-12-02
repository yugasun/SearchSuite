import { describe, expect, test, vi } from 'vitest'
import { runCli } from '../../src/run.js'
import { providerSetupUrls } from '../../src/onboarding.js'
import { providerCatalog } from 'searchsuite/catalog'
const providerCredentialEnvNames = Object.fromEntries(providerCatalog.map(entry => [entry.id, entry.credentialEnv]))

function harness(env: Record<string, string> = {}) {
  const stdout = vi.fn<(value: string) => void>()
  const stderr = vi.fn<(value: string) => void>()
  const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error('Unexpected network request'))
  const openBrowser = vi.fn<(url: string) => Promise<void>>().mockResolvedValue(undefined)
  return {
    stdout, stderr, fetch, openBrowser,
    run: (args: string[]) => runCli(args, { env, version: '0.5.0', stdout, stderr, fetch, openBrowser }),
    result: () => JSON.parse(stdout.mock.calls[0]![0]),
    error: () => JSON.parse(stderr.mock.calls.at(-1)![0]).error,
  }
}

describe('CLI provider onboarding', () => {
  test('lists all providers, engines, links and local configuration without network or credential output', async () => {
    const cli = harness({ QIANFAN_API_KEY: 'fixture-baidu-credential', TAVILY_API_KEY: '  ', DASHSCOPE_API_KEY: 'fixture-alibaba-credential' })
    expect(await cli.run(['providers'])).toBe(0)
    const { providers } = cli.result()
    expect(providers.map((p: { provider: string }) => p.provider).sort()).toEqual(Object.keys(providerCredentialEnvNames).sort())
    expect(providers.filter((p: { fetch: boolean }) => p.fetch).map((p: { provider: string }) => p.provider).sort()).toEqual(['deepseek', 'exa', 'tavily', 'tinyfish', 'zhipu'])
    expect(providers.find((p: { provider: string }) => p.provider === 'baidu')).toMatchObject({ credentialStatus: 'configured', engines: ['baidu:web', 'baidu:ai'], credentialEnv: ['BAIDU_API_KEY', 'QIANFAN_API_KEY'] })
    expect(providers.find((p: { provider: string }) => p.provider === 'tavily')).toMatchObject({ credentialStatus: 'missing' })
    expect(providers.find((p: { provider: string }) => p.provider === 'alibaba')).toMatchObject({ credentialStatus: 'missing-endpoint', requiredEnv: ['SEARCHSUITE_ALIBABA_BASE_URL'] })
    expect(providers.find((p: { provider: string }) => p.provider === 'anysearch')).toMatchObject({ credentialStatus: 'anonymous', anonymous: true })
    expect(cli.stdout.mock.calls[0]![0]).not.toContain('fixture-')
    expect(cli.fetch).not.toHaveBeenCalled()
    expect(cli.openBrowser).not.toHaveBeenCalled()
    expect(cli.stderr).not.toHaveBeenCalled()
  })

  test('shows text guidance and distinguishes configured from authenticated', async () => {
    const cli = harness({ DASHSCOPE_API_KEY: 'fixture-key', SEARCHSUITE_ALIBABA_BASE_URL: 'https://dashscope.aliyuncs.com' })
    expect(await cli.run(['providers', '--format', 'text'])).toBe(0)
    expect(cli.stdout.mock.calls[0]![0]).toContain('alibaba [configured]')
    expect(cli.stdout.mock.calls[0]![0]).toContain('SEARCHSUITE_ALIBABA_BASE_URL')
    expect(cli.stdout.mock.calls[0]![0]).not.toContain('fixture-key')
  })

  test.each(Object.entries(providerSetupUrls))('provides an official HTTPS setup link for %s', async (provider, url) => {
    const cli = harness()
    expect(await cli.run(['auth', provider])).toBe(0)
    expect(cli.result()).toMatchObject({ provider, setupUrl: url, authType: 'api-key', browserLaunch: 'not-requested' })
    expect(new URL(url).protocol).toBe('https:')
    expect(cli.openBrowser).not.toHaveBeenCalled()
    expect(cli.fetch).not.toHaveBeenCalled()
  })

  test('only opens a catalog URL when explicitly requested', async () => {
    const cli = harness({ TAVILY_API_KEY: 'fixture-key' })
    expect(await cli.run(['auth', 'Tavily', '--open'])).toBe(0)
    expect(cli.openBrowser).toHaveBeenCalledExactlyOnceWith(providerSetupUrls.tavily)
    expect(cli.result()).toMatchObject({ credentialStatus: 'configured', browserLaunch: 'requested' })
    expect(cli.fetch).not.toHaveBeenCalled()
  })

  test('keeps manual setup link and returns nonzero if launcher fails', async () => {
    const cli = harness()
    cli.openBrowser.mockRejectedValueOnce(new Error('private launcher error'))
    expect(await cli.run(['auth', 'exa', '--open'])).toBe(1)
    expect(cli.result()).toMatchObject({ browserLaunch: 'failed', setupUrl: providerSetupUrls.exa })
    expect(cli.stdout.mock.calls[0]![0]).not.toContain('private launcher error')
    expect(cli.fetch).not.toHaveBeenCalled()
  })

  test.each([
    ['auth'], ['auth', 'https://example.com', '--open'], ['auth', 'tavily', 'exa'],
    ['auth', 'tavily', '--api-key', 'fixture-secret'], ['auth', 'tavily', '--open', '--open'],
    ['providers', 'tavily'], ['providers', '--open'], ['providers', '--format', 'yaml'],
    ['search', 'query', '--open'], ['fetch', 'https://example.com', '--open'],
  ].map(argv => ({ argv })))('rejects unsupported onboarding arguments $argv without opening a page', async ({ argv }) => {
    const cli = harness()
    expect(await cli.run(argv)).toBe(2)
    expect(cli.stdout).not.toHaveBeenCalled()
    expect(cli.openBrowser).not.toHaveBeenCalled()
    expect(cli.fetch).not.toHaveBeenCalled()
    expect(cli.stderr.mock.calls.flat().join('')).not.toContain('fixture-secret')
  })

  test.each(['providers', 'auth'])('shows %s help without opening anything', async command => {
    const cli = harness()
    expect(await cli.run([command, '--help'])).toBe(0)
    expect(cli.stdout.mock.calls[0]![0]).toContain(`Usage: searchsuite ${command}`)
    expect(cli.openBrowser).not.toHaveBeenCalled()
    expect(cli.fetch).not.toHaveBeenCalled()
  })

  test('missing provider key shows official setup guidance and does not open a browser', async () => {
    vi.stubEnv('TAVILY_API_KEY', undefined)
    try {
      const cli = harness()
      expect(await cli.run(['search', 'query', '--provider', 'tavily'])).toBe(2)
      expect(cli.error()).toMatchObject({ code: 'CONFIGURATION_ERROR', guidance: { setupUrl: providerSetupUrls.tavily, credentialEnv: ['TAVILY_API_KEY'], authCommand: 'searchsuite auth tavily --open' } })
      expect(cli.openBrowser).not.toHaveBeenCalled()
      expect(cli.fetch).not.toHaveBeenCalled()
    } finally { vi.unstubAllEnvs() }
  })

  test('authentication failure shows setup for the failing provider without echoing raw error', async () => {
    const cli = harness({ TAVILY_API_KEY: 'fixture-key' })
    cli.fetch.mockResolvedValueOnce(Response.json({ message: 'fixture-key' }, { status: 401 }))
    expect(await cli.run(['search', 'query', '--provider', 'tavily'])).toBe(1)
    expect(cli.error()).toMatchObject({ code: 'AUTHENTICATION_ERROR', guidance: { setupUrl: providerSetupUrls.tavily } })
    expect(cli.stderr.mock.calls[0]![0]).not.toContain('fixture-key')
    expect(cli.openBrowser).not.toHaveBeenCalled()
  })
})
