// Local documentation examples only. No provider requests or credentials are collected.
const providers = {
  baidu: { name: 'Baidu', env: 'BAIDU_API_KEY', mode: 'web' },
  doubao: { name: 'Doubao', env: 'DOUBAO_API_KEY', mode: 'custom' },
  tavily: { name: 'Tavily', env: 'TAVILY_API_KEY', mode: 'basic', fetch: true },
  exa: { name: 'Exa', env: 'EXA_API_KEY', mode: 'auto', fetch: true },
  serper: { name: 'Serper', env: 'SERPER_API_KEY', mode: 'google' },
  deepseek: { name: 'DeepSeek', env: 'DEEPSEEK_API_KEY', mode: 'web', fetch: true },
  zhipu: { name: 'Zhipu', env: 'ZHIPU_API_KEY', mode: 'web', fetch: true },
  bocha: { name: 'Bocha', env: 'BOCHA_API_KEY', mode: 'web' },
  alibaba: { name: 'Alibaba', env: 'DASHSCOPE_API_KEY', mode: 'web' },
  anysearch: { name: 'AnySearch', env: 'ANYSEARCH_API_KEY', mode: 'web' },
  tinyfish: { name: 'TinyFish', env: 'TINYFISH_API_KEY', mode: 'web', fetch: true },
}
const providerSelect = document.querySelector('#demo-provider')
const operationSelect = document.querySelector('#demo-operation')
const backupSelect = document.querySelector('#demo-backup')
const interfaceButtons = document.querySelectorAll('[data-interface]')
const providerButtons = document.querySelectorAll('[data-provider]')
const requestCode = document.querySelector('#request-code')
const responseCode = document.querySelector('#response-code')
const requestCopy = document.querySelector('#request-copy')
const filename = document.querySelector('#request-filename')
const requirements = document.querySelector('#demo-requirements')
const cliCommand = 'npx @seekagent/cli'
let selectedInterface = 'sdk'

function highlight(text) {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return escaped.replace(/('[^'\n]*')|\b(import|from|const|new|await)\b/g, (match, string) =>
    `<span class="${string ? 'code-string' : 'code-key'}">${match}</span>`,
  )
}

function updateBackups() {
  const previous = backupSelect.value
  backupSelect.replaceChildren()
  for (const [id, provider] of Object.entries(providers)) {
    if (id === providerSelect.value) continue
    backupSelect.add(new Option(provider.name, id))
  }
  backupSelect.value = previous !== providerSelect.value && providers[previous]
    ? previous : providerSelect.value === 'tinyfish' ? 'tavily' : 'tinyfish'
}

function sdkClient(selectedProviders) {
  if (!selectedProviders.includes('alibaba')) return 'new SeekAgent()'
  return `new SeekAgent({
  providers: {
    alibaba: {
      baseUrl: 'https://dashscope.aliyuncs.com',
    },
  },
})`
}

function buildExample() {
  const id = providerSelect.value
  const provider = providers[id]
  const fetchOption = operationSelect.querySelector('option[value="fetch"]')
  fetchOption.disabled = !provider.fetch
  if (operationSelect.value === 'fetch' && !provider.fetch) operationSelect.value = 'search'
  const operation = operationSelect.value
  const backup = backupSelect.value
  const routed = operation === 'backup'
  const fetching = operation === 'fetch'
  const selected = routed ? [id, backup] : [id]
  const cli = selectedInterface === 'cli'
  document.querySelector('.backup-control').hidden = !routed
  document.querySelector('#path-input').textContent = fetching ? 'URL' : 'Query'
  document.querySelector('#path-provider').textContent = provider.name
  document.querySelector('#path-output').textContent = fetching ? 'Content' : 'Results'
  const backupPath = document.querySelector('#path-backup')
  backupPath.hidden = !routed
  backupPath.textContent = routed ? `On eligible failure → ${providers[backup].name}` : ''
  let code
  if (cli) {
    code = `${cliCommand} ${fetching ? 'fetch https://nodejs.org/en/learn' : 'search "Node.js documentation"'} \\\n  --provider ${id}${routed ? ` --backup ${backup}` : ''}${fetching ? ' --format text' : ' --max-results 5'}${routed ? ' \\\n  --timeout-ms 15000' : ''}`
  } else if (routed) {
    code = `import { SearchRouter, SeekAgent } from '@seekagent/sdk'

const router = new SearchRouter({
  client: ${sdkClient(selected)},
  routes: [
    { provider: '${id}' },
    { provider: '${backup}' },
  ],
})
const response = await router.search({
  query: 'Node.js documentation',
  maxResults: 5,
  timeoutMs: 15_000,
})
console.log(response.results, response.routing)`
  } else {
    code = `import { SeekAgent } from '@seekagent/sdk'

const client = ${sdkClient(selected)}
const response = await client.${fetching ? 'fetch' : 'search'}({
${fetching ? `  provider: '${id}',\n  url: 'https://nodejs.org/en/learn',` : `  engine: '${id}:${provider.mode}',\n  query: 'Node.js documentation',\n  maxResults: 5,`}
})
console.log(response.${fetching ? 'body.content' : 'results'})`
  }
  requestCode.innerHTML = highlight(code)
  filename.textContent = cli ? 'terminal' : fetching ? 'fetch.ts' : routed ? 'reliable-search.ts' : 'search.ts'
  requestCopy.dataset.copyLabel = cli ? 'Copy command' : 'Copy TypeScript'
  requestCopy.textContent = requestCopy.dataset.copyLabel

  // The excerpt illustrates the selected output format; it is not an API response.
  if (fetching && cli) {
    responseCode.textContent = 'Node.js documentation\n\nLearn how to build applications with Node.js…'
  } else {
    const result = fetching
      ? { provider: id, url: 'https://nodejs.org/en/learn', body: { kind: 'text', content: 'Node.js documentation…' } }
      : { provider: id, engine: `${id}:${provider.mode}`, results: [{ title: 'Node.js documentation', url: 'https://nodejs.org/en/learn' }] }
    if (routed) result.routing = { routeId: 'route-1', requestCount: 1, attempts: [{ routeId: 'route-1', outcome: 'success', requestCount: 1 }] }
    responseCode.textContent = JSON.stringify(result, null, 2)
  }
  const keys = selected.filter(value => value !== 'anysearch').map(value => providers[value].env)
  const notes = [keys.length ? `Set ${keys.join(' and ')} ${cli ? 'in your environment or the current directory’s .env' : 'in your Node.js environment'}.` : 'AnySearch supports anonymous search when explicitly selected.']
  if (selected.includes('alibaba')) notes.push(cli ? 'Set SEEKAGENT_ALIBABA_BASE_URL to your workspace region’s origin.' : 'Replace Alibaba’s baseUrl with your workspace region’s origin.')
  if (selected.includes('anysearch') && keys.length) notes.push('The explicitly selected AnySearch route can be anonymous.')
  if (routed) notes.push('The example shows primary success; the backup is not called. Eligible failures alone advance to the backup.')
  requirements.textContent = notes.join(' ')
  for (const button of providerButtons) button.setAttribute('aria-pressed', String(button.dataset.provider === id))
  for (const button of interfaceButtons) button.setAttribute('aria-pressed', String(button.dataset.interface === selectedInterface))
}

function focusDemo() {
  document.querySelector('#demo').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  document.querySelector('#demo').focus({ preventScroll: true })
}
providerSelect.addEventListener('change', () => { updateBackups(); buildExample() })
operationSelect.addEventListener('change', buildExample)
backupSelect.addEventListener('change', buildExample)
for (const button of interfaceButtons) button.addEventListener('click', () => { selectedInterface = button.dataset.interface; buildExample() })
for (const button of providerButtons) button.addEventListener('click', () => {
  providerSelect.value = button.dataset.provider
  updateBackups()
  buildExample()
  focusDemo()
})
document.querySelector('#try-backups').addEventListener('click', () => {
  operationSelect.value = 'backup'
  buildExample()
  focusDemo()
})

for (const button of document.querySelectorAll('[data-copy]')) {
  button.dataset.copyLabel = button.textContent
  button.addEventListener('click', async () => {
    const code = document.getElementById(button.dataset.copy)
    try {
      await navigator.clipboard.writeText(code.textContent)
      button.textContent = 'Copied'
    } catch {
      const selection = window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(code)
      selection.removeAllRanges()
      selection.addRange(range)
      button.textContent = 'Select + copy'
    }
    window.setTimeout(() => { button.textContent = button.dataset.copyLabel }, 2000)
  })
}
updateBackups()
buildExample()

if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.classList.add('is-visible')
      observer.unobserve(entry.target)
    }
  }, { threshold: 0.08 })
  document.querySelectorAll('.enter').forEach(element => observer.observe(element))
}
