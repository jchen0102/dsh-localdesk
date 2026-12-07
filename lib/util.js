import fs from 'node:fs'
import path from 'node:path'
import { HOME } from './paths.js'

export function baseName(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) return undefined
  const parts = filePath.split(/[\\/]/).filter((part) => part.length > 0)
  return parts.length > 0 ? parts[parts.length - 1] : undefined
}

export function shortId(id) {
  const value = String(id ?? '')
  return value.length > 10 ? value.slice(0, 10) : value
}

export function clip(text, limit) {
  const value = String(text ?? '')
  return value.length > limit ? value.slice(0, limit - 1) + '…' : value
}

export function cleanMeta(values) {
  return values.filter((value) => typeof value === 'string' && value.length > 0).slice(0, 4)
}

export function cleanSummary(value, limit = 60) {
  const text = String(value ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
  return clip(text, limit)
}

export function textBlocks(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return undefined
  const text = content
    .filter(
      (block) =>
        block &&
        typeof block === 'object' &&
        typeof block.text === 'string' &&
        (block.type === undefined || block.type === 'text'),
    )
    .map((block) => block.text)
    .join('\n')
  return text || undefined
}

/** Normalize one source report into the wire `Item`. */
export function makeItem(source, kind, raw) {
  const item = {
    id: `${source}:${kind}:${String(raw.key ?? '')}`,
    source,
    kind,
    title: clip(raw.title ?? '', 180),
    status: raw.status ?? 'unknown',
    depth: raw.depth ?? 'L1',
  }
  if (raw.subtitle) item.subtitle = clip(raw.subtitle, 180)
  const meta = cleanMeta(raw.meta ?? [])
  if (meta.length > 0) item.meta = meta
  if (raw.statusText) item.statusText = clip(raw.statusText, 60)
  if (raw.killed === true) item.killed = true
  if (typeof raw.summary === 'string' && raw.summary.trim()) item.summary = cleanSummary(raw.summary)
  if (raw.waitingOnMe === true) {
    item.waitingOnMe = true
    if (raw.waitingKind) item.waitingKind = raw.waitingKind
    if (typeof raw.waitingCount === 'number') item.waitingCount = raw.waitingCount
  }
  const tags = (raw.tags ?? []).filter((tag) => typeof tag === 'string').slice(0, 3)
  if (tags.length > 0) item.tags = tags
  if (typeof raw.changedAt === 'number') item.changedAt = raw.changedAt
  if (typeof raw.startedAt === 'number') item.startedAt = raw.startedAt
  if (raw.jump) item.jump = raw.jump
  return item
}

export function readHead(file, length) {
  try {
    const fd = fs.openSync(file, 'r')
    try {
      const buffer = Buffer.alloc(length)
      const bytes = fs.readSync(fd, buffer, 0, length, 0)
      return buffer.subarray(0, bytes).toString('utf8')
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return ''
  }
}

export function readSlice(file, start, length) {
  try {
    const fd = fs.openSync(file, 'r')
    try {
      const buffer = Buffer.alloc(length)
      const bytes = fs.readSync(fd, buffer, 0, length, start)
      return buffer.subarray(0, bytes).toString('utf8')
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return ''
  }
}

/** Bounded recursive walk returning the newest files carrying a suffix. */
export function newestFiles(root, suffix, limit) {
  const found = []
  let dirs = 0
  const walk = (dir, depth) => {
    if (depth > 6 || dirs > 400) return
    dirs += 1
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full, depth + 1)
      } else if (entry.isFile() && entry.name.endsWith(suffix)) {
        try {
          const stat = fs.statSync(full)
          found.push({ file: full, size: stat.size, mtime: stat.mtimeMs })
        } catch {}
      }
    }
  }
  walk(root, 0)
  found.sort((a, b) => b.mtime - a.mtime)
  return found.slice(0, limit)
}

export async function runAllowlisted(ctx, argv, signal) {
  const subprocess = ctx.get('subprocess')
  if (!subprocess) throw new Error('subprocess service unavailable')
  const resolved = await subprocess.resolveExecutable(argv[0], undefined, signal)
  const handle = subprocess.spawn({
    argv: [resolved, ...argv.slice(1)],
    cwd: process.cwd(),
    stdio: {
      stdin: 'ignore',
      stdout: { maxBytes: 65536 },
      stderr: { maxBytes: 4096 },
    },
    graceMs: 1000,
    signal,
  })
  const outcome = await handle.done
  const read = handle.collected?.stdout?.readFrom(0)
  const err = handle.collected?.stderr?.readFrom(0)
  return { exitCode: outcome.exitCode, text: read?.text ?? '', stderr: err?.text ?? '' }
}

export function withTimeout(promise, ms, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

export function dayClock(ms) {
  const date = new Date(ms)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  return sameDay ? `${hh}:${mm}` : `${date.getMonth() + 1}-${date.getDate()} ${hh}:${mm}`
}

export function displayPath(full) {
  return full.startsWith(HOME) ? '~' + full.slice(HOME.length) : full
}

export function firstJsonLine(text) {
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      return JSON.parse(line)
    } catch {}
  }
  return undefined
}
