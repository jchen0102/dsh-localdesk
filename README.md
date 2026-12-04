# dsh-localdesk

A local task radar for DSH and other coding harnesses: what is executing, what is waiting on you, and what finished but you have not reviewed yet.

![My desk: task groups, review queue and the three numbers](assets/hero.png)

The desk is grouped by **task**, not by source: a DSH Session is the group and uses its own short title, and its jobs, goals, team tasks and schedules are rows under it. MyFlicker sessions group by workspace, Codex and Claude Code by project; files and processes fall into "This machine".

## What it shows

| Section | Source | Per row |
| --- | --- | --- |
| DSH sessions | live Agents + each Session's own log | DSH's own short title, else goal/objective, else `cwd · time`; model, turn, last activity; click to open |
| Background jobs | `jobs` registry events (all owners) | action extracted from the command (for a shell loop, the last tool invocation), owner Session, progress, output size |
| Scheduled tasks | `schedule.catalog()` | title, timing, next run, target Session |
| Goals | `goals.get(agent)` | objective, phase, rounds |
| Team tasks | `agentTeams.listTasks(agent)` | subject, status, owner, blocked |
| Codex | `~/.codex/sqlite/codex.db` (active turns + recent catalog) and `~/.codex/sessions/**/rollout-*.jsonl` (head + tail) | catalog title or first user message, project, active turn, events, CLI version, provider; local/active non-chatgpt threads open `codex://threads/<id>`; true non-chatgpt remote hosts add `?hostId=`; chatgpt threads fall back to the ChatGPT app |
| Antigravity | `~/.gemini/antigravity/conversation_summaries.db` with WAL/SHM (read from a private temporary copy) | titled conversations only; untitled idle runs hidden, steps, `RUNNING`/`IDLE` |
| Claude Code | `~/.claude/projects/**/*.jsonl` (head) | first user message as title, project, recent-write activity |
| MyFlicker | `~/.myflicker/sessions` including `deepseek-harness-session/` | first user message per session, grouped by workspace; last write; click to open the exact `myflicker://threads/<id>` |
| Kim | `mycli kim sessions` (metadata only) | unread conversations, unread count, last activity |
| WeChat channel | DSH's own `~/.dsh/channel-wechat/peer-sessions.json` | peer, linked Session; click to open |
| App data | mtimes under `.cursor` (and `.claude` only when the Claude adapter is absent) | which app data changed, when, which child moved |
| Local apps | allowlisted `pgrep` | app name, matching processes; click to bring it forward |

The generic Application Support discovery source was removed in 0.11.0: it could only prove that an app wrote a file, not that it had a task. Harness coverage is explicit instead — the Sources panel lists DSH, Codex, Antigravity, Claude Code, MyFlicker and Cursor with **detected / adapted / enabled** state.

## The three numbers

- **To review** — task outcomes, inside the last 72 hours and after the first install, until you tick ✓ or press **Mark all reviewed**. Task outcomes are completed goals and Team tasks, external Harness runs observed going `running → idle`, and the latest **failed** shell job per Session + semantic command. Successful and killed jobs never enter the queue. Stored in the plugin's own `reviewed.json` (0600, 30-day TTL).
- **Waiting on me** — DSH approvals and open questions (read from the session log / `userQuestions` projection), Kim unread conversations, blocked goals and waiting team tasks. DSH waits rank above review, and a live turn blocked on you is never snoozed.
- **Executing** — real execution state from DSH sessions/jobs/goals/team tasks, the Codex `task_started` marker, Antigravity's run status, Claude Code's recent writes. Process rows do not count here.
- **Row summary** — one line (≤60 chars) from the latest assistant message / question / failed exit detail; Antigravity has no safe summary field, so it stays blank. Kim and WeChat message bodies are never read.

### Pin, snooze, and mute

- **Pin** any task row except `files` / `process`; up to three pinned items move to a top section and out of their original group.
- **Snooze** review/waiting items for 30 minutes, 2 hours, or tomorrow 09:00 local time. Snoozed items leave the capsule and red-dot counts, and are visible only through the **Snoozed** filter, whose label carries the count. New activity clears the snooze automatically. A DSH approval/question cannot be snoozed.
- Pin and snooze override each other.
- **Mute** a Kim conversation from its row; it disappears from counts and the desk. The Sources panel lists muted conversations and can unmute them even while they are offline.
- Persisted in `attention.json` (pins, snoozes, `missingSince`) and `settings.json` (`kimMuted`), both 0600 and atomic.

### What counts as a completed Harness task

The Host only records completions it actually observed while running (three-second scan, 30-second maximum gap). On startup it seeds the current statuses but does not turn pre-existing idle items into completions. A completion disappears if the item starts running again; a reviewed completion immediately reverts to the source's own idle status.

- Antigravity, Claude Code, Codex and MyFlicker: `running → idle/changed`
- DSH Sessions without a goal and not subagents: `running → idle` for at least 30 seconds
- Persisted in `completions.json` (0600) so an observed completion survives a Host restart; history is never backfilled
- Codex no longer becomes `done` just because it is 24 hours old

## Layout

The Host half is split into small read-only modules:

- `index.js` — source registry, state budget, snapshot and HTTP routes.
- `lib/paths.js` — the `DSH_LOCALDESK_HOME` seam and every source/cache path.
- `lib/util.js` — shared pure readers, clipping, summaries and subprocess helper.
- `lib/attention.js` — review/pin/snooze rules and `reviewed.json` / `attention.json`.
- `lib/completions.js` — the observed completion state machine and `completions.json`.
- `lib/sources/*.js` — one read-only scan module per source; `index.js` assembles their probes/scans into the source registry.
- `test/probe.mjs` runs both halves against fixtures and a fake Cordis context: `node test/probe.mjs` (237 checks). The Host reports its version through `/state`; a newer page asks for a restart instead of silently showing an older source set.

## Where it lives

- Sidebar entry **My desk** (「我的工作台」) and its main panel.
- A no-visual `DeskBridge` overlay that refreshes on window focus and executes `open-session` / `open-desk` requests from the desktop capsule.
- Routes behind the app's connection trust:
  - `GET /dsh-localdesk/state`
  - `POST /dsh-localdesk/open` (allowlisted app or `http(s)` URL, never a shell string)
  - `POST /dsh-localdesk/settings` (`source`, `enabled`)
  - `POST /dsh-localdesk/review` (`id`, or `{ all: true }`)

## Boundaries

- **Metadata only**: titles, states, timestamps, counts. Message bodies are not read.
- **Writes stay in the plugin's own cache**: `status.json`, `settings.json`, `reviewed.json`, `completions.json`, `attention.json`, `open-request`, and the helper's `actions/` inbox. No Session event is appended and no other app's state changes.
- **Kim** is read through `mycli kim sessions` only (titles, unread counts, last activity); no `history`/`query`, no SQLCipher access.
- **Antigravity** is read through a fixed read-only `sqlite3` query against `conversation_summaries.db`.
- Plugin subprocesses are not sandboxed by DSH, so every command is fixed-argv and allowlisted.
- External sources scan concurrently with a cap of four; DSH scans synchronously before them.
- A failing source is isolated: its card shows an error, the rest of the desk keeps rendering.

## Filtering

The desk has a search box (title, path, owner, meta, tags) and status chips (All / Running / Waiting / Changed / To review / Snoozed / 已做完). Filtering is client-side: the summary above stays global, section counts show what survived the filter, and an empty result says so instead of hiding the page.

## Desktop capsule

![Desktop capsule with 等我, 待 review and 执行中](assets/capsule.png)

The external helper stays above every Space and never disappears when DSH is
frontmost. Click it (or drag by <=4px) to open a 390px card showing only 等我,
待 review and 执行中. The card writes file actions for review/open; the Host
consumes them through `actions/`, and the workbench keeps the historical
`已做完` view.

## Source switches

The panel's **Sources** button turns any source except DSH on or off. Choices persist in `~/Library/Application Support/dsh-localdesk/settings.json` (0600) and apply without restarting the plugin. Chat sources (Kim, WeChat) are enabled by default and can be switched off; disabling a source removes its rows, its counts and its snapshot entries.

## Compatibility

- Requires Node `^22.19.0 || >=24.0.0` (the DSH app runtime).
- Hard dependencies: `webServer`, `connection`, `agents`. Without them the plugin does not activate.
- Optional services: `jobs`, `schedule`, `goals`, `agentTeams`, `subprocess`. A profile that lacks one degrades per source; every other source keeps working.
- Optional tools: `mycli` for Kim (source absent without it), `sqlite3` for Antigravity, the Swift helper for the desktop capsule; ChatGPT.app for the `/open` shortcut.

## Install

Install `dsh-localdesk` from npm: in DSH open **Plugins → Add plugin**, enter `dsh-localdesk`, then enable the bundle. For development, install this directory instead:

```bash
# from the repository root
# DSH → Plugins → Add plugin → the absolute path of this directory
```

Package page: https://www.npmjs.com/package/dsh-localdesk

## License

MIT
