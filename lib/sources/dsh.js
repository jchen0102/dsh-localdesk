import { cleanMeta, cleanSummary, clip, baseName, shortId, dayClock } from '../util.js'

const SCHEDULE_CACHE_MS = 3000
const jobCache = new Map()
const activityCache = new Map()
let scheduleCache = { at: 0, items: [] }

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

export function noteJobEvent(event) {
  if (!event || !event.type) return
  if (event.type === 'removed') {
    jobCache.delete(String(event.job?.id))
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
  if (event.job) jobCache.set(String(event.job.id), event.job)
}

export async function scanDsh(ctx, now) {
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

