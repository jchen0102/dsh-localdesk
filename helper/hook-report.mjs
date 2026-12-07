#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { EVENTS_DIR } from '../lib/paths.js'

function text(value) {
  return typeof value === 'string' ? value : undefined
}

function mapEvent(source, name) {
  const value = String(name ?? '').toLowerCase()
  if (!value) return null
  if (source === 'claude') {
    if (value.includes('permissionrequest')) return { state: 'waiting', waitingKind: 'approval' }
    if (value.includes('notification')) return { state: 'waiting', waitingKind: 'input' }
    if (value.includes('userpromptsubmit') || value.includes('pretooluse') || value.includes('posttooluse')) return { state: 'running' }
    if (value === 'stop' || value.endsWith('stop')) return { state: 'done' }
  }
  if (source === 'codex') {
    if (value.includes('permissionrequest')) return { state: 'waiting', waitingKind: 'approval' }
    if (value.includes('pretooluse') || value.includes('userpromptsubmit')) return { state: 'running' }
    if (value === 'stop' || value.includes('agent-turn-complete')) return { state: 'done' }
  }
  if (source === 'cursor') {
    if (value.includes('beforeshellexecution') || value.includes('beforesubmitprompt')) return { state: 'running' }
    if (value === 'stop' || value.endsWith('stop')) return { state: 'done' }
  }
  if (source === 'gemini') {
    if (value.includes('notification')) return { state: 'waiting', waitingKind: 'input' }
    if (value.includes('beforetool') || value.includes('beforeagent')) return { state: 'running' }
    if (value.includes('afteragent') || value.includes('sessionend')) return { state: 'done' }
  }
  return null
}

function safeName(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80) || 'default'
}

function main() {
  const source = String(process.argv[2] ?? '').toLowerCase()
  if (!['claude', 'codex', 'cursor', 'gemini'].includes(source)) return
  let raw = ''
  if (!process.stdin.isTTY) {
    try {
      raw = fs.readFileSync(0, 'utf8')
    } catch {}
  }
  if (!raw.trim()) {
    const candidates = process.argv.slice(3).filter((value) => value !== source && value !== '--dsh-localdesk-hook')
    const last = candidates[candidates.length - 1]
    if (last) raw = last
  }
  if (!raw.trim()) return
  let payload
  try {
    payload = JSON.parse(raw)
  } catch {
    return
  }
  const name = payload.hook_event_name ?? payload.hookEventName ?? payload.event_name ?? payload.eventName ?? payload.event ?? payload.type
  const mapped = mapEvent(source, name)
  if (!mapped) return
  const sessionId = String(
    payload.session_id ?? payload.sessionId ?? payload.thread_id ?? payload.threadId ?? payload['thread-id'] ?? payload['session-id'] ?? payload.conversation_id ?? payload.conversationId ?? payload.id ?? 'default',
  )
  const summary = text(payload.last_assistant_message ?? payload.lastAssistantMessage ?? payload['last-assistant-message'] ?? payload.summary ?? payload.message ?? payload.prompt)
  const cwd = text(payload.cwd ?? payload.working_directory ?? payload.workingDirectory)
  const title = text(payload.title ?? payload.name)
  const event = {
    v: 1,
    source,
    sessionId,
    state: mapped.state,
    at: Date.now(),
    ...(mapped.waitingKind ? { waitingKind: mapped.waitingKind } : {}),
    ...(text(payload.tool ?? payload.tool_name ?? payload.toolName) ? { tool: text(payload.tool ?? payload.tool_name ?? payload.toolName) } : {}),
    ...(summary ? { summary } : {}),
    ...(cwd ? { cwd } : {}),
    ...(title ? { title } : {}),
  }
  fs.mkdirSync(EVENTS_DIR, { recursive: true, mode: 0o700 })
  const file = path.join(EVENTS_DIR, `${source}-${safeName(sessionId)}.json`)
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(event), { mode: 0o600 })
  fs.renameSync(tmp, file)
}

try {
  main()
} catch {}
process.exitCode = 0
