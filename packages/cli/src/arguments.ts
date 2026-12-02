import { Command as CommanderCommand, CommanderError, Option } from 'commander'
import type { SearchRequest } from 'searchsuite'
import { CliUsageError, type OutputFormat } from './errors.js'
import { catalogEntry, credentialEnvNames, providerIds } from './providers.js'

export type Command = 'search' | 'fetch'

interface CommonArguments {
  provider?: string
  apiKey?: string
  timeoutMs?: number
  format: OutputFormat
}
export interface SearchArguments extends CommonArguments {
  command: 'search'
  engine?: string
  backups: string[]
  query: string
  maxResults?: number
  timeRange?: SearchRequest['timeRange']
  includeDomains?: string[]
  excludeDomains?: string[]
}
export interface FetchArguments extends CommonArguments {
  command: 'fetch'
  url: string
}
export type CliArguments = SearchArguments | FetchArguments
  | { command: 'providers'; format: OutputFormat }
  | { command: 'auth'; provider: string; format: OutputFormat; open: boolean }
  /** Help or version text that has already been rendered. */
  | { command: 'output'; text: string }

const MAX_TIMER_MS = 2_147_483_647
const timeRanges = ['day', 'week', 'month', 'year'] as const

function nonblank(flag: string) {
  return (value: string): string => {
    const normalized = value.trim()
    if (!normalized) throw new CliUsageError(`${flag} must not be empty.`)
    return normalized
  }
}

function positiveInteger(flag: string, max = Number.MAX_SAFE_INTEGER) {
  return (value: string): number => {
    const parsed = Number(value)
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
      throw new CliUsageError(`${flag} must be a positive integer no greater than ${max}.`)
    }
    return parsed
  }
}

function oneOf<T extends string>(flag: string, values: readonly T[]) {
  return (value: string): T => {
    if (!(values as readonly string[]).includes(value)) throw new CliUsageError(`${flag} must be ${values.join(', ').replace(/, ([^,]*)$/, ' or $1')}.`)
    return value as T
  }
}

/** A single-value option that rejects repetition instead of silently keeping the last value. */
function single<T>(flags: string, description: string, parse: (value: string) => T): Option {
  const flag = flags.split(' ')[0]!
  return new Option(flags, description).argParser((value: string, previous: T | undefined) => {
    if (previous !== undefined) throw new CliUsageError(`${flag} was specified more than once.`)
    return parse(value)
  })
}

function repeatable(flags: string, description: string, parse: (value: string) => string): Option {
  return new Option(flags, description).argParser((value: string, previous: string[] | undefined) => [...(previous ?? []), parse(value)])
}

const formatOption = () => single('--format <format>', 'output format: json or text (default json)', oneOf('--format', ['json', 'text'] as const))

function searchHelp(): string {
  const engines = providerIds.map(provider => `  ${provider}: ${catalogEntry(provider).engines.map(engine => engine.slice(provider.length + 1)).join(', ')}`).join('\n')
  return `
Engines (provider: mode):
${engines}

Selection: explicit option, then SEARCHSUITE_ENGINE, then the first eligible
provider with credentials in the catalog order shown above. Keys use each
provider's API key environment variable; AnySearch permits anonymous explicit
selection. Alibaba additionally requires SEARCHSUITE_ALIBABA_BASE_URL. Backups
are never inferred from credentials. --api-key requires an explicit provider,
engine or SEARCHSUITE_ENGINE; other providers retain their own environment
credentials. Prefer environment keys because command arguments may be visible in
shell history and process lists.

Example: searchsuite search Node.js documentation --max-results 5
`
}

const fetchHelp = `
Selection: --provider, then SEARCHSUITE_FETCH_PROVIDER, then the first eligible
fetch provider with credentials in catalog order. Content retrieval does not
support backup routing. --api-key requires --provider or
SEARCHSUITE_FETCH_PROVIDER. Prefer environment keys because command arguments
may be visible in shell history and process lists.

Example: searchsuite fetch https://nodejs.org/en/learn --provider tinyfish
`

function globalHelp(): string {
  const keys = providerIds.map(provider => `  ${provider}: ${credentialEnvNames(provider).join(' or ')}`).join('\n')
  return `
Credentials (environment variables):
${keys}

The CLI reads recognized settings from .env in the current working directory.
Explicit options and existing environment variables take precedence.
Run searchsuite <command> --help for command options.
`
}

interface SearchOptionValues {
  provider?: string; engine?: string; apiKey?: string; backup?: string[]; maxResults?: number; timeoutMs?: number
  timeRange?: SearchRequest['timeRange']; includeDomain?: string[]; excludeDomain?: string[]; format?: OutputFormat
}
interface FetchOptionValues { provider?: string; apiKey?: string; timeoutMs?: number; format?: OutputFormat }

function common(values: SearchOptionValues | FetchOptionValues): CommonArguments {
  return {
    format: values.format ?? 'json',
    ...(values.provider === undefined ? {} : { provider: values.provider }),
    ...(values.apiKey === undefined ? {} : { apiKey: values.apiKey }),
    ...(values.timeoutMs === undefined ? {} : { timeoutMs: values.timeoutMs }),
  }
}

function fetchUrl(value: string): string {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new CliUsageError('fetch requires an absolute HTTP(S) URL.') }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) {
    throw new CliUsageError('fetch requires an HTTP(S) URL without embedded credentials.')
  }
  return value
}

/**
 * Build the Commander program. Each action only records validated arguments, so
 * command execution, rendering and a future lazily loaded Ink TUI stay outside parsing.
 */
function createProgram(version: string, write: (value: string) => void, record: (args: CliArguments) => void): CommanderCommand {
  const program = new CommanderCommand('searchsuite')
    .description('SearchSuite — unified web search and content retrieval')
    .version(version, '-v, --version', 'show package version')
    .helpOption('-h, --help', 'show help')
    .addHelpText('after', globalHelp())
  program.configureOutput({ writeOut: write, writeErr: () => {}, outputError: () => {} })
  program.exitOverride()
  program.configureHelp({ sortSubcommands: false })

  program.command('search')
    .description('search with an explicit provider or ordered backups')
    .argument('<query...>', 'search terms; joined with spaces')
    .addOption(single('--provider <id>', "search with the provider's default engine", nonblank('--provider')))
    .addOption(single('--engine <provider:mode>', 'select an explicit engine (exclusive with --provider)', nonblank('--engine')))
    .addOption(single('--api-key <key>', 'override the primary provider credential', nonblank('--api-key')))
    .addOption(repeatable('--backup <selector>', 'ordered backup provider or engine (repeatable, max 7)', nonblank('--backup')))
    .addOption(single('--max-results <n>', 'maximum results requested', positiveInteger('--max-results')))
    .addOption(single('--timeout-ms <ms>', 'total search deadline in milliseconds (default 30000)', positiveInteger('--timeout-ms', MAX_TIMER_MS)))
    .addOption(single('--time-range <range>', 'day, week, month or year', oneOf('--time-range', timeRanges)))
    .addOption(repeatable('--include-domain <name>', 'include a domain (repeatable)', nonblank('Domain options')))
    .addOption(repeatable('--exclude-domain <name>', 'exclude a domain (repeatable)', nonblank('Domain options')))
    .addOption(formatOption())
    .addHelpText('after', searchHelp())
    .action((words: string[], values: SearchOptionValues) => {
      if (values.provider !== undefined && values.engine !== undefined) throw new CliUsageError('--provider and --engine are mutually exclusive.')
      if (values.provider?.includes(':')) throw new CliUsageError('--provider requires a provider ID; use --engine for provider:mode.')
      if (values.engine !== undefined && !values.engine.includes(':')) throw new CliUsageError('--engine requires a provider:mode engine ID; use --provider for a default engine.')
      const query = words.join(' ').trim()
      if (!query) throw new CliUsageError('search requires a non-empty query.')
      const backups = values.backup ?? []
      if (backups.length > 7) throw new CliUsageError('At most seven backup routes are allowed.')
      record({
        ...common(values), command: 'search', query, backups,
        ...(values.engine === undefined ? {} : { engine: values.engine }),
        ...(values.maxResults === undefined ? {} : { maxResults: values.maxResults }),
        ...(values.timeRange === undefined ? {} : { timeRange: values.timeRange }),
        ...(values.includeDomain === undefined ? {} : { includeDomains: values.includeDomain }),
        ...(values.excludeDomain === undefined ? {} : { excludeDomains: values.excludeDomain }),
      })
    })

  program.command('fetch')
    .description('retrieve page content from one provider')
    .argument('<url>', 'absolute HTTP(S) URL without embedded credentials')
    .addOption(single('--provider <id>', 'tavily, exa, deepseek, zhipu or tinyfish', nonblank('--provider')))
    .addOption(single('--api-key <key>', 'override the selected provider credential', nonblank('--api-key')))
    .addOption(single('--timeout-ms <ms>', 'deadline in milliseconds (default 30000)', positiveInteger('--timeout-ms', MAX_TIMER_MS)))
    .addOption(formatOption())
    .addHelpText('after', fetchHelp)
    .action((url: string, values: FetchOptionValues) => {
      record({ ...common(values), command: 'fetch', url: fetchUrl(url) })
    })

  program.command('providers')
    .description('list providers and local credential setup status')
    .addOption(formatOption())
    .addHelpText('after', '\nNo credentials are verified and no requests are made.\n')
    .action((values: { format?: OutputFormat }) => { record({ command: 'providers', format: values.format ?? 'json' }) })

  program.command('auth')
    .description('show official API key setup instructions')
    .argument('<provider>', 'provider ID')
    .addOption(new Option('--open', 'request the default browser to open the official page').argParser((_value: string, previous: boolean | undefined) => {
      if (previous) throw new CliUsageError('--open was specified more than once.')
      return true
    }))
    .addOption(formatOption())
    .addHelpText('after', '\nThis command does not log in, obtain, persist or verify credentials.\n')
    .action((provider: string, values: { open?: boolean; format?: OutputFormat }) => {
      const normalized = provider.trim().toLowerCase()
      if (!normalized) throw new CliUsageError('auth requires a provider.')
      record({ command: 'auth', provider: normalized, format: values.format ?? 'json', open: values.open === true })
    })

  for (const command of program.commands) {
    command.helpOption('-h, --help', 'show help')
    // Commander's own diagnostics may echo arguments (including keys); suppress them.
    command.configureOutput({ writeOut: write, writeErr: () => {}, outputError: () => {} })
  }
  return program
}

/** Parse argv without side effects. Parser diagnostics are replaced by fixed, secret-free messages. */
export function parseCliArguments(argv: readonly string[], version: string): CliArguments {
  let text = ''
  let result: CliArguments | undefined
  const program = createProgram(version, value => { text += value }, args => { result = args })
  try {
    program.parse(argv.length === 0 ? ['--help'] : [...argv], { from: 'user' })
  } catch (error) {
    if (error instanceof CliUsageError) throw error
    if (error instanceof CommanderError) {
      if (error.exitCode === 0) return { command: 'output', text }
      if (error.code === 'commander.unknownCommand') throw new CliUsageError('Expected search, fetch, providers or auth. See --help.')
      throw new CliUsageError('Invalid command arguments. See command --help.')
    }
    throw error
  }
  if (result === undefined) return { command: 'output', text }
  return result
}
