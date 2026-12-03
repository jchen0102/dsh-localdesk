import fs from 'node:fs'
import { PROCESS_TARGETS } from '../paths.js'
import { cleanMeta, clip, runAllowlisted } from '../util.js'

const PROCESS_CACHE_MS = 2000
let processCache = { at: 0, items: [] }

/* -------------------------------------------------------------- process source */

export async function scanProcess(ctx, now, signal) {
  const cached = processCache
  if (now - cached.at < PROCESS_CACHE_MS) return cached.items

  const items = []
  for (const target of PROCESS_TARGETS) {
    if (target.scan === false) continue
    let result
    try {
      result = await runAllowlisted(ctx, ['pgrep', '-f', '-l', target.pattern], signal)
    } catch {
      continue
    }
    // pgrep exits 1 when nothing matches; that is an empty answer, not a failure.
    if (result.exitCode !== 0) continue
    const lines = result.text.split('\n').filter((line) => line.trim().length > 0)
    if (lines.length === 0) continue
    const first = lines[0].trim()
    const pid = first.split(/\s+/)[0]
    items.push({
      key: target.name,
      title: target.name,
      subtitle: clip(first.slice(pid.length).trim(), 120),
      status: 'running',
      statusText: `${lines.length} proc${lines.length > 1 ? 's' : ''}`,
      meta: cleanMeta([`pid ${pid}`]),
      jump: { kind: 'app', app: target.bundle },
    })
  }
  processCache = { at: now, items }
  return items
}

