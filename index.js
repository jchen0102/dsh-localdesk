/**
 * dsh-localdesk — Host half.
 *
 * A local change observatory: every source reports the same `Item` shape, one
 * read-only route aggregates them, and the browser only renders what it gets.
 *
 * P1 sources:
 *  - dsh     — live Sessions (turn state from each Session's own log), background
 *              jobs (registry events folded here), scheduled tasks, goals, Team
 *              tasks. Scope: this DSH process (+ durable sessions once P2 lands).
 *  - process — allowlisted local apps observed through `pgrep`. Scope: machine.
 *
 * Design constraints that matter (see docs/DECISIONS.md):
 *  - D1/D5: read-only. The only side effect is `/open`, an explicit user click
 *    restricted to an allowlist.
 *  - D8: plugin subprocesses are NOT sandboxed by the harness, so every command
 *    this plugin runs is fixed-argv and allowlisted; no shell strings.
 *  - Each source is scanned independently with its own timeout and health so one
 *    failing source cannot blank the desk.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const name = 'dsh-localdesk'

export const inject = ['webServer', 'connection', 'agents']

const VERSION = '0.16.0'
const ROUTE = '/dsh-localdesk'
const STATE_PATH = `${ROUTE}/state`
const OPEN_PATH = `${ROUTE}/open`
const SETTINGS_PATH = `${ROUTE}/settings`
const REVIEW_PATH = `${ROUTE}/review`
const ATTENTION_PATH = `${ROUTE}/attention`

const TOTAL_BUDGET_MS = 900
const SOURCE_BUDGET_MS = 500
const MAX_ITEMS_PER_KIND = 40
const SCHEDULE_CACHE_MS = 3000
const PROCESS_CACHE_MS = 2000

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
  ['myflicker', 'session'],
  ['kim', 'kim'],
  ['wechat', 'channel'],
  ['files', 'file'],
  ['process', 'process'],
]

/**
 * Home base for every filesystem source. `DSH_LOCALDESK_HOME` exists so the contract
 * probe can point all sources at a fixture tree instead of the developer's machine.
 */
const HOME = process.env.DSH_LOCALDESK_HOME || os.homedir()
const CODEX_ROOT = path.join(HOME, '.codex', 'sessions')
const CHANNEL_ROOT = path.join(HOME, '.dsh', 'channel-wechat')
const MYFLICKER_SESSIONS = path.join(HOME, '.myflicker', 'sessions')
const MYCLI = path.join(HOME, '.local', 'bin', 'mycli')
const ANTIGRAVITY_DB = path.join(HOME, '.gemini', 'antigravity', 'conversation_summaries.db')
const CLAUDE_ROOT = path.join(HOME, '.claude', 'projects')
const CLAUDE_FILES = 12
const CLAUDE_HEAD_BYTES = 128 * 1024
const CLAUDE_TAIL_BYTES = 64 * 1024
const MYFLICKER_TAIL_BYTES = 64 * 1024
const CURSOR_ROOT = path.join(HOME, 'Library', 'Application Support', 'Cursor')
const HARNESSES = [
  { id: 'dsh', label: 'DSH', adapted: true, path: null },
  { id: 'codex', label: 'Codex', adapted: true, path: CODEX_ROOT },
  { id: 'antigravity', label: 'Antigravity', adapted: true, path: ANTIGRAVITY_DB },
  { id: 'claude', label: 'Claude Code', adapted: true, path: CLAUDE_ROOT },
  { id: 'myflicker', label: 'MyFlicker', adapted: true, path: MYFLICKER_SESSIONS },
  { id: 'cursor', label: 'Cursor', adapted: false, path: CURSOR_ROOT },
]
const ANTIGRAVITY_QUERY =
  'select conversation_id, title, last_modified_time, status, agent_name, step_count, workspace_uris from conversation_summaries order by last_modified_time desc limit 24;'
const KIM_CACHE_MS = 60_000
const MYFLICKER_MAX = 24
const MYFLICKER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
const MYFLICKER_IDLE_CAP = 8
const MYFLICKER_ACTIVE_MS = 3 * 60 * 1000
const MYFLICKER_CHANGED_MS = 10 * 60 * 1000
const APP_SUPPORT = path.join(HOME, 'Library', 'Application Support')
const SNAPSHOT_DIR = path.join(APP_SUPPORT, 'dsh-localdesk')
const SNAPSHOT_FILE = path.join(SNAPSHOT_DIR, 'status.json')
const SETTINGS_FILE = path.join(SNAPSHOT_DIR, 'settings.json')
const OPEN_REQUEST_FILE = path.join(SNAPSHOT_DIR, 'open-request')
const ANTIGRAVITY_COPY = path.join(SNAPSHOT_DIR, 'antigravity-summaries.db')
const SOURCE_IDS = ['dsh', 'codex', 'antigravity', 'claude', 'kim', 'myflicker', 'wechat', 'files', 'process']
const SNAPSHOT_ITEMS = 24
const CODEX_FILES = 12
const CODEX_TAIL_BYTES = 65536
const CODEX_HEAD_BYTES = 262144

/** file → parsed session facts; re-parsed only when the file grows. */
const codexCache = new Map()
const FILE_TARGETS = [
  { id: 'claude', label: 'Claude Code', root: path.join(HOME, '.claude'), children: ['sessions', 'projects'] },
  { id: 'cursor', label: 'Cursor', root: path.join(HOME, '.cursor'), children: ['projects', 'agents'] },
]

/** Local apps the process source may look at, and the `/open` allowlist. */
const PROCESS_TARGETS = [
  { name: 'DeepSeek Harness', pattern: 'DeepSeek Harness.app', bundle: 'DeepSeek Harness' },
  { name: 'Kim', pattern: 'Kim.app', bundle: 'Kim' },
  { name: 'WeChat', pattern: 'WeChat.app', bundle: 'WeChat' },
  { name: 'MyFlicker', pattern: 'MyFlicker.app', bundle: 'MyFlicker', scan: false },
  { name: 'Antigravity', pattern: 'Antigravity.app', bundle: 'Antigravity', scan: false },
]

/** jobId → JobView, folded from the registry's own cross-owner events. */
const jobCache = new Map()

/** sessionId → { seq, at }; the log tail is read once per committed event. */
const activityCache = new Map()

let scheduleCache = { at: 0, items: [] }
let processCache = { at: 0, items: [] }

function baseName(path) {
  if (typeof path !== 'string' || path.length === 0) return undefined
  const parts = path.split(/[\\/]/).filter((part) => part.length > 0)
  return parts.length > 0 ? parts[parts.length - 1] : undefined
}

function shortId(id) {
  return String(id).slice(0, 8)
}

function clip(text, limit) {
  const value = String(text ?? '')
  return value.length > limit ? value.slice(0, limit - 1) + '…' : value
}

function cleanMeta(values) {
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

/** Normalize one source report into the wire `Item`. */
function makeItem(source, kind, raw) {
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

/* ------------------------------------------------------------------ dsh source */

const waitingFolds = new Map()
const sessionSummaryCache = new Map()

function textBlocks(content) {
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

function assistantTextFromEvent(event) {
  if (event?.type !== 'assistant/message') return undefined
  const message = event.data?.message ?? event.data?.state?.message ?? event.data
  return textBlocks(message?.content) ?? (typeof message?.text === 'string' ? message.text : undefined)
}

export function foldApprovalEvents(pending, events) {
  let next = Array.isArray(pending) ? pending.slice() : []
  for (const event of events ?? []) {
    if (event?.type === 'turn/start' || event?.type === 'turn/end') {
      next = []
      continue
    }
    if (event?.type === 'approval/asked') {
      const data = event.data ?? {}
      next = next.concat([{
        id: String(data.id ?? ''),
        toolName: String(data.toolName ?? 'tool'),
        reason: typeof data.reason === 'string' ? data.reason : undefined,
        at: typeof event.time === 'number' ? event.time : Date.now(),
      }])
      continue
    }
    if (event?.type === 'approval/decided') {
      const id = String(event.data?.id ?? '')
      next = next.filter((entry) => entry.id !== id)
    }
  }
  return next
}

function pendingApprovals(session, boundary) {
  if (!boundary || boundary.openTurnStartSeq === null || boundary.openTurnStartSeq === undefined) return []
  const from = Number(boundary.openTurnStartSeq)
  const seq = Number(session.seq) || 0
  const key = String(session.id)
  const cached = waitingFolds.get(key)
  if (cached && cached.seq === seq && cached.from === from) return cached.pending
  let events = []
  try {
    events = session.snapshotEvents(from)
  } catch {}
  const pending = foldApprovalEvents([], events)
  waitingFolds.set(key, { seq, from, pending })
  if (waitingFolds.size > 200) waitingFolds.clear()
  return pending
}

function openQuestions(ctx, session) {
  try {
    const projections = ctx.get('sessionProjections')
    const snapshot = projections?.snapshot?.(session, ['userQuestions'])
    const active = snapshot?.values?.userQuestions?.active
    if (!Array.isArray(active)) return []
    return active.map((entry) => {
      const questions = Array.isArray(entry?.questions) ? entry.questions : []
      return {
        callId: String(entry?.callId ?? ''),
        text: typeof questions[0]?.question === 'string' ? questions[0].question : undefined,
        count: questions.length,
      }
    })
  } catch {
    return []
  }
}

export function readDshWaiting(ctx, session, boundary) {
  const approvals = pendingApprovals(session, boundary)
  const questions = openQuestions(ctx, session)
  const count = approvals.length + questions.length
  if (count === 0) return undefined
  const firstQuestion = questions.find((entry) => entry.text)?.text
  const firstApproval = approvals[0]
  const summary = firstQuestion ?? firstApproval?.reason ?? (firstApproval ? `等待批准 ${firstApproval.toolName}` : undefined)
  const kind = questions.length > 0 && approvals.length > 0 ? 'mixed' : questions.length > 0 ? 'question' : 'approval'
  return { count, kind, summary: summary ? cleanSummary(summary) : undefined }
}

export function lastAssistantText(ctx, session) {
  const key = String(session.id)
  const seq = Number(session.seq) || 0
  const cached = sessionSummaryCache.get(key)
  if (cached && cached.seq === seq) return cached.text
  let text
  try {
    const events = session.snapshotEvents(Math.max(0, seq - 40))
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const candidate = assistantTextFromEvent(events[index])
      if (candidate && candidate.trim()) {
        text = candidate
        break
      }
    }
  } catch {}
  if (!text) {
    try {
      const projections = ctx.get('sessionProjections')
      const snapshot = projections?.snapshot?.(session, ['turnOutline'])
      const turns = snapshot?.values?.turnOutline?.turns
      if (Array.isArray(turns)) {
        for (let index = turns.length - 1; index >= 0; index -= 1) {
          if (typeof turns[index]?.response === 'string' && turns[index].response.trim()) {
            text = turns[index].response
            break
          }
        }
      }
    } catch {}
  }
  const summary = text ? cleanSummary(text) : undefined
  sessionSummaryCache.set(key, { seq, text: summary })
  if (sessionSummaryCache.size > 200) sessionSummaryCache.clear()
  return summary
}

function readSession(ctx, agent) {
  const session = agent.session
  let boundary = null
  try {
    boundary = ctx.agents.turnBoundaryOf(session)
  } catch {}

  let model
  try {
    const context = session.requestContext()
    if (context) model = context.model
  } catch {}

  const key = session.id === undefined ? '' : String(session.id)
  const seq = Number(session.seq) || 0
  let lastEventAt
  const cached = activityCache.get(key)
  if (cached !== undefined && cached.seq === seq) {
    lastEventAt = cached.at
  } else if (seq > 0) {
    try {
      const tail = session.snapshotEvents(seq - 1)
      const last = tail.length > 0 ? tail[tail.length - 1] : undefined
      if (last && typeof last.time === 'number') lastEventAt = last.time
      activityCache.set(key, { seq, at: lastEventAt })
    } catch {}
  }

  let sessionTitle
  try {
    const snapshot = ctx.get('sessionTitle')?.get?.(session)
    if (snapshot && typeof snapshot.title === 'string' && snapshot.title.trim()) sessionTitle = snapshot.title.trim()
  } catch {}

  const header = session.header ?? {}
  const working = Boolean(boundary && boundary.openTurnStartSeq !== null)
  const waiting = readDshWaiting(ctx, session, boundary)
  const summary = lastAssistantText(ctx, session)
  return {
    sessionId: key,
    label: baseName(header.cwd) ?? shortId(key),
    title: sessionTitle,
    cwd: typeof header.cwd === 'string' ? header.cwd : undefined,
    origin: header.origin === 'subagent' ? 'subagent' : 'session',
    parentSessionId: header.parentSession ? String(header.parentSession) : undefined,
    preset: typeof header.agentPreset === 'string' ? header.agentPreset : undefined,
    createdAt: typeof header.createdAt === 'number' ? header.createdAt : undefined,
    status: working ? 'running' : 'idle',
    turn: boundary && typeof boundary.lastTurn === 'number' ? boundary.lastTurn : 0,
    model,
    lastEventAt,
    waiting,
    summary,
  }
}

function jobsByOwnerLabels(sessions) {
  const labels = new Map()
  for (const session of sessions) labels.set(session.sessionId, session.label)
  for (const session of sessions) {
    if (session.parentSessionId && !labels.has(session.parentSessionId)) {
      labels.set(session.parentSessionId, shortId(session.parentSessionId))
    }
  }
  return labels
}

const JOB_TOOL_PATTERNS = [
  { re: /\b(npm|pnpm|yarn|npx)\s+([a-z][\w-]*)/gi, priority: 2, title: (m) => `${m[1]} ${m[2]}` },
  { re: /\bgit\s+([a-z][\w-]*)/gi, priority: 2, title: (m) => `git ${m[1]}` },
  { re: /\b(curl)\b/gi, priority: 2, title: (m, raw) => {
      const tail = raw.slice(m.index, m.index + 240)
      const host = tail.match(/https?:\/\/([^/\s'"]+)/)?.[1]
      return host ? `curl ${host}` : 'curl'
    } },
  { re: /\b(rm)\s+(?:-\S+\s+)*([^\s;|&]+)/gi, priority: 2, title: (m) => `rm ${m[2]}` },
  { re: /\bcat\s*>\s*([^\s;|&]+)/gi, priority: 2, title: (m) => `cat > ${m[1]}` },
  { re: /\b(python3?|node|bun|ruby|perl)\s+(?:-\S+\s+)*([^\s;|&]+)/gi, priority: 1, title: (m) => {
      if (/\s-[ce](?:\s|$)/.test(m[0]) || /<<-?/.test(m[0])) return m[1]
      return `${m[1]} ${m[2]}`
    } },
  { re: /\b(swiftc?|sqlite3|mycli|rg|grep|ffmpeg|open|pkill|chmod|cp|mv|mkdir|scp|ssh)\s+(?:-\S+\s+)*([^\s;|&]+)/gi, priority: 1, title: (m) => `${m[1]} ${m[2]}` },
]

function shellBody(raw) {
  const loop = raw.match(/^(?:for|while)\b[\s\S]*?\bdo\b([\s\S]*?)\bdone\b/i)
  let body = loop ? loop[1] : raw
  body = body.replace(/^\s*(?:sleep\s+\d+(?:\.\d+)?\s*;?\s*)+/i, '')
  body = body.replace(/^\s*(?:wait\s*;?\s*)+/i, '')
  return body.trim() || raw
}

function lastToolTitle(raw) {
  let best = null
  for (const pattern of JOB_TOOL_PATTERNS) {
    for (const match of raw.matchAll(pattern.re)) {
      const title = pattern.title(match, raw)
      const priority = pattern.priority ?? 1
      if (!best || priority > best.priority || (priority === best.priority && match.index > best.index)) {
        best = { index: match.index, title, priority }
      }
    }
  }
  return best?.title
}

export function jobTitle(view) {
  let raw = String(view.label ?? '').replace(/\s+/g, ' ').trim()
  if (!raw) return String(view.kind ?? 'job')
  raw = raw.replace(/^cd\s+[^&;]+\s*&&\s*/, '')
  raw = raw.replace(/^(?:nohup|time|exec)\s+/, '').replace(/^timeout\s+\S+\s+/, '')
  const complex =
    /^(for|while)\b/.test(raw) ||
    raw.includes('&&') ||
    raw.length > 80 ||
    /\b(python3?|node|bun)\s+-[ce]\b/.test(raw)
  if (!complex) return clip(raw, 60)
  const title = lastToolTitle(raw)
  return clip(title ?? `shell · ${shellBody(raw)}`, 60)
}

function jobKilled(view) {
  if (view.status === 'killed' || view.status === 'cancelled') return true
  if (view.signal) return true
  return /\bsignal:\s*\w+/i.test(String(view.detail ?? ''))
}

function jobOutcome(view) {
  if (view.status === 'running' || view.status === 'stopping') return 'running'
  const killed = jobKilled(view)
  if (!killed) {
    const explicit = Number(view.exitCode)
    if (Number.isFinite(explicit) && explicit !== 0) return 'failed'
    const parsed = String(view.detail ?? '').match(/\bexit code:\s*(-?\d+)/i)
    if (parsed && Number(parsed[1]) !== 0) return 'failed'
  }
  if (view.status === 'failed') return 'failed'
  return 'done'
}

function collectJobs(ctx, agents, labels) {
  const service = ctx.get('jobs')
  if (!service) return []
  for (const agent of agents) {
    try {
      for (const view of service.list(agent.session.id)) jobCache.set(String(view.id), view)
    } catch {}
  }
  try {
    for (const view of service.list()) jobCache.set(String(view.id), view)
  } catch {}

  const entries = []
  for (const view of jobCache.values()) {
    const owner = view.owner === undefined ? undefined : String(view.owner)
    const outcome = jobOutcome(view)
    entries.push({
      key: String(view.id),
      title: jobTitle(view),
      subtitle: owner === undefined ? undefined : labels.get(owner),
      status: outcome,
      statusText: outcome === 'failed' ? 'failed' : view.status === 'running' ? undefined : view.status,
      summary:
        outcome === 'failed'
          ? cleanSummary(view.detail ?? 'exit code != 0')
          : undefined,
      meta: cleanMeta([
        view.progress ? clip(view.progress, 80) : '',
        typeof view.output?.total === 'number' && view.output.total > 0 ? `${view.output.total} B` : '',
        view.detail ? clip(view.detail, 100) : '',
      ]),
      changedAt: view.finishedAt ?? view.startedAt,
      startedAt: view.startedAt,
      tags: view.kind === 'bash' ? [] : [String(view.kind)],
      killed: jobKilled(view),
      jump: owner === undefined ? undefined : { kind: 'dsh-session', sessionId: owner },
    })
  }
  return entries
}

function timingOf(entry) {
  const timing = { kind: String(entry.kind ?? 'unknown') }
  if (typeof entry.everySeconds === 'number') timing.everySeconds = entry.everySeconds
  if (typeof entry.afterSeconds === 'number') timing.afterSeconds = entry.afterSeconds
  if (typeof entry.time === 'string') timing.time = entry.time
  if (typeof entry.timeZone === 'string') timing.timeZone = entry.timeZone
  if (Array.isArray(entry.weekdays)) timing.weekdays = entry.weekdays.map(Number)
  if (typeof entry.expression === 'string') timing.expression = entry.expression
  if (typeof entry.rrule === 'string') timing.rrule = entry.rrule
  return timing
}

async function collectSchedules(ctx, labels) {
  const service = ctx.get('schedule')
  if (!service) return []
  const now = Date.now()
  if (now - scheduleCache.at < SCHEDULE_CACHE_MS) return scheduleCache.items
  try {
    const catalog = await service.catalog()
    const items = (Array.isArray(catalog) ? catalog : []).map((entry) => {
      const target = entry.target ?? { kind: 'unknown' }
      const targetSessionId = target.sessionId === undefined ? undefined : String(target.sessionId)
      return {
        key: String(entry.id),
        title: entry.title,
        subtitle: targetSessionId === undefined ? undefined : labels.get(targetSessionId),
        status: entry.status === 'active' ? 'scheduled' : entry.status === 'paused' ? 'waiting' : 'done',
        statusText: entry.status,
        meta: cleanMeta([timingSummary(entry), entry.scheduledAt ? `next ${entry.scheduledAt}` : '']),
        changedAt:
          typeof entry.lastDelivery?.deliveredAt === 'string'
            ? Date.parse(entry.lastDelivery.deliveredAt)
            : undefined,
        tags: entry.executionActive === true ? ['executing'] : [],
        jump: targetSessionId === undefined ? undefined : { kind: 'dsh-session', sessionId: targetSessionId },
      }
    })
    items.sort((a, b) => String(a.meta?.[1] ?? '').localeCompare(String(b.meta?.[1] ?? '')))
    scheduleCache = { at: now, items }
    return items
  } catch {
    return scheduleCache.items
  }
}

function timingSummary(entry) {
  if (typeof entry.everySeconds === 'number') return `every ${entry.everySeconds}s`
  if (typeof entry.afterSeconds === 'number') return `+${entry.afterSeconds}s`
  if (entry.kind === 'daily') return `daily ${String(entry.time ?? '')}`
  if (entry.kind === 'cron') return `cron ${String(entry.expression ?? '')}`
  if (entry.kind === 'weekly') return `weekly ${(entry.weekdays ?? []).join(',')} ${String(entry.time ?? '')}`
  if (entry.kind === 'rrule') return 'rrule'
  return String(entry.kind ?? '')
}

async function scanDsh(ctx, now) {
  const agents = ctx.agents.list()
  const sessions = []
  // The same Team board is visible to every member of a lead's tree, so fold by
  // task id instead of listing it once per live agent.
  const goals = new Map()
  const team = new Map()

  for (const agent of agents) {
    let session
    try {
      session = readSession(ctx, agent)
    } catch {
      continue
    }
    sessions.push(session)

    const goalService = ctx.get('goals')
    if (goalService) {
      try {
        const view = goalService.get(agent)
        if (view && !goals.has(String(view.id))) {
          goals.set(String(view.id), {
            key: String(view.id),
            title: view.objective,
            subtitle: session.label,
            status:
              view.phase === 'active'
                ? 'running'
                : view.phase === 'blocked'
                  ? 'failed'
                  : view.phase === 'complete'
                    ? 'done'
                    : 'waiting',
            statusText: view.phase,
            meta: cleanMeta([`${view.roundsStarted ?? 0}/${view.maxGoalRounds ?? 0} rounds`]),
            changedAt: typeof view.updatedAt === 'number' ? view.updatedAt : undefined,
            jump: { kind: 'dsh-session', sessionId: session.sessionId },
          })
        }
      } catch {}
    }

    const teamService = ctx.get('agentTeams')
    if (teamService) {
      try {
        if (teamService.isEnabled(agent)) {
          for (const task of teamService.listTasks(agent)) {
            if (team.has(String(task.id))) continue
            team.set(String(task.id), {
              key: String(task.id),
              title: task.subject,
              subtitle: session.label,
              status:
                task.status === 'in_progress'
                  ? 'running'
                  : task.status === 'completed'
                    ? 'done'
                    : 'waiting',
              statusText: task.status,
              meta: cleanMeta([
                task.ownerName ? `owner ${task.ownerName}` : '',
                task.ready === false ? 'blocked' : '',
              ]),
              tags: task.ready === false ? ['blocked'] : [],
              jump: task.ownerId
                ? { kind: 'dsh-session', sessionId: String(task.ownerId) }
                : { kind: 'dsh-session', sessionId: session.sessionId },
            })
          }
        }
      } catch {}
    }
  }

  const objectiveBySession = new Map()
  for (const goal of goals.values()) {
    const sessionId = goal.jump?.sessionId
    if (sessionId && !objectiveBySession.has(sessionId)) objectiveBySession.set(sessionId, goal.title)
  }

  const labels = jobsByOwnerLabels(sessions)
  const jobs = collectJobs(ctx, agents, labels)
  const schedules = await collectSchedules(ctx, labels)

  const sessionItems = sessions
    .filter((session) => session.sessionId)
    .sort((a, b) =>
      a.status === b.status ? (b.lastEventAt ?? 0) - (a.lastEventAt ?? 0) : a.status === 'running' ? -1 : 1,
    )
    .map((session) => ({
      kind: 'session',
      key: session.sessionId,
      title:
        session.title ||
        objectiveBySession.get(session.sessionId) ||
        `${session.label} · ${dayClock(session.createdAt ?? session.lastEventAt ?? now)}`,
      subtitle: session.cwd,
      status: session.status,
      statusText: session.origin === 'subagent' ? 'subagent' : undefined,
      meta: cleanMeta([
        session.model ? String(session.model) : '',
        session.status === 'running' ? `turn ${session.turn}` : '',
        session.preset ? String(session.preset) : '',
      ]),
      changedAt: session.lastEventAt,
      tags: session.origin === 'subagent' ? ['subagent'] : [],
      waitingOnMe: Boolean(session.waiting?.count),
      waitingKind: session.waiting?.kind,
      waitingCount: session.waiting?.count,
      summary: session.waiting?.summary ?? session.summary,
      jump: { kind: 'dsh-session', sessionId: session.sessionId },
    }))

  return [
    ...sessionItems,
    ...jobs.map((job) => ({ kind: 'job', ...job })),
    ...schedules.map((schedule) => ({ kind: 'schedule', ...schedule })),
    ...[...goals.values()].map((goal) => ({ kind: 'goal', ...goal })),
    ...[...team.values()].map((task) => ({ kind: 'team-task', ...task })),
  ]
}

/* -------------------------------------------------------------- process source */

async function runAllowlisted(ctx, argv, signal) {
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

async function scanProcess(ctx, now, signal) {
  const cached = processCache
  if (now - cached.at < PROCESS_CACHE_MS) return cached.items

  const items = []
  for (const target of PROCESS_TARGETS) {
    if (target.scan === false) continue
    let result
    try {
      result = await runAllowlisted(ctx, ['pgrep', '-f', '-l', target.pattern], signal)
    } catch {
      continue
    }
    // pgrep exits 1 when nothing matches; that is an empty answer, not a failure.
    if (result.exitCode !== 0) continue
    const lines = result.text.split('\n').filter((line) => line.trim().length > 0)
    if (lines.length === 0) continue
    const first = lines[0].trim()
    const pid = first.split(/\s+/)[0]
    items.push({
      key: target.name,
      title: target.name,
      subtitle: clip(first.slice(pid.length).trim(), 120),
      status: 'running',
      statusText: `${lines.length} proc${lines.length > 1 ? 's' : ''}`,
      meta: cleanMeta([`pid ${pid}`]),
      jump: { kind: 'app', app: target.bundle },
    })
  }
  processCache = { at: now, items }
  return items
}

/* --------------------------------------------------------- antigravity source */

let antigravityCache = { at: 0, items: [] }

async function scanAntigravity(ctx, now, signal) {
  if (!fs.existsSync(ANTIGRAVITY_DB)) return []
  if (now - antigravityCache.at < 10_000) return antigravityCache.items
  let text = ''
  try {
    // The live summaries DB is WAL-locked by Antigravity; read a copy instead.
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true, mode: 0o700 })
    fs.copyFileSync(ANTIGRAVITY_DB, ANTIGRAVITY_COPY)
    fs.chmodSync(ANTIGRAVITY_COPY, 0o600)
    const uri = `file:${encodeURI(ANTIGRAVITY_COPY)}?immutable=1`
    const result = await runAllowlisted(ctx, ['sqlite3', '-readonly', '-json', uri, ANTIGRAVITY_QUERY], signal)
    if (result.exitCode !== 0) return antigravityCache.items
    text = result.text.trim()
  } catch {
    return antigravityCache.items
  } finally {
    for (const file of [ANTIGRAVITY_COPY, `${ANTIGRAVITY_COPY}-wal`, `${ANTIGRAVITY_COPY}-shm`]) {
      try {
        fs.rmSync(file, { force: true })
      } catch {}
    }
  }

  let rows = []
  try {
    rows = text ? JSON.parse(text) : []
  } catch {
    rows = []
  }

  const items = rows
    .map((row) => {
      const status = String(row.status ?? '').includes('RUNNING') ? 'running' : 'idle'
      const rawTitle = String(row.title ?? '').trim()
      if (!rawTitle && status !== 'running') return null
      const changedAt = Date.parse(String(row.last_modified_time ?? ''))
      let workspace
      try {
        const uris = JSON.parse(String(row.workspace_uris ?? '[]'))
        const first = Array.isArray(uris) ? String(uris[0] ?? '') : ''
        workspace = baseName(decodeURIComponent(first.replace(/^file:\/\//, '')))
      } catch {}
      const id = String(row.conversation_id ?? '')
      const title = rawTitle || 'Antigravity 运行中'
      return {
      kind: 'antigravity',
      key: id,
      title: clip(title, 90),
      subtitle: workspace || 'Antigravity',
      status,
      statusText: status === 'running' ? 'Antigravity' : undefined,
      meta: cleanMeta([`${Number(row.step_count) || 0} steps`]),
      changedAt: Number.isFinite(changedAt) ? changedAt : undefined,
        jump: { kind: 'app', app: 'Antigravity' },
      }
    })
    .filter(Boolean)
  antigravityCache = { at: now, items }
  return items
}

/* --------------------------------------------------------------- claude source */

const claudeCache = new Map()

function claudeAssistantText(record) {
  if (record?.type !== 'assistant' || record?.message?.role !== 'assistant') return undefined
  return textBlocks(record.message.content)
}

function claudeFacts(entry) {
  const cached = claudeCache.get(entry.file)
  if (cached && cached.size === entry.size && cached.mtime === entry.mtime) return cached
  let text
  let cwd
  let sessionId
  let summary
  try {
    const head = readSlice(entry.file, 0, Math.min(entry.size, CLAUDE_HEAD_BYTES))
    for (const line of head.split('\n').slice(0, 200)) {
      let record
      try {
        record = JSON.parse(line)
      } catch {
        continue
      }
      if (!cwd && typeof record.cwd === 'string') cwd = record.cwd
      if (!sessionId && record.sessionId) sessionId = String(record.sessionId)
      if (text) continue
      if (record.type !== 'user' || record.message?.role !== 'user') continue
      const content = record.message.content
      const part =
        typeof content === 'string'
          ? content
          : Array.isArray(content)
            ? content.find((block) => typeof block?.text === 'string')?.text
            : undefined
      if (typeof part === 'string' && part.trim()) text = part.replace(/\s+/g, ' ').trim()
    }
  } catch {}
  try {
    const start = Math.max(0, entry.size - CLAUDE_TAIL_BYTES)
    const tail = readSlice(entry.file, start, entry.size - start)
    const lines = tail.split('\n')
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      let record
      try {
        record = JSON.parse(lines[index])
      } catch {
        continue
      }
      const candidate = claudeAssistantText(record)
      if (candidate && candidate.trim()) {
        summary = candidate
        break
      }
    }
  } catch {}
  const facts = {
    size: entry.size,
    mtime: entry.mtime,
    text,
    cwd,
    sessionId: sessionId ?? path.basename(entry.file, '.jsonl'),
    summary,
  }
  claudeCache.set(entry.file, facts)
  if (claudeCache.size > 200) claudeCache.clear()
  return facts
}

function scanClaude(now) {
  if (!fs.existsSync(CLAUDE_ROOT)) return []
  return newestFiles(CLAUDE_ROOT, '.jsonl', CLAUDE_FILES).map((entry) => {
    const facts = claudeFacts(entry)
    const status = now - entry.mtime < 3 * 60 * 1000 ? 'running' : 'idle'
    return {
      kind: 'claude',
      key: facts.sessionId,
      title: facts.text
        ? clip(facts.text, 80)
        : `${baseName(facts.cwd) ?? 'Claude Code'} · ${dayClock(entry.mtime)}`,
      subtitle: facts.cwd,
      status,
      summary: facts.summary,
      meta: cleanMeta(['Claude Code']),
      changedAt: entry.mtime,
    }
  })
}

/* ----------------------------------------------------------------- kim source */

let kimCache = { at: 0, items: [], error: undefined, running: false }

/** Parse `mycli kim sessions`; only unread conversations become "waiting". */
function parseKimSessions(text) {
  const lines = String(text).split('\n')
  const header = lines.findIndex((line) => line.includes('unreadMsgCount') && line.includes('activeTime'))
  if (header < 0) return []
  const items = []
  for (const line of lines.slice(header + 1)) {
    if (!line.trim() || /result\(s\)/.test(line)) continue
    if (/^[─\s]+$/.test(line)) continue
    const parts = line.split(/\s{2,}/).map((part) => part.trim()).filter(Boolean)
    if (parts.length < 4) continue
    const title = parts[0]
    const unread = Number.parseInt(parts[1], 10)
    const active = Number.parseInt(parts[2], 10)
    if (!title || !Number.isFinite(unread) || unread <= 0) continue
    items.push({
      kind: 'kim',
      key: title,
      title,
      subtitle: 'Kim',
      status: 'waiting',
      statusText: `${unread} 未读`,
      meta: cleanMeta(['Kim']),
      changedAt: Number.isFinite(active) ? active : undefined,
      jump: { kind: 'app', app: 'Kim' },
    })
  }
  return items
}

async function refreshKim(ctx, signal) {
  kimCache.running = true
  try {
    const result = await runAllowlisted(ctx, [MYCLI, 'kim', 'sessions'], signal)
    if (result.exitCode !== 0) {
      kimCache = { at: Date.now(), items: kimCache.items, error: `mycli exit ${result.exitCode}`, running: false }
      return
    }
    kimCache = { at: Date.now(), items: parseKimSessions(result.text), error: undefined, running: false }
  } catch (error) {
    kimCache = { at: Date.now(), items: [], error: String(error?.message ?? error), running: false }
  }
}

/* ------------------------------------------------------------ myflicker source */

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

function readHead(file, length) {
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

async function scanMyFlicker(ctx, now, signal) {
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
    items.push({
      kind: 'session',
      key: row.id,
      title: myflickerTitle(row.root, row.newest) || `${baseName(cwd) || `MyFlicker ${shortId(row.id)}`} · ${dayClock(row.newest || now)}`,
      subtitle: cwd,
      status,
      summary: myflickerSummary(row.root),
      meta: cleanMeta(['Claude']),
      changedAt: row.newest || undefined,
      jump: { kind: 'app', app: 'MyFlicker' },
    })
  }
  return items
}

/* --------------------------------------------------------------- codex source */

/** Bounded recursive walk returning the newest files carrying a suffix. */
function newestFiles(root, suffix, limit) {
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
        continue
      }
      if (!entry.name.endsWith(suffix)) continue
      try {
        const stat = fs.statSync(full)
        found.push({ file: full, mtime: stat.mtimeMs, size: stat.size })
      } catch {}
    }
  }
  walk(root, 0)
  found.sort((a, b) => b.mtime - a.mtime)
  return found.slice(0, limit)
}

function readSlice(file, start, length) {
  const fd = fs.openSync(file, 'r')
  try {
    const buffer = Buffer.alloc(length)
    const read = fs.readSync(fd, buffer, 0, length, start)
    return buffer.subarray(0, read).toString('utf8')
  } finally {
    fs.closeSync(fd)
  }
}

function firstJsonLine(text) {
  const end = text.indexOf('\n')
  const line = end === -1 ? text : text.slice(0, end)
  try {
    return JSON.parse(line)
  } catch {
    return undefined
  }
}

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

function scanCodex(now) {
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

/* -------------------------------------------------------------- wechat source */

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

function channelLastActive() {
  let newest = 0
  try {
    for (const name of fs.readdirSync(path.join(CHANNEL_ROOT, 'log'))) {
      try {
        const stat = fs.statSync(path.join(CHANNEL_ROOT, 'log', name))
        if (stat.mtimeMs > newest) newest = stat.mtimeMs
      } catch {}
    }
  } catch {}
  return newest
}

/**
 * DSH's own WeChat channel keeps `peer-sessions.json`; reading that mapping is the
 * supported way to see the channel without touching WeChat's encrypted store.
 */
function scanWechat(now) {
  if (!fs.existsSync(CHANNEL_ROOT)) return []
  const mapping = readJsonFile(path.join(CHANNEL_ROOT, 'peer-sessions.json'))
  const peers = mapping && typeof mapping.peers === 'object' && mapping.peers !== null ? mapping.peers : {}
  const channelAt = channelLastActive()
  const active = channelAt > 0 && now - channelAt < 10 * 60 * 1000
  return Object.entries(peers).map(([peer, sessionId]) => ({
    kind: 'channel',
    key: peer,
    title: clip(String(peer).replace(/@.*$/, ''), 60),
    subtitle: 'WeChat',
    status: active ? 'changed' : 'idle',
    meta: cleanMeta([`session ${shortId(sessionId)}`]),
    changedAt: channelAt || undefined,
    jump: { kind: 'dsh-session', sessionId: String(sessionId) },
  }))
}

/* --------------------------------------------------------------- files source */

function displayPath(full) {
  return full.startsWith(HOME) ? '~' + full.slice(HOME.length) : full
}

/** Long-tail fallback: report the newest change under a few known app data dirs. */
function scanFiles(now) {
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

/* ------------------------------------------------------------------- registry */

function sourceList(ctx) {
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
        fs.existsSync(CODEX_ROOT)
          ? { available: true, confidence: 'high', evidence: displayPath(CODEX_ROOT) }
          : { available: false, confidence: 'low', evidence: 'no ~/.codex/sessions' },
      scan: (now) => scanCodex(now),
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
      id: 'kim',
      kind: 'comms',
      scope: 'machine',
      titleKey: 'sourceKim',
      depth: 'L1',
      optional: true,
      probe: () =>
        fs.existsSync(MYCLI)
          ? { available: true, confidence: 'medium', evidence: displayPath(MYCLI) }
          : { available: false, confidence: 'low', evidence: 'no mycli' },
      scan: () =>
        kimCache.items.filter((item) => {
          const id = `kim:kim:${item.key}`
          return !kimMuted.some((muted) => muted.id === id || muted.id === item.key || muted.title === item.key)
        }),
    },
    {
      id: 'myflicker',
      kind: 'harness',
      scope: 'machine',
      titleKey: 'sourceMyFlicker',
      depth: 'L1',
      optional: true,
      probe: () =>
        fs.existsSync(MYFLICKER_SESSIONS)
          ? { available: true, confidence: 'high', evidence: displayPath(MYFLICKER_SESSIONS) }
          : { available: false, confidence: 'low', evidence: 'no ~/.myflicker/sessions' },
      scan: (now, signal) => scanMyFlicker(ctx, now, signal),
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
  ].filter((source) => sourceEnabled(source.id))
}

/** Keep the always-on-top helper fed; only our own cache dir is written. */
let snapshotJSON = ''

function loadSettingsFile() {
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))
    return {
      sources: raw && typeof raw.sources === 'object' && raw.sources !== null ? raw.sources : {},
      kimMuted: Array.isArray(raw?.kimMuted)
        ? raw.kimMuted
            .filter((entry) => entry && typeof entry.id === 'string')
            .map((entry) => ({
              id: String(entry.id),
              title: typeof entry.title === 'string' ? entry.title : String(entry.id),
              at: typeof entry.at === 'number' ? entry.at : Date.now(),
            }))
        : [],
    }
  } catch {
    return { sources: {}, kimMuted: [] }
  }
}

function loadSourceSettings() {
  return loadSettingsFile().sources
}

const REVIEWED_FILE = path.join(SNAPSHOT_DIR, 'reviewed.json')
const REVIEW_TTL_MS = 30 * 24 * 60 * 60 * 1000
const REVIEW_WINDOW_MS = 72 * 60 * 60 * 1000

function loadReviewState() {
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

let reviewState = loadReviewState()
if (!fs.existsSync(REVIEWED_FILE)) saveReviewState()

function saveReviewState() {
  try {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true, mode: 0o700 })
    const tmp = `${REVIEWED_FILE}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(reviewState), { mode: 0o600 })
    fs.renameSync(tmp, REVIEWED_FILE)
  } catch {}
}


const COMPLETIONS_FILE = path.join(SNAPSHOT_DIR, 'completions.json')
const COMPLETION_TTL_MS = 7 * 24 * 60 * 60 * 1000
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

function saveCompletionsFile(file, entries, now = Date.now()) {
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

let completionEntries = loadCompletionsFile(COMPLETIONS_FILE, Date.now())
let completionObservations = {}


const ATTENTION_FILE = path.join(SNAPSHOT_DIR, 'attention.json')
const ATTENTION_VERSION = 1
const MAX_PINS = 3
const PIN_STALE_MS = 7 * 24 * 60 * 60 * 1000
const SNOOZE_PRESETS = new Set(['30m', '2h', 'tomorrow-9'])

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

function saveAttentionFile(file = ATTENTION_FILE, state = attentionState) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify({ version: ATTENTION_VERSION, ...state }), { mode: 0o600 })
  fs.renameSync(tmp, file)
}

let attentionState = loadAttentionFile()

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

function clearSnooze(id) {
  if (!attentionState.snoozed[id]) return false
  delete attentionState.snoozed[id]
  return true
}

function clearPin(id) {
  const before = attentionState.pinned.length
  attentionState.pinned = attentionState.pinned.filter((pin) => pin.id !== id)
  return attentionState.pinned.length !== before
}

function pinItem(id) {
  if (attentionState.pinned.some((pin) => pin.id === id)) return attentionState.pinned
  attentionState.pinned.push({ id, at: Date.now(), missingSince: null })
  return attentionState.pinned
}

function countOfAttention(item) {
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

function clearSnoozeForActivity(item, now) {
  const snooze = attentionState.snoozed[item.id]
  if (!snooze) return false
  if (!snoozeClearedByActivity(item, snooze, now)) return false
  delete attentionState.snoozed[item.id]
  return true
}

function applyAttention(rawItems, now) {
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
      item.source === 'myflicker'
    )
  })
  const present = new Set(eligible.map((item) => item.id))
  for (const [id, entry] of Object.entries(nextObserved)) {
    if (!present.has(id)) entry.missed = true
  }

  let changed = false
  for (const item of eligible) {
    const id = item.id
    const raw = item.status === 'running' ? 'running' : 'idle'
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
    const wasRunning = prior.status === 'running'
    if (raw === 'running') {
      if (!wasRunning) prior.runningSince = now
      prior.status = 'running'
      prior.lastSeenAt = now
      prior.missed = false
      if (nextCompletions[id]) {
        delete nextCompletions[id]
        changed = true
      }
      continue
    }
    if (wasRunning) {
      const duration = now - (prior.runningSince ?? now)
      const longEnough = !(item.source === 'dsh' && duration < dshMinMs)
      if (longEnough) {
        nextCompletions[id] = { completedAt: now }
        changed = true
      }
    }
    prior.status = 'idle'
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

function applyObservedCompletions(items, completions, now) {
  for (const item of items) {
    const completion = completions[item.id]
    if (!completion || !completionWithinWindow(completion.completedAt, now)) continue
    if (item.status === 'running') continue
    item.observedCompletion = true
    item.rawStatus = item.status
    item.rawChangedAt = item.changedAt
    item.status = 'done'
    item.changedAt = completion.completedAt
  }
}

function jobSignature(item) {
  const owner = String(item.jump?.sessionId ?? item.subtitle ?? '')
  return `${owner}|${item.title}`
}

function reviewRankFor(item) {
  if (!item.needsReview) return undefined
  if (item.source === 'dsh' && item.kind === 'job') return 1
  if (item.observedCompletion) return 0
  if (item.source === 'dsh' && (item.kind === 'goal' || item.kind === 'team-task')) return 0
  return 1
}

function applyWaitingStatus(items) {
  for (const item of items) {
    if (item.source === 'dsh' && item.kind === 'session' && item.waitingOnMe) item.status = 'waiting'
  }
}

function needsReview(item, now, latestJobs) {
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

let settingsState = loadSettingsFile()
let sourceSettings = settingsState.sources
let kimMuted = settingsState.kimMuted

function sourceEnabled(id) {
  return id === 'dsh' || sourceSettings[id] !== false
}

function saveSourceSettings() {
  try {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true, mode: 0o700 })
    const tmp = `${SETTINGS_FILE}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ sources: sourceSettings, kimMuted }), { mode: 0o600 })
    fs.renameSync(tmp, SETTINGS_FILE)
  } catch {}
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

function dayClock(ms) {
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

function withTimeout(promise, ms, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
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
  const sources = sourceList(ctx)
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
      return makeItem(source.id, kind, item)
    })
    reports[index] = {
      meta: {
        id: source.id,
        kind: source.kind,
        scope: source.scope,
        titleKey: source.titleKey,
        depth: source.depth,
        probe,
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
  const goalSessions = new Set()
  for (const item of rawItems) {
    if (item.source === 'dsh' && item.kind === 'goal' && item.jump?.sessionId) {
      goalSessions.add(String(item.jump.sessionId))
    }
  }
  const reconciled = reconcileCompletions(
    completionObservations,
    completionEntries,
    rawItems,
    now,
    { goalSessions: [...goalSessions] },
  )
  completionObservations = reconciled.observed
  completionEntries = reconciled.completions
  if (reconciled.changed) {
    try {
      completionEntries = saveCompletionsFile(COMPLETIONS_FILE, completionEntries, now)
    } catch {}
  }
  applyObservedCompletions(rawItems, completionEntries, now)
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

  const sections = []
  const itemsById = new Map()
  for (const item of rawItems) {
    const bucket = itemsById.get(`${item.source}|${item.kind}`) ?? []
    bucket.push(item)
    itemsById.set(`${item.source}|${item.kind}`, bucket)
  }
  for (const [sourceId, kind] of SECTION_ORDER) {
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
    sections.push({
      id: `${sourceId}:${kind}`,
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
    } else if (item.source === 'myflicker') {
      const cwd = item.subtitle
      item.ownerId = cwd ? `myflicker:workspace:${cwd}` : item.id
      item.ownerTitle = cwd ? baseName(cwd) : 'MyFlicker'
      item.ownerKind = 'workspace'
    } else if (item.source === 'codex' || item.source === 'claude') {
      const cwd = item.subtitle
      item.ownerId = cwd ? `${item.source}:project:${cwd}` : item.id
      item.ownerTitle = cwd ? baseName(cwd) : item.source === 'codex' ? 'Codex' : 'Claude Code'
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
  for (const id of SOURCE_IDS) settings[id] = sourceEnabled(id)

  const harnesses = HARNESSES.map((harness) => ({
    id: harness.id,
    label: harness.label,
    adapted: harness.adapted,
    detected: harness.path === null ? true : fs.existsSync(harness.path),
    enabled: harness.adapted ? sourceEnabled(harness.id) : false,
  }))

  let deskRequestAt
  try {
    const stat = fs.statSync(OPEN_REQUEST_FILE)
    if (Date.now() - stat.mtimeMs < 5 * 60 * 1000) deskRequestAt = stat.mtimeMs
  } catch {}

  return {
    version: VERSION,
    generatedAt: Date.now(),
    settings: { sources: settings, kimMuted },
    harnesses,
    deskRequestAt,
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

/** Allowlisted, fixed-argv open. Never a shell string. */
async function runOpen(ctx, body) {
  const subprocess = ctx.get('subprocess')
  if (!subprocess) throw new Error('subprocess unavailable')
  if (body.kind === 'app') {
    const target = PROCESS_TARGETS.find((item) => item.bundle === body.app)
    if (!target) throw new Error('app not allowlisted')
    await runAllowlisted(ctx, ['open', '-a', target.bundle])
    return
  }
  if (body.kind === 'url') {
    const url = String(body.url ?? '')
    if (!/^https?:\/\/[^\s]+$/i.test(url) || url.length > 2048) throw new Error('url rejected')
    await runAllowlisted(ctx, ['open', url])
    return
  }
  throw new Error('unsupported jump kind')
}

export function apply(ctx) {
  // Kim unread conversations: mycli is slow, so refresh off the request path.
  ctx.effect(() => {
    refreshKim(ctx)
    const timer = setInterval(() => refreshKim(ctx), KIM_CACHE_MS)
    if (typeof timer.unref === 'function') timer.unref()
    return () => clearInterval(timer)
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
            if (event.type === 'removed') {
              jobCache.delete(String(event.job.id))
              return
            }
            if (event.type === 'output') {
              const current = jobCache.get(String(event.id))
              if (current) {
                jobCache.set(String(event.id), {
                  ...current,
                  output: { ...current.output, total: event.total },
                })
              }
              return
            }
            jobCache.set(String(event.job.id), event.job)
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
              if (!SOURCE_IDS.includes(source) || source === 'dsh') return sendJson(res, 400, { error: 'unknown source' })
              if (typeof body?.enabled !== 'boolean') return sendJson(res, 400, { error: 'invalid enabled' })
              sourceSettings = { ...sourceSettings, [source]: body.enabled }
              saveSourceSettings()
              invalidateState()
              return sendJson(res, 200, { ok: true, sources: sourceSettings, kimMuted })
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
              if (!id && action !== 'unmute-kim') return sendJson(res, 400, { error: 'invalid id' })
              if (action === 'unmute-kim') {
                const before = kimMuted.length
                kimMuted = kimMuted.filter((entry) => entry.id !== id && entry.title !== id)
                if (kimMuted.length !== before) saveSourceSettings()
                invalidateState()
                return sendJson(res, 200, { ok: true, kimMuted })
              }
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
              } else if (action === 'mute-kim') {
                if (item.source !== 'kim') return sendJson(res, 400, { error: 'not kim' })
                const key = String(item.title ?? '')
                if (key && !kimMuted.some((entry) => entry.id === item.id || entry.title === key)) {
                  kimMuted = kimMuted.concat([{ id: item.id, title: key, at: Date.now() }])
                  saveSourceSettings()
                }
              } else {
                return sendJson(res, 400, { error: 'unknown action' })
              }
              invalidateState()
              return sendJson(res, 200, { ok: true, pinned: attentionState.pinned, snoozed: attentionState.snoozed, kimMuted })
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
