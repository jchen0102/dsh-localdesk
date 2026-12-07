/**
 * dsh-localdesk — Host half.
 *
 * A local change observatory: every source reports the same `Item` shape, one
 * read-only route aggregates them, and the browser only renders what it gets.
 *
 * The implementation lives under `lib/`: sources are independent read-only
 * adapters, while this file owns assembly, the state budget, snapshot and HTTP.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  ACTIONS_DIR,
  ANTIGRAVITY_DB,
  CHANNEL_ROOT,
  CLAUDE_ROOT,
  CODEX_DB,
  CODEX_ROOT,
  CURSOR_PROJECTS,
  EVENTS_DIR,
  CURSOR_ROOT,
  FILE_TARGETS,
  GEMINI_TMP,
  HARNESSES,
  OPEN_REQUEST_FILE,
  PROCESS_TARGETS,
  SETTINGS_FILE,
  SNAPSHOT_DIR,
  SNAPSHOT_FILE,
  SNAPSHOT_ITEMS,
  SOURCE_IDS,
} from './lib/paths.js'
import { baseName, dayClock, displayPath, makeItem, runAllowlisted, withTimeout } from './lib/util.js'
import {
  applyAttention,
  attentionState,
  clearPin,
  clearSnooze,
  countOfAttention,
  jobSignature,
  MAX_PINS,
  needsReview,
  pinItem,
  reviewRankFor,
  REVIEWED_FILE,
  reviewState,
  saveAttentionFile,
  saveReviewState,
  SNOOZE_PRESETS,
  snoozeUntilFor,
} from './lib/attention.js'
import {
  applyObservedCompletions,
  completionStore,
  loadCompletionsFile,
  reconcileCompletions,
  saveCompletionsFile,
  COMPLETIONS_FILE,
} from './lib/completions.js'
import {
  foldApprovalEvents,
  jobTitle,
  lastAssistantText,
  noteJobEvent,
  readDshWaiting,
  scanDsh,
} from './lib/sources/dsh.js'
import { scanCodex } from './lib/sources/codex.js'
import { scanAntigravity } from './lib/sources/antigravity.js'
import { scanClaude } from './lib/sources/claude.js'
import { scanCursor } from './lib/sources/cursor.js'
import { opencodeDatabase, scanOpenCode } from './lib/sources/opencode.js'
import { scanGemini } from './lib/sources/gemini.js'
import { applyHookEvents } from './lib/hooks.js'
import { CUSTOM_SOURCES_DIR, invalidateCustomSources, loadCustomSources } from './lib/custom-sources.js'
import { scanWechat } from './lib/sources/wechat.js'
import { scanFiles } from './lib/sources/files.js'
import { scanProcess } from './lib/sources/process.js'

export const name = 'dsh-localdesk'

export const inject = ['webServer', 'connection', 'agents']

const VERSION = '0.19.0'
const ROUTE = '/dsh-localdesk'
const STATE_PATH = `${ROUTE}/state`
const OPEN_PATH = `${ROUTE}/open`
const SETTINGS_PATH = `${ROUTE}/settings`
const REVIEW_PATH = `${ROUTE}/review`
const ATTENTION_PATH = `${ROUTE}/attention`

const TOTAL_BUDGET_MS = 900
const SOURCE_BUDGET_MS = 500
const MAX_ITEMS_PER_KIND = 40
let customSources = []
let customJumpApps = new Set()
let customThreadSchemes = new Set()

/** Fixed order the desk renders in. */
const SECTION_ORDER = [
  ['dsh', 'session'],
  ['dsh', 'job'],
  ['dsh', 'schedule'],
  ['dsh', 'goal'],
  ['dsh', 'team-task'],
  ['codex', 'codex'],
  ['antigravity', 'antigravity'],
  ['claude', 'claude'],
  ['cursor', 'cursor'],
  ['opencode', 'opencode'],
  ['gemini', 'gemini'],
  ['wechat', 'channel'],
  ['files', 'file'],
  ['process', 'process'],
]


/** Runtime state that is cheap to keep here: settings and the helper snapshot. */
function loadSettingsFile() {
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))
    return {
      sources: raw && typeof raw.sources === 'object' && raw.sources !== null ? raw.sources : {},
    }
  } catch {
    return { sources: {} }
  }
}

let settingsState = loadSettingsFile()
let sourceSettings = settingsState.sources

function sourceEnabled(id) {
  return id === 'dsh' || sourceSettings[id] !== false
}

function saveSourceSettings() {
  try {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true, mode: 0o700 })
    const tmp = `${SETTINGS_FILE}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ sources: sourceSettings }), { mode: 0o600 })
    fs.renameSync(tmp, SETTINGS_FILE)
  } catch {}
}

function applyWaitingStatus(items) {
  for (const item of items) {
    if (item.source === 'dsh' && item.kind === 'session' && item.waitingOnMe) item.status = 'waiting'
  }
}

let snapshotJSON = ''
let openRequest = null

function takeActions() {
  try {
    fs.mkdirSync(ACTIONS_DIR, { recursive: true, mode: 0o700 })
    const names = fs
      .readdirSync(ACTIONS_DIR)
      .filter((name) => name.endsWith('.json'))
      .sort()
      .slice(0, 50)
    const actions = []
    for (const name of names) {
      const file = path.join(ACTIONS_DIR, name)
      try {
        const value = JSON.parse(fs.readFileSync(file, 'utf8'))
        if (value && typeof value.type === 'string') actions.push(value)
      } catch {}
      try {
        fs.unlinkSync(file)
      } catch {}
    }
    return actions
  } catch {
    return []
  }
}

function applyActions(rawItems, actions) {
  if (!actions.length) return false
  const at = Date.now()
  let changed = false
  for (const action of actions) {
    if (action.type === 'review' && typeof action.id === 'string') {
      reviewState.items[action.id] = at
      for (const item of rawItems) {
        if (item.id === action.id) {
          item.needsReview = false
          item.reviewed = at
        }
      }
      changed = true
    } else if (action.type === 'review-all') {
      for (const item of rawItems) {
        if (item.needsReview && !item.snoozed) {
          reviewState.items[item.id] = at
          item.needsReview = false
        }
      }
      changed = true
    } else if (action.type === 'open-session' && typeof action.sessionId === 'string') {
      openRequest = { type: 'open-session', sessionId: action.sessionId, at }
    } else if (action.type === 'open-desk') {
      openRequest = { type: 'open-desk', at }
    }
  }
  if (changed) saveReviewState()
  return changed
}

async function sourceList(ctx) {
  const custom = await loadCustomSources()
  customSources = custom.sources
  customJumpApps = new Set(custom.apps)
  customThreadSchemes = new Set(custom.schemes)
  return [
    {
      id: 'dsh',
      kind: 'dsh',
      scope: 'process',
      titleKey: 'sourceDsh',
      depth: 'L1',
      probe: () => {
        const missing = []
        if (!ctx.agents) missing.push('agents')
        if (!ctx.webServer) missing.push('webServer')
        if (!ctx.get('connection')) missing.push('connection')
        const services = ['jobs', 'schedule', 'goals', 'agentTeams'].filter((key) => ctx.get(key))
        return missing.length === 0
          ? { available: true, confidence: 'high', evidence: `services: agents, ${services.join(', ') || 'no extra'}` }
          : { available: false, confidence: 'low', evidence: `missing: ${missing.join(', ')}` }
      },
      scan: (now) => scanDsh(ctx, now),
    },
    {
      id: 'codex',
      kind: 'harness',
      scope: 'machine',
      titleKey: 'sourceCodex',
      depth: 'L1',
      probe: () =>
        fs.existsSync(CODEX_DB) || fs.existsSync(CODEX_ROOT)
          ? { available: true, confidence: 'high', evidence: displayPath(fs.existsSync(CODEX_DB) ? CODEX_DB : CODEX_ROOT) }
          : { available: false, confidence: 'low', evidence: 'no ~/.codex/sessions or sqlite/codex.db' },
      scan: (now, signal) => scanCodex(ctx, now, signal),
    },
    {
      id: 'antigravity',
      kind: 'harness',
      scope: 'machine',
      titleKey: 'sourceAntigravity',
      depth: 'L1',
      optional: true,
      probe: () =>
        fs.existsSync(ANTIGRAVITY_DB)
          ? { available: true, confidence: 'medium', evidence: displayPath(ANTIGRAVITY_DB) }
          : { available: false, confidence: 'low', evidence: 'no Antigravity summaries' },
      scan: (now, signal) => scanAntigravity(ctx, now, signal),
    },
    {
      id: 'claude',
      kind: 'harness',
      scope: 'machine',
      titleKey: 'sourceClaude',
      depth: 'L1',
      optional: true,
      probe: () =>
        fs.existsSync(CLAUDE_ROOT)
          ? { available: true, confidence: 'medium', evidence: displayPath(CLAUDE_ROOT) }
          : { available: false, confidence: 'low', evidence: 'no Claude Code projects' },
      scan: (now) => scanClaude(now),
    },
    {
      id: 'cursor',
      kind: 'harness',
      scope: 'machine',
      titleKey: 'sourceCursor',
      depth: 'L1',
      optional: true,
      probe: () =>
        fs.existsSync(CURSOR_PROJECTS) || fs.existsSync(CURSOR_ROOT)
          ? { available: true, confidence: 'medium', evidence: displayPath(fs.existsSync(CURSOR_PROJECTS) ? CURSOR_PROJECTS : CURSOR_ROOT) }
          : { available: false, confidence: 'low', evidence: 'no ~/.cursor/projects' },
      scan: (now) => scanCursor(now),
    },
    {
      id: 'opencode',
      kind: 'harness',
      scope: 'machine',
      titleKey: 'sourceOpencode',
      depth: 'L1',
      optional: true,
      probe: () => {
        const database = opencodeDatabase()
        return database
          ? { available: true, confidence: 'medium', evidence: displayPath(database) }
          : { available: false, confidence: 'low', evidence: 'no OpenCode database' }
      },
      scan: (now, signal) => scanOpenCode(ctx, now, signal),
    },
    {
      id: 'gemini',
      kind: 'harness',
      scope: 'machine',
      titleKey: 'sourceGemini',
      depth: 'L1',
      optional: true,
      probe: () =>
        fs.existsSync(GEMINI_TMP)
          ? { available: true, confidence: 'medium', evidence: displayPath(GEMINI_TMP) }
          : { available: false, confidence: 'low', evidence: 'no ~/.gemini/tmp' },
      scan: (now) => scanGemini(now),
    },
    {
      id: 'wechat',
      kind: 'comms',
      scope: 'process',
      titleKey: 'sourceWechat',
      depth: 'L0',
      probe: () =>
        fs.existsSync(CHANNEL_ROOT)
          ? { available: true, confidence: 'high', evidence: displayPath(CHANNEL_ROOT) }
          : { available: false, confidence: 'low', evidence: 'no ~/.dsh/channel-wechat' },
      scan: (now) => scanWechat(now),
    },
    {
      id: 'files',
      kind: 'watch',
      scope: 'machine',
      titleKey: 'sourceFiles',
      depth: 'L0',
      probe: () => {
        const roots = FILE_TARGETS.filter((target) => fs.existsSync(target.root))
        return roots.length > 0
          ? { available: true, confidence: 'medium', evidence: roots.map((target) => target.id).join(', ') }
          : { available: false, confidence: 'low', evidence: 'no known app data dirs' }
      },
      scan: (now) => scanFiles(now),
    },
    {
      id: 'process',
      kind: 'process',
      scope: 'machine',
      titleKey: 'sourceProcess',
      depth: 'L0',
      probe: async () => {
        const subprocess = ctx.get('subprocess')
        if (!subprocess) return { available: false, confidence: 'low', evidence: 'subprocess unavailable' }
        try {
          await subprocess.resolveExecutable('pgrep')
          return { available: true, confidence: 'high', evidence: 'pgrep resolved' }
        } catch (error) {
          return { available: false, confidence: 'low', evidence: String(error?.message ?? error) }
        }
      },
      scan: (now, signal) => scanProcess(ctx, now, signal),
    },
    ...custom.sources.map((source) => ({
      id: source.id,
      kind: source.kind,
      scope: source.scope,
      titleKey: null,
      label: source.label,
      depth: source.depth,
      custom: true,
      optional: true,
      probe: () => source.probe(),
      scan: (now, signal) => source.scan(now, signal, ctx),
    })),
  ].filter((source) => sourceEnabled(source.id))
}


function writeSnapshot(state) {
  try {
    const items = []
    for (const section of state.sections) {
      for (const item of section.items) {
        if (item.snoozed) continue
        items.push({
          id: item.id,
          title: item.title,
          kind: item.kind,
          source: item.source,
          status: item.status,
          statusText: item.statusText,
          changedAt: item.changedAt,
          needsReview: item.needsReview === true,
          reviewRank: item.reviewRank,
          observedCompletion: item.observedCompletion === true,
          summary: item.summary,
          waitingOnMe: item.waitingOnMe === true,
          waitingKind: item.waitingKind,
          waitingCount: item.waitingCount,
          pinned: item.pinned === true,
          snoozed: item.snoozed === true,
          snoozedUntil: item.snoozedUntil,
          ownerId: item.ownerId,
          ownerTitle: item.ownerTitle,
          ownerKind: item.ownerKind,
          jump: item.jump,
        })
      }
    }
    const rank = (item) =>
      item.pinned
        ? 0
        : item.status === 'waiting'
          ? 1
          : item.needsReview
            ? item.reviewRank === 0
              ? 2
              : 3
            : item.status === 'running'
              ? 4
              : item.status === 'changed'
                ? 5
                : 6
    items.sort((a, b) => rank(a) - rank(b) || (b.changedAt ?? 0) - (a.changedAt ?? 0))
    items.length = Math.min(items.length, SNAPSHOT_ITEMS)
    const payload = {
      schema: 1,
      at: Date.now(),
      instance: process.pid,
      stats: state.stats,
      items,
    }
    const text = JSON.stringify(payload)
    if (text === snapshotJSON) return
    snapshotJSON = text
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true, mode: 0o700 })
    const tmp = `${SNAPSHOT_FILE}.${process.pid}.tmp`
    fs.writeFileSync(tmp, text, { mode: 0o600 })
    fs.renameSync(tmp, SNAPSHOT_FILE)
  } catch {}
}


let stateFlight

function invalidateState() {
  stateFlight = null
}

async function readState(ctx) {
  if (stateFlight) return stateFlight
  const flight = readStateInner(ctx).finally(() => {
    if (stateFlight === flight) stateFlight = null
  })
  stateFlight = flight
  return flight
}

async function readStateInner(ctx) {
  const started = Date.now()
  const now = started
  const deadline = started + TOTAL_BUDGET_MS
  const actions = takeActions()
  const sources = await sourceList(ctx)
  const reports = new Array(sources.length)

  const scanOne = async (source, index) => {
    const sourceStarted = Date.now()
    const controller = new AbortController()
    let probe = { available: true, confidence: 'unknown' }
    let items = []
    let error
    try {
      probe = await withTimeout(Promise.resolve(source.probe()), 120, `${source.id}.probe`)
      if (probe.available === false) {
        if (!source.optional) error = `unavailable: ${probe.evidence ?? 'probe failed'}`
      } else {
        const remaining = Math.max(50, Math.min(SOURCE_BUDGET_MS, deadline - Date.now()))
        const timer = setTimeout(() => controller.abort(), remaining)
        try {
          items = await withTimeout(
            Promise.resolve(source.scan(now, controller.signal)),
            remaining,
            `${source.id}.scan`,
          )
        } finally {
          clearTimeout(timer)
        }
      }
    } catch (caught) {
      error = String(caught?.message ?? caught)
      items = []
    }
    const normalized = (Array.isArray(items) ? items : []).map((item) => {
      const kind = item.kind ?? source.id
      const made = makeItem(source.id, kind, item)
      if (source.custom) {
        made.custom = true
        made.sourceLabel = source.label
      }
      return made
    })
    reports[index] = {
      meta: {
        id: source.id,
        kind: source.kind,
        scope: source.scope,
        titleKey: source.titleKey,
        depth: source.depth,
        probe,
        label: source.label,
        custom: source.custom === true,
        health: {
          status: error ? 'error' : probe.available === false ? 'absent' : 'ok',
          error,
          lastScanAt: now,
          durationMs: Date.now() - sourceStarted,
          itemCount: normalized.length,
        },
      },
      items: normalized,
    }
  }

  for (let index = 0; index < sources.length; index += 1) {
    if (sources[index].id === 'dsh') await scanOne(sources[index], index)
  }
  const external = sources.map((source, index) => ({ source, index })).filter(({ source }) => source.id !== 'dsh')
  let nextSource = 0
  const workers = Array.from({ length: Math.min(4, external.length) }, async () => {
    while (nextSource < external.length) {
      const task = external[nextSource]
      nextSource += 1
      await scanOne(task.source, task.index)
    }
  })
  await Promise.all(workers)

  const rawItems = reports.flatMap((report) => report.items)
  applyHookEvents(rawItems, undefined, now)
  const goalSessions = new Set()
  for (const item of rawItems) {
    if (item.source === 'dsh' && item.kind === 'goal' && item.jump?.sessionId) {
      goalSessions.add(String(item.jump.sessionId))
    }
  }
  const reconciled = reconcileCompletions(
    completionStore.observed,
    completionStore.entries,
    rawItems,
    now,
    { goalSessions: [...goalSessions] },
  )
  completionStore.observed = reconciled.observed
  completionStore.entries = reconciled.completions
  if (reconciled.changed) {
    try {
      completionStore.entries = saveCompletionsFile(COMPLETIONS_FILE, completionStore.entries, now)
    } catch {}
  }
  applyObservedCompletions(rawItems, completionStore.entries, now)
  applyWaitingStatus(rawItems)

  const latestJobs = new Map()
  for (const item of rawItems) {
    if (item.source !== 'dsh' || item.kind !== 'job') continue
    item.jobSignature = jobSignature(item)
    if (item.status === 'running' || item.killed) continue
    const previous = latestJobs.get(item.jobSignature)
    if (!previous || (item.changedAt ?? 0) >= (previous.changedAt ?? 0)) {
      latestJobs.set(item.jobSignature, item)
    }
  }
  for (const item of rawItems) {
    item.needsReview = needsReview(item, now, latestJobs)
    if (item.observedCompletion && !item.needsReview) {
      item.status = item.rawStatus
      item.changedAt = item.rawChangedAt
      delete item.observedCompletion
    }
    delete item.rawStatus
    delete item.rawChangedAt
    item.reviewRank = reviewRankFor(item)
  }
  applyAttention(rawItems, now)
  applyActions(rawItems, actions)
  for (const item of rawItems) {
    if (typeof reviewState.items[item.id] === 'number') item.reviewed = reviewState.items[item.id]
    if (!item.needsReview) item.reviewRank = undefined
  }

  const sections = []
  const sectionOrder = [...SECTION_ORDER, ...reports.filter((report) => report.meta.custom).map((report) => [report.meta.id, report.meta.kind])]
  const itemsById = new Map()
  for (const item of rawItems) {
    const bucket = itemsById.get(`${item.source}|${item.kind}`) ?? []
    bucket.push(item)
    itemsById.set(`${item.source}|${item.kind}`, bucket)
  }
  for (const [sourceId, kind] of sectionOrder) {
    const items = itemsById.get(`${sourceId}|${kind}`) ?? []
    if (items.length === 0) continue
    items.sort((a, b) => {
      const rank = (item) =>
        item.pinned
          ? 0
          : item.status === 'waiting'
            ? 1
            : item.needsReview
              ? item.reviewRank === 0
                ? 2
                : 3
              : item.status === 'running'
                ? 4
                : item.status === 'scheduled'
                  ? 5
                  : 6
      if (rank(a) !== rank(b)) return rank(a) - rank(b)
      return (b.changedAt ?? 0) - (a.changedAt ?? 0)
    })
    const sourceMeta = reports.find((report) => report.meta.id === sourceId)?.meta
    sections.push({
      id: `${sourceId}:${kind}`,
      label: sourceMeta?.custom ? sourceMeta.label : undefined,
      source: sourceId,
      kind,
      count: items.length,
      items: items.slice(0, MAX_ITEMS_PER_KIND),
      hidden: Math.max(0, items.length - MAX_ITEMS_PER_KIND),
    })
  }

  const allItems = sections.flatMap((section) => section.items)

  const sessionByJump = new Map()
  for (const item of allItems) {
    if (item.source === 'dsh' && item.kind === 'session' && item.jump?.sessionId) {
      sessionByJump.set(String(item.jump.sessionId), item)
    }
  }
  for (const item of allItems) {
    if (item.source === 'dsh' && item.kind === 'session') {
      item.ownerId = item.id
      item.ownerTitle = item.title
      item.ownerKind = 'session'
    } else if (item.jump?.kind === 'dsh-session') {
      const sessionId = String(item.jump.sessionId)
      const owner = sessionByJump.get(sessionId)
      item.ownerId = owner ? owner.id : `dsh:session:${sessionId}`
      item.ownerTitle = owner ? owner.title : item.subtitle || 'DSH 会话'
      item.ownerKind = 'session'
    } else if (['codex', 'claude', 'cursor', 'opencode', 'gemini'].includes(item.source)) {
      const cwd = item.subtitle
      item.ownerId = cwd ? `${item.source}:project:${cwd}` : item.id
      item.ownerTitle = cwd ? baseName(cwd) : item.source === 'codex' ? 'Codex' : 'Claude Code'
      item.ownerKind = 'project'
    } else if (item.custom) {
      const cwd = item.subtitle
      item.ownerId = cwd ? `${item.source}:project:${cwd}` : item.id
      item.ownerTitle = cwd ? baseName(cwd) : item.sourceLabel || item.source
      item.ownerKind = 'project'
    } else if (item.source === 'files' || item.source === 'process') {
      item.ownerId = 'machine'
      item.ownerTitle = '本机'
      item.ownerKind = 'machine'
    } else {
      item.ownerId = item.id
      item.ownerTitle = item.title
      item.ownerKind = item.kind
    }
  }
  const recentlyChanged = rawItems.filter((item) => item.status === 'changed').length
  const pendingReview = rawItems.filter((item) => item.needsReview && !item.snoozed).length
  const snoozed = rawItems.filter((item) => item.snoozed).length
  const pinned = rawItems.filter((item) => item.pinned).length
  const executing = rawItems.filter((item) => item.status === 'running' && item.source !== 'process').length
  const apps = rawItems.filter((item) => item.status === 'running' && item.source === 'process').length
  const waiting = rawItems.filter((item) => item.status === 'waiting' && !item.snoozed).length
  const okSources = reports.filter((report) => report.meta.health.status !== 'error').length

  const snapshotSource = {
    sections,
    stats: {
      items: rawItems.length,
      running: rawItems.filter((item) => item.status === 'running').length,
      executing,
      apps,
      waiting,
      changed: recentlyChanged,
      review: pendingReview,
      snoozed,
      pinned,
    },
  }
  writeSnapshot(snapshotSource)

  const settings = {}
  for (const id of [...SOURCE_IDS, ...customSources.map((source) => source.id)]) settings[id] = sourceEnabled(id)

  const harnesses = [
    ...HARNESSES.map((harness) => ({
      id: harness.id,
      label: harness.label,
      adapted: harness.adapted,
      detected: harness.path === null ? true : fs.existsSync(harness.path),
      enabled: harness.adapted ? sourceEnabled(harness.id) : false,
    })),
    ...customSources.map((source) => ({
      id: source.id,
      label: source.label,
      adapted: true,
      detected: true,
      enabled: sourceEnabled(source.id),
    })),
  ]

  let deskRequestAt
  try {
    const stat = fs.statSync(OPEN_REQUEST_FILE)
    if (Date.now() - stat.mtimeMs < 5 * 60 * 1000) deskRequestAt = stat.mtimeMs
  } catch {}

  return {
    version: VERSION,
    generatedAt: Date.now(),
    settings: { sources: settings },
    harnesses,
    deskRequestAt,
    openRequest,
    now,
    budgetMs: Date.now() - started,
    stats: {
      items: rawItems.length,
      running: rawItems.filter((item) => item.status === 'running').length,
      executing,
      apps,
      waiting,
      changed: recentlyChanged,
      review: pendingReview,
      snoozed,
      pinned,
      sourcesOk: okSources,
      sourcesTotal: reports.length,
    },
    sources: reports.map((report) => report.meta),
    sections,
  }
}


/* --------------------------------------------------------------------- routes */

function rejectionFor(ctx, req) {
  const connection = ctx.get('connection')
  if (typeof connection?.requestRejection !== 'function') return 403
  return connection.requestRejection({ headers: req.headers })
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function readBody(req, limit) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('body too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function isAllowedJumpUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048 || /\s/.test(value)) return false
  if (/^https?:\/\//i.test(value)) return true
  if (/^codex:\/\/threads\/[A-Za-z0-9_-]{1,128}(?:\?hostId=[A-Za-z0-9:._%-]{1,200})?$/.test(value)) return true
  for (const scheme of customThreadSchemes) {
    if (value.startsWith(`${scheme}://threads/`) && new RegExp(`^${scheme}://threads/[A-Za-z0-9_-]{1,128}$`).test(value)) return true
  }
  return false
}

/** Allowlisted, fixed-argv open. Never a shell string. */
async function runOpen(ctx, body) {
  const subprocess = ctx.get('subprocess')
  if (!subprocess) throw new Error('subprocess unavailable')
  if (body.kind === 'app') {
    const target = PROCESS_TARGETS.find((item) => item.bundle === body.app)
    if (!target && !customJumpApps.has(body.app)) throw new Error('app not allowlisted')
    await runAllowlisted(ctx, ['open', '-a', target?.bundle ?? body.app])
    return
  }
  if (body.kind === 'url') {
    const url = String(body.url ?? '')
    if (!isAllowedJumpUrl(url)) throw new Error('url rejected')
    await runAllowlisted(ctx, ['open', url])
    return
  }
  throw new Error('unsupported jump kind')
}

export function apply(ctx) {
  // Private adapters are local-only: no network, no install, no config rewrite.
  ctx.effect(() => {
    fs.mkdirSync(CUSTOM_SOURCES_DIR, { recursive: true, mode: 0o700 })
    let timer
    let watcher
    try {
      watcher = fs.watch(CUSTOM_SOURCES_DIR, { persistent: false }, () => {
        invalidateCustomSources()
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          invalidateState()
          Promise.resolve(readState(ctx)).catch(() => {})
        }, 100)
      })
    } catch {}
    Promise.resolve(loadCustomSources()).catch(() => {})
    return () => {
      if (timer) clearTimeout(timer)
      try { watcher?.close() } catch {}
    }
  })

  // File IPC from the desktop helper: consume immediately, with readState as fallback.
  ctx.effect(() => {
    fs.mkdirSync(ACTIONS_DIR, { recursive: true, mode: 0o700 })
    let timer
    let watcher
    try {
      watcher = fs.watch(ACTIONS_DIR, { persistent: false }, () => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          invalidateState()
          Promise.resolve(readState(ctx)).catch(() => {})
        }, 60)
      })
    } catch {}
    return () => {
      if (timer) clearTimeout(timer)
      try {
        watcher?.close()
      } catch {}
    }
  })

  // Optional external-harness hooks. Same trust boundary as actions: local files only.
  ctx.effect(() => {
    fs.mkdirSync(EVENTS_DIR, { recursive: true, mode: 0o700 })
    let timer
    let watcher
    try {
      watcher = fs.watch(EVENTS_DIR, { persistent: false }, () => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          invalidateState()
          Promise.resolve(readState(ctx)).catch(() => {})
        }, 60)
      })
    } catch {}
    return () => {
      if (timer) clearTimeout(timer)
      try {
        watcher?.close()
      } catch {}
    }
  })

  // Feed the desktop helper even when no browser tab is polling.
  ctx.effect(() => {
    const tick = () => {
      Promise.resolve(readState(ctx)).catch(() => {})
    }
    tick()
    const timer = setInterval(tick, 3000)
    if (typeof timer.unref === 'function') timer.unref()
    return () => clearInterval(timer)
  })

  const jobsService = ctx.get('jobs')
  if (jobsService && typeof jobsService.events?.subscribe === 'function') {
    ctx.effect(
      () =>
        jobsService.events.subscribe({ owners: 'all' }, (event) => {
          try {
            noteJobEvent(event)
          } catch {}
        }),
      'dsh-localdesk: job event fold',
    )
  }

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: ROUTE,
        handler: async (req, res) => {
          try {
            const rejection = rejectionFor(ctx, req)
            if (rejection) {
              res.statusCode = rejection
              res.end()
              return
            }
            const path = String(req.url ?? '').split('?')[0]
            if (path === STATE_PATH) {
              if ((req.method ?? 'GET') !== 'GET') return sendJson(res, 405, { error: 'method not allowed' })
              return sendJson(res, 200, await readState(ctx))
            }
            if (path === SETTINGS_PATH) {
              if ((req.method ?? 'GET') !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
              let body
              try {
                body = JSON.parse(await readBody(req, 4096))
              } catch {
                return sendJson(res, 400, { error: 'invalid body' })
              }
              const source = String(body?.source ?? '')
              if ((!SOURCE_IDS.includes(source) && !customSources.some((entry) => entry.id === source)) || source === 'dsh') return sendJson(res, 400, { error: 'unknown source' })
              if (typeof body?.enabled !== 'boolean') return sendJson(res, 400, { error: 'invalid enabled' })
              sourceSettings = { ...sourceSettings, [source]: body.enabled }
              saveSourceSettings()
              invalidateState()
              return sendJson(res, 200, { ok: true, sources: sourceSettings })
            }
            if (path === ATTENTION_PATH) {
              if ((req.method ?? 'GET') !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
              let body
              try {
                body = JSON.parse(await readBody(req, 4096))
              } catch {
                return sendJson(res, 400, { error: 'invalid body' })
              }
              const action = String(body?.action ?? '')
              const id = String(body?.id ?? '')
              if (!id) return sendJson(res, 400, { error: 'invalid id' })
              const state = await readState(ctx)
              const item = state.sections.flatMap((section) => section.items).find((candidate) => candidate.id === id)
              if (!item) return sendJson(res, 400, { error: 'unknown item' })
              if (action === 'pin') {
                if (item.source === 'files' || item.source === 'process') return sendJson(res, 400, { error: 'not pinnable' })
                if (!attentionState.pinned.some((pin) => pin.id === id) && attentionState.pinned.length >= MAX_PINS) {
                  return sendJson(res, 400, { error: 'pin limit' })
                }
                clearSnooze(id)
                pinItem(id)
                saveAttentionFile()
              } else if (action === 'unpin') {
                clearPin(id)
                saveAttentionFile()
              } else if (action === 'snooze') {
                if (!item.needsReview && item.status !== 'waiting') return sendJson(res, 400, { error: 'not snoozable' })
                if (item.waitingOnMe) return sendJson(res, 400, { error: 'blocking question cannot be snoozed' })
                const preset = String(body?.preset ?? '')
                if (!SNOOZE_PRESETS.has(preset)) return sendJson(res, 400, { error: 'invalid preset' })
                const until = snoozeUntilFor(preset)
                clearPin(id)
                attentionState.snoozed[id] = {
                  until,
                  setAt: Date.now(),
                  setCount: countOfAttention(item),
                }
                saveAttentionFile()
              } else if (action === 'unsnooze') {
                clearSnooze(id)
                saveAttentionFile()
              } else {
                return sendJson(res, 400, { error: 'unknown action' })
              }
              invalidateState()
              return sendJson(res, 200, { ok: true, pinned: attentionState.pinned, snoozed: attentionState.snoozed })
            }
            if (path === REVIEW_PATH) {
              if ((req.method ?? 'GET') !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
              let body
              try {
                body = JSON.parse(await readBody(req, 4096))
              } catch {
                return sendJson(res, 400, { error: 'invalid body' })
              }
              if (body?.all === true) {
                invalidateState()
                const state = await readState(ctx)
                const at = Date.now()
                for (const section of state.sections) {
                  for (const item of section.items) if (item.needsReview && !item.snoozed) reviewState.items[item.id] = at
                }
                saveReviewState()
                invalidateState()
                return sendJson(res, 200, { ok: true, reviewed: at })
              }
              const id = String(body?.id ?? '')
              if (!id) return sendJson(res, 400, { error: 'invalid id' })
              reviewState.items[id] = Date.now()
              saveReviewState()
              invalidateState()
              return sendJson(res, 200, { ok: true })
            }
            if (path === OPEN_PATH) {
              if ((req.method ?? 'GET') !== 'POST') return sendJson(res, 405, { error: 'method not allowed' })
              let body
              try {
                body = JSON.parse(await readBody(req, 4096))
              } catch {
                return sendJson(res, 400, { error: 'invalid body' })
              }
              try {
                await runOpen(ctx, body ?? {})
                return sendJson(res, 200, { ok: true })
              } catch (error) {
                return sendJson(res, 400, { error: String(error?.message ?? error) })
              }
            }
            res.statusCode = 404
            res.end()
          } catch (error) {
            sendJson(res, 500, { error: String(error?.message ?? error) })
          }
        },
      }),
    'dsh-localdesk: read-only state + allowlisted open',
  )
}

/* Backwards-compatible module surface: Cordis and the probe keep importing the
 * same symbols from the package root after the 0.16.1 split. */
export { cleanSummary } from './lib/util.js'
export { jobTitle, foldApprovalEvents, readDshWaiting, lastAssistantText } from './lib/sources/dsh.js'
export {
  reconcileCompletions,
  loadCompletionsFile,
  completionWithinWindow,
} from './lib/completions.js'
export { loadAttentionFile, snoozeUntilFor, snoozeClearedByActivity } from './lib/attention.js'
