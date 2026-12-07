import fs from 'node:fs'
import { OPENCODE_CACHE_MS, OPENCODE_DBS } from '../paths.js'
import { querySqliteJson } from '../sqlite.js'
import { baseName, clip, dayClock } from '../util.js'

export const OPENCODE_QUERY = `
  select id, title, directory, time_updated
  from session
  where parent_id is null and time_archived is null
  order by time_updated desc
  limit 16;
`

let opencodeCache = { at: 0, items: [] }

export function opencodeDatabase() {
  return OPENCODE_DBS.find((candidate) => fs.existsSync(candidate))
}

export async function scanOpenCode(ctx, now, signal) {
  if (now - opencodeCache.at < OPENCODE_CACHE_MS) return opencodeCache.items
  const database = opencodeDatabase()
  if (!database) return []
  let rows
  try {
    rows = await querySqliteJson(ctx, database, OPENCODE_QUERY, signal)
  } catch {
    return opencodeCache.items
  }
  const items = openCodeItems(rows, now)
  opencodeCache = { at: now, items }
  return items
}

export function openCodeItems(rows, now = Date.now()) {
  return (rows ?? [])
    .map((row) => {
      const raw = Number(row.time_updated)
      const changedAt = Number.isFinite(raw) && raw > 0 ? (raw < 1e12 ? raw * 1000 : raw) : undefined
      const directory = typeof row.directory === 'string' ? row.directory : undefined
      const sessionId = String(row.id ?? '')
      if (!sessionId) return null
      return {
        kind: 'opencode',
        key: sessionId,
        title: clip(String(row.title ?? '').trim() || baseName(directory) || `OpenCode ${sessionId.slice(0, 8)}`, 80),
        subtitle: directory,
        status: changedAt && now - changedAt < 3 * 60 * 1000 ? 'running' : 'idle',
        changedAt,
        meta: ['OpenCode'],
      }
    })
    .filter(Boolean)
}
