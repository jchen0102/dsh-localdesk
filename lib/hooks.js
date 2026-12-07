import fs from 'node:fs'
import path from 'node:path'
import { EVENTS_DIR } from './paths.js'
import { makeItem } from './util.js'

const WAITING_TTL_MS = 30 * 60 * 1000
const RUNNING_TTL_MS = 15 * 60 * 1000
const EVENT_FILE_TTL_MS = 24 * 60 * 60 * 1000
const SOURCE_LABELS = {
  claude: 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  gemini: 'Gemini CLI',
  opencode: 'OpenCode',
}
const SOURCE_APPS = { claude: null, codex: 'ChatGPT', cursor: 'Cursor', gemini: null, opencode: null }

function eventState(event, now) {
  if (event.state === 'waiting') return now - event.at <= WAITING_TTL_MS ? 'waiting' : null
  if (event.state === 'running') return now - event.at <= RUNNING_TTL_MS ? 'running' : null
  if (event.state === 'done') return now - event.at <= EVENT_FILE_TTL_MS ? 'done' : null
  return null
}

/** Read and validate hook files, then remove expired/invalid ones. */
export function loadHookEvents(now = Date.now()) {
  const events = []
  try {
    fs.mkdirSync(EVENTS_DIR, { recursive: true, mode: 0o700 })
    for (const name of fs.readdirSync(EVENTS_DIR)) {
      if (!name.endsWith('.json')) continue
      const file = path.join(EVENTS_DIR, name)
      let event
      try {
        event = JSON.parse(fs.readFileSync(file, 'utf8'))
      } catch {
        try { fs.unlinkSync(file) } catch {}
        continue
      }
      const valid =
        event &&
        event.v === 1 &&
        typeof event.source === 'string' &&
        typeof event.sessionId === 'string' &&
        event.sessionId.length > 0 &&
        typeof event.at === 'number' &&
        ['waiting', 'running', 'done'].includes(event.state)
      if (!valid || now - event.at > EVENT_FILE_TTL_MS) {
        try { fs.unlinkSync(file) } catch {}
        continue
      }
      if (!eventState(event, now)) continue
      events.push(event)
    }
  } catch {}
  return events
}

function matches(item, event) {
  if (item.source !== event.source) return false
  return item.id.endsWith(`:${event.sessionId}`) || item.jump?.sessionId === event.sessionId
}

function synthetic(event) {
  const source = event.source
  const kind = ['claude', 'codex', 'cursor', 'gemini', 'opencode'].includes(source) ? source : 'session'
  const waiting = event.state === 'waiting'
  return makeItem(source, kind, {
    key: event.sessionId,
    title: event.title || `${SOURCE_LABELS[source] ?? source} · ${event.sessionId.slice(0, 8)}`,
    subtitle: event.cwd,
    status: event.state === 'done' ? 'done' : event.state,
    waitingOnMe: waiting,
    waitingKind: waiting ? event.waitingKind || 'approval' : undefined,
    summary: event.summary,
    changedAt: event.at,
    tags: ['hook'],
    jump: SOURCE_APPS[source] ? { kind: 'app', app: SOURCE_APPS[source] } : undefined,
  })
}

/**
 * Overlay fresh hook events on scanned items. Hook events are an accelerator,
 * never the only source of truth: stale events are dropped and file progress
 * invalidates an older event.
 */
export function applyHookEvents(items, events = loadHookEvents(), now = Date.now()) {
  const bySession = new Map()
  for (const event of events) {
    const state = eventState(event, now)
    if (!state) continue
    const key = `${event.source}\u0000${event.sessionId}`
    const previous = bySession.get(key)
    if (!previous || event.at >= previous.at) bySession.set(key, event)
  }
  for (const event of [...bySession.values()].sort((a, b) => a.at - b.at)) {
    const state = eventState(event, now)
    if (!state) continue
    let item = items.find((candidate) => matches(candidate, event))
    if (item && typeof item.changedAt === 'number' && item.changedAt > event.at + 2000) continue
    if (!item) {
      item = synthetic(event)
      items.push(item)
    }
    if (state === 'waiting') {
      item.status = 'waiting'
      item.waitingOnMe = true
      item.waitingKind = event.waitingKind || 'approval'
      item.waitingCount = 1
    } else if (state === 'running') {
      item.status = 'running'
      item.waitingOnMe = false
      delete item.waitingKind
      delete item.waitingCount
    } else {
      item.status = 'done'
      item.waitingOnMe = false
      delete item.waitingKind
      delete item.waitingCount
      item.changedAt = Math.max(item.changedAt ?? 0, event.at)
    }
    if (event.summary) item.summary = event.summary
    item.hookAt = event.at
  }
  return items
}
