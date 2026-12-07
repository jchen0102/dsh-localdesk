import fs from 'node:fs'
import { ANTIGRAVITY_DB, ANTIGRAVITY_QUERY } from '../paths.js'
import { querySqliteJson } from '../sqlite.js'
import { cleanMeta, clip, baseName } from '../util.js'

const ANTIGRAVITY_CACHE_MS = 3_000
let antigravityCache = { at: 0, items: [] }

export function antigravityItems(rows, now = Date.now()) {
  return (rows ?? [])
    .map((row) => {
      const rawStatus = String(row.status ?? '').toUpperCase()
      const status = rawStatus.includes('WAITING')
        ? 'waiting'
        : rawStatus.includes('RUNNING') || rawStatus.includes('BUSY')
          ? 'running'
          : 'idle'
      const rawTitle = String(row.title ?? '').trim()
      if (!rawTitle && status !== 'running' && status !== 'waiting') return null
      const changedAt = Date.parse(String(row.last_modified_time ?? ''))
      let workspace
      try {
        const uris = JSON.parse(String(row.workspace_uris ?? '[]'))
        const first = Array.isArray(uris) ? String(uris[0] ?? '') : ''
        workspace = baseName(decodeURIComponent(first.replace(/^file:\/\//, '')))
      } catch {}
      const id = String(row.conversation_id ?? '')
      const title = rawTitle || (status === 'waiting' ? 'Antigravity 等待确认' : 'Antigravity 运行中')
      return {
        kind: 'antigravity',
        key: id,
        title: clip(title, 90),
        subtitle: workspace || 'Antigravity',
        status,
        statusText: status === 'running' ? 'Antigravity' : status === 'waiting' ? 'Antigravity waiting' : undefined,
        waitingOnMe: status === 'waiting',
        waitingKind: status === 'waiting' ? 'approval' : undefined,
        meta: cleanMeta([`${Number(row.step_count) || 0} steps`]),
        changedAt: Number.isFinite(changedAt) ? changedAt : undefined,
        jump: { kind: 'app', app: 'Antigravity' },
      }
    })
    .filter(Boolean)
}

export async function scanAntigravity(ctx, now, signal) {
  if (!fs.existsSync(ANTIGRAVITY_DB)) return []
  if (now - antigravityCache.at < ANTIGRAVITY_CACHE_MS) return antigravityCache.items
  let rows = []
  try {
    // The live DB is WAL-locked by Antigravity; query a private copy including
    // -wal/-shm so a RUNNING turn is visible before its next checkpoint.
    rows = await querySqliteJson(ctx, ANTIGRAVITY_DB, ANTIGRAVITY_QUERY, signal)
  } catch {
    return antigravityCache.items
  }
  const items = antigravityItems(rows, now)
  antigravityCache = { at: now, items }
  return items
}
