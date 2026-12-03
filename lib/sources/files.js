import fs from 'node:fs'
import path from 'node:path'
import { CLAUDE_ROOT, FILE_TARGETS } from '../paths.js'
import { cleanMeta, displayPath } from '../util.js'

/* --------------------------------------------------------------- files source */

/** Long-tail fallback: report the newest change under a few known app data dirs. */
export function scanFiles(now) {
  const items = []
  for (const target of FILE_TARGETS) {
    if (!fs.existsSync(target.root)) continue
    // The Claude Code source owns ~/.claude once its projects directory exists.
    if (target.id === 'claude' && fs.existsSync(CLAUDE_ROOT)) continue
    let newest = { at: 0, name: '' }
    for (const child of target.children) {
      const dir = path.join(target.root, child)
      let entries = []
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true }).slice(0, 200)
      } catch {
        continue
      }
      for (const entry of entries) {
        try {
          const stat = fs.statSync(path.join(dir, entry.name))
          if (stat.mtimeMs > newest.at) newest = { at: stat.mtimeMs, name: `${child}/${entry.name}` }
        } catch {}
      }
    }
    if (newest.at === 0) continue
    items.push({
      kind: 'file',
      key: target.id,
      title: target.label,
      subtitle: displayPath(target.root),
      status: now - newest.at < 10 * 60 * 1000 ? 'changed' : 'idle',
      meta: cleanMeta([newest.name]),
      changedAt: newest.at,
    })
  }
  return items
}

