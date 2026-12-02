import { EventEmitter } from 'node:events'
import { spawn } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { openBrowser } from '../../src/browser.js'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

const url = 'https://app.tavily.com/'
const supported = ['darwin', 'linux', 'win32'].includes(process.platform)

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('DISPLAY', ':fixture')
  vi.stubEnv('TAVILY_API_KEY', '{{SECRET_ews73cim}}')
})
afterEach(() => vi.unstubAllEnvs())

function mockChild(event: 'spawn' | 'error') {
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() })
  vi.mocked(spawn).mockImplementationOnce(() => {
    queueMicrotask(() => child.emit(event, new Error('fixture launcher error')))
    return child as unknown as ReturnType<typeof spawn>
  })
  return child
}

describe('CLI browser launcher', () => {
  test.skipIf(!supported)('uses an OS launcher with separate arguments and no provider credentials', async () => {
    const child = mockChild('spawn')
    await openBrowser(url)
    expect(spawn).toHaveBeenCalledTimes(1)
    const [command, args, options] = vi.mocked(spawn).mock.calls[0]!
    expect(command).toBe(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'rundll32.exe' : 'xdg-open')
    expect(args).toEqual(process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url])
    expect(options).toMatchObject({ stdio: 'ignore', detached: true })
    expect(options).not.toHaveProperty('shell', true)
    expect(options?.env).not.toHaveProperty('TAVILY_API_KEY')
    expect(child.unref).toHaveBeenCalledTimes(1)
  })

  test.skipIf(!supported)('rejects when the launcher cannot start', async () => {
    mockChild('error')
    await expect(openBrowser(url)).rejects.toThrow('fixture launcher error')
  })

  test.each(['http://example.com', 'https://user@example.com', 'file:///tmp/file'])('rejects non-HTTPS or credential-bearing target %s', async target => {
    await expect(openBrowser(target)).rejects.toThrow('Invalid browser target')
    expect(spawn).not.toHaveBeenCalled()
  })

  test.skipIf(process.platform !== 'linux')('does not launch a browser in a display-less Linux environment', async () => {
    vi.stubEnv('DISPLAY', undefined)
    vi.stubEnv('WAYLAND_DISPLAY', undefined)
    await expect(openBrowser(url)).rejects.toThrow('Browser launcher is unavailable')
    expect(spawn).not.toHaveBeenCalled()
  })
})
