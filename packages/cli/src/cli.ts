#!/usr/bin/env node
import { runCli } from './run.js'
import { openBrowser } from './browser.js'

declare const __SEARCHSUITE_CLI_VERSION__: string

const controller = new AbortController()
let signalExitCode: number | undefined
const interrupt = () => { signalExitCode ??= 130; controller.abort() }
const terminate = () => { signalExitCode ??= 143; controller.abort() }
process.on('SIGINT', interrupt)
process.on('SIGTERM', terminate)
try {
  const code = await runCli(process.argv.slice(2), {
    env: process.env,
    cwd: process.cwd(),
    version: __SEARCHSUITE_CLI_VERSION__,
    stdout: value => { process.stdout.write(value) },
    stderr: value => { process.stderr.write(value) },
    signal: controller.signal,
    openBrowser,
  })
  process.exitCode = signalExitCode ?? code
} finally {
  process.off('SIGINT', interrupt)
  process.off('SIGTERM', terminate)
}
