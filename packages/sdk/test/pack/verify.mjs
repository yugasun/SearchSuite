import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Offline verification of the packed SDK: metadata, zero dependencies, exports and NodeNext declarations.
const root = resolve(import.meta.dirname, '../..')
const workspace = mkdtempSync(join(tmpdir(), 'seekagent-sdk-pack-'))
const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const consumer = join(workspace, 'consumer')
const env = {
  PATH: process.env.PATH, HOME: workspace, USERPROFILE: workspace, SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec,
  TMPDIR: workspace, TEMP: workspace, TMP: workspace,
  npm_config_cache: join(workspace, 'npm-cache'), npm_config_userconfig: join(workspace, 'npmrc'), npm_config_offline: 'true',
}
for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key]
const run = (file, args, overrides = {}) => execFileSync(file, args, { cwd: consumer, env, encoding: 'utf8', timeout: 30_000, ...overrides })

try {
  mkdirSync(consumer)
  run('pnpm', ['pack', '--pack-destination', workspace], { cwd: root, env: { ...process.env, npm_config_offline: 'true' } })
  const tarballs = readdirSync(workspace).filter(name => name.endsWith('.tgz'))
  assert.equal(tarballs.length, 1)
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', join(workspace, tarballs[0])])
  const installed = join(consumer, 'node_modules/@seekagent/sdk')
  const pkg = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@seekagent/sdk')
  assert.equal(pkg.version, metadata.version)
  assert.ok(!readdirSync(join(consumer, 'node_modules')).includes('searchsuite'))
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.engines.node, '>=24')
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), [])
  assert.equal(pkg.bin, undefined)
  assert.deepEqual(pkg.exports, {
    '.': { types: './dist/index.d.ts', import: './dist/index.js' },
    './catalog': { types: './dist/catalog.d.ts', import: './dist/catalog.js' },
  })
  const files = readdirSync(installed, { recursive: true })
  assert.ok(files.every(file => /^(?:dist(?:\/|$)|docs(?:\/|$)|README(?:\.zh-CN)?\.md$|LICENSE$|package\.json$|CHANGELOG\.md$)/.test(file)))
  assert.ok(files.filter(file => file.startsWith('dist/')).every(file => /\.(?:js|d\.ts)$/.test(file)))
  assert.ok(!files.some(file => /cli/i.test(file)))

  assert.equal(run(process.execPath, ['--input-type=module', '-e', `
import * as sdk from '@seekagent/sdk'
import { providerCatalog, parseSearchEngine } from '@seekagent/sdk/catalog'
new sdk.SeekAgent()
if (typeof sdk.SearchRouter !== 'function' || typeof sdk.SeekAgentError !== 'function') throw new Error('Missing export')
if ('SearchSuite' in sdk || 'SearchSuiteError' in sdk) throw new Error('Legacy export')
if (providerCatalog.length !== 11 || parseSearchEngine('exa:neural') !== 'exa:neural') throw new Error('Invalid catalog')
`]), '')
  writeFileSync(join(consumer, 'consumer.ts'), `import { SeekAgent, SearchRouter, type SearchResponse, type SearchEngine } from '@seekagent/sdk'
import { providerCatalog, readProviderApiKey, type ProviderCatalogEntry } from '@seekagent/sdk/catalog'
const client = new SeekAgent()
const router = new SearchRouter({ client, routes: [{ engine: 'tavily:advanced', providerOptions: { chunksPerSource: 2 } }] })
const response: Promise<SearchResponse> = router.search({ query: 'node' })
const entry: ProviderCatalogEntry | undefined = providerCatalog[0]
const engine: SearchEngine | undefined = entry?.defaultEngine
const key: string | undefined = readProviderApiKey('tavily', {})
void [response, engine, key]
`)
  run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--strict', '--noEmit', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', '--types', 'node', '--typeRoots', join(root, 'node_modules/@types'), 'consumer.ts'])
  console.log(`Packed @seekagent/sdk@${pkg.version}: zero dependencies, no bin, exports and declarations passed.`)
} finally {
  rmSync(workspace, { recursive: true, force: true })
}
