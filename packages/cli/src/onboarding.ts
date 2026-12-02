import type { ProviderId } from 'searchsuite'
import { CliUsageError, type OutputFormat } from './errors.js'
import { catalogEntry, credentialEnvNames, isProviderId, providerIds, readApiKey, type Environment } from './providers.js'

// Official key management or registration entry points, not API endpoints or OAuth callbacks.
export const providerSetupUrls = {
  baidu: 'https://console.bce.baidu.com/qianfan/ais/console/apiKey',
  doubao: 'https://console.volcengine.com/search-infinity/api-key?tab=post_paid',
  tavily: 'https://app.tavily.com',
  exa: 'https://dashboard.exa.ai/api-keys',
  serper: 'https://serper.dev/api-keys',
  deepseek: 'https://platform.deepseek.com/api_keys',
  zhipu: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
  bocha: 'https://open.bochaai.com/api-keys',
  alibaba: 'https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key',
  anysearch: 'https://www.anysearch.com/console/api-keys',
  tinyfish: 'https://agent.tinyfish.ai/api-keys',
} as const satisfies Record<ProviderId, string>

export function setupGuidance(provider: ProviderId) {
  return {
    provider,
    setupUrl: providerSetupUrls[provider],
    credentialEnv: [...credentialEnvNames(provider)],
    ...(provider === 'alibaba' ? { requiredEnv: ['SEARCHSUITE_ALIBABA_BASE_URL'] } : {}),
    authCommand: `searchsuite auth ${provider} --open`,
  }
}

function describeProvider(provider: ProviderId, env: Environment) {
  const entry = catalogEntry(provider)
  const hasKey = Boolean(readApiKey(provider, env))
  const hasEndpoint = !entry.endpointRequired || Boolean(env.SEARCHSUITE_ALIBABA_BASE_URL?.trim())
  return {
    ...setupGuidance(provider),
    engines: [...entry.engines],
    search: true,
    fetch: entry.fetch,
    authType: 'api-key' as const,
    anonymous: entry.anonymousSearch,
    credentialStatus: hasKey ? (hasEndpoint ? 'configured' : 'missing-endpoint') : entry.anonymousSearch ? 'anonymous' : 'missing',
  }
}

export function formatProviderList(env: Environment, format: OutputFormat): string {
  const providers = providerIds.map(provider => describeProvider(provider, env))
  if (format === 'json') return `${JSON.stringify({ providers })}\n`
  return `${providers.map(p => `${p.provider} [${p.credentialStatus}] · search${p.fetch ? ' + fetch' : ''}\n  Engines: ${p.engines.join(', ')}\n  Key: ${p.credentialEnv.join(' or ')}${'requiredEnv' in p && p.requiredEnv ? `; also ${p.requiredEnv.join(', ')}` : ''}\n  Setup: ${p.setupUrl}`).join('\n\n')}\n`
}

export async function prepareProviderAuth(
  args: { provider: string; format: OutputFormat; open: boolean },
  env: Environment,
  launcher?: (url: string) => Promise<void>,
): Promise<{ output: string; exitCode: number }> {
  if (!isProviderId(args.provider)) throw new CliUsageError('Unknown provider. Run searchsuite providers to see supported providers.')
  const provider = describeProvider(args.provider, env)
  let browserLaunch: 'not-requested' | 'requested' | 'failed' = 'not-requested'
  if (args.open) {
    try {
      if (!launcher) throw new Error('Browser launcher unavailable')
      await launcher(provider.setupUrl)
      browserLaunch = 'requested'
    } catch { browserLaunch = 'failed' }
  }
  const instructions = [
    'Open the official page, sign in or register, and create an API key.',
    `Set ${provider.credentialEnv[0]} in your environment for subsequent commands, or select this provider and pass --api-key.`,
    ...(provider.provider === 'alibaba' ? ['Choose your workspace region in Model Studio and set SEARCHSUITE_ALIBABA_BASE_URL to that region’s endpoint origin.'] : []),
    ...(provider.anonymous ? ['Anonymous search is available without a key when explicitly selected.'] : []),
    'Prefer environment variables; command arguments may be visible in shell history and process lists.',
    'No login, credential storage, or credential verification is performed by this command.',
    ...(browserLaunch === 'failed' ? ['Browser launch failed. Open the setup URL manually.'] : []),
    ...(browserLaunch === 'requested' ? ['Browser launch requested; continue in the browser.'] : []),
  ]
  const output = args.format === 'json'
    ? `${JSON.stringify({ ...provider, browserLaunch, instructions })}\n`
    : `${provider.provider} — API key setup\n${provider.setupUrl}\nStatus: ${provider.credentialStatus} (local configuration only)\n\n${instructions.map((instruction, index) => `${index + 1}. ${instruction}`).join('\n')}\n`
  return { output, exitCode: browserLaunch === 'failed' ? 1 : 0 }
}
