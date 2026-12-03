import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '../..')
const sdkRoot = resolve(root, '../sdk')
const workspace = mkdtempSync(join(tmpdir(), 'seekagent-cli-pack-'))
const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const consumer = join(workspace, 'consumer')
const requests = join(workspace, 'requests.jsonl')
const env = {
  PATH: process.env.PATH,
  HOME: workspace,
  USERPROFILE: workspace,
  SystemRoot: process.env.SystemRoot,
  ComSpec: process.env.ComSpec,
  TMPDIR: workspace,
  TEMP: workspace,
  TMP: workspace,
  npm_config_cache: join(workspace, 'npm-cache'),
  npm_config_userconfig: join(workspace, 'npmrc'),
  npm_config_offline: 'true',
}
// Node needs PATH and platform essentials, but the subprocesses must not see real API keys.
for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key]
const run = (file, args, overrides = {}) => execFileSync(file, args, {
  cwd: consumer, env, encoding: 'utf8', timeout: 30_000, ...overrides,
})

try {
  mkdirSync(consumer)
  // Pack the CLI, the workspace SDK it depends on and the installed Commander so installation stays offline.
  const packEnv = { ...process.env, npm_config_offline: 'true' }
  const packages = join(workspace, 'packages')
  mkdirSync(packages)
  run('pnpm', ['pack', '--pack-destination', packages], { cwd: sdkRoot, env: packEnv })
  run('pnpm', ['pack', '--pack-destination', packages], { cwd: root, env: packEnv })
  run('npm', ['pack', '--ignore-scripts', '--pack-destination', packages], { cwd: realpathSync(join(root, 'node_modules/commander')), env: packEnv })
  const tarballs = readdirSync(packages).filter(name => name.endsWith('.tgz'))
  assert.equal(tarballs.length, 3)
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...tarballs.map(name => join(packages, name))])
  const installed = join(consumer, 'node_modules/@seekagent/cli')
  const pkg = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8'))
  const sdk = JSON.parse(readFileSync(join(sdkRoot, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@seekagent/cli')
  assert.equal(pkg.version, metadata.version)
  assert.ok(!readdirSync(join(consumer, 'node_modules')).includes('searchsuite'))
  assert.deepEqual(Object.keys(pkg.bin), ['seekagent'])
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.engines.node, '>=24')
  assert.deepEqual(pkg.dependencies, { commander: metadata.dependencies.commander, '@seekagent/sdk': `^${sdk.version}` })
  assert.equal(pkg.exports, undefined)
  assert.equal(pkg.bin.seekagent.replace(/^\.\//, ''), 'dist/cli.js')
  assert.ok(readFileSync(join(installed, pkg.bin.seekagent), 'utf8').startsWith('#!/usr/bin/env node\n'))
  const files = readdirSync(installed, { recursive: true })
  assert.deepEqual(files.filter(file => !file.endsWith('/') && file !== 'dist' && file !== 'CHANGELOG.md').sort(), ['LICENSE', 'README.md', 'dist/cli.js', 'package.json'])
  const bin = join(consumer, 'node_modules/.bin/seekagent')
  assert.match(run(bin, ['--help']), /Usage: seekagent/)
  assert.match(run(bin, ['search', '--help']), /--backup/)
  assert.match(run(bin, ['fetch', '--help']), /--provider/)
  assert.equal(run(bin, ['--version']).trim(), pkg.version)
  assert.equal(run('npm', ['exec', '--offline', '--', 'seekagent', '--version']).trim(), pkg.version)
  const catalog = JSON.parse(run(bin, ['providers'])).providers
  assert.equal(catalog.length, 11)
  assert.equal(catalog.filter(provider => provider.fetch).length, 5)
  const setup = JSON.parse(run(bin, ['auth', 'tavily']))
  assert.equal(setup.setupUrl, 'https://app.tavily.com')
  assert.equal(setup.browserLaunch, 'not-requested')
  try {
    run(bin, ['search', 'documentation'], { stdio: ['ignore', 'pipe', 'pipe'] })
    assert.fail('Missing credentials should fail')
  } catch (error) {
    assert.equal(error.status, 2)
    assert.equal(error.stdout, '')
    assert.equal(JSON.parse(error.stderr).error.code, 'CLI_USAGE_ERROR')
  }

  const preloadPath = join(workspace, 'mock-fetch.mjs')
  writeFileSync(preloadPath, `
import { appendFileSync } from 'node:fs'
globalThis.fetch = async (input, init = {}) => {
  const url = String(input)
  appendFileSync(process.env.MOCK_REQUESTS, JSON.stringify({ url, body: init.body }) + '\\n')
  if (process.env.MOCK_ABORT === '1') {
    process.stderr.write('MOCK_READY\\n')
    return new Promise((resolve, reject) => {
      if (init.signal.aborted) reject(init.signal.reason)
      else init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
    })
  }
  if (url.includes('api.tavily.com')) {
    return process.env.MOCK_FAILOVER === '1' ? Response.json({}, { status: 429 }) : Response.json({ results: [{ title: 'Node.js documentation', url: 'https://nodejs.org/en/learn', content: 'Documentation' }] })
  }
  if (url.includes('api.search.tinyfish.ai')) return Response.json({ results: [{ title: 'Backup result', url: 'https://example.com/' }] })
  if (url.includes('api.fetch.tinyfish.ai')) return Response.json({ results: [{ url: 'https://example.com/', text: '# Example' }], errors: [] })
  throw new Error('Unexpected URL in offline mock')
}
`)
  const mock = { ...env, NODE_OPTIONS: `--import=${pathToFileURL(preloadPath).href}`, MOCK_REQUESTS: requests }
  const keys = { TAVILY_API_KEY: 'mock-tavily-key', TINYFISH_API_KEY: 'mock-tinyfish-key' }
  const search = run('npm', ['exec', '--offline', '--', 'seekagent', 'search', 'Node.js', 'documentation', '--max-results', '5'], {
    env: { ...mock, TAVILY_API_KEY: keys.TAVILY_API_KEY },
  })
  const result = JSON.parse(search)
  assert.equal(result.query, 'Node.js documentation')
  assert.equal(result.engine, 'tavily:basic')
  assert.equal(result.results[0].title, 'Node.js documentation')
  assert.ok(!('raw' in result))
  assert.ok(!('raw' in result.results[0]))
  const routed = JSON.parse(run(bin, ['search', 'node', '--provider', 'tavily', '--backup', 'tinyfish'], {
    env: { ...mock, ...keys, MOCK_FAILOVER: '1' },
  }))
  assert.equal(routed.provider, 'tinyfish')
  assert.equal(routed.routing.requestCount, 2)
  assert.deepEqual(routed.routing.attempts.map(attempt => attempt.provider), ['tavily', 'tinyfish'])
  const fetched = JSON.parse(run(bin, ['fetch', 'https://example.com/'], {
    env: { ...mock, TINYFISH_API_KEY: keys.TINYFISH_API_KEY },
  }))
  assert.equal(fetched.body.content, '# Example')
  assert.equal(fetched.provider, 'tinyfish')
  const explicit = JSON.parse(run(bin, ['search', 'node', '--provider', 'tavily', '--api-key', keys.TAVILY_API_KEY], { env: mock }))
  assert.equal(explicit.provider, 'tavily')
  const explicitFetch = JSON.parse(run(bin, ['fetch', 'https://example.com/', '--provider', 'tinyfish', '--api-key', keys.TINYFISH_API_KEY], { env: mock }))
  assert.equal(explicitFetch.body.content, '# Example')
  writeFileSync(join(consumer, '.env'), `TAVILY_API_KEY=${keys.TAVILY_API_KEY}\nSEEKAGENT_ENGINE=tavily\nTINYFISH_API_KEY=${keys.TINYFISH_API_KEY}\nSEEKAGENT_FETCH_PROVIDER=tinyfish\n`)
  const localSearch = JSON.parse(run(bin, ['search', 'Node.js', 'documentation'], { env: mock }))
  assert.equal(localSearch.engine, 'tavily:basic')
  const localFetch = JSON.parse(run(bin, ['fetch', 'https://example.com/'], { env: mock }))
  assert.equal(localFetch.provider, 'tinyfish')
  assert.equal(localFetch.body.content, '# Example')
  rmSync(join(consumer, '.env'))
  const sent = readFileSync(requests, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.equal(sent.length, 8)
  assert.equal(JSON.parse(sent[0].body).max_results, 5)

  // Exercise the actual executable's signal handlers and ensure it never fails over on cancellation.
  for (const [signal, exitCode] of [['SIGINT', 130], ['SIGTERM', 143]]) {
    await new Promise((resolveSignal, reject) => {
      const child = spawn(bin, ['search', 'pending', '--provider', 'tavily', '--backup', 'tinyfish'], {
        cwd: consumer, env: { ...mock, ...keys, MOCK_ABORT: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
      })
      let output = '', diagnostics = '', interrupted = false
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`${signal} smoke timed out`)) }, 10_000)
      child.stdout.on('data', data => { output += data })
      child.stderr.on('data', data => {
        diagnostics += data
        if (!interrupted && diagnostics.includes('MOCK_READY\n')) { interrupted = true; child.kill(signal) }
      })
      child.on('error', error => { clearTimeout(timer); reject(error) })
      child.on('close', code => {
        clearTimeout(timer)
        try {
          assert.equal(code, exitCode)
          assert.equal(output, '')
          assert.match(diagnostics, /SEARCH_ABORTED/)
          resolveSignal()
        } catch (error) { reject(error) }
      })
    })
  }
  assert.equal(readFileSync(requests, 'utf8').trim().split('\n').length, 10)
  console.log(`Packed @seekagent/cli@${pkg.version}: offline CLI search/failover/fetch, .env, signals and bin passed.`)
} finally {
  rmSync(workspace, { recursive: true, force: true })
}
