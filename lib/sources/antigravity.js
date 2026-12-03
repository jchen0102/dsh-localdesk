import fs from 'node:fs'
import { ANTIGRAVITY_COPY, ANTIGRAVITY_DB, ANTIGRAVITY_QUERY, SNAPSHOT_DIR } from '../paths.js'
import { cleanMeta, clip, baseName, dayClock, runAllowlisted } from '../util.js'

/* --------------------------------------------------------- antigravity source */

let antigravityCache = { at: 0, items: [] }

export async function scanAntigravity(ctx, now, signal) {
  if (!fs.existsSync(ANTIGRAVITY_DB)) return []
  if (now - antigravityCache.at < 10_000) return antigravityCache.items
  let text = ''
  try {
    // The live summaries DB is WAL-locked by Antigravity; read a copy instead.
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true, mode: 0o700 })
    fs.copyFileSync(ANTIGRAVITY_DB, ANTIGRAVITY_COPY)
    fs.chmodSync(ANTIGRAVITY_COPY, 0o600)
    const uri = `file:${encodeURI(ANTIGRAVITY_COPY)}?immutable=1`
    const result = await runAllowlisted(ctx, ['sqlite3', '-readonly', '-json', uri, ANTIGRAVITY_QUERY], signal)
    if (result.exitCode !== 0) return antigravityCache.items
    text = result.text.trim()
  } catch {
    return antigravityCache.items
  } finally {
    for (const file of [ANTIGRAVITY_COPY, `${ANTIGRAVITY_COPY}-wal`, `${ANTIGRAVITY_COPY}-shm`]) {
      try {
        fs.rmSync(file, { force: true })
      } catch {}
    }
  }

  let rows = []
  try {
    rows = text ? JSON.parse(text) : []
  } catch {
    rows = []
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

