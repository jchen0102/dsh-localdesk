/**
 * Contract probe for dsh-localdesk (dev-only; not shipped in the npm package).
 *
 * Runs the real Host half against a fake Cordis context and the real Client half
 * against fake React/locale/slot services, then clicks through the rendered rows.
 * It is a regression harness, not a visual verification.
 *
 *   node test/probe.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const ROOT = new URL('..', import.meta.url).pathname

/* A fake home so the filesystem sources are deterministic and touch no real data. */
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-localdesk-probe-'))
fs.mkdirSync(path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk'), { recursive: true })
fs.writeFileSync(
  path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'reviewed.json'),
  JSON.stringify({ items: {}, baselineAt: 0 }),
  { mode: 0o600 },
)
process.env.DSH_LOCALDESK_HOME = HOME
const codexDir = path.join(HOME, '.codex', 'sessions', '2026', '11', '23')
fs.mkdirSync(codexDir, { recursive: true })
fs.writeFileSync(
  path.join(codexDir, 'rollout-x.jsonl'),
  [
    JSON.stringify({
      type: 'session_meta',
      ordinal: 1,
      timestamp: new Date(Date.now() - 4000).toISOString(),
      payload: { session_id: 'codex-1', cwd: '/tmp/project-x', cli_version: '0.9.0', model_provider: 'openai', source: 'cli' },
    }),
    JSON.stringify({ type: 'event_msg', ordinal: 2, timestamp: new Date(Date.now() - 3000).toISOString(), payload: { type: 'task_started' } }),
    JSON.stringify({ type: 'response_item', ordinal: 3, timestamp: new Date(Date.now() - 2000).toISOString(), payload: { type: 'message', role: 'assistant', content: [{ type: 'text', text: 'Codex fixture finished the local check.' }] } }),
  ].join('\n') + '\n',
)
const writeCodex = (name, sessionId, cwd, marker, stamp) => {
  const file = path.join(codexDir, name)
  fs.writeFileSync(
    file,
    [
      JSON.stringify({
        type: 'session_meta',
        ordinal: 1,
        timestamp: new Date(stamp).toISOString(),
        payload: { session_id: sessionId, cwd, cli_version: '0.9.0', model_provider: 'openai', source: 'cli' },
      }),
      JSON.stringify({ type: 'event_msg', ordinal: 2, timestamp: new Date(stamp).toISOString(), payload: { type: marker } }),
    ].join('\n') + '\n',
  )
  return file
}
const staleFile = writeCodex('rollout-stale.jsonl', 'codex-stale', '/tmp/stale-proj', 'task_started', Date.now() - 2 * 60 * 60 * 1000)
const staleAt = (Date.now() - 2 * 60 * 60 * 1000) / 1000
fs.utimesSync(staleFile, staleAt, staleAt)
const doneFile = writeCodex('rollout-done.jsonl', 'codex-done', '/tmp/done-proj', 'task_complete', Date.now() - 2 * 24 * 60 * 60 * 1000)
const doneAt = (Date.now() - 2 * 24 * 60 * 60 * 1000) / 1000
fs.utimesSync(doneFile, doneAt, doneAt)

const claudeDir = path.join(HOME, '.claude', 'projects', '-tmp-claude')
fs.mkdirSync(claudeDir, { recursive: true })
const claudeFile = path.join(claudeDir, 'session.jsonl')
fs.writeFileSync(claudeFile, JSON.stringify({ type: 'user', sessionId: 'claude-0001', cwd: '/tmp/claude-proj', message: { role: 'user', content: [{ type: 'text', text: 'claude demo task' }] } }) + '\n')
const past = (Date.now() - 2 * 60 * 60 * 1000) / 1000
fs.utimesSync(claudeFile, past, past)
const claudeNoId = path.join(claudeDir, 'no-session.jsonl')
fs.writeFileSync(claudeNoId, JSON.stringify({ type: 'user', cwd: '/tmp/claude-no-id', message: { role: 'user', content: [{ type: 'text', text: 'claude without a session id' }] } }) + '\n')
fs.mkdirSync(path.join(HOME, '.dsh', 'channel-wechat', 'log'), { recursive: true })
fs.writeFileSync(
  path.join(HOME, '.dsh', 'channel-wechat', 'peer-sessions.json'),
  JSON.stringify({ peers: { 'peer1@im.wechat': 'sess-alpha-0001' }, cwds: {} }),
)
fs.writeFileSync(path.join(HOME, '.dsh', 'channel-wechat', 'log', 'channel.log'), '[channel-wechat] polling\n')
fs.mkdirSync(path.join(HOME, '.claude', 'sessions'), { recursive: true })
fs.writeFileSync(path.join(HOME, '.claude', 'sessions', 'a.jsonl'), '{}\n')
const acme = path.join(HOME, 'Library', 'Application Support', 'AcmeTool')
fs.mkdirSync(acme, { recursive: true })
fs.writeFileSync(path.join(acme, 'state.json'), '{}\n')
const chrome = path.join(HOME, 'Library', 'Application Support', 'Google')
fs.mkdirSync(chrome, { recursive: true })
fs.writeFileSync(path.join(chrome, 'recent.json'), '{}\n')

fs.mkdirSync(path.join(HOME, '.cursor', 'projects', 'p1'), { recursive: true })
fs.writeFileSync(path.join(HOME, '.cursor', 'projects', 'p1', 'state.json'), '{}\n')
const cursorTranscript = path.join(HOME, '.cursor', 'projects', 'proj-cursor', 'agent-transcripts', 'cursor-1')
fs.mkdirSync(cursorTranscript, { recursive: true })
fs.writeFileSync(path.join(cursorTranscript, 'transcript.jsonl'), [
  JSON.stringify({ sessionId: 'cursor-1', cwd: '/tmp/cursor-proj', role: 'user', content: 'cursor demo task' }),
  JSON.stringify({ role: 'assistant', content: 'cursor finished summary' }),
].join('\n') + '\n')
fs.writeFileSync(path.join(HOME, '.cursor', 'projects', 'proj-cursor', 'noise.jsonl'), JSON.stringify({ sessionId: 'noise', role: 'user', content: 'outside transcript noise' }) + '\n')
const cursorSubagent = path.join(HOME, '.cursor', 'projects', 'proj-cursor', 'agent-transcripts', 'subagents', 'sub-1')
fs.mkdirSync(cursorSubagent, { recursive: true })
fs.writeFileSync(path.join(cursorSubagent, 'transcript.jsonl'), JSON.stringify({ sessionId: 'subagent-1', role: 'user', content: 'subagent noise' }) + '\n')

const geminiChats = path.join(HOME, '.gemini', 'tmp', 'gem-proj', 'chats')
fs.mkdirSync(geminiChats, { recursive: true })
fs.writeFileSync(path.join(geminiChats, 'gemini-one.json'), JSON.stringify({
  sessionId: 'gemini-1',
  projectPath: '/tmp/gemini-proj',
  messages: [
    { role: 'user', content: [{ text: 'gemini demo task' }] },
    { role: 'model', content: [{ text: 'gemini finished summary' }] },
  ],
}))
fs.writeFileSync(path.join(geminiChats, 'gemini-two.jsonl'), [
  JSON.stringify({ sessionId: 'gemini-2', projectPath: '/tmp/gemini-proj-2', role: 'user', content: 'gemini jsonl task' }),
  JSON.stringify({ role: 'gemini', content: 'gemini jsonl summary' }),
].join('\n') + '\n')
fs.writeFileSync(path.join(HOME, '.gemini', 'tmp', 'gem-proj', 'logs.json'), JSON.stringify({ sessionId: 'gemini-noise', messages: [{ role: 'user', content: 'log noise' }] }))
fs.mkdirSync(path.join(HOME, '.gemini', 'tmp', 'other'), { recursive: true })
fs.writeFileSync(path.join(HOME, '.gemini', 'tmp', 'other', 'session.json'), JSON.stringify({ sessionId: 'gemini-outside', messages: [{ role: 'user', content: 'outside noise' }] }))
const failures = []
function check(name, condition, detail) {
  if (condition) {
    console.log('  ok   ' + name)
  } else {
    failures.push(name)
    console.log('  FAIL ' + name + (detail === undefined ? '' : ' → ' + detail))
  }
}

const now = Date.now()

/* ------------------------------------------------------------------ fixtures */

const customSourcesDir = path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'custom-sources')
fs.mkdirSync(customSourcesDir, { recursive: true, mode: 0o700 })
fs.writeFileSync(path.join(customSourcesDir, 'demo.mjs'), `
export default {
  id: 'demo',
  label: 'Demo Source',
  kind: 'demo',
  scope: 'machine',
  depth: 'L1',
  jumpApps: ['Demo App'],
  jumpThreadSchemes: ['demo-app'],
  probe: () => ({ available: true, confidence: 'high' }),
  scan: (now) => [{
    kind: 'demo',
    key: 'demo-1',
    title: 'fix-oauth-refresh',
    subtitle: '/tmp/demo-project',
    status: 'waiting',
    waitingOnMe: true,
    waitingKind: 'approval',
    changedAt: now,
    jump: { kind: 'url', url: 'demo-app://threads/demo-1' },
  }],
}
`, { mode: 0o600 })

const sessionA = {
  id: 'sess-alpha-0001',
  seq: 42,
  header: {
    version: 1,
    id: 'sess-alpha-0001',
    createdAt: now - 600000,
    cwd: '/tmp/demo-workspace',
    isSeeded: false,
    agentPreset: 'standard',
  },
  requestContext: () => ({ provider: 'deepseek', model: 'deepseek-v4' }),
  snapshotEvents: (from) => [{ type: 'tool/call', seq: 42, time: now - 8000, data: {} }].filter((e) => e.seq - 1 >= from),
}

const sessionB = {
  id: 'sess-child-0002',
  seq: 9,
  header: {
    version: 1,
    id: 'sess-child-0002',
    createdAt: now - 120000,
    cwd: '/tmp/demo-workspace',
    isSeeded: false,
    origin: 'subagent',
    parentSession: 'sess-alpha-0001',
    delegationDepth: 1,
  },
  requestContext: () => undefined,
  snapshotEvents: () => [],
}

const agents = [{ session: sessionA }, { session: sessionB }]
const boundaries = new Map([
  ['sess-alpha-0001', { openTurnStartSeq: 41, lastStepStartSeq: 41, lastStepBoundary: { kind: 'start', seq: 41 }, lastTurn: 3 }],
  ['sess-child-0002', { openTurnStartSeq: null, lastStepStartSeq: 9, lastStepBoundary: { kind: 'end', seq: 9 }, lastTurn: 1 }],
])

const goals = new Map([
  [
    'sess-alpha-0001',
    { id: 'goal-1', revision: 2, objective: '把工作台做到可发布', phase: 'active', maxGoalRounds: 12, roundsStarted: 3, activation: 'armed', createdAt: now, updatedAt: now - 60000 },
  ],
])

const jobEvents = []
const jobsService = {
  events: { subscribe(filter, listener) { jobEvents.push({ filter, listener }); return () => {} } },
  list(caller) {
    if (String(caller) !== 'sess-alpha-0001') return []
    return [
      {
        id: 'bash-job-1',
        kind: 'bash',
        label: 'pnpm -r test',
        owner: 'sess-alpha-0001',
        status: 'running',
        progress: 'building packages',
        startedAt: now - 45000,
        output: { total: 8192, earliest: 0 },
      },
      {
        id: 'bash-job-2',
        kind: 'bash',
        label: 'pnpm build',
        owner: 'sess-alpha-0001',
        status: 'completed',
        progress: '',
        detail: 'exit code: 1',
        startedAt: now - 7200000,
        finishedAt: now - 3600000,
        exitCode: 1,
        output: { total: 512, earliest: 0 },
      },
      {
        id: 'bash-job-3',
        kind: 'bash',
        label: 'pnpm lint',
        owner: 'sess-alpha-0001',
        status: 'failed',
        progress: '',
        startedAt: now - 4 * 3600000,
        finishedAt: now - 3 * 3600000,
        exitCode: 1,
        output: { total: 100, earliest: 0 },
      },
      {
        id: 'bash-job-4',
        kind: 'bash',
        label: 'pnpm lint',
        owner: 'sess-alpha-0001',
        status: 'done',
        progress: '',
        startedAt: now - 2 * 3600000,
        finishedAt: now - 3600000,
        output: { total: 100, earliest: 0 },
      },
      {
        id: 'bash-job-5',
        kind: 'bash',
        label: 'npm login',
        owner: 'sess-alpha-0001',
        status: 'completed',
        progress: '',
        detail: 'signal: SIGTERM',
        startedAt: now - 3 * 3600000,
        finishedAt: now - 2 * 3600000,
        exitCode: 143,
        output: { total: 10, earliest: 0 },
      },
      {
        id: 'bash-job-6',
        kind: 'bash',
        label: 'npm login',
        owner: 'sess-alpha-0001',
        status: 'completed',
        progress: '',
        detail: 'exit code: 1',
        startedAt: now - 5 * 3600000,
        finishedAt: now - 4 * 3600000,
        exitCode: 1,
        output: { total: 10, earliest: 0 },
      },
    ]
  },
}

const schedule = {
  async catalog() {
    return [
      {
        id: 'sched-1',
        kind: 'rrule',
        title: '每日巡检',
        prompt: 'check',
        rrule: 'FREQ=DAILY',
        scheduledAt: new Date(now + 3600000).toISOString(),
        target: { kind: 'session', sessionId: 'sess-alpha-0001' },
        status: 'active',
        executionActive: true,
        lastDelivery: { deliveredAt: new Date(now - 3600000).toISOString() },
      },
    ]
  },
}

const agentTeams = {
  isEnabled: () => true,
  listTasks: () => [
    { id: 't1', revision: 1, subject: '写 Host 汇总路由', status: 'in_progress', blockedBy: [], writeScopes: [], ready: true, ownerName: 'helper' },
    { id: 't2', revision: 1, subject: '补空状态', status: 'pending', blockedBy: [], writeScopes: [], ready: false },
  ],
}

const PGREP = new Map([
  ['DeepSeek Harness.app', { code: 0, text: '4242 /Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness\n' }],
  ['WeChat.app', { code: 0, text: '5151 /Applications/WeChat.app/Contents/MacOS/WeChat\n5252 /Applications/WeChat.app/Contents/MacOS/WeChatAppEx\n' }],
])

function makeSubprocess(options = {}) {
  const spawned = []
  return {
    spawned,
    async resolveExecutable(name) {
      if (options.fail) throw new Error('resolve denied')
      return `/usr/bin/${name}`
    },
    spawn(spec) {
      spawned.push(spec.argv)
      const pattern = spec.argv[spec.argv.length - 1]
      const entry = PGREP.get(pattern) ?? { code: 1, text: '' }
      return {
        stdin: undefined,
        stdout: undefined,
        stderr: undefined,
        control: undefined,
        collected: { stdout: { readFrom: () => ({ text: entry.text, nextOffset: entry.text.length, lossy: false }) } },
        done: options.delayMs
          ? new Promise((resolve) => setTimeout(() => resolve({ exitCode: entry.code, signal: null }), options.delayMs))
          : Promise.resolve({ exitCode: entry.code, signal: null }),
        terminate() {},
        waitForExit: async () => true,
      }
    },
  }
}

function makeHostContext(options = {}) {
  const routes = []
  const subprocess = makeSubprocess(options.subprocess)
  const services = {
    connection: { requestRejection: () => options.reject ?? undefined },
    jobs: jobsService,
    schedule,
    goals: { get: (agent) => goals.get(String(agent.session.id)) },
    agentTeams,
    subprocess,
    ...(options.services ?? {}),
  }
  return {
    routes,
    subprocess,
    ctx: {
      effect(fn) {
        fn()
        return () => {}
      },
      get(name) {
        return services[name]
      },
      agents: {
        list: () => options.agents ?? agents,
        turnBoundaryOf: (session) => (options.boundaries ?? boundaries).get(String(session.id)),
      },
      webServer: {
        register(route) {
          routes.push(route)
          return () => {}
        },
      },
    },
  }
}

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value
    },
    end(chunk) {
      this.body += chunk ?? ''
    },
  }
}

function makeReq(url, method = 'GET', body) {
  const text = body === undefined ? '' : body
  return {
    url,
    method,
    headers: {},
    async *[Symbol.asyncIterator]() {
      if (text.length > 0) yield Buffer.from(text)
    },
  }
}

async function call(route, request) {
  const res = makeRes()
  await route.handler(request, res)
  return res
}

/* --------------------------------------------------------------- host checks */

const { apply: applyHost, jobTitle, reconcileCompletions, loadCompletionsFile, completionWithinWindow, snoozeUntilFor, foldApprovalEvents, readDshWaiting, lastAssistantText, snoozeClearedByActivity, loadAttentionFile, cleanSummary } = await import(pathToFileURL(ROOT + 'index.js').href)
const { applyObservedCompletions } = await import(pathToFileURL(path.join(ROOT, 'lib/completions.js')).href)
const { applyHookEvents, loadHookEvents } = await import(pathToFileURL(path.join(ROOT, 'lib/hooks.js')).href)
const { claudeStatusFromText } = await import(pathToFileURL(path.join(ROOT, 'lib/claude-status.js')).href)
const { antigravityItems } = await import(pathToFileURL(path.join(ROOT, 'lib/sources/antigravity.js')).href)
const { scanCursor } = await import(pathToFileURL(path.join(ROOT, 'lib/sources/cursor.js')).href)
const host = makeHostContext()
applyHost(host.ctx)
const route = host.routes.find((item) => item.path === '/dsh-localdesk')

console.log('\nHost half')
check('route registered', Boolean(route))
check(
  'job fold subscribes to all owners',
  jobEvents.length === 1 && jobEvents[0].filter?.owners === 'all',
  JSON.stringify(jobEvents.map((entry) => entry.filter)),
)

const stateRes = await call(route, makeReq('/dsh-localdesk/state'))
check('state 200', stateRes.statusCode === 200, String(stateRes.statusCode))
check('state is json', stateRes.headers['content-type']?.includes('application/json') === true)
const state = JSON.parse(stateRes.body)
const packageVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version
check('state carries the Host version', state.version === packageVersion, `${state.version} vs ${packageVersion}`)
const sectionIds = state.sections.map((section) => section.id)
check(
  'all nine sections present',
  ['dsh:session', 'dsh:job', 'dsh:schedule', 'dsh:goal', 'dsh:team-task', 'codex:codex', 'claude:claude', 'wechat:channel', 'files:file', 'process:process'].every((id) => sectionIds.includes(id)),
  sectionIds.join(','),
)
check('stats items counted', state.stats.items === 25, JSON.stringify(state.stats))
check('stats running counted', state.stats.running === 8, JSON.stringify(state.stats))
check('stats executing excludes app processes', state.stats.executing === 6, JSON.stringify(state.stats))
check('stats apps counted separately', state.stats.apps === 2, JSON.stringify(state.stats))
check('stats waiting counted', state.stats.waiting === 2, JSON.stringify(state.stats))
check('changed rows counted', state.stats.changed === 2, JSON.stringify(state.stats))
const snapFile = path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'status.json')
const snap = JSON.parse(fs.readFileSync(snapFile, 'utf8'))
check('desktop snapshot written', snap.schema === 1 && typeof snap.at === 'number' && snap.items.length > 0, JSON.stringify({ schema: snap.schema, items: snap.items?.length }))
check('desktop snapshot carries stats', typeof snap.stats.running === 'number' && typeof snap.stats.executing === 'number' && typeof snap.stats.apps === 'number' && typeof snap.stats.changed === 'number')
check('desktop snapshot carries review state', typeof snap.stats.review === 'number' && snap.items.every((item) => typeof item.needsReview === 'boolean'), JSON.stringify(snap.stats))
const reviewIds = state.sections.flatMap((section) => section.items).filter((item) => item.needsReview).map((item) => item.id)
check('desktop snapshot keeps every current review item', reviewIds.every((id) => snap.items.some((item) => item.id === id)), JSON.stringify({ reviewIds, snapshot: snap.items.map((item) => item.id) }))
check('failed jobs carry the failure review rank', snap.items.filter((item) => item.needsReview).every((item) => item.kind === 'job' ? item.reviewRank === 1 : true), JSON.stringify(snap.items.filter((item) => item.needsReview)))
check('desktop snapshot ids are complete', snap.items.every((item) => typeof item.id === 'string' && !item.id.includes('undefined')), JSON.stringify(snap.items.slice(0, 2).map((item) => item.id)))

check('all nine sources accounted for', state.stats.sourcesOk === 11 && state.stats.sourcesTotal === 11, JSON.stringify(state.stats))
const sessionItems = state.sections.find((section) => section.id === 'dsh:session')?.items ?? []
check(
  'session item carries jump',
  sessionItems[0]?.jump?.kind === 'dsh-session' && sessionItems[0].jump.sessionId === 'sess-alpha-0001',
  JSON.stringify(sessionItems[0]?.jump),
)
check(
  'subagent tagged',
  (sessionItems.find((item) => item.id.includes('sess-child-0002'))?.tags ?? []).includes('subagent'),
)
const jobItem = state.sections.find((section) => section.id === 'dsh:job')?.items?.find((item) => item.status === 'running')
check('running job omits statusText', jobItem?.statusText === undefined, JSON.stringify(jobItem))
const processItems = state.sections.find((section) => section.id === 'process:process')?.items ?? []
check('process item for allowlisted app', processItems.some((item) => item.title === 'DeepSeek Harness'), JSON.stringify(processItems.map((i) => i.title)))
check('process item carries app jump', processItems[0]?.jump?.kind === 'app', JSON.stringify(processItems[0]?.jump))
check('process item has no changedAt', processItems.every((item) => item.changedAt === undefined))
check('pgrep argv is fixed', host.subprocess.spawned.some((argv) => argv.some((part) => String(part).includes('pgrep')) && argv.includes('-f')), JSON.stringify(host.subprocess.spawned.slice(0, 3)))
const demoSection = state.sections.find((section) => section.id === 'demo:demo')
const demoItem = demoSection?.items?.[0]
const demoSchemeFile = path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'custom-schemes.json')
const demoSchemes = JSON.parse(fs.readFileSync(demoSchemeFile, 'utf8'))
check('custom source is listed with its label', demoSection?.label === 'Demo Source' && demoItem?.title === 'fix-oauth-refresh' && demoItem?.custom === true, JSON.stringify({ section: demoSection, item: demoItem }))
check('custom source writes its scheme allowlist', demoSchemes.schemes.includes('demo-app'), JSON.stringify(demoSchemes))
check('custom scheme file is private', (fs.statSync(demoSchemeFile).mode & 0o777) === 0o600, (fs.statSync(demoSchemeFile).mode & 0o777).toString(8))
check('custom source is adapted in coverage', state.harnesses.some((harness) => harness.id === 'demo' && harness.label === 'Demo Source' && harness.enabled === true), JSON.stringify(state.harnesses))

console.log('\nSQLite WAL snapshots')
const { querySqliteJson } = await import(pathToFileURL(path.join(ROOT, 'lib/sqlite.js')).href)
const { ANTIGRAVITY_QUERY } = await import(pathToFileURL(path.join(ROOT, 'lib/paths.js')).href)
const { CODEX_DB_QUERY, mergeCodexDbRows } = await import(pathToFileURL(path.join(ROOT, 'lib/sources/codex.js')).href)
const { OPENCODE_QUERY, openCodeItems } = await import(pathToFileURL(path.join(ROOT, 'lib/sources/opencode.js')).href)
const { DatabaseSync } = await import('node:sqlite')
const sqliteContext = () => {
  const subprocess = {
    async resolveExecutable() {
      return '/usr/bin/sqlite3'
    },
    spawn(spec) {
      let stdout = ''
      let stderr = ''
      let exitCode = 0
      try {
        stdout = execFileSync(spec.argv[0], spec.argv.slice(1), { encoding: 'utf8' })
      } catch (error) {
        exitCode = Number(error.status ?? 1)
        stdout = String(error.stdout ?? '')
        stderr = String(error.stderr ?? error.message ?? '')
      }
      return {
        done: Promise.resolve({ exitCode }),
        collected: {
          stdout: { readFrom: () => ({ text: stdout }) },
          stderr: { readFrom: () => ({ text: stderr }) },
        },
      }
    },
  }
  return { get: (name) => (name === 'subprocess' ? subprocess : undefined) }
}
const agDb = path.join(HOME, 'antigravity-wal.db')
const ag = new DatabaseSync(agDb)
ag.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
  create table conversation_summaries (conversation_id text, title text, last_modified_time text, status text, agent_name text, step_count integer, workspace_uris text);
  insert into conversation_summaries values ('ag-1', 'WAL running task', '2026-12-04 03:46:40.889897+00:00', 'CASCADE_RUN_STATUS_RUNNING', 'agent', 12, '[]');`)
check('sqlite fixture has a WAL sidecar', fs.existsSync(agDb + '-wal'))
const agRows = await querySqliteJson(sqliteContext(), agDb, ANTIGRAVITY_QUERY)
check('Antigravity query sees the uncheckpointed WAL row', agRows[0]?.status === 'CASCADE_RUN_STATUS_RUNNING' && agRows[0]?.title === 'WAL running task', JSON.stringify(agRows))
ag.close()
fs.rmSync(agDb, { force: true })
fs.rmSync(agDb + '-wal', { force: true })
fs.rmSync(agDb + '-shm', { force: true })

const codexDb = path.join(HOME, 'codex-wal.db')
const codex = new DatabaseSync(codexDb)
codex.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
  create table active_chat_turns (thread_id text, observed_at_ms integer, account_id text, user_id text);
  create table local_thread_catalog (thread_id text, display_title text, cwd text, source_updated_at real, source_kind text, host_id text);
  insert into active_chat_turns values ('thread-active', 1796356000000, 'acct', 'user');
  insert into active_chat_turns values ('thread-live-only', 1796356100000, 'acct', 'user');
  insert into local_thread_catalog values ('thread-active', 'Codex active task', '/tmp/codex-active', 1796356000, 'chatgpt', 'chatgpt:acct:user');
  insert into local_thread_catalog values ('thread-vscode', 'Codex local task', '/tmp/codex-local', 1796355900, 'vscode', 'local');
  insert into local_thread_catalog values ('thread-remote', 'Codex remote task', '/tmp/codex-remote', 1796355800, 'ssh', 'ssh:box');`)
const codexRows = await querySqliteJson(sqliteContext(), codexDb, CODEX_DB_QUERY)
const activeRow = codexRows.find((row) => row.thread_id === 'thread-active')
const liveOnlyRow = codexRows.find((row) => row.thread_id === 'thread-live-only')
check('Codex query sees active_chat_turns', activeRow?.active === 1 && activeRow?.host_id === 'chatgpt:acct:user', JSON.stringify(codexRows))
check('Codex active row survives without a catalog entry', liveOnlyRow?.thread_id === 'thread-live-only' && liveOnlyRow?.active === 1 && liveOnlyRow?.host_id === 'chatgpt:acct:user', JSON.stringify(codexRows))
const mergedCodex = mergeCodexDbRows([], codexRows)
const activeItem = mergedCodex.find((item) => item.key === 'thread-active')
const liveOnlyItem = mergedCodex.find((item) => item.key === 'thread-live-only')
check('Codex active thread becomes running', activeItem?.status === 'running' && activeItem?.title === 'Codex active task', JSON.stringify(mergedCodex))
check('Codex active-only chatgpt thread falls back to the app', liveOnlyItem?.status === 'running' && liveOnlyItem?.jump?.kind === 'app' && liveOnlyItem.jump.app === 'ChatGPT', JSON.stringify(liveOnlyItem))
check('Codex chatgpt thread falls back to the app', activeItem?.jump?.kind === 'app' && activeItem.jump.app === 'ChatGPT', JSON.stringify(activeItem?.jump))
const vscodeItem = mergedCodex.find((item) => item.key === 'thread-vscode')
const remoteItem = mergedCodex.find((item) => item.key === 'thread-remote')
check('Codex vscode thread opens the exact thread without hostId', vscodeItem?.jump?.kind === 'url' && vscodeItem.jump.url === 'codex://threads/thread-vscode', JSON.stringify(vscodeItem?.jump))
check('Codex remote host keeps the encoded hostId', remoteItem?.jump?.kind === 'url' && remoteItem.jump.url === 'codex://threads/thread-remote?hostId=ssh%3Abox', JSON.stringify(remoteItem?.jump))
codex.close()
fs.rmSync(codexDb, { force: true })
fs.rmSync(codexDb + '-wal', { force: true })
fs.rmSync(codexDb + '-shm', { force: true })

const opencodeDb = path.join(HOME, 'opencode-wal.db')
const opencode = new DatabaseSync(opencodeDb)
opencode.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
  create table session (id text, title text, directory text, time_updated real, parent_id text, time_archived real);
  insert into session values ('oc-root', 'OpenCode root', '/tmp/oc', 1796356000, null, null);
  insert into session values ('oc-ms', '', '/tmp/oc-ms', 1796356000123, null, null);
  insert into session values ('oc-child', 'child', '/tmp/oc', 1796356000, 'oc-root', null);
  insert into session values ('oc-archived', 'archived', '/tmp/oc', 1796356000, null, 1796356100);`)
const opencodeRows = await querySqliteJson(sqliteContext(), opencodeDb, OPENCODE_QUERY)
check('OpenCode query keeps root unarchived sessions only', opencodeRows.length === 2 && opencodeRows.every((row) => row.id !== 'oc-child' && row.id !== 'oc-archived'), JSON.stringify(opencodeRows))
const opencodeItems = openCodeItems(opencodeRows, 1796356000123)
check('OpenCode seconds timestamp becomes milliseconds', opencodeItems.find((item) => item.key === 'oc-root')?.changedAt === 1796356000000, JSON.stringify(opencodeItems))
check('OpenCode millisecond timestamp is preserved', opencodeItems.find((item) => item.key === 'oc-ms')?.changedAt === 1796356000123, JSON.stringify(opencodeItems))
check('OpenCode falls back to directory title', opencodeItems.find((item) => item.key === 'oc-ms')?.title === 'oc-ms', JSON.stringify(opencodeItems))
opencode.close()
fs.rmSync(opencodeDb, { force: true })
fs.rmSync(opencodeDb + '-wal', { force: true })
fs.rmSync(opencodeDb + '-shm', { force: true })

console.log('\nHook overlay')
const eventsDir = path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'events')
fs.mkdirSync(eventsDir, { recursive: true })
const hookNow = Date.now()
const hookBase = { id: 'claude:claude:hook-old', source: 'claude', kind: 'claude', status: 'idle', changedAt: hookNow - 1000 }
const hookWaiting = { v: 1, source: 'claude', sessionId: 'hook-old', state: 'waiting', waitingKind: 'approval', at: hookNow, summary: 'approval needed' }
applyHookEvents([hookBase], [hookWaiting], hookNow)
check('hook waiting overlays an existing item', hookBase.status === 'waiting' && hookBase.waitingOnMe === true && hookBase.waitingKind === 'approval', JSON.stringify(hookBase))
const staleBase = { id: 'claude:claude:hook-stale', source: 'claude', kind: 'claude', status: 'idle', changedAt: hookNow }
applyHookEvents([staleBase], [{ ...hookWaiting, sessionId: 'hook-stale', at: hookNow - 5000 }], hookNow)
check('newer file activity invalidates an older hook', staleBase.status === 'idle', JSON.stringify(staleBase))
const syntheticItems = []
applyHookEvents(syntheticItems, [{ v: 1, source: 'gemini', sessionId: 'hook-gemini', state: 'running', at: hookNow }], hookNow)
check('hook event synthesizes a missing session', syntheticItems[0]?.status === 'running' && syntheticItems[0]?.id === 'gemini:gemini:hook-gemini', JSON.stringify(syntheticItems))
const expiredItems = []
applyHookEvents(expiredItems, [{ v: 1, source: 'claude', sessionId: 'hook-expired', state: 'waiting', at: hookNow - 31 * 60 * 1000 }], hookNow)
check('expired waiting hook is ignored', expiredItems.length === 0, JSON.stringify(expiredItems))
const hookEventFile = path.join(eventsDir, 'claude-hook-live.json')
fs.writeFileSync(hookEventFile, JSON.stringify({ v: 1, source: 'claude', sessionId: 'hook-live', state: 'waiting', waitingKind: 'input', at: hookNow }))
const hookState = JSON.parse((await call(route, makeReq('/dsh-localdesk/state'))).body)
const hookLiveItem = hookState.sections.flatMap((section) => section.items).find((item) => item.id === 'claude:claude:hook-live')
check('host exposes a synthetic waiting hook', hookLiveItem?.status === 'waiting' && hookLiveItem?.waitingOnMe === true && /^claude:claude:/.test(hookLiveItem?.id ?? ''), JSON.stringify(hookLiveItem))
fs.rmSync(hookEventFile, { force: true })
await call(route, makeReq('/dsh-localdesk/state'))

console.log('\nHook reporter / installer')
const reportFile = path.join(eventsDir, 'claude-hook-report.json')
const reportEnv = { ...process.env, DSH_LOCALDESK_HOME: HOME }
const reportOutput = execFileSync(process.execPath, [path.join(ROOT, 'helper/hook-report.mjs'), 'claude'], {
  input: JSON.stringify({ hook_event_name: 'PermissionRequest', session_id: 'hook-report', tool_name: 'Bash' }),
  env: reportEnv,
  encoding: 'utf8',
})
const reportEvent = JSON.parse(fs.readFileSync(reportFile, 'utf8'))
check('hook-report PermissionRequest writes waiting/approval', reportOutput === '' && reportEvent.state === 'waiting' && reportEvent.waitingKind === 'approval', JSON.stringify(reportEvent))
execFileSync(process.execPath, [path.join(ROOT, 'helper/hook-report.mjs'), 'claude'], {
  input: JSON.stringify({ hook_event_name: 'PostToolUse', session_id: 'hook-report' }),
  env: reportEnv,
})
check('hook-report PostToolUse writes running', JSON.parse(fs.readFileSync(reportFile, 'utf8')).state === 'running')
execFileSync(process.execPath, [path.join(ROOT, 'helper/hook-report.mjs'), 'claude'], {
  input: JSON.stringify({ hook_event_name: 'Stop', session_id: 'hook-report', last_assistant_message: 'finished' }),
  env: reportEnv,
})
const stoppedEvent = JSON.parse(fs.readFileSync(reportFile, 'utf8'))
check('hook-report Stop writes done/summary', stoppedEvent.state === 'done' && stoppedEvent.summary === 'finished', JSON.stringify(stoppedEvent))
const stopState = JSON.parse((await call(route, makeReq('/dsh-localdesk/state'))).body)
const stoppedHookItem = stopState.sections.flatMap((section) => section.items).find((item) => item.id === 'claude:claude:hook-report')
check('hook done drives review', stoppedHookItem?.status === 'done' && stoppedHookItem?.needsReview === true, JSON.stringify(stoppedHookItem))
fs.rmSync(reportFile, { force: true })
const hookMappings = [
  ['codex', { hook_event_name: 'PermissionRequest', thread_id: 'codex-hook' }, 'waiting'],
  ['cursor', { hook_event_name: 'beforeShellExecution', session_id: 'cursor-hook' }, 'running'],
  ['gemini', { hook_event_name: 'Notification', session_id: 'gemini-hook' }, 'waiting'],
]
for (const [source, payload, expected] of hookMappings) {
  execFileSync(process.execPath, [path.join(ROOT, 'helper/hook-report.mjs'), source], { input: JSON.stringify(payload), env: reportEnv })
  const mapped = JSON.parse(fs.readFileSync(path.join(eventsDir, `${source}-${payload.session_id ?? payload.thread_id}.json`), 'utf8'))
  check(`hook-report ${source} mapping`, mapped.state === expected, JSON.stringify(mapped))
  fs.rmSync(path.join(eventsDir, `${source}-${payload.session_id ?? payload.thread_id}.json`), { force: true })
}
execFileSync(process.execPath, [path.join(ROOT, 'helper/hook-report.mjs'), 'codex', '--dsh-localdesk-hook', JSON.stringify({ type: 'PermissionRequest', 'thread-id': 'kebab-thread', 'last-assistant-message': 'kebab summary' })], { input: '', env: reportEnv })
const kebabEvent = JSON.parse(fs.readFileSync(path.join(eventsDir, 'codex-kebab-thread.json'), 'utf8'))
check('hook-report accepts Codex kebab argv fields and filters marker', kebabEvent.sessionId === 'kebab-thread' && kebabEvent.summary === 'kebab summary', JSON.stringify(kebabEvent))
fs.rmSync(path.join(eventsDir, 'codex-kebab-thread.json'), { force: true })

const claudeSettings = path.join(HOME, '.claude', 'settings.json')
fs.mkdirSync(path.dirname(claudeSettings), { recursive: true })
fs.writeFileSync(claudeSettings, JSON.stringify({ hooks: { PreToolUse: [{ matcher: '', hooks: [{ type: 'command', command: 'user-original' }] }] }, keep: 1 }))
const hooksEnv = { ...process.env, DSH_LOCALDESK_HOME: HOME }
execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'install', 'claude'], { env: hooksEnv })
execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'install', 'claude'], { env: hooksEnv })
const installedSettings = JSON.parse(fs.readFileSync(claudeSettings, 'utf8'))
const markerEntries = JSON.stringify(installedSettings).match(/--dsh-localdesk-hook/g)?.length ?? 0
check('hooks install is idempotent and preserves user hooks', installedSettings.keep === 1 && installedSettings.hooks.PreToolUse.some((entry) => entry.hooks?.some((hook) => hook.command === 'user-original')) && markerEntries === 6, JSON.stringify(installedSettings))
check('hooks install creates a backup', fs.existsSync(claudeSettings + '.bak'))
execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'uninstall', 'claude'], { env: hooksEnv })
const uninstalledSettings = JSON.parse(fs.readFileSync(claudeSettings, 'utf8'))
check('hooks uninstall removes only marked entries', !JSON.stringify(uninstalledSettings).includes('--dsh-localdesk-hook') && uninstalledSettings.hooks.PreToolUse.some((entry) => entry.hooks?.some((hook) => hook.command === 'user-original')), JSON.stringify(uninstalledSettings))
execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'install', 'codex'], { env: hooksEnv })
execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'install', 'codex'], { env: hooksEnv })
execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'install', 'cursor'], { env: hooksEnv })
const codexHooks = JSON.parse(fs.readFileSync(path.join(HOME, '.codex', 'hooks.json'), 'utf8'))
const codexEntry = codexHooks.hooks.PermissionRequest[0]
const cursorHooks = JSON.parse(fs.readFileSync(path.join(HOME, '.cursor', 'hooks.json'), 'utf8'))
const cursorEntry = cursorHooks.hooks.beforeShellExecution[0]
check('codex hooks use nested command entries', Array.isArray(codexEntry?.hooks) && codexEntry.hooks[0]?.type === 'command' && codexEntry.matcher === undefined, JSON.stringify(codexEntry))
check('cursor hooks stay flat', typeof cursorEntry?.command === 'string' && !('hooks' in cursorEntry), JSON.stringify(cursorEntry))
check('hook command uses an unescaped script path and shell quoting', codexEntry.hooks[0].command.includes(ROOT) && !codexEntry.hooks[0].command.includes('%2F') && codexEntry.hooks[0].command.startsWith('node "'), codexEntry.hooks[0].command)
const installedStatus = execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'status'], { env: hooksEnv, encoding: 'utf8' })
check('hooks status reports codex and cursor installed', installedStatus.includes('codex: installed') && installedStatus.includes('cursor: installed'), installedStatus)
execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'uninstall', 'all'], { env: hooksEnv })
const uninstalledStatus = execFileSync(process.execPath, [path.join(ROOT, 'helper/hooks.mjs'), 'status'], { env: hooksEnv, encoding: 'utf8' })
check('hooks uninstall all clears marked entries', !uninstalledStatus.includes(': installed'), uninstalledStatus)

const codexItems = state.sections.find((section) => section.id === 'codex:codex')?.items ?? []
check('codex session listed', String(codexItems[0]?.title ?? '').startsWith('project-x'), JSON.stringify(codexItems[0]))
check('codex running from task_started', codexItems[0]?.status === 'running', JSON.stringify(codexItems[0]?.status))
check('codex meta counts events', (codexItems[0]?.meta ?? []).some((line) => line.includes('3 events')), JSON.stringify(codexItems[0]?.meta))
check('codex carries the last assistant summary', codexItems[0]?.summary === 'Codex fixture finished the local check.', JSON.stringify(codexItems[0]?.summary))
check(
  'stale task_started is not reported as running',
  codexItems.find((item) => String(item.title ?? '').startsWith('stale-proj'))?.status === 'idle',
  JSON.stringify(codexItems.find((item) => String(item.title ?? '').startsWith('stale-proj'))),
)
check(
  'old Codex task stays idle (no 24h auto-done)',
  codexItems.find((item) => String(item.title ?? '').startsWith('done-proj'))?.status === 'idle' &&
    !codexItems.find((item) => String(item.title ?? '').startsWith('done-proj'))?.needsReview,
  JSON.stringify(codexItems.find((item) => String(item.title ?? '').startsWith('done-proj'))),
)
const waitingCodexFile = path.join(codexDir, 'rollout-waiting.jsonl')
fs.writeFileSync(waitingCodexFile, [
  JSON.stringify({ type: 'session_meta', ordinal: 1, timestamp: new Date().toISOString(), payload: { session_id: 'codex-waiting', cwd: '/tmp/codex-waiting', source: 'cli' } }),
  JSON.stringify({ type: 'event_msg', ordinal: 2, timestamp: new Date().toISOString(), payload: { type: 'task_started' } }),
  JSON.stringify({ type: 'event_msg', ordinal: 3, timestamp: new Date().toISOString(), payload: { type: 'exec_approval_request' } }),
].join('\n') + '\n')
const waitingCodexState = JSON.parse((await call(route, makeReq('/dsh-localdesk/state'))).body)
const waitingCodexItem = waitingCodexState.sections.flatMap((section) => section.items).find((item) => item.id === 'codex:codex:codex-waiting')
check('Codex exec approval is waiting', waitingCodexItem?.status === 'waiting' && waitingCodexItem?.waitingOnMe === true && waitingCodexItem?.waitingKind === 'approval', JSON.stringify(waitingCodexItem))
fs.rmSync(waitingCodexFile, { force: true })
const handledCodexFile = path.join(codexDir, 'rollout-handled-waiting.jsonl')
fs.writeFileSync(handledCodexFile, [
  JSON.stringify({ type: 'session_meta', ordinal: 1, timestamp: new Date().toISOString(), payload: { session_id: 'codex-handled', cwd: '/tmp/codex-handled', source: 'cli' } }),
  JSON.stringify({ type: 'event_msg', ordinal: 2, timestamp: new Date().toISOString(), payload: { type: 'task_started' } }),
  JSON.stringify({ type: 'event_msg', ordinal: 3, timestamp: new Date().toISOString(), payload: { type: 'exec_approval_request' } }),
  JSON.stringify({ type: 'event_msg', ordinal: 4, timestamp: new Date().toISOString(), payload: { type: 'agent_message', message: 'approval handled' } }),
].join('\n') + '\n')
const handledState = JSON.parse((await call(route, makeReq('/dsh-localdesk/state'))).body)
const handledItem = handledState.sections.flatMap((section) => section.items).find((item) => item.id === 'codex:codex:codex-handled')
check('a handled Codex approval is not resurrected', handledItem?.status === 'running' && handledItem?.waitingOnMe !== true, JSON.stringify(handledItem))
fs.rmSync(handledCodexFile, { force: true })
await call(route, makeReq('/dsh-localdesk/state'))
const jobItems = state.sections.find((section) => section.id === 'dsh:job')?.items ?? []
check('running job is not reviewable', jobItems.find((item) => item.title === 'pnpm -r test')?.needsReview === false, JSON.stringify(jobItems))
check('failed job is reviewable', jobItems.find((item) => item.title === 'pnpm build')?.needsReview === true, JSON.stringify(jobItems))
check('a later success suppresses an older failure', jobItems.filter((item) => item.title === 'pnpm lint').every((item) => !item.needsReview), JSON.stringify(jobItems))
check('a non-zero completed job is failed', jobItems.find((item) => item.title === 'pnpm build')?.status === 'failed', JSON.stringify(jobItems.find((item) => item.title === 'pnpm build')))
check('a failed job reports the failed status text', jobItems.find((item) => item.title === 'pnpm build')?.statusText === 'failed', JSON.stringify(jobItems.find((item) => item.title === 'pnpm build')))
check('a failed job carries its exit summary', jobItems.find((item) => item.title === 'pnpm build')?.summary === 'exit code: 1', JSON.stringify(jobItems.find((item) => item.title === 'pnpm build')))
const loginJobs = jobItems.filter((item) => item.title === 'npm login')
check('a killed job never enters review', loginJobs.some((item) => item.killed && item.status === 'done' && !item.needsReview), JSON.stringify(loginJobs))
check('an older failure survives a killed retry', loginJobs.some((item) => item.status === 'failed' && item.needsReview === true), JSON.stringify(loginJobs))

const claudeItems = state.sections.find((section) => section.id === 'claude:claude')?.items ?? []
check('claude session listed', claudeItems.some((item) => item.title === 'claude demo task'), JSON.stringify(claudeItems.map((item) => item.title)))
check('stale claude session is idle', claudeItems.find((item) => item.title === 'claude demo task')?.status === 'idle', JSON.stringify(claudeItems[0]?.status))
const claudeNoIdItem = claudeItems.find((item) => item.title === 'claude without a session id')
check('claude falls back to the filename when sessionId is absent', claudeNoIdItem?.id === 'claude:claude:no-session', JSON.stringify(claudeNoIdItem))
const cursorItems = state.sections.find((section) => section.id === 'cursor:cursor')?.items ?? []
check('cursor transcript listed', cursorItems.some((item) => item.title === 'cursor demo task'), JSON.stringify(cursorItems))
check('cursor summary extracted', cursorItems.find((item) => item.title === 'cursor demo task')?.summary === 'cursor finished summary', JSON.stringify(cursorItems))
check('cursor subtitle keeps the full cwd', cursorItems.find((item) => item.title === 'cursor demo task')?.subtitle === '/tmp/cursor-proj', JSON.stringify(cursorItems))
check('cursor subagents are skipped', !cursorItems.some((item) => item.title === 'subagent noise'), JSON.stringify(cursorItems))
check('cursor files outside agent-transcripts are skipped', !cursorItems.some((item) => item.title === 'outside transcript noise'), JSON.stringify(cursorItems))
check('cursor opens the app', cursorItems.find((item) => item.title === 'cursor demo task')?.jump?.app === 'Cursor', JSON.stringify(cursorItems))
const liveCursor = path.join(HOME, '.cursor', 'projects', 'proj-cursor', 'agent-transcripts', 'cursor-live')
fs.mkdirSync(liveCursor, { recursive: true })
fs.writeFileSync(path.join(liveCursor, 'transcript.jsonl'), JSON.stringify({ sessionId: 'cursor-live', cwd: '/tmp/cursor-live', role: 'user', content: 'cursor live task' }) + '\n')
const liveNow = Date.now()
const liveScan = scanCursor(liveNow)
const staleScan = scanCursor(liveNow + 11 * 60 * 1000)
check('cursor status is computed from the scan clock, not cached', liveScan.find((item) => item.key === 'cursor-live')?.status === 'running' && staleScan.find((item) => item.key === 'cursor-live')?.status === 'idle', JSON.stringify({ live: liveScan.find((item) => item.key === 'cursor-live'), stale: staleScan.find((item) => item.key === 'cursor-live') }))
fs.rmSync(liveCursor, { recursive: true, force: true })
const geminiItems = state.sections.find((section) => section.id === 'gemini:gemini')?.items ?? []
check('gemini single JSON transcript listed', geminiItems.some((item) => item.title === 'gemini demo task'), JSON.stringify(geminiItems))
check('gemini JSONL summary extracted', geminiItems.find((item) => item.title === 'gemini jsonl task')?.summary === 'gemini jsonl summary', JSON.stringify(geminiItems))
check('gemini project subtitle keeps the full project path', geminiItems.find((item) => item.title === 'gemini demo task')?.subtitle === '/tmp/gemini-proj', JSON.stringify(geminiItems))
check('gemini excludes non-chat files', !geminiItems.some((item) => item.title === 'log noise' || item.title === 'outside noise'), JSON.stringify(geminiItems))
const claudeStates = {
  running: JSON.stringify({ type: 'user', sessionId: 'c1', message: { role: 'user', content: 'go' } }),
  endTurn: [JSON.stringify({ type: 'user', message: { role: 'user', content: 'go' } }), JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'done' }], stop_reason: 'end_turn' } })].join('\n'),
  ask: JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'q1', name: 'AskUserQuestion' }] } }),
}
check('claude last user prompt is running', claudeStatusFromText(claudeStates.running, Date.now(), Date.now()).status === 'running')
check('claude end_turn is idle immediately', claudeStatusFromText(claudeStates.endTurn, Date.now(), Date.now()).status === 'idle')
const claudeAsk = claudeStatusFromText(claudeStates.ask, Date.now(), Date.now())
check('claude AskUserQuestion is waiting', claudeAsk.status === 'waiting' && claudeAsk.waitingKind === 'question', JSON.stringify(claudeAsk))
const endTurnThenUser = [JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'old done' }], stop_reason: 'end_turn' } }), JSON.stringify({ type: 'user', message: { role: 'user', content: 'new question' } })].join('\n')
check('a new user turn clears the old end_turn', claudeStatusFromText(endTurnThenUser, Date.now(), Date.now()).status === 'running')
const endTurnThenAsk = [JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'old done' }], stop_reason: 'end_turn' } }), JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'q2', name: 'AskUserQuestion' }], stop_reason: null } })].join('\n')
const pendingAsk = claudeStatusFromText(endTurnThenAsk, Date.now(), Date.now())
check('pending tool_use outranks a prior end_turn', pendingAsk.status === 'waiting' && pendingAsk.waitingKind === 'question', JSON.stringify(pendingAsk))
const agMapped = antigravityItems([
  { conversation_id: 'a-busy', title: 'busy', status: 'CASCADE_RUN_STATUS_BUSY', last_modified_time: new Date().toISOString() },
  { conversation_id: 'a-wait', title: 'wait', status: 'CASCADE_RUN_STATUS_WAITING', last_modified_time: new Date().toISOString() },
])
check('Antigravity BUSY is running', agMapped.find((item) => item.key === 'a-busy')?.status === 'running', JSON.stringify(agMapped))
check('Antigravity WAITING is waiting on approval', agMapped.find((item) => item.key === 'a-wait')?.status === 'waiting' && agMapped.find((item) => item.key === 'a-wait')?.waitingKind === 'approval', JSON.stringify(agMapped))

const channelItems = state.sections.find((section) => section.id === 'wechat:channel')?.items ?? []
check('wechat peer listed', channelItems[0]?.title === 'peer1', JSON.stringify(channelItems[0]))
check('wechat peer links session', channelItems[0]?.jump?.kind === 'dsh-session' && channelItems[0].jump.sessionId === 'sess-alpha-0001', JSON.stringify(channelItems[0]?.jump))
const fileItems = state.sections.find((section) => section.id === 'files:file')?.items ?? []
check('file targets found', fileItems.length === 1, JSON.stringify(fileItems.map((item) => item.title)))
check('file targets report changed', fileItems.every((item) => item.status === 'changed'), JSON.stringify(fileItems.map((item) => item.status)))
check('file targets are not clickable', fileItems.every((item) => item.jump === undefined))

const isolated = makeHostContext({ subprocess: { fail: true } })
applyHost(isolated.ctx)
const isolatedState = JSON.parse((await call(isolated.routes[0], makeReq('/dsh-localdesk/state'))).body)
const processSource = isolatedState.sources.find((source) => source.id === 'process')
check('failing source reported', processSource?.health?.status === 'error', JSON.stringify(processSource?.health))
check(
  'other sources survive a failing source',
  isolatedState.sections.some((section) => section.id === 'dsh:session'),
  JSON.stringify(isolatedState.sections.map((s) => s.id)),
)

console.log('\nOpen route')
const openRoute = route
const appOk = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'app', app: 'DeepSeek Harness' })))
check('allowlisted app opens', appOk.statusCode === 200, appOk.body)
check('open argv uses app name', host.subprocess.spawned.some((argv) => argv.includes('-a') && argv.includes('DeepSeek Harness')), JSON.stringify(host.subprocess.spawned.at(-1)))
const antigravityOpen = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'app', app: 'Antigravity' })))
check('Antigravity app is open-allowlisted', antigravityOpen.statusCode === 200, antigravityOpen.body)
const chatgptOpen = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'app', app: 'ChatGPT' })))
check('ChatGPT app is open-allowlisted', chatgptOpen.statusCode === 200, chatgptOpen.body)
const cursorOpen = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'app', app: 'Cursor' })))
check('Cursor app is open-allowlisted', cursorOpen.statusCode === 200, cursorOpen.body)
const demoAppOpen = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'app', app: 'Demo App' })))
check('custom jumpApps extend the open allowlist', demoAppOpen.statusCode === 200 && host.subprocess.spawned.some((argv) => argv.includes('Demo App')), demoAppOpen.body)
const demoUrl = 'demo-app://threads/demo-1'
const demoUrlOpen = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'url', url: demoUrl })))
check('custom thread scheme extends the URL allowlist', demoUrlOpen.statusCode === 200 && host.subprocess.spawned.some((argv) => argv.includes(demoUrl)), demoUrlOpen.body)
fs.writeFileSync(path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'open-request'), 'x', { mode: 0o600 })
const requestState = JSON.parse((await call(route, makeReq('/dsh-localdesk/state'))).body)
check(
  'harness coverage lists adapted and unadapted',
  Array.isArray(state.harnesses) &&
    state.harnesses.some((harness) => harness.id === 'claude' && harness.adapted && harness.detected) &&
    state.harnesses.some((harness) => harness.id === 'cursor' && harness.adapted),
  JSON.stringify(state.harnesses),
)
check('desk open request surfaces in state', typeof requestState.deskRequestAt === 'number', JSON.stringify({ at: requestState.deskRequestAt }))

console.log('\nReview route')
console.log('\nDSH waiting')
check('approval fold pairs asked and decided', foldApprovalEvents([], [{ type: 'approval/asked', data: { id: 'a1', toolName: 'bash' } }, { type: 'approval/decided', data: { id: 'a1' } }]).length === 0)
const fakeWaitingSession = {
  id: 'waiting-fixture',
  seq: 3,
  snapshotEvents: () => [
    { type: 'turn/start' },
    { type: 'approval/asked', time: now, data: { id: 'a1', toolName: 'bash', reason: 'needs confirmation' } },
  ],
}
const fakeWaitingCtx = {
  get: (name) =>
    name === 'sessionProjections'
      ? { snapshot: () => ({ values: { userQuestions: { active: [{ callId: 'q1', questions: [{ question: 'Which route?' }] }] } } }) }
      : undefined,
}
const waitingFixture = readDshWaiting(fakeWaitingCtx, fakeWaitingSession, { openTurnStartSeq: 0 })
check('DSH waiting combines approvals and questions', waitingFixture?.count === 2 && waitingFixture?.kind === 'mixed' && waitingFixture?.summary === 'Which route?', JSON.stringify(waitingFixture))
let assistantFrom = -1
const assistantFixture = {
  id: 'assistant-fixture',
  seq: 3,
  snapshotEvents: (from) => {
    assistantFrom = from
    return [{ type: 'assistant/message', data: { message: { content: [
      { type: 'thinking', text: 'I should not leak this reasoning.' },
      { type: 'text', text: '**Preview** `ready`\n# Heading' },
    ] } } }]
  },
  header: { cwd: '/tmp/x' },
}
check('DSH assistant summary reads a bounded tail and skips thinking', lastAssistantText({ get: () => undefined }, assistantFixture) === 'Preview ready Heading' && assistantFrom === 0, JSON.stringify({ summary: lastAssistantText({ get: () => undefined }, assistantFixture), assistantFrom }))
check('summary markdown is cleaned', cleanSummary('**bold** `code`\n# heading') === 'bold code heading', cleanSummary('**bold** `code`\n# heading'))

console.log('\nAttention: pin / snooze / mute')
const attentionUrl = '/dsh-localdesk/attention'
const buildItem = jobItems.find((item) => item.title === 'pnpm build')
const runningJob = jobItems.find((item) => item.title === 'pnpm -r test')
const loginFailed = jobItems.find((item) => item.title === 'npm login' && item.status === 'failed')
const timeOfDay = (hour, minute = 0) => new Date(2026, 11, 4, hour, minute, 0, 0).getTime()
check('snooze 30m', snoozeUntilFor('30m', timeOfDay(10)) === timeOfDay(10) + 30 * 60 * 1000)
check('snooze 2h', snoozeUntilFor('2h', timeOfDay(10)) === timeOfDay(10) + 2 * 60 * 60 * 1000)
check('tomorrow-9 before nine stays today', snoozeUntilFor('tomorrow-9', timeOfDay(8)) === timeOfDay(9), String(snoozeUntilFor('tomorrow-9', timeOfDay(8))))
check('tomorrow-9 from nine rolls to tomorrow', snoozeUntilFor('tomorrow-9', timeOfDay(9)) === timeOfDay(9) + 24 * 60 * 60 * 1000, String(snoozeUntilFor('tomorrow-9', timeOfDay(9))))
check('new activity clears a snooze', snoozeClearedByActivity({ needsReview: true, changedAt: timeOfDay(11) }, { until: timeOfDay(12), setAt: timeOfDay(10), setCount: 1 }, timeOfDay(11)) === true)
check('a new waiting count clears a snooze', snoozeClearedByActivity({ waitingOnMe: true, waitingCount: 3, changedAt: timeOfDay(10) }, { until: timeOfDay(12), setAt: timeOfDay(10), setCount: 2 }, timeOfDay(11)) === true)
check('an unchanged item keeps its snooze', snoozeClearedByActivity({ needsReview: true, changedAt: timeOfDay(9) }, { until: timeOfDay(12), setAt: timeOfDay(10), setCount: 1 }, timeOfDay(11)) === false)
const attentionLoadPath = path.join(HOME, 'attention-load-fixture.json')
fs.writeFileSync(attentionLoadPath, JSON.stringify({ version: 1, pinned: [{ id: 'missing', at: timeOfDay(8), missingSince: timeOfDay(11) }], snoozed: { expired: { until: timeOfDay(9), setAt: timeOfDay(8) } } }))
const attentionLoaded = loadAttentionFile(attentionLoadPath, timeOfDay(12))
check('attention load keeps missingSince', attentionLoaded.pinned[0]?.missingSince === timeOfDay(11) && Object.keys(attentionLoaded.snoozed).length === 0, JSON.stringify(attentionLoaded))
fs.rmSync(attentionLoadPath, { force: true })

const pin = (id) => call(openRoute, makeReq(attentionUrl, 'POST', JSON.stringify({ action: 'pin', id })))
const snooze = (id, preset = '30m') => call(openRoute, makeReq(attentionUrl, 'POST', JSON.stringify({ action: 'snooze', id, preset })))
const unpin = (id) => call(openRoute, makeReq(attentionUrl, 'POST', JSON.stringify({ action: 'unpin', id })))
check('pin a review item', (await pin(buildItem.id)).statusCode === 200)
check('pin a running item', (await pin(runningJob.id)).statusCode === 200)
check('pin a failed item', (await pin(loginFailed.id)).statusCode === 200)
const fourthPin = await pin(jobItems.find((item) => item.title === 'pnpm lint' && item.status === 'done').id)
check('pin limit is three', fourthPin.statusCode === 400, fourthPin.body)
const processPin = await pin(processItems[0].id)
check('process rows are not pinnable', processPin.statusCode === 400, processPin.body)
const pinnedState = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
check('pinned items are flagged', pinnedState.sections.flatMap((section) => section.items).filter((item) => item.pinned).length === 3, JSON.stringify(pinnedState.stats))
check('pinned count is exposed', pinnedState.stats.pinned === 3, JSON.stringify(pinnedState.stats))

const beforeSnoozeReview = pinnedState.stats.review
const snoozed = await snooze(buildItem.id)
check('snooze accepts a review item', snoozed.statusCode === 200, snoozed.body)
const snoozedState = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
const snoozedItem = snoozedState.sections.flatMap((section) => section.items).find((item) => item.id === buildItem.id)
check('snooze hides the review count', snoozedState.stats.review === beforeSnoozeReview - 1, JSON.stringify(snoozedState.stats))
check('snooze unpins automatically', snoozedState.stats.pinned === 2 && !snoozedItem?.pinned, JSON.stringify(snoozedState.stats))
check('snoozed item is flagged', snoozedItem?.snoozed === true && snoozedState.stats.snoozed === 1, JSON.stringify(snoozedItem))
check('snooze counts on the filter', snoozedState.stats.snoozed === 1)
const repinned = await pin(buildItem.id)
check('pin restores automatically from snooze', repinned.statusCode === 200)
const repinnedState = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
const restoredItem = repinnedState.sections.flatMap((section) => section.items).find((item) => item.id === buildItem.id)
check('pin clears the snooze', restoredItem?.pinned === true && !restoredItem?.snoozed && repinnedState.stats.review === beforeSnoozeReview, JSON.stringify(repinnedState.stats))
await unpin(buildItem.id)
await unpin(runningJob.id)
await unpin(loginFailed.id)
const attentionFile = path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'attention.json')
const attentionDisk = JSON.parse(fs.readFileSync(attentionFile, 'utf8'))
check('attention.json is written', Array.isArray(attentionDisk.pinned) && typeof attentionDisk.snoozed === 'object', JSON.stringify(attentionDisk))
check('attention state is clean after unpin', attentionDisk.pinned.length === 0 && Object.keys(attentionDisk.snoozed).length === 0, JSON.stringify(attentionDisk))

console.log('\nDSH waiting host integration')
const waitingEvents = [
  { type: 'turn/start', seq: 1, time: now },
  { type: 'approval/asked', seq: 2, time: now, data: { id: 'approval-1', toolName: 'bash', reason: 'Run the migration?' } },
  { type: 'assistant/message', seq: 3, time: now, data: { message: { content: [{ type: 'text', text: 'Preview ready.' }] } } },
]
const waitingSession = {
  id: 'waiting-session-1',
  seq: 3,
  header: { cwd: '/tmp/waiting-project', origin: 'session', createdAt: now - 60000 },
  requestContext: () => ({}),
  snapshotEvents: (from) => waitingEvents.filter((event) => event.seq - 1 >= from),
}
const waitingAgent = { session: waitingSession }
const waitingHost = makeHostContext({
  agents: [waitingAgent],
  boundaries: new Map([['waiting-session-1', { openTurnStartSeq: 0, lastTurn: 1 }]]),
  services: {
    sessionProjections: {
      snapshot: () => ({
        values: {
          userQuestions: { active: [{ callId: 'q1', state: 'open', questions: [{ question: 'Apply the migration?' }] }] },
          turnOutline: { turns: [{ response: 'Fallback summary.' }] },
        },
      }),
    },
  },
})
applyHost(waitingHost.ctx)
const waitingRoute = waitingHost.routes.find((item) => item.path === '/dsh-localdesk')
const waitingState = JSON.parse((await call(waitingRoute, makeReq('/dsh-localdesk/state'))).body)
const waitingSessionItem = waitingState.sections.flatMap((section) => section.items).find((item) => item.id === 'dsh:session:waiting-session-1')
check('DSH waiting session is exposed', waitingSessionItem?.waitingOnMe === true && waitingSessionItem?.waitingKind === 'mixed' && waitingSessionItem?.waitingCount === 2, JSON.stringify(waitingSessionItem))
check('DSH waiting session ranks as waiting', waitingSessionItem?.status === 'waiting' && waitingState.stats.waiting >= 1, JSON.stringify({item: waitingSessionItem, stats: waitingState.stats}))
check('DSH waiting summary prefers the question', waitingSessionItem?.summary === 'Apply the migration?', JSON.stringify(waitingSessionItem?.summary))
const waitingSnooze = await call(waitingRoute, makeReq(attentionUrl, 'POST', JSON.stringify({ action: 'snooze', id: waitingSessionItem.id, preset: '30m' })))
check('DSH blocking waiting cannot be snoozed', waitingSnooze.statusCode === 400, waitingSnooze.body)
const waitingPin = await call(waitingRoute, makeReq(attentionUrl, 'POST', JSON.stringify({ action: 'pin', id: waitingSessionItem.id })))
check('DSH waiting can be pinned', waitingPin.statusCode === 200, waitingPin.body)
await call(waitingRoute, makeReq(attentionUrl, 'POST', JSON.stringify({ action: 'unpin', id: waitingSessionItem.id })))

console.log('\nAction IPC')
const actionDir = path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'actions')
fs.mkdirSync(actionDir, { recursive: true })
const writeAction = (name, value) => fs.writeFileSync(path.join(actionDir, name), JSON.stringify(value))
writeAction('a-open-session.json', { type: 'open-session', sessionId: 'sess-alpha-0001' })
const actionSessionState = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
check('open-session action is exposed', actionSessionState.openRequest?.type === 'open-session' && actionSessionState.openRequest?.sessionId === 'sess-alpha-0001', JSON.stringify(actionSessionState.openRequest))
check('consumed action file is removed', !fs.existsSync(path.join(actionDir, 'a-open-session.json')))
writeAction('b-open-desk.json', { type: 'open-desk' })
const actionDeskState = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
check('open-desk action is exposed', actionDeskState.openRequest?.type === 'open-desk', JSON.stringify(actionDeskState.openRequest))
writeAction('c-review.json', { type: 'review', id: 'action-fixture' })
await call(openRoute, makeReq('/dsh-localdesk/state'))
const reviewedNow = JSON.parse(fs.readFileSync(path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'reviewed.json'), 'utf8'))
check('review action writes reviewed.json', typeof reviewedNow.items['action-fixture'] === 'number' && !fs.existsSync(path.join(actionDir, 'c-review.json')), JSON.stringify(reviewedNow.items))
writeAction('d-bad.json', 'not-json')
await call(openRoute, makeReq('/dsh-localdesk/state'))
check('malformed action is consumed', !fs.existsSync(path.join(actionDir, 'd-bad.json')))

const withReview = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
const reviewItem = withReview.sections.flatMap((section) => section.items).find((item) => item.needsReview)
check('completed item needs review', Boolean(reviewItem), JSON.stringify(withReview.stats))
const reviewRaceHost = makeHostContext({ subprocess: { delayMs: 60 } })
applyHost(reviewRaceHost.ctx)
const reviewRaceRoute = reviewRaceHost.routes[0]
const reviewPending = call(reviewRaceRoute, makeReq('/dsh-localdesk/state'))
const marked = await call(reviewRaceRoute, makeReq('/dsh-localdesk/review', 'POST', JSON.stringify({ id: reviewItem?.id })))
check('review mark accepted', marked.statusCode === 200, marked.body)
const afterMark = JSON.parse((await call(reviewRaceRoute, makeReq('/dsh-localdesk/state'))).body)
await reviewPending
check('state after a review write is fresh', !afterMark.sections.flatMap((section) => section.items).some((item) => item.id === reviewItem?.id && item.needsReview))
check('reviewed item leaves the queue', !afterMark.sections.flatMap((section) => section.items).some((item) => item.id === reviewItem?.id && item.needsReview))
check('review count drops', afterMark.stats.review < withReview.stats.review, JSON.stringify({ before: withReview.stats.review, after: afterMark.stats.review }))
const allMarked = await call(openRoute, makeReq('/dsh-localdesk/review', 'POST', JSON.stringify({ all: true })))
check('mark all accepted', allMarked.statusCode === 200, allMarked.body)

// A desktop review-all action must never clear a snoozed review item.
const originalJobsList = jobsService.list
const snoozeGuardJob = {
  id: 'bash-job-snooze-guard',
  kind: 'bash',
  label: 'snooze guard failed',
  owner: 'sess-alpha-0001',
  status: 'failed',
  progress: '',
  startedAt: now - 1000,
  finishedAt: now,
  exitCode: 1,
  output: { total: 1, earliest: 0 },
}
jobsService.list = function (caller) {
  return [...originalJobsList.call(this, caller), snoozeGuardJob]
}
const guardState = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
const guardItem = guardState.sections.flatMap((section) => section.items).find((item) => item.id === 'dsh:job:bash-job-snooze-guard')
check('snooze guard item is reviewable', guardItem?.needsReview === true, JSON.stringify(guardItem))
check('snooze guard item snoozes', (await snooze(guardItem.id)).statusCode === 200)
writeAction('e-review-all.json', { type: 'review-all' })
const guardAfter = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
const guardAfterItem = guardAfter.sections.flatMap((section) => section.items).find((item) => item.id === guardItem.id)
const guardReviewed = JSON.parse(fs.readFileSync(path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'reviewed.json'), 'utf8'))
check('review-all action does not clear a snoozed item', guardAfterItem?.snoozed === true && guardAfterItem?.needsReview === true && typeof guardReviewed.items[guardItem.id] !== 'number', JSON.stringify({ item: guardAfterItem, reviewed: guardReviewed.items[guardItem.id] }))
await call(openRoute, makeReq(attentionUrl, 'POST', JSON.stringify({ action: 'unsnooze', id: guardItem.id })))
await call(openRoute, makeReq('/dsh-localdesk/review', 'POST', JSON.stringify({ id: guardItem.id })))
jobsService.list = originalJobsList
console.log('\nCompletion state machine')
const t0 = 1_800_000_000_000
const claude = (status) => [{ id: 'claude:state-1', source: 'claude', kind: 'claude', status }]
let machine = reconcileCompletions({}, {}, claude('idle'), t0)
check('startup idle seeds no completion', Object.keys(machine.completions).length === 0, JSON.stringify(machine.completions))
machine = reconcileCompletions(machine.observed, machine.completions, claude('running'), t0 + 3000)
machine = reconcileCompletions(machine.observed, machine.completions, claude('idle'), t0 + 6000)
check('running to idle records a completion', machine.completions['claude:state-1']?.completedAt === t0 + 6000, JSON.stringify(machine.completions))

machine = reconcileCompletions({}, {}, claude('running'), t0)
machine = reconcileCompletions(machine.observed, machine.completions, claude('idle'), t0 + 31_000)
check('a 31s observation gap is not a completion', !machine.completions['claude:state-1'], JSON.stringify(machine.completions))

const dsh = (status) => [{ id: 'dsh:session:s1', source: 'dsh', kind: 'session', status, jump: { kind: 'dsh-session', sessionId: 's1' } }]
machine = reconcileCompletions({}, {}, dsh('running'), t0)
machine = reconcileCompletions(machine.observed, machine.completions, dsh('idle'), t0 + 29_000)
check('a 29s DSH turn is below the 30s floor', !machine.completions['dsh:session:s1'], JSON.stringify(machine.completions))
machine = reconcileCompletions({}, {}, dsh('running'), t0)
machine = reconcileCompletions(machine.observed, machine.completions, dsh('running'), t0 + 3000)
machine = reconcileCompletions(machine.observed, machine.completions, dsh('idle'), t0 + 32_000)
check('a 32s DSH turn records a completion', machine.completions['dsh:session:s1']?.completedAt === t0 + 32_000, JSON.stringify(machine.completions))

machine = reconcileCompletions({}, {}, [{ id: 'dsh:session:s2', source: 'dsh', kind: 'session', status: 'running', jump: { kind: 'dsh-session', sessionId: 's2' } }], t0, { goalSessions: ['s2'] })
machine = reconcileCompletions(machine.observed, machine.completions, [{ id: 'dsh:session:s2', source: 'dsh', kind: 'session', status: 'idle', jump: { kind: 'dsh-session', sessionId: 's2' } }], t0 + 60_000, { goalSessions: ['s2'] })
check('a DSH session with a goal is not double-counted', !machine.completions['dsh:session:s2'], JSON.stringify(machine.completions))

const subagent = (status) => [{ id: 'dsh:session:sub', source: 'dsh', kind: 'session', status, statusText: 'subagent', tags: ['subagent'], jump: { kind: 'dsh-session', sessionId: 'sub' } }]
machine = reconcileCompletions({}, {}, subagent('running'), t0)
machine = reconcileCompletions(machine.observed, machine.completions, subagent('idle'), t0 + 60_000)
check('a subagent session is not reviewable', !machine.completions['dsh:session:sub'], JSON.stringify(machine.completions))

machine = reconcileCompletions({}, {}, [{ id: 'claude:state-2', source: 'claude', kind: 'claude', status: 'running' }], t0)
machine = reconcileCompletions(machine.observed, machine.completions, [{ id: 'claude:state-2', source: 'claude', kind: 'claude', status: 'idle' }], t0 + 5000)
machine = reconcileCompletions(machine.observed, machine.completions, [{ id: 'claude:state-2', source: 'claude', kind: 'claude', status: 'running' }], t0 + 8000)
check('resuming clears the completion', !machine.completions['claude:state-2'], JSON.stringify(machine.completions))
const itemWaiting = (status) => [{ id: 'claude:waiting', source: 'claude', kind: 'claude', status }]
machine = reconcileCompletions({}, {}, itemWaiting('running'), t0)
machine = reconcileCompletions(machine.observed, machine.completions, itemWaiting('waiting'), t0 + 5000)
check('running to waiting is not a completion', !machine.completions['claude:waiting'] && machine.observed['claude:waiting']?.status === 'waiting', JSON.stringify(machine))
machine = reconcileCompletions(machine.observed, machine.completions, itemWaiting('idle'), t0 + 10000)
check('waiting to idle completes with the original runningSince', machine.completions['claude:waiting']?.completedAt === t0 + 10000, JSON.stringify(machine.completions))
const dshWaiting = (status) => [{ id: 'dsh:session:wait', source: 'dsh', kind: 'session', status, jump: { kind: 'dsh-session', sessionId: 'wait' } }]
machine = reconcileCompletions({}, {}, dshWaiting('running'), t0)
machine = reconcileCompletions(machine.observed, machine.completions, dshWaiting('waiting'), t0 + 10000)
machine = reconcileCompletions(machine.observed, machine.completions, dshWaiting('running'), t0 + 20000)
machine = reconcileCompletions(machine.observed, machine.completions, dshWaiting('idle'), t0 + 35000)
check('running-waiting-running keeps the DSH 30s clock', machine.completions['dsh:session:wait']?.completedAt === t0 + 35000, JSON.stringify(machine.completions))
machine = reconcileCompletions({}, {}, dshWaiting('running'), t0)
machine = reconcileCompletions(machine.observed, machine.completions, dshWaiting('running'), t0 + 10000)
machine = reconcileCompletions(machine.observed, machine.completions, dshWaiting('idle'), t0 + 31000)
machine = reconcileCompletions(machine.observed, machine.completions, dshWaiting('waiting'), t0 + 32000)
machine = reconcileCompletions(machine.observed, machine.completions, dshWaiting('idle'), t0 + 33000)
check('idle resets runningSince before a later waiting round', !machine.completions['dsh:session:wait'], JSON.stringify(machine.completions))
const waitingItems = [{ id: 'claude:waiting', source: 'claude', kind: 'claude', status: 'waiting' }]
applyObservedCompletions(waitingItems, { 'claude:waiting': { completedAt: t0 } }, t0 + 1000)
check('observed completion never overwrites waiting', waitingItems[0].status === 'waiting', JSON.stringify(waitingItems[0]))
const customItems = (status) => [{ id: 'demo:demo:custom-1', source: 'demo', kind: 'demo', custom: true, status }]
machine = reconcileCompletions({}, {}, customItems('running'), t0)
machine = reconcileCompletions(machine.observed, machine.completions, customItems('running'), t0 + 10_000)
machine = reconcileCompletions(machine.observed, machine.completions, customItems('idle'), t0 + 31_000)
check('custom sources participate in completion review', machine.completions['demo:demo:custom-1']?.completedAt === t0 + 31_000, JSON.stringify(machine.completions))

check('completion window ends at 72h', completionWithinWindow(t0 - 72 * 3600 * 1000, t0) && !completionWithinWindow(t0 - 72 * 3600 * 1000 - 1, t0))

const completionFile = path.join(HOME, 'Library', 'Application Support', 'dsh-localdesk', 'completions.json')
fs.mkdirSync(path.dirname(completionFile), { recursive: true })
fs.writeFileSync(completionFile, JSON.stringify({ version: 1, entries: { 'claude:loaded': { completedAt: t0 - 1000 } }, extras: 1 }))
const loadedCompletions = loadCompletionsFile(completionFile, t0)
check('completions.json loads across a Host restart', loadedCompletions['claude:loaded']?.completedAt === t0 - 1000, JSON.stringify(loadedCompletions))
const restarted = reconcileCompletions({}, loadedCompletions, [{ id: 'claude:loaded', source: 'claude', kind: 'claude', status: 'idle' }], t0)
check('restart idle keeps the observed completion without seeding history', restarted.completions['claude:loaded']?.completedAt === t0 - 1000 && Object.keys(restarted.completions).length === 1, JSON.stringify(restarted.completions))
fs.rmSync(completionFile, { force: true })

check('job title extracts a curl host', jobTitle({ label: 'cd /x && for i in $(seq 1 90); do V=$(curl -s https://registry.npmjs.org/dsh-localdesk); done' }) === 'curl registry.npmjs.org', jobTitle({ label: 'cd /x && for i in $(seq 1 90); do V=$(curl -s https://registry.npmjs.org/dsh-localdesk); done' }))
check('job title unwraps script/npm login', jobTitle({ label: 'cd /x && rm -f /tmp/a && script -q /dev/null npm login' }) === 'npm login', jobTitle({ label: 'cd /x && rm -f /tmp/a && script -q /dev/null npm login' }))
check('job title picks the last npm action', jobTitle({ label: 'for i in 1; do npm whoami; npm publish; done' }) === 'npm publish', jobTitle({ label: 'for i in 1; do npm whoami; npm publish; done' }))
check('job title never returns a raw loop', !jobTitle({ label: 'for i in $(seq 1 90); do echo hi; sleep 1; done' }).startsWith('for '), jobTitle({ label: 'for i in $(seq 1 90); do echo hi; sleep 1; done' }))
check('inline python is reduced to the interpreter', jobTitle({ label: 'python3 -c "import os; print(os.getcwd())"' }) === 'python3', jobTitle({ label: 'python3 -c "import os; print(os.getcwd())"' }))
check('curl outranks a piped inline python', jobTitle({ label: 'curl -s https://registry.npmjs.org/x | python3 -c "import sys"' }) === 'curl registry.npmjs.org', jobTitle({ label: 'curl -s https://registry.npmjs.org/x | python3 -c "import sys"' }))
const fallbackTitle = jobTitle({ label: 'for i in $(seq 1 90); do sleep 10; PY=/tmp/python3; OUT=1; done' })
check('shell fallback strips the loop and sleep', !fallbackTitle.includes('for i') && !fallbackTitle.includes('sleep 10'), fallbackTitle)

const cleared = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
check('review queue empty', cleared.stats.review === 0, JSON.stringify(cleared.stats))

console.log('\nCross-harness completion')
const completionClaudeDir = path.join(HOME, '.claude', 'projects', 'claude-completion')
const completionClaudeFile = path.join(completionClaudeDir, 'session.jsonl')
fs.mkdirSync(completionClaudeDir, { recursive: true })
fs.writeFileSync(completionClaudeFile, JSON.stringify({
  type: 'user',
  cwd: '/tmp/claude-completion',
  sessionId: 'claude-completion',
  message: { role: 'user', content: [{ type: 'text', text: '跑一个需要验收的 Claude 任务' }] },
}) + '\n' + JSON.stringify({
  type: 'assistant',
  sessionId: 'claude-completion',
  message: {
    role: 'assistant',
    content: [
      { type: 'text', text: 'Claude 完成摘要：检查已通过。' },
      { type: 'tool_use', id: 'tool-live-1', name: 'Bash', input: {} },
    ],
  },
}) + '\n')
const claudeRunning = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
const claudeInitial = claudeRunning.sections.flatMap((section) => section.items).find((item) => item.title === '跑一个需要验收的 Claude 任务')
check('external harness starts running without a completion', claudeInitial?.status === 'running' && !claudeInitial?.needsReview, JSON.stringify(claudeInitial))
fs.appendFileSync(completionClaudeFile, JSON.stringify({
  type: 'user',
  sessionId: 'claude-completion',
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tool-live-1', content: 'ok' }] },
}) + '\n' + JSON.stringify({
  type: 'assistant',
  sessionId: 'claude-completion',
  message: { role: 'assistant', content: [{ type: 'text', text: 'Claude 完成摘要：检查已通过。' }], stop_reason: 'end_turn' },
}) + '\n')
const old = new Date(Date.now() - 10 * 60 * 1000)
fs.utimesSync(completionClaudeFile, old, old)
const claudeDone = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
const completed = claudeDone.sections.flatMap((section) => section.items).find((item) => item.title === '跑一个需要验收的 Claude 任务')
check('observed running to idle becomes reviewable', completed?.status === 'done' && completed?.observedCompletion === true && completed?.needsReview === true && completed?.reviewRank === 0, JSON.stringify(completed))
check('Claude completion carries its assistant summary', completed?.summary === 'Claude 完成摘要：检查已通过。', JSON.stringify(completed?.summary))
const completionOnDisk = JSON.parse(fs.readFileSync(completionFile, 'utf8'))
check('observed completion is persisted to completions.json', typeof completionOnDisk.entries?.[completed.id]?.completedAt === 'number', JSON.stringify(completionOnDisk.entries))
const completedMark = await call(openRoute, makeReq('/dsh-localdesk/review', 'POST', JSON.stringify({ id: completed.id })))
check('observed completion can be marked seen', completedMark.statusCode === 200, completedMark.body)
const afterCompletionMark = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
const reverted = afterCompletionMark.sections.flatMap((section) => section.items).find((item) => item.title === '跑一个需要验收的 Claude 任务')
check('reviewed observed completion reverts to idle', reverted?.status === 'idle' && !reverted?.observedCompletion && !reverted?.needsReview, JSON.stringify(reverted))
fs.rmSync(completionClaudeDir, { recursive: true, force: true })
const badReview = await call(openRoute, makeReq('/dsh-localdesk/review', 'POST', JSON.stringify({})))
check('review requires an id', badReview.statusCode === 400, badReview.body)

console.log('\nSettings route')
const off = await call(openRoute, makeReq('/dsh-localdesk/settings', 'POST', JSON.stringify({ source: 'antigravity', enabled: false })))
check('source can be disabled', off.statusCode === 200, off.body)
const offState = JSON.parse((await call(openRoute, makeReq('/dsh-localdesk/state'))).body)
check('disabled source leaves the state', !offState.sections.some((section) => section.id === 'antigravity:antigravity'), offState.sections.map((s) => s.id).join(','))
check('disabled source is reported off', offState.settings?.sources?.antigravity === false, JSON.stringify(offState.settings))
const on = await call(openRoute, makeReq('/dsh-localdesk/settings', 'POST', JSON.stringify({ source: 'antigravity', enabled: true })))
check('source can be re-enabled', on.statusCode === 200, on.body)
const dshOff = await call(openRoute, makeReq('/dsh-localdesk/settings', 'POST', JSON.stringify({ source: 'dsh', enabled: false })))
check('dsh cannot be disabled', dshOff.statusCode === 400, dshOff.body)
const badSource = await call(openRoute, makeReq('/dsh-localdesk/settings', 'POST', JSON.stringify({ source: 'nope', enabled: true })))
check('unknown source rejected', badSource.statusCode === 400, badSource.body)

const raceHost = makeHostContext({ subprocess: { delayMs: 60 } })
applyHost(raceHost.ctx)
const raceRoute = raceHost.routes[0]
const pendingRace = call(raceRoute, makeReq('/dsh-localdesk/state'))
const raceOff = await call(raceRoute, makeReq('/dsh-localdesk/settings', 'POST', JSON.stringify({ source: 'antigravity', enabled: false })))
const raceState = JSON.parse((await call(raceRoute, makeReq('/dsh-localdesk/state'))).body)
check(
  'state after a settings write is fresh',
  raceOff.statusCode === 200 && raceState.settings?.sources?.antigravity === false,
  JSON.stringify({ off: raceOff.statusCode, settings: raceState.settings }),
)
await pendingRace
await call(raceRoute, makeReq('/dsh-localdesk/settings', 'POST', JSON.stringify({ source: 'antigravity', enabled: true })))

const appBad = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'app', app: 'Terminal' })))
check('unlisted app rejected', appBad.statusCode === 400, appBad.body)
const urlOk = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'url', url: 'https://example.com/x' })))
check('https url opens', urlOk.statusCode === 200, urlOk.body)
const urlBad = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'url', url: 'javascript:alert(1)' })))
check('non-http url rejected', urlBad.statusCode === 400, urlBad.body)
const codexUrl = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'url', url: 'codex://threads/thread-active' })))
check('codex thread url opens', codexUrl.statusCode === 200 && host.subprocess.spawned.some((argv) => argv.includes('codex://threads/thread-active')), codexUrl.body)
const hostedUrl = 'codex://threads/thread-active?hostId=chatgpt%3Aacct%3Auser'
const codexHostedUrl = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'url', url: hostedUrl })))
check('codex hostId url opens', codexHostedUrl.statusCode === 200 && host.subprocess.spawned.some((argv) => argv.includes(hostedUrl)), codexHostedUrl.body)
for (const badUrl of [
  'codex://threads/thread-active#frag',
  'codex://threads/thread-active?hostId=a&prompt=b',
  'codex://threads/thread-active?prompt=hi',
  'demo-app://threads/demo-1?send=true',
  'demo-app://threads/demo-1#frag',
  'file:///tmp/secret',
]) {
  const rejected = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', JSON.stringify({ kind: 'url', url: badUrl })))
  check('custom url rejected: ' + badUrl, rejected.statusCode === 400, rejected.body)
}
const openGet = await call(openRoute, makeReq('/dsh-localdesk/open', 'GET'))
check('open rejects GET', openGet.statusCode === 405, String(openGet.statusCode))
const openBadBody = await call(openRoute, makeReq('/dsh-localdesk/open', 'POST', 'not json'))
check('open rejects bad body', openBadBody.statusCode === 400, openBadBody.body)
const statePost = await call(openRoute, makeReq('/dsh-localdesk/state', 'POST', '{}'))
check('state rejects POST', statePost.statusCode === 405, String(statePost.statusCode))
const unknown = await call(openRoute, makeReq('/dsh-localdesk/nope'))
check('unknown path 404', unknown.statusCode === 404, String(unknown.statusCode))

const rejecting = makeHostContext({ reject: 403 })
applyHost(rejecting.ctx)
const denied = await call(rejecting.routes[0], makeReq('/dsh-localdesk/state'))
check('untrusted request rejected', denied.statusCode === 403, String(denied.statusCode))

/* -------------------------------------------------------------- client checks */

console.log('\nClient half')

const dictionaries = new Map()
const registrations = []
const opened = []
const panels = []
const fetches = []
globalThis.fetch = async (url, init) => {
  fetches.push({ url, body: init?.body })
  return { ok: true, async json() { return {} } }
}

const ReactState = { queue: [] }
const effectFns = []
const windowListeners = new Map()
const ReactStub = {
  createElement(type, props, ...children) {
    const merged = props ? { ...props } : {}
    const kids = children.length === 0 ? undefined : children.length === 1 ? children[0] : children
    if (merged.children === undefined && kids !== undefined) merged.children = kids
    return { type, props: merged }
  },
  useState(initial) {
    const override = ReactState.queue.shift()
    return [override === undefined ? initial : override, () => {}]
  },
  useEffect(fn) {
    effectFns.push(fn)
  },
  useCallback(fn) {
    return fn
  },
  useRef(initial) {
    return { current: initial ?? null }
  },
}

const slotCtx = {
  effect(fn) {
    fn()
    return () => {}
  },
  get(name) {
    if (name === 'uiWorkspace') {
      return {
        openSession(target) {
          opened.push(target)
        },
      }
    }
    if (name === 'layout') {
      return {
        selectPanel(panel) {
          panels.push(panel)
        },
      }
    }
    return undefined
  },
  locale: {
    getLocale: () => ({ id: 'zh', locales: [{ id: 'zh' }, { id: 'en' }] }),
    subscribe: () => () => {},
    register(ns, id, dict) {
      dictionaries.set(`${ns}:${id}`, dict)
      return () => {}
    },
    bind: (ns) => (key) => dictionaries.get(`${ns}:zh`)?.[key] ?? key,
  },
  slots: {
    inject(key, callback) {
      callback()
      return () => {}
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
}

let clientSpec
globalThis.window = {
  __ModuleLoader__: { load(spec) { clientSpec = spec } },
  addEventListener(type, fn) { windowListeners.set(type, fn) },
  removeEventListener(type) { windowListeners.delete(type) },
  setTimeout() { return 0 },
  clearTimeout() {},
}
globalThis.document = {
  documentElement: { classList: { add() {}, remove() {} } },
  hasFocus: () => true,
  hidden: false,
}
await import(pathToFileURL(ROOT + 'client.js').href)
check('client module registers itself', Boolean(clientSpec))
check('client id matches package', clientSpec?.id === 'dsh-localdesk', clientSpec?.id)

const clientModule = clientSpec.factory((name) => {
  if (name === 'react') return ReactStub
  throw new Error('unexpected require: ' + name)
})
clientModule.apply(slotCtx)

const clientSource = fs.readFileSync(ROOT + 'client.js', 'utf8')
const keySet = (block) => new Set([...block.matchAll(/^\s{6}(\w+):/gm)].map((match) => match[1]))
const enKeys = keySet(clientSource.match(/const EN = \{([\s\S]*?)\n    \}/)[1])
const zhKeys = keySet(clientSource.match(/const ZH = \{([\s\S]*?)\n    \}/)[1])
const usedKeys = new Set([...clientSource.matchAll(/(?<![A-Za-z_])t\('([^']+)'\)/g)].map((match) => match[1]))
check(
  'every used i18n key exists in both dictionaries',
  [...usedKeys].every((key) => enKeys.has(key) && zhKeys.has(key)),
  [...usedKeys].filter((key) => !enKeys.has(key) || !zhKeys.has(key)).join(','),
)
check('EN and ZH key sets match', enKeys.size === zhKeys.size && [...enKeys].every((key) => zhKeys.has(key)), `${enKeys.size}/${zhKeys.size}`)

const panellist = registrations.find((entry) => entry.options.name === 'sidebar.panellist')
const main = registrations.find((entry) => entry.options.name === 'main')
const overlay = registrations.find((entry) => entry.options.name === 'shell.overlay')
check('panellist registration', panellist?.options.id === 'localdesk' && panellist.options.order === 7, JSON.stringify(panellist?.options))
check('panellist label localizes', panellist?.options.label?.() === '我的工作台', panellist?.options.label?.())
check('main registration', main?.options.key === 'localdesk', JSON.stringify(main?.options))
check('bridge registration', overlay?.options.id === 'localdesk-bridge' && overlay.options.order === 5, JSON.stringify(overlay?.options))

function text(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return out
  }
  if (Array.isArray(node)) {
    for (const child of node) text(child, out)
    return out
  }
  if (node.props) text(node.props.children, out)
  return out
}

function collect(node, predicate, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) {
    for (const child of node) collect(child, predicate, out)
    return out
  }
  if (typeof node !== 'object') return out
  if (predicate(node)) out.push(node)
  if (node.props) collect(node.props.children, predicate, out)
  return out
}

function render(data, options = {}) {
  ReactState.queue = [
    undefined,
    { status: 'ready', data, error: null, at: now },
    undefined,
    undefined,
    options.query,
    options.filter,
    options.showSources,
  ]
  const element = main.component({ ctx: slotCtx })
  return element.type(element.props)
}

function exercisePanelFocus(data) {
  ReactState.queue = [
    undefined,
    { status: 'ready', data, error: null, at: now },
    undefined,
    undefined,
    undefined,
    undefined,
  ]
  effectFns.length = 0
  windowListeners.clear()
  const element = main.component({ ctx: slotCtx })
  element.type(element.props)
  const cleanups = []
  for (const fn of effectFns) {
    const cleanup = fn()
    if (typeof cleanup === 'function') cleanups.push(cleanup)
  }
  const focus = windowListeners.get('focus')
  let failure
  try {
    focus?.()
  } catch (error) {
    failure = error
  }
  for (const cleanup of cleanups) {
    try { cleanup() } catch {}
  }
  return { hasFocus: typeof focus === 'function', failure }
}

const rendered = text(render(state))
check('observed completion is labelled', text(render(claudeDone)).some((line) => line.includes('观察到完成')), text(render(claudeDone)).join('|'))
const pinnedUiItem = {
  ...jobItems.find((item) => item.title === 'pnpm build'),
  pinned: true,
  summary: 'exit code: 1',
}
const pinnedUiState = {
  ...state,
  stats: { ...state.stats, pinned: 1 },
  sections: [{ id: 'dsh:job', source: 'dsh', kind: 'job', items: [pinnedUiItem] }],
}
const pinnedRender = render(pinnedUiState)
check('pinned items get a top section', collect(pinnedRender, (node) => String(node.props?.className ?? '').includes('md-pinned')).length > 0)
check('pinned summary is rendered', text(pinnedRender).some((line) => line.includes('exit code: 1')))
check('pinned rows are not duplicated in their group', text(pinnedRender).filter((line) => line.includes('pnpm build')).length === 1)
const waitingUiItem = {
  id: 'dsh:session:waiting-ui',
  source: 'dsh',
  kind: 'session',
  title: 'Waiting session',
  subtitle: '/tmp/waiting',
  status: 'waiting',
  waitingOnMe: true,
  waitingKind: 'question',
  waitingCount: 1,
  summary: 'Apply the migration?',
  changedAt: now,
  ownerId: 'dsh:session:waiting-ui',
  ownerTitle: 'Waiting session',
  ownerKind: 'session',
}
const waitingUiState = {
  ...state,
  stats: { ...state.stats, waiting: 1 },
  sections: [{ id: 'dsh:session', source: 'dsh', kind: 'session', items: [waitingUiItem] }],
}
const waitingRender = render(waitingUiState)
check('waiting group header is highlighted', collect(waitingRender, (node) => String(node.props?.className ?? '').includes('md-cardhead--waiting')).length > 0)
check('waiting group header carries the summary', text(waitingRender).some((line) => line.includes('Apply the migration?')))
const snoozedHeadState = {
  ...state,
  stats: { ...state.stats, waiting: 1, snoozed: 1 },
  sections: [{ id: 'dsh:session', source: 'dsh', kind: 'session', items: [{ ...waitingUiItem, snoozed: true, snoozedUntil: now + 600000 }] }],
}
const snoozedHeadRender = render(snoozedHeadState, { filter: 'snoozed' })
check('snoozed group header offers restore', text(snoozedHeadRender).some((line) => line.includes('已延迟')) && text(snoozedHeadRender).some((line) => line.includes('立即恢复')))
const idleHeadState = {
  ...state,
  stats: { ...state.stats, waiting: 0 },
  sections: [{ id: 'dsh:session', source: 'dsh', kind: 'session', items: [{ ...waitingUiItem, status: 'idle', waitingOnMe: false, waitingKind: undefined, waitingCount: undefined, needsReview: false, summary: 'idle internal summary' }] }],
}
check('idle group header does not show a summary', !text(render(idleHeadState)).some((line) => line.includes('idle internal summary')))
const pinnedHeadItem = { ...waitingUiItem, pinned: true, needsReview: true, status: 'done', summary: 'Pinned head' }
const pinnedHeadChild = { ...jobItems.find((item) => item.title === 'pnpm build'), needsReview: false, ownerId: pinnedHeadItem.id, ownerTitle: pinnedHeadItem.title }
const pinnedHeadState = {
  ...state,
  stats: { ...state.stats, pinned: 1, review: 1 },
  sections: [{ id: 'dsh:session', source: 'dsh', kind: 'session', items: [pinnedHeadItem, pinnedHeadChild] }],
}
const pinnedHeadRender = render(pinnedHeadState)
check('pinned group head actions are not duplicated', text(pinnedHeadRender).filter((line) => line.includes('取消置顶')).length === 1, text(pinnedHeadRender).join('|'))
check('pinned group head review button is not duplicated', collect(pinnedHeadRender, (node) => String(node.props?.className ?? '').includes('md-reviewbtn')).length === 1, JSON.stringify(collect(pinnedHeadRender, (node) => String(node.props?.className ?? '').includes('md-reviewbtn')).length))
const snoozedUiItem = { ...jobItems.find((item) => item.title === 'pnpm build'), snoozed: true, snoozedUntil: now + 600000 }
const snoozedUiState = {
  ...state,
  stats: { ...state.stats, review: 0, snoozed: 1 },
  sections: [{ id: 'dsh:job', source: 'dsh', kind: 'job', items: [snoozedUiItem] }],
}
check('snoozed rows are hidden from All', !text(render(snoozedUiState)).some((line) => line.includes('pnpm build')))
const snoozedRender = render(snoozedUiState, { filter: 'snoozed' })
check('snoozed filter reveals the row', text(snoozedRender).some((line) => line.includes('pnpm build')))
check('snoozed filter shows its count', text(snoozedRender).some((line) => line.includes('稍后提醒 1')))
const reviewHeaderState = {
  ...state,
  sections: [
    ...state.sections,
    {
      id: 'antigravity:antigravity',
      source: 'antigravity',
      kind: 'antigravity',
      items: [{
        id: 'antigravity:antigravity:review-header',
        source: 'antigravity',
        kind: 'antigravity',
        title: 'Review header fixture',
        status: 'done',
        needsReview: true,
        reviewRank: 0,
        observedCompletion: true,
        changedAt: now,
        ownerId: 'antigravity:antigravity:review-header',
        ownerTitle: 'Review header fixture',
        ownerKind: 'antigravity',
      }],
    },
  ],
}
const reviewHeaders = collect(render(reviewHeaderState), (node) => String(node.props?.className ?? '').includes('md-cardhead--review'))
check('a reviewable group header is highlighted', reviewHeaders.length > 0, JSON.stringify(reviewHeaders.length))
check('reviewed observed completion drops the observed label', !text(render(afterCompletionMark)).some((line) => line.includes('观察到完成')))
check('panel renders title', rendered.includes('我的工作台'), rendered.slice(0, 3).join('|'))
check('no stale-host banner when versions match', !rendered.includes('Host 端版本比页面旧'))
const focusResult = exercisePanelFocus(state)
check('panel focus does not throw', focusResult.hasFocus && !focusResult.failure, String(focusResult.failure))

const changedLineCount = rendered.filter((line) => line === '有变动').length
check('changed rows render 有变动', changedLineCount >= 2 && !rendered.includes('未知'), JSON.stringify({ changedLineCount }))

const staleHostText = text(render({ ...state, version: '0.0.9' }))
check('stale-host banner when versions differ', staleHostText.some((line) => line.includes('Host 端版本比页面旧') && line.includes('0.0.9')))
check(
  'section titles localized',
  ['会话', '后台作业', '定时任务', '目标', '团队任务', 'Codex 会话', '微信渠道', '应用数据变动', '本机应用'].every((label) => rendered.includes(label)),
)
check('stats localized', rendered.includes('待 review') && rendered.includes('执行中') && rendered.includes('源'))
check('row content rendered', rendered.some((line) => line.includes('pnpm -r test')))
check('grouped view renders project and machine labels', rendered.includes('项目') && rendered.includes('本机'))
check('open failure notice absent initially', !rendered.includes('打不开目标'))

const clickable = collect(render(state), (node) => node.props?.role === 'button')
check('clickable rows found', clickable.length >= 6, String(clickable.length))
opened.length = 0
fetches.length = 0
for (const node of clickable) node.props.onClick()
check('dsh rows open sessions', opened.includes('sess-alpha-0001'), JSON.stringify(opened))
check('app rows call open route', fetches.some((entry) => entry.url === '/dsh-localdesk/open' && String(entry.body).includes('DeepSeek Harness')), JSON.stringify(fetches))

const processRows = collect(render(state), (node) => node.props?.role === 'button' && String(node.props.title ?? '').includes('pid'))
check('process rows carry pid meta', processRows.length >= 1)

const queryText = text(render(state, { query: 'project-x' }))
check('search narrows to matching items', queryText.some((line) => line.includes('project-x')) && !queryText.some((line) => line.includes('pnpm -r test')))
check('search keeps the matched section title', queryText.includes('Codex 会话'))
const runningText = text(render(state, { filter: 'running' }))
check('running filter hides waiting items', runningText.includes('写 Host 汇总路由') && !runningText.includes('补空状态'))
const hiddenState = {
  ...state,
  sections: state.sections.map((section) => (section.id === 'dsh:session' ? { ...section, hidden: 1 } : section)),
}
check('hidden counter shows without a filter', text(render(hiddenState)).includes('+1 条未显示'))
check('hidden counter is suppressed while filtering', !text(render(hiddenState, { filter: 'running' })).includes('+1'))

const noMatchText = text(render(state, { query: 'zzz-no-such-thing' }))
check('no-match state renders', noMatchText.includes('没有匹配的条目'))

const emptyState = {
  generatedAt: now,
  now,
  stats: { items: 0, running: 0, waiting: 0, changed: 0, sourcesOk: 2, sourcesTotal: 2 },
  sources: [],
  sections: [],
}
check('empty state renders', text(render(emptyState)).includes('本机现在没有在跑的东西'))

const failedState = render({ ...emptyState, stats: { ...emptyState.stats }, sources: [] })
check('empty state does not throw', Boolean(failedState))

ReactState.queue = [undefined, { status: 'failed', data: null, error: 'HTTP 401', at: 0 }, undefined, undefined]
const failedElement = main.component({ ctx: slotCtx })
const failedText = text(failedElement.type(failedElement.props))
check('failure state renders', failedText.some((line) => line.includes('HTTP 401')))

const historyItem = {
  ...jobItems.find((item) => item.title === 'pnpm build'),
  needsReview: false,
  reviewed: Date.now() - 1000,
  status: 'done',
  changedAt: Date.now() - 1000,
  title: 'reviewed history item',
}
const historyState = {
  ...state,
  stats: { ...state.stats, review: 0 },
  sections: [{ id: 'dsh:job', source: 'dsh', kind: 'job', items: [historyItem] }],
}
check('history filter lists reviewed work', text(render(historyState, { filter: 'history' })).some((line) => line.includes('reviewed history item')))
check('history filter is not the review queue', !text(render(historyState, { filter: 'review' })).some((line) => line.includes('reviewed history item')))
const olderHistory = { ...historyItem, id: 'dsh:job:older', title: 'older history item', changedAt: Date.now() - 5000 }
const historySorted = render({ ...historyState, sections: [{ id: 'dsh:job', source: 'dsh', kind: 'job', items: [olderHistory, historyItem] }] }, { filter: 'history' })
const historyText = text(historySorted)
check('history is newest first', historyText.findIndex((line) => line.includes('reviewed history item')) < historyText.findIndex((line) => line.includes('older history item')), historyText.join('|'))
const emptyHistoryRender = render({ ...historyState, sections: [] }, { filter: 'history' })
check('empty history has no card', collect(emptyHistoryRender, (node) => node.props?.className === 'md-cardtitle' && text(node).join('') === '已做完').length === 0)

/* ---------------------------------------------------------------- bridge */

function renderBridge(data) {
  ReactState.queue = [{ status: 'ready', data, error: null, at: now }, 0]
  effectFns.length = 0
  const element = overlay.component({ ctx: slotCtx })
  const rendered = element.type(element.props)
  for (const effect of effectFns) effect()
  effectFns.length = 0
  return rendered
}

const bridgeSession = renderBridge({
  ...state,
  openRequest: { type: 'open-session', sessionId: 'sess-alpha-0001', at: now },
})
check('bridge renders nothing', bridgeSession === null)
check('bridge opens a requested session', opened.includes('sess-alpha-0001'), JSON.stringify(opened))
panels.length = 0
renderBridge({ ...state, openRequest: { type: 'open-desk', at: now } })
check('bridge opens the desk panel', panels.includes('localdesk'), JSON.stringify(panels))
check('bridge ignores a missing request', renderBridge({ ...state, openRequest: null }) === null)

/* ---------------------------------------------------------------- cleanup */

fs.rmSync(HOME, { recursive: true, force: true })

/* ---------------------------------------------------------------- report */

console.log('')
if (failures.length > 0) {
  console.log('FAILED: ' + failures.length + ' check(s)')
  process.exitCode = 1
} else {
  console.log('All probe checks passed.')
}
