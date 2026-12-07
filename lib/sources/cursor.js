import fs from 'node:fs'
import path from 'node:path'
import { CURSOR_FILES, CURSOR_HEAD_BYTES, CURSOR_PROJECTS, CURSOR_TAIL_BYTES } from '../paths.js'
import { baseName, clip, dayClock, newestFiles, readSlice, shortId, textBlocks } from '../util.js'

const cursorCache = new Map()

function cursorText(value) {
  return textBlocks(value) ?? (typeof value === 'string' ? value : undefined)
}

function cursorFacts(entry) {
  const cached = cursorCache.get(entry.file)
  if (cached && cached.size === entry.size && cached.mtime === entry.mtime) return cached
  let sessionId
  let cwd
  let firstUser
  let summary
  let lastRole

  let head = ''
  try {
    head = readSlice(entry.file, 0, Math.min(entry.size, CURSOR_HEAD_BYTES))
  } catch {}
  for (const line of head.split('\n').slice(0, 200)) {
    let record
    try {
      record = JSON.parse(line)
    } catch {
      continue
    }
    if (!sessionId) {
      sessionId = record.sessionId ?? record.session_id ?? record.conversationId ?? record.id
    }
    if (!cwd) cwd = typeof record.cwd === 'string' ? record.cwd : typeof record.projectPath === 'string' ? record.projectPath : undefined
    if (firstUser) continue
    const role = record.role ?? record.message?.role
    if (role !== 'user') continue
    const value = cursorText(record.content ?? record.message?.content)
    if (value?.trim()) firstUser = value.replace(/\s+/g, ' ').trim()
  }

  try {
    const start = Math.max(0, entry.size - CURSOR_TAIL_BYTES)
    const tail = readSlice(entry.file, start, entry.size - start)
    const lines = tail.split('\n')
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      let record
      try {
        record = JSON.parse(lines[index])
      } catch {
        continue
      }
      const role = record.role ?? record.message?.role
      if (!lastRole) lastRole = role
      const value = cursorText(record.content ?? record.message?.content)
      if (!summary && role === 'assistant' && value?.trim()) summary = value
      if (!sessionId) sessionId = record.sessionId ?? record.session_id ?? record.conversationId ?? record.id
      if (!cwd) cwd = typeof record.cwd === 'string' ? record.cwd : typeof record.projectPath === 'string' ? record.projectPath : undefined
      if (role === 'assistant' && record.stop_reason === 'end_turn') break
    }
  } catch {}

  const changedAt = entry.mtime
  const facts = {
    size: entry.size,
    mtime: entry.mtime,
    sessionId: String(sessionId ?? path.basename(entry.file, '.jsonl')),
    cwd,
    firstUser,
    summary,
    lastRole,
    changedAt,
  }
  cursorCache.set(entry.file, facts)
  if (cursorCache.size > 200) cursorCache.clear()
  return facts
}

export function scanCursor(now) {
  if (!fs.existsSync(CURSOR_PROJECTS)) return []
  const items = []
  const transcriptSegment = `${path.sep}agent-transcripts${path.sep}`
  for (const entry of newestFiles(CURSOR_PROJECTS, '.jsonl', CURSOR_FILES * 4)) {
    if (!entry.file.includes(transcriptSegment) || entry.file.includes(`${path.sep}subagents${path.sep}`)) continue
    if (items.length >= CURSOR_FILES) break
    const facts = cursorFacts(entry)
    const parts = entry.file.split(path.sep)
    const transcriptIndex = parts.lastIndexOf('agent-transcripts')
    const projectName = transcriptIndex > 0 ? parts[transcriptIndex - 1] : undefined
    const status = facts.lastRole === 'user' && now - facts.changedAt < 10 * 60 * 1000 ? 'running' : 'idle'
    items.push({
      kind: 'cursor',
      key: facts.sessionId,
      title: facts.firstUser ? clip(facts.firstUser, 80) : `Cursor · ${shortId(facts.sessionId)} · ${dayClock(facts.changedAt)}`,
      subtitle: facts.cwd || projectName,
      status,
      summary: facts.summary,
      changedAt: facts.changedAt,
      meta: ['Cursor'],
      jump: { kind: 'app', app: 'Cursor' },
    })
  }
  return items
}
