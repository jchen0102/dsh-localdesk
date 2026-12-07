import fs from 'node:fs'
import path from 'node:path'
import { SNAPSHOT_DIR } from './paths.js'
import { REVIEW_WINDOW_MS } from './attention.js'

export const COMPLETIONS_FILE = path.join(SNAPSHOT_DIR, 'completions.json')
export const COMPLETION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const COMPLETION_GAP_MS = 30_000
const DSH_COMPLETION_MIN_MS = 30_000

export function completionWithinWindow(completedAt, now) {
  return typeof completedAt === 'number' && now - completedAt <= REVIEW_WINDOW_MS
}

export function loadCompletionsFile(file = COMPLETIONS_FILE, now = Date.now()) {
  const entries = {}
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    const source = raw && typeof raw.entries === 'object' && raw.entries !== null ? raw.entries : {}
    for (const [id, value] of Object.entries(source)) {
      const completedAt = typeof value === 'number' ? value : value?.completedAt
      if (typeof completedAt === 'number' && now - completedAt <= COMPLETION_TTL_MS) {
        entries[id] = { completedAt }
      }
    }
  } catch {}
  return entries
}

export function saveCompletionsFile(file, entries, now = Date.now()) {
  const clean = {}
  for (const [id, value] of Object.entries(entries ?? {})) {
    if (typeof value?.completedAt === 'number' && now - value.completedAt <= COMPLETION_TTL_MS) {
      clean[id] = { completedAt: value.completedAt }
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, entries: clean }), { mode: 0o600 })
  fs.renameSync(tmp, file)
  return clean
}

export const completionStore = {
  entries: loadCompletionsFile(COMPLETIONS_FILE, Date.now()),
  observed: {},
}



export function reconcileCompletions(observed, completions, items, now, options = {}) {
  const gapMs = options.gapMs ?? COMPLETION_GAP_MS
  const dshMinMs = options.dshMinMs ?? DSH_COMPLETION_MIN_MS
  const goalSessions = new Set((options.goalSessions ?? []).map((id) => String(id)))
  const nextObserved = { ...(observed ?? {}) }
  const nextCompletions = { ...(completions ?? {}) }
  const eligible = (items ?? []).filter((item) => {
    if (item.source === 'dsh') {
      const sessionId = String(item.jump?.sessionId ?? '')
      const subagent = item.statusText === 'subagent' || (Array.isArray(item.tags) && item.tags.includes('subagent'))
      return item.kind === 'session' && sessionId.length > 0 && !subagent && !goalSessions.has(sessionId)
    }
    return (
      item.source === 'antigravity' ||
      item.source === 'codex' ||
      item.source === 'claude' ||
      item.source === 'cursor' ||
      item.source === 'opencode' ||
      item.source === 'gemini' ||
      item.custom === true
    )
  })
  const present = new Set(eligible.map((item) => item.id))
  for (const [id, entry] of Object.entries(nextObserved)) {
    if (!present.has(id)) entry.missed = true
  }

  let changed = false
  for (const item of eligible) {
    const id = item.id
    const raw = item.status === 'waiting' ? 'waiting' : item.status === 'running' ? 'running' : 'idle'
    const prior = nextObserved[id]
    if (!prior) {
      nextObserved[id] = {
        status: raw,
        lastSeenAt: now,
        runningSince: raw === 'running' ? now : null,
        missed: false,
      }
      if (raw === 'running' && nextCompletions[id]) {
        delete nextCompletions[id]
        changed = true
      }
      continue
    }
    if (prior.missed || now - prior.lastSeenAt > gapMs) {
      nextObserved[id] = {
        status: raw,
        lastSeenAt: now,
        runningSince: raw === 'running' ? now : null,
        missed: false,
      }
      if (raw === 'running' && nextCompletions[id]) {
        delete nextCompletions[id]
        changed = true
      }
      continue
    }
    if (raw === 'waiting') {
      // Waiting is still in flight. A running -> waiting transition must not
      // become a completion, and the original runningSince is preserved for
      // the eventual waiting -> idle completion.
      prior.status = 'waiting'
      prior.lastSeenAt = now
      prior.missed = false
      if (nextCompletions[id]) {
        delete nextCompletions[id]
        changed = true
      }
      continue
    }
    if (raw === 'running') {
      // Keep the original start across running -> waiting -> running so an
      // approval pause cannot reset the DSH 30s floor.
      if (prior.status !== 'running' && prior.status !== 'waiting') prior.runningSince = now
      prior.status = 'running'
      prior.lastSeenAt = now
      prior.missed = false
      if (nextCompletions[id]) {
        delete nextCompletions[id]
        changed = true
      }
      continue
    }
    const wasActive = prior.status === 'running' || prior.status === 'waiting'
    if (wasActive && prior.runningSince) {
      const duration = now - (prior.runningSince ?? now)
      const longEnough = !(item.source === 'dsh' && duration < dshMinMs)
      if (longEnough) {
        nextCompletions[id] = { completedAt: now }
        changed = true
      }
    }
    prior.status = 'idle'
    prior.runningSince = null
    prior.lastSeenAt = now
    prior.missed = false
  }

  for (const [id, value] of Object.entries(nextCompletions)) {
    if (now - value.completedAt > COMPLETION_TTL_MS) {
      delete nextCompletions[id]
      changed = true
    }
  }
  if (Object.keys(nextObserved).length > 500) {
    for (const [id, entry] of Object.entries(nextObserved)) {
      if (!present.has(id) && now - (entry.lastSeenAt ?? 0) > 60 * 60 * 1000) delete nextObserved[id]
    }
  }
  return { observed: nextObserved, completions: nextCompletions, changed }
}


export function applyObservedCompletions(items, completions, now) {
  for (const item of items) {
    const completion = completions[item.id]
    if (!completion || !completionWithinWindow(completion.completedAt, now)) continue
    if (item.status === 'running' || item.status === 'waiting') continue
    item.observedCompletion = true
    item.rawStatus = item.status
    item.rawChangedAt = item.changedAt
    item.status = 'done'
    item.changedAt = completion.completedAt
  }
}

