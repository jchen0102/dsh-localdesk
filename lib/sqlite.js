import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runAllowlisted } from './util.js'

/**
 * Read a live SQLite database through a private copy of its main file and WAL
 * sidecars. `immutable=1` would ignore a WAL that has not been checkpointed,
 * which is exactly where Antigravity/Codex put their newest state.
 */
export async function querySqliteJson(ctx, database, query, signal) {
  if (!database || !fs.existsSync(database)) return []
  let dir
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-localdesk-sqlite-'))
    fs.chmodSync(dir, 0o700)
    const copy = path.join(dir, path.basename(database))
    const pairs = [
      [database, copy],
      [`${database}-wal`, `${copy}-wal`],
      [`${database}-shm`, `${copy}-shm`],
    ]
    for (const [source, destination] of pairs) {
      if (!fs.existsSync(source)) continue
      fs.copyFileSync(source, destination)
      fs.chmodSync(destination, 0o600)
    }
    const result = await runAllowlisted(ctx, ['sqlite3', '-readonly', '-json', copy, query], signal)
    if (result.exitCode !== 0) throw new Error(result.stderr || `sqlite3 exit ${result.exitCode}`)
    const text = result.text.trim()
    return text ? JSON.parse(text) : []
  } finally {
    if (dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true })
      } catch {}
    }
  }
}
