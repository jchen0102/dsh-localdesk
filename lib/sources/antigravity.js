import fs from 'node:fs'
import { ANTIGRAVITY_DB, ANTIGRAVITY_QUERY } from '../paths.js'
import { querySqliteJson } from '../sqlite.js'
import { cleanMeta, clip, baseName, dayClock } from '../util.js'

/* --------------------------------------------------------- antigravity source */

const ANTIGRAVITY_CACHE_MS = 3_000
let antigravityCache = { at: 0, items: [] }

export async function scanAntigravity(ctx, now, signal) {
  if (!fs.existsSync(ANTIGRAVITY_DB)) return []
  if (now - antigravityCache.at < ANTIGRAVITY_CACHE_MS) return antigravityCache.items
  let rows = []
  try {
    // Antigravity keeps its newest RUNNING rows in the WAL until a checkpoint;
    // query a private DB+WAL+SHM copy rather than the live DB or immutable mode.
    rows = await querySqliteJson(ctx, ANTIGRAVITY_DB, ANTIGRAVITY_QUERY, signal)
  } catch {
    return antigravityCache.items
  }

  const items = rows
    .map((row) => {
      const status = String(row.status ?? '').includes('RUNNING') ? 'running' : 'idle'
      const rawTitle = String(row.title ?? '').trim()
      if (!rawTitle && status !== 'running') return null
      const changedAt = Date.parse(String(row.last_modified_time ?? ''))
      let workspace
      try {
        const uris = JSON.parse(String(row.workspace_uris ?? '[]'))
        const first = Array.isArray(uris) ? String(uris[0] ?? '') : ''
        workspace = baseName(decodeURIComponent(first.replace(/^file:\/\//, '')))
      } catch {}
      const id = String(row.conversation_id ?? '')
      const title = rawTitle || 'Antigravity 运行中'
      return {
      kind: 'antigravity',
      key: id,
      title: clip(title, 90),
      subtitle: workspace || 'Antigravity',
      status,
      statusText: status === 'running' ? 'Antigravity' : undefined,
      meta: cleanMeta([`${Number(row.step_count) || 0} steps`]),
      changedAt: Number.isFinite(changedAt) ? changedAt : undefined,
        jump: { kind: 'app', app: 'Antigravity' },
      }
    })
    .filter(Boolean)
  antigravityCache = { at: now, items }
  return items
}

