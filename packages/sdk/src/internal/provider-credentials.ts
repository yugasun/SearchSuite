import type { ProviderId } from '../types.js'

export const providerCredentialEnvNames = {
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
} as const satisfies Record<ProviderId, readonly string[]>

export function readEnvApiKey(provider: ProviderId, env: NodeJS.ProcessEnv = process.env): string | undefined {
  return providerCredentialEnvNames[provider].map((name) => env[name]?.trim()).find(Boolean)
}
