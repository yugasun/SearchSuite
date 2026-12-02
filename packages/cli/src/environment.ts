import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { CliUsageError } from './errors.js'
import { credentialEnvNames, providerIds, readApiKey, type Environment } from './providers.js'

const cliEnvNames = ['SEARCHSUITE_ENGINE', 'SEARCHSUITE_FETCH_PROVIDER', 'SEARCHSUITE_ALIBABA_BASE_URL'] as const

/** Load only CLI settings from cwd/.env, without modifying process.env. */
export function loadCliEnvironment(cwd: string, env: Environment): Environment {
  let file: string
  try {
    file = readFileSync(join(cwd, '.env'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return env
    throw new CliUsageError('Unable to read .env in the current directory. Check that it is a readable file.')
  }
  const local = parseEnv(file)
  const merged = { ...env }
  for (const name of cliEnvNames) {
    if (env[name] === undefined && local[name] !== undefined) merged[name] = local[name]
  }
  for (const provider of providerIds) {
    // A nonblank exported credential wins over file credentials even when a different alias is used.
    if (readApiKey(provider, env)) continue
    for (const name of credentialEnvNames(provider)) {
      if (env[name] === undefined && local[name] !== undefined) merged[name] = local[name]
    }
  }
  return merged
}
