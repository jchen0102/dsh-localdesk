import fs from 'node:fs'
import path from 'node:path'
import {
  MYFLICKER_ACTIVE_MS,
  MYFLICKER_CHANGED_MS,
  MYFLICKER_IDLE_CAP,
  MYFLICKER_MAX,
  MYFLICKER_SESSIONS,
  MYFLICKER_TAIL_BYTES,
  MYFLICKER_WINDOW_MS,
} from '../paths.js'
import { baseName, cleanMeta, clip, dayClock, newestFiles, readHead, readSlice, runAllowlisted, shortId, textBlocks } from '../util.js'

/* ------------------------------------------------------------ myflicker source */
const PROCESS_CACHE_MS = 2000

let myflickerCache = { at: 0, running: false }
let myflickerTitleCache = new Map()
let myflickerSummaryCache = new Map()

/** First real user message from the session cache; system reminders stripped. */
function myflickerTitle(root, newest) {
  const cached = myflickerTitleCache.get(root)
  if (cached && cached.newest === newest) return cached.title
  let title
  const head = readHead(path.join(root, 'message', 'cache.jsonl'), 256 * 1024)
  for (const line of head.split('\n')) {
    let record
    try {
      record = JSON.parse(line)
    } catch {
      continue
    }
    if (record.role !== 'user') continue
    const content = record.content
    const text = Array.isArray(content)
      ? content.find((block) => typeof block?.text === 'string')?.text
      : typeof content === 'string'
        ? content
        : undefined
    if (!text) continue
    const cleaned = text
      .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (cleaned) {
      title = clip(cleaned, 80)
      break
    }
  }
  if (myflickerTitleCache.size > 200) myflickerTitleCache.clear()
  myflickerTitleCache.set(root, { newest, title })
  return title
}

function myflickerSummary(root) {
  const file = path.join(root, 'message', 'cache.jsonl')
  let stat
  try {
    stat = fs.statSync(file)
  } catch {
    return undefined
  }
  const cached = myflickerSummaryCache.get(root)
  if (cached && cached.size === stat.size && cached.mtime === stat.mtimeMs) return cached.summary
  let summary
  try {
    const start = Math.max(0, stat.size - MYFLICKER_TAIL_BYTES)
    const tail = readSlice(file, start, stat.size - start)
    const lines = tail.split('\n')
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      let record
      try {
        record = JSON.parse(lines[index])
      } catch {
        continue
      }
      if (record?.role !== 'assistant') continue
      const candidate = textBlocks(record.content)
      if (candidate && candidate.trim()) {
        summary = candidate
        break
      }
    }
  } catch {}
  myflickerSummaryCache.set(root, { size: stat.size, mtime: stat.mtimeMs, summary })
  if (myflickerSummaryCache.size > 200) myflickerSummaryCache.clear()
  return summary
}

/** `checkpoints/registry.json` starts with the session cwd; read only its head. */
function myflickerCwd(root) {
  const head = readHead(path.join(root, 'checkpoints', 'registry.json'), 4096)
  const match = head.match(/"cwd"\s*:\s*"((?:[^"\\]|\\.)*)"/)
  if (!match) return undefined
  try {
    return JSON.parse('"' + match[1] + '"')
  } catch {
    return match[1]
  }
}

async function myflickerRunning(ctx, signal) {
  if (Date.now() - myflickerCache.at < PROCESS_CACHE_MS) return myflickerCache.running
  let running = false
  try {
    const result = await runAllowlisted(ctx, ['pgrep', '-f', '-l', 'MyFlicker.app'], signal)
    running = result.exitCode === 0 && result.text.trim().length > 0
  } catch {}
  myflickerCache = { at: Date.now(), running }
  return running
}

export async function scanMyFlicker(ctx, now, signal) {
  let names
  try {
    names = fs
      .readdirSync(MYFLICKER_SESSIONS, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  } catch {
    return []
  }

  let rows = []
  for (const id of names) {
    const root = path.join(MYFLICKER_SESSIONS, id)
    let newest = 0
    for (const file of [path.join(root, 'message', 'cache.jsonl'), path.join(root, 'checkpoints', 'registry.json')]) {
      try {
        const stat = fs.statSync(file)
        if (stat.mtimeMs > newest) newest = stat.mtimeMs
      } catch {}
    }
    try {
      const dir = path.join(root, 'claude-session')
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.jsonl')) continue
        const stat = fs.statSync(path.join(dir, name))
        if (stat.mtimeMs > newest) newest = stat.mtimeMs
      }
    } catch {}
    // Native DeepSeek sessions keep their latest output here, not in message/cache.jsonl.
    const native = newestFiles(path.join(root, 'deepseek-harness-session'), '', 1)[0]
    if (native && native.mtime > newest) newest = native.mtime
    if (newest === 0) {
      try {
        newest = fs.statSync(root).mtimeMs
      } catch {}
    }
    rows.push({ id, root, newest })
  }
  rows.sort((a, b) => b.newest - a.newest)
  rows = rows.filter((row) => now - row.newest < MYFLICKER_WINDOW_MS)

  const running = await myflickerRunning(ctx, signal)
  const items = []
  const idlePerWorkspace = new Map()
  for (const row of rows.slice(0, MYFLICKER_MAX)) {
    const age = now - row.newest
    const cwd = myflickerCwd(row.root)
    const workspace = cwd || row.id
    const status = running && age < MYFLICKER_ACTIVE_MS ? 'running' : age < MYFLICKER_CHANGED_MS ? 'changed' : 'idle'
    if (status === 'idle') {
      const seen = idlePerWorkspace.get(workspace) ?? 0
      if (seen >= MYFLICKER_IDLE_CAP) continue
      idlePerWorkspace.set(workspace, seen + 1)
    }
    const threadId = String(row.id ?? '')
    const threadJump = /^[A-Za-z0-9_-]{1,128}$/.test(threadId)
      ? { kind: 'url', url: `myflicker://threads/${threadId}` }
      : { kind: 'app', app: 'MyFlicker' }
    items.push({
      kind: 'session',
      key: row.id,
      title: myflickerTitle(row.root, row.newest) || `${baseName(cwd) || `MyFlicker ${shortId(row.id)}`} · ${dayClock(row.newest || now)}`,
      subtitle: cwd,
      status,
      summary: myflickerSummary(row.root),
      meta: cleanMeta(['Claude']),
      changedAt: row.newest || undefined,
      jump: threadJump,
    })
  }
  return items
}

