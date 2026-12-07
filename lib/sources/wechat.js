import fs from 'node:fs'
import path from 'node:path'
import { CHANNEL_ROOT } from '../paths.js'
import { cleanMeta, clip, displayPath, shortId } from '../util.js'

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
export function scanWechat(now) {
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

