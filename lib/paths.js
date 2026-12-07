import os from 'node:os'
import path from 'node:path'

/** Home seam shared by every filesystem source and cache writer. */
export const HOME = process.env.DSH_LOCALDESK_HOME || os.homedir()

export const CODEX_ROOT = path.join(HOME, '.codex', 'sessions')
export const CODEX_DB = path.join(HOME, '.codex', 'sqlite', 'codex.db')
export const CHANNEL_ROOT = path.join(HOME, '.dsh', 'channel-wechat')
export const ANTIGRAVITY_DB = path.join(HOME, '.gemini', 'antigravity', 'conversation_summaries.db')
export const CLAUDE_ROOT = path.join(HOME, '.claude', 'projects')
export const CURSOR_ROOT = path.join(HOME, 'Library', 'Application Support', 'Cursor')
export const CURSOR_PROJECTS = path.join(HOME, '.cursor', 'projects')
export const GEMINI_TMP = path.join(HOME, '.gemini', 'tmp')
export const APP_SUPPORT = path.join(HOME, 'Library', 'Application Support')
export const SNAPSHOT_DIR = path.join(APP_SUPPORT, 'dsh-localdesk')
export const SNAPSHOT_FILE = path.join(SNAPSHOT_DIR, 'status.json')
export const SETTINGS_FILE = path.join(SNAPSHOT_DIR, 'settings.json')
export const OPEN_REQUEST_FILE = path.join(SNAPSHOT_DIR, 'open-request')
export const ACTIONS_DIR = path.join(SNAPSHOT_DIR, 'actions')
export const EVENTS_DIR = path.join(SNAPSHOT_DIR, 'events')
export const ANTIGRAVITY_COPY = path.join(SNAPSHOT_DIR, 'antigravity-summaries.db')

export const CLAUDE_FILES = 12
export const CLAUDE_HEAD_BYTES = 128 * 1024
export const CLAUDE_TAIL_BYTES = 64 * 1024
export const SOURCE_IDS = ['dsh', 'codex', 'antigravity', 'claude', 'cursor', 'opencode', 'gemini', 'wechat', 'files', 'process']
export const SNAPSHOT_ITEMS = 40
export const CURSOR_FILES = 12
export const CURSOR_HEAD_BYTES = 128 * 1024
export const CURSOR_TAIL_BYTES = 128 * 1024

export const GEMINI_FILES = 12
export const GEMINI_HEAD_BYTES = 256 * 1024
export const GEMINI_TAIL_BYTES = 128 * 1024

export const OPENCODE_CACHE_MS = 3_000
export const OPENCODE_DBS = [
  process.env.OPENCODE_DB,
  process.env.XDG_DATA_HOME ? path.join(process.env.XDG_DATA_HOME, 'opencode', 'opencode.db') : undefined,
  path.join(HOME, '.local', 'share', 'opencode', 'opencode.db'),
  path.join(HOME, 'Library', 'Application Support', 'opencode', 'opencode.db'),
].filter((value) => typeof value === 'string' && value.length > 0)

export const CODEX_FILES = 12
export const CODEX_CATALOG_LIMIT = 16
export const CODEX_TAIL_BYTES = 262144
export const CODEX_HEAD_BYTES = 262144

export const ANTIGRAVITY_QUERY =
  'select conversation_id, title, last_modified_time, status, agent_name, step_count, workspace_uris from conversation_summaries order by last_modified_time desc limit 24;'

export const HARNESSES = [
  { id: 'dsh', label: 'DSH', adapted: true, path: null },
  { id: 'codex', label: 'Codex', adapted: true, path: CODEX_DB },
  { id: 'antigravity', label: 'Antigravity', adapted: true, path: ANTIGRAVITY_DB },
  { id: 'claude', label: 'Claude Code', adapted: true, path: CLAUDE_ROOT },
  { id: 'cursor', label: 'Cursor', adapted: true, path: CURSOR_PROJECTS },
  { id: 'opencode', label: 'OpenCode', adapted: true, path: OPENCODE_DBS[0] ?? path.join(HOME, '.local', 'share', 'opencode', 'opencode.db') },
  { id: 'gemini', label: 'Gemini CLI', adapted: true, path: GEMINI_TMP },
]

export const FILE_TARGETS = [
  { id: 'claude', label: 'Claude Code', root: path.join(HOME, '.claude'), children: ['sessions', 'projects'] },
  { id: 'cursor', label: 'Cursor', root: path.join(HOME, '.cursor'), children: ['projects', 'agents'] },
]

export const PROCESS_TARGETS = [
  { name: 'DeepSeek Harness', pattern: 'DeepSeek Harness.app', bundle: 'DeepSeek Harness' },
  { name: 'WeChat', pattern: 'WeChat.app', bundle: 'WeChat' },
  { name: 'ChatGPT', pattern: 'ChatGPT.app', bundle: 'ChatGPT', scan: false },
  { name: 'Cursor', pattern: 'Cursor.app', bundle: 'Cursor', scan: false },
  { name: 'Antigravity', pattern: 'Antigravity.app', bundle: 'Antigravity', scan: false },
]
