import fs from 'node:fs'
import path from 'node:path'
import { CODEX_FILES, CODEX_HEAD_BYTES, CODEX_ROOT, CODEX_TAIL_BYTES } from '../paths.js'
import { baseName, cleanMeta, clip, dayClock, firstJsonLine, newestFiles, readSlice, shortId, textBlocks } from '../util.js'

const codexCache = new Map()

/* --------------------------------------------------------------- codex source */

const CODEX_MARKERS = new Set(['task_started', 'task_complete', 'turn_aborted'])

/** Last record and last task marker inside one rollout file, read from its tail. */
function codexAssistantText(record) {
  const payload = record?.payload
  if (record?.type === 'response_item' && payload?.type === 'message' && payload?.role === 'assistant') {
    return textBlocks(payload.content)
  }
  if (record?.type === 'event_msg' && payload?.type === 'agent_message') {
    return textBlocks(payload.content) ?? (typeof payload.message === 'string' ? payload.message : undefined)
  }
  return undefined
}

function readCodexTail(file, size) {
  const start = Math.max(0, size - CODEX_TAIL_BYTES)
  const text = readSlice(file, start, size - start)
  const lines = text.split('\n').filter((line) => line.trim().length > 0)
  let last
  let marker
  let lastAssistant
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    let record
    try {
      record = JSON.parse(lines[index])
    } catch {
      continue
    }
    if (!last) last = record
    const payloadType = record?.payload?.type
    if (!marker && record?.type === 'event_msg' && CODEX_MARKERS.has(payloadType)) marker = payloadType
    if (!lastAssistant) {
      const text = codexAssistantText(record)
      if (text && text.trim()) lastAssistant = text
    }
    if (last && marker && lastAssistant) break
  }
  return { last, marker, lastAssistant }
}

function firstCodexUserText(text) {
  for (const line of text.split('\n').slice(0, 200)) {
    let record
    try {
      record = JSON.parse(line)
    } catch {
      continue
    }
    const payload = record?.payload
    if (record?.type === 'response_item' && payload?.type === 'message' && payload?.role === 'user') {
      const part = Array.isArray(payload.content) ? payload.content.find((item) => typeof item?.text === 'string') : undefined
      if (part?.text) return part.text.replace(/\s+/g, ' ').trim()
    }
    if (record?.type === 'event_msg' && payload?.type === 'user_message') {
      const value = payload.message ?? payload.text
      if (typeof value === 'string' && value.trim()) return value.replace(/\s+/g, ' ').trim()
    }
  }
  return undefined
}

function codexFacts(entry) {
  const cached = codexCache.get(entry.file)
  if (cached && cached.size === entry.size && cached.mtime === entry.mtime) return cached

  let sessionMeta
  let firstUserText
  try {
    const head = readSlice(entry.file, 0, Math.min(entry.size, CODEX_HEAD_BYTES))
    const record = firstJsonLine(head)
    if (record?.type === 'session_meta' && record.payload) sessionMeta = record.payload
    firstUserText = firstCodexUserText(head)
  } catch {}
  const { last, marker, lastAssistant } = readCodexTail(entry.file, entry.size)
  const stamp = Date.parse(last?.timestamp ?? '')
  const facts = {
    size: entry.size,
    mtime: entry.mtime,
    sessionId: String(sessionMeta?.session_id ?? sessionMeta?.id ?? path.basename(entry.file, '.jsonl')),
    cwd: typeof sessionMeta?.cwd === 'string' ? sessionMeta.cwd : undefined,
    cliVersion: typeof sessionMeta?.cli_version === 'string' ? sessionMeta.cli_version : undefined,
    provider: typeof sessionMeta?.model_provider === 'string' ? sessionMeta.model_provider : undefined,
    origin: typeof sessionMeta?.source === 'string' ? sessionMeta.source : undefined,
    ordinal: typeof last?.ordinal === 'number' ? last.ordinal : undefined,
    changedAt: Number.isFinite(stamp) ? stamp : entry.mtime,
    marker,
    firstUserText,
    summary: lastAssistant,
  }
  codexCache.set(entry.file, facts)
  if (codexCache.size > 200) codexCache.clear()
  return facts
}

export function scanCodex(now) {
  if (!fs.existsSync(CODEX_ROOT)) return []
  const items = []
  for (const entry of newestFiles(CODEX_ROOT, '.jsonl', CODEX_FILES)) {
    const facts = codexFacts(entry)
    const running = facts.marker === 'task_started' && now - entry.mtime < 60 * 60 * 1000
    const status = running ? 'running' : 'idle'
    items.push({
      kind: 'codex',
      key: facts.sessionId,
      title: facts.firstUserText
        ? clip(facts.firstUserText, 80)
        : `${baseName(facts.cwd) ?? shortId(facts.sessionId)} · ${dayClock(facts.changedAt)}`,
      subtitle: facts.cwd,
      status,
      summary: facts.summary,
      meta: cleanMeta([
        typeof facts.ordinal === 'number' ? `${facts.ordinal} events` : '',
        facts.cliVersion ? `cli ${facts.cliVersion}` : '',
        facts.provider ?? '',
      ]),
      changedAt: facts.changedAt,
      tags: facts.origin ? [facts.origin] : [],
    })
  }
  return items
}

