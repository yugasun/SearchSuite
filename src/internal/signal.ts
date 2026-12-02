import { SearchAbortedError, SearchTimeoutError } from '../errors.js'

export type AbortSource = 'caller' | 'timeout' | undefined

export interface CombinedSignal {
  signal: AbortSignal
  source: () => AbortSource
  throwIfAborted: () => void
  cleanup: () => void
}

export function combineSignals(timeoutMs: number, caller?: AbortSignal, enforceDeadline = false): CombinedSignal {
  const controller = new AbortController()
  let source: AbortSource

  const onCallerAbort = () => {
    if (source !== undefined) return
    source = 'caller'
    controller.abort(caller?.reason)
  }

  if (caller?.aborted) {
    onCallerAbort()
  } else {
    caller?.addEventListener('abort', onCallerAbort, { once: true })
  }

  const deadline = enforceDeadline ? performance.now() + timeoutMs : undefined
  const onTimeout = () => {
    if (source !== undefined) return
    source = 'timeout'
    controller.abort(new DOMException('Search timed out', 'TimeoutError'))
  }
  // Node clamps delays above 2^31-1 ms to 1 ms, and truncates fractional delays.
  // Search deadlines accept any positive finite timeout, so schedule in safe chunks.
  const scheduleDeadline = () => {
    if (source !== undefined || deadline === undefined) return
    const remaining = deadline - performance.now()
    if (remaining <= 0) onTimeout()
    else timer = setTimeout(scheduleDeadline, Math.min(2_147_483_647, Math.ceil(remaining)))
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  if (enforceDeadline) scheduleDeadline()
  else timer = setTimeout(onTimeout, timeoutMs)

  const checkDeadline = () => {
    if (deadline !== undefined && performance.now() >= deadline) onTimeout()
    return source
  }
  return {
    signal: controller.signal,
    source: checkDeadline,
    throwIfAborted: () => {
      checkDeadline()
      if (source === 'caller') throw new SearchAbortedError()
      if (source === 'timeout') throw new SearchTimeoutError()
    },
    cleanup: () => {
      clearTimeout(timer)
      caller?.removeEventListener('abort', onCallerAbort)
    },
  }
}
