import fs from 'node:fs'
import path from 'node:path'
import { SNAPSHOT_DIR } from './paths.js'

export const REVIEWED_FILE = path.join(SNAPSHOT_DIR, 'reviewed.json')
export const REVIEW_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const REVIEW_WINDOW_MS = 72 * 60 * 60 * 1000

export function loadReviewState() {
  try {
    const raw = JSON.parse(fs.readFileSync(REVIEWED_FILE, 'utf8'))
    const items = {}
    if (raw && typeof raw.items === 'object' && raw.items !== null) {
      for (const [id, at] of Object.entries(raw.items)) {
        if (typeof at === 'number' && Date.now() - at < REVIEW_TTL_MS) items[id] = at
      }
    }
    return { items, baselineAt: typeof raw?.baselineAt === 'number' ? raw.baselineAt : Date.now() }
  } catch {
    return { items: {}, baselineAt: Date.now() }
  }
}

export let reviewState = loadReviewState()
if (!fs.existsSync(REVIEWED_FILE)) saveReviewState()

export function saveReviewState() {
  try {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true, mode: 0o700 })
    const tmp = `${REVIEWED_FILE}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(reviewState), { mode: 0o600 })
    fs.renameSync(tmp, REVIEWED_FILE)
  } catch {}
}



export const ATTENTION_FILE = path.join(SNAPSHOT_DIR, 'attention.json')
const ATTENTION_VERSION = 1
export const MAX_PINS = 3
const PIN_STALE_MS = 7 * 24 * 60 * 60 * 1000
export const SNOOZE_PRESETS = new Set(['30m', '2h', 'tomorrow-9'])

export function loadAttentionFile(file = ATTENTION_FILE, now = Date.now()) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    const pinned = []
    for (const entry of Array.isArray(raw?.pinned) ? raw.pinned : []) {
      const item =
        typeof entry === 'string'
          ? { id: entry, at: now, missingSince: null }
          : entry && typeof entry.id === 'string'
            ? {
                id: String(entry.id),
                at: typeof entry.at === 'number' ? entry.at : now,
                missingSince: typeof entry.missingSince === 'number' ? entry.missingSince : null,
              }
            : null
      if (!item || pinned.some((pin) => pin.id === item.id)) continue
      pinned.push(item)
    }
    const snoozed = {}
    const source = raw && typeof raw.snoozed === 'object' && raw.snoozed !== null ? raw.snoozed : {}
    for (const [id, value] of Object.entries(source)) {
      const until = typeof value === 'number' ? value : value?.until
      if (typeof until !== 'number' || until <= now) continue
      snoozed[id] = {
        until,
        setAt: typeof value?.setAt === 'number' ? value.setAt : now,
        setCount: typeof value?.setCount === 'number' ? value.setCount : undefined,
      }
    }
    return { pinned: pinned.slice(0, MAX_PINS), snoozed }
  } catch {
    return { pinned: [], snoozed: {} }
  }
}

export function saveAttentionFile(file = ATTENTION_FILE, state = attentionState) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ version: ATTENTION_VERSION, ...state }), { mode: 0o600 })
  fs.renameSync(tmp, file)
}

export let attentionState = loadAttentionFile()

export function snoozeUntilFor(preset, now = Date.now()) {
  if (preset === '30m') return now + 30 * 60 * 1000
  if (preset === '2h') return now + 2 * 60 * 60 * 1000
  if (preset !== 'tomorrow-9') return undefined
  const date = new Date(now)
  const target = new Date(date)
  target.setHours(9, 0, 0, 0)
  if (date.getHours() >= 9) target.setDate(target.getDate() + 1)
  return target.getTime()
}

export function clearSnooze(id) {
  if (!attentionState.snoozed[id]) return false
  delete attentionState.snoozed[id]
  return true
}

export function clearPin(id) {
  const before = attentionState.pinned.length
  attentionState.pinned = attentionState.pinned.filter((pin) => pin.id !== id)
  return attentionState.pinned.length !== before
}

export function pinItem(id) {
  if (attentionState.pinned.some((pin) => pin.id === id)) return attentionState.pinned
  attentionState.pinned.push({ id, at: Date.now(), missingSince: null })
  return attentionState.pinned
}

export function countOfAttention(item) {
  if (typeof item.waitingCount === 'number') return item.waitingCount
  const match = String(item.statusText ?? '').match(/^(\d+)\s*未读/)
  return match ? Number(match[1]) : 1
}

export function snoozeClearedByActivity(item, snooze, now) {
  if (!snooze) return false
  if (snooze.until <= now) return true
  const newCount = countOfAttention(item)
  const oldCount = typeof snooze.setCount === 'number' ? snooze.setCount : newCount
  const newerChanged = typeof item.changedAt === 'number' && item.changedAt > snooze.setAt
  return Boolean((item.needsReview || item.waitingOnMe || item.status === 'waiting') && (newCount > oldCount || newerChanged))
}

export function clearSnoozeForActivity(item, now) {
  const snooze = attentionState.snoozed[item.id]
  if (!snooze) return false
  if (!snoozeClearedByActivity(item, snooze, now)) return false
  delete attentionState.snoozed[item.id]
  return true
}

export function applyAttention(rawItems, now) {
  const byId = new Map(rawItems.map((item) => [item.id, item]))
  let changed = false
  const nextPins = []
  for (const pin of attentionState.pinned) {
    const item = byId.get(pin.id)
    if (item) {
      if (pin.missingSince !== null) {
        pin.missingSince = null
        changed = true
      }
      item.pinned = true
      nextPins.push(pin)
      continue
    }
    if (typeof pin.missingSince !== 'number') {
      pin.missingSince = now
      changed = true
    }
    if (now - pin.missingSince < PIN_STALE_MS) {
      nextPins.push(pin)
    } else {
      changed = true
    }
  }
  if (nextPins.length !== attentionState.pinned.length) {
    attentionState.pinned = nextPins
    changed = true
  }
  for (const item of rawItems) {
    if (item.pinned) clearSnooze(item.id) && (changed = true)
  }
  for (const [id, snooze] of Object.entries(attentionState.snoozed)) {
    const item = byId.get(id)
    if (!item) {
      delete attentionState.snoozed[id]
      changed = true
      continue
    }
    if (snooze.until <= now) {
      delete attentionState.snoozed[id]
      changed = true
      continue
    }
    if (item.pinned) {
      delete attentionState.snoozed[id]
      changed = true
      continue
    }
    if (!item.needsReview && !item.waitingOnMe && item.status !== 'waiting') {
      delete attentionState.snoozed[id]
      changed = true
      continue
    }
    if (clearSnoozeForActivity(item, now)) {
      changed = true
      continue
    }
    item.snoozed = true
    item.snoozedUntil = snooze.until
  }
  if (changed) {
    try {
      saveAttentionFile()
    } catch {}
  }
  return changed
}

/**
 * Observe raw harness statuses and record only transitions that happened while
 * this Host process was watching. No startup seeding, no history replay.
 */
export function jobSignature(item) {
  const owner = String(item.jump?.sessionId ?? item.subtitle ?? '')
  return `${owner}|${item.title}`
}

export function reviewRankFor(item) {
  if (!item.needsReview) return undefined
  if (item.source === 'dsh' && item.kind === 'job') return 1
  if (item.observedCompletion) return 0
  if (item.source === 'dsh' && (item.kind === 'goal' || item.kind === 'team-task')) return 0
  return 1
}

export function needsReview(item, now, latestJobs) {
  if (item.source === 'dsh' && item.kind === 'job') {
    // Shell jobs are execution detail: only the latest failed outcome of a
    // semantic signature is reviewable; success/killed never is.
    if (item.status !== 'failed') return false
    if (latestJobs && latestJobs.get(item.jobSignature) !== item) return false
  } else if (item.status !== 'done' && item.status !== 'failed') {
    return false
  }
  // Without a completion timestamp there is no way to place it in the review
  // window; showing it forever would be worse than not showing it.
  if (typeof item.changedAt !== 'number') return false
  if (now - item.changedAt > REVIEW_WINDOW_MS) return false
  if (item.changedAt <= reviewState.baselineAt) return false
  const at = reviewState.items[item.id]
  return typeof at !== 'number' || item.changedAt > at
}
