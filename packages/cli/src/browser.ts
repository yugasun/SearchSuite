import { spawn } from 'node:child_process'

/** Request the OS default browser without invoking a shell. The caller supplies only a catalog URL. */
export function openBrowser(url: string): Promise<void> {
  const target = new URL(url)
  if (target.protocol !== 'https:' || target.username || target.password) return Promise.reject(new Error('Invalid browser target'))
  const [command, args] = process.platform === 'darwin' ? ['open', [target.href]] as const
    : process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', target.href]] as const
      : process.platform === 'linux' ? ['xdg-open', [target.href]] as const
        : [undefined, []] as const
  if (command === undefined || (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY)) {
    return Promise.reject(new Error('Browser launcher is unavailable'))
  }
  return new Promise((resolve, reject) => {
    // Never forward API keys or other credential environment variables to a browser launcher.
    const env = Object.fromEntries([
      'PATH', 'HOME', 'USER', 'LOGNAME', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR',
      'DBUS_SESSION_BUS_ADDRESS', 'XAUTHORITY', 'XDG_CURRENT_DESKTOP', 'XDG_SESSION_TYPE',
      'USERPROFILE', 'SystemRoot', 'WINDIR', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP',
    ].flatMap(name => process.env[name] === undefined ? [] : [[name, process.env[name]]]))
    const child = spawn(command, [...args], { env, stdio: 'ignore', detached: true, windowsHide: true })
    child.once('error', reject)
    child.once('spawn', () => { child.unref(); resolve() })
  })
}
