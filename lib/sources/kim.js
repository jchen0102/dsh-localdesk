import { KIM_CACHE_MS, MYCLI } from '../paths.js'
import { cleanMeta, runAllowlisted } from '../util.js'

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

export async function refreshKim(ctx, signal) {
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


export function scanKim(muted) {
  return kimCache.items.filter((item) => {
    const id = `kim:kim:${item.key}`
    return !muted.some((entry) => entry.id === id || entry.id === item.key || entry.title === item.key)
  })
}
