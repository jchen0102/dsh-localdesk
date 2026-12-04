# Changelog

All notable changes to this package. Format follows [Keep a Changelog](https://keepachangelog.com/), versions follow SemVer.

## 0.17.2 - 2026-12-04

### Added

- Session-level deep links for external harnesses:
  - MyFlicker rows open `myflicker://threads/<sessionId>`.
  - Codex routing follows the app's real capability: `chatgpt` source/host threads fall back to opening ChatGPT; `local` or empty-host vscode/active threads open `codex://threads/<id>`; only true non-chatgpt remote hosts append `?hostId=<encoded host_id>`. Malformed keys keep the safest fallback.
- A shared strict URL allowlist is enforced in the Host and the Swift capsule: HTTP(S), `myflicker://threads/<id>`, and `codex://threads/<id>` only; query strings, fragments, extra path segments, and every other scheme are rejected.

### Changed

- Antigravity and Claude Code keep their honest app/no-jump behavior; no UI automation is added.

### Tests

- 237 checks, including legal/illegal thread URLs, no-catalog Codex active threads, WAL snapshots, and Claude without a `sessionId`.

## 0.17.1 - 2026-12-04

### Fixed

- **Antigravity live state**: query a private copy of `conversation_summaries.db` together with its `-wal` and `-shm` sidecars instead of opening the main file with `?immutable=1`; the 10s cache becomes 3s. New `RUNNING` turns are visible before checkpoint.
- **Codex live state**: merge `~/.codex/sqlite/codex.db` (`active_chat_turns` marks running threads; `local_thread_catalog` supplies title/cwd/source time) with rollout files by thread id. Active turns without a catalog row keep their `thread_id` as running instead of being dropped by the join. `CODEX_TAIL_BYTES` is now 256KB. ChatGPT is in the `/open` allowlist.
- **MyFlicker**: include `deepseek-harness-session/` file mtimes in the newest-activity scan.
- **Claude Code**: import the missing `node:path` used by the session-id fallback.
- **Desktop review-all**: preserve snoozed items, and invalidate the in-flight state before consuming a file action.
- Empty `已做完` history no longer renders an empty card.

### Tests

- 224 checks, including Antigravity WAL snapshots, Codex `active_chat_turns`/catalog merging, Claude without a `sessionId`, and MyFlicker native-session mtimes.

## 0.17.0 - 2026-12-03

### Added

- **Always-on desktop capsule**: the external helper no longer hides when DSH is frontmost or when the snapshot is stale. It stays on every Space, can be dragged anywhere with the position persisted, shows a muted `工作台 · 离线` state after 15 seconds, and has a right-click menu for starting DSH, resetting its position, hiding for one hour, and quitting.
- **Expanded capsule card**: click (or a <=4px drag) opens a 390px card next to the capsule. It shows only 等我 / 待 review / 执行中, with a one-line summary, direct row opening, a `✓` review action, `全部已看`, and `追溯已做完 → 工作台`. It opens above or below the capsule and stays inside the screen.
- **File IPC**: the helper writes atomic `0600` actions under `actions/` (`review`, `review-all`, `open-session`, `open-desk`). The Host consumes them immediately through `fs.watch` with the regular state read as fallback, and exposes the last navigation request as `openRequest`.
- **History view**: the workbench filter bar now has `已做完`, showing reviewed or completed non-active tasks newest first.
- The Host snapshot now prioritises all waiting, review and executing items and keeps up to 40 rows.

### Changed

- The Host half is split into `lib/paths.js`, `lib/util.js`, `lib/attention.js`, `lib/completions.js`, and one adapter per source under `lib/sources/`; `index.js` now only assembles sources, state, snapshot and routes. Public exports are unchanged.
- `DeskBridge` replaces the in-window island with a no-visual overlay: it refreshes on focus and executes `open-session` / `open-desk` requests. The desktop capsule is the only persistent surface.
- `package.json` ships `lib/`, and preflight syntax-checks every module before running the probe.

### Fixed

- The desktop card panel is a `KeyablePanel`, so Esc closes it reliably; section headers show true totals instead of the truncated row count.
- A desktop `review-all` action no longer clears a snoozed item, and the action watcher invalidates the in-flight state before consuming.
- An empty `已做完` history view no longer renders an empty card alongside the no-match message.
- A pinned group head never renders a duplicate "seen" button in its original group.

### Tests

- 214 checks, including action-IPC consumption, bridge routing, history filtering, and snapshot review coverage.

## 0.16.0 - 2026-12-03

### Added

- **DSH waiting**: approvals are folded from the current turn's `approval/asked` / `approval/decided` events; open questions come from the `userQuestions` projection. A blocked Session ranks above review and shows the question or approval summary.
- **One-line summaries** for review/waiting rows: DSH assistant tail (40 events, cached by `seq`), Codex tail, Claude Code tail, MyFlicker assistant tail, and failed-job exit detail. Antigravity stays blank; Kim/WeChat bodies are never read.
- **Pin**: up to three tasks (review/waiting/running/idle; files/process excluded) move to a top section and out of their group. Pin survives review marks and re-runs.
- **Snooze**: 30m / 2h / tomorrow 09:00 local. Snoozed items leave the island and counts, appear only under the Snoozed filter (with a count), and return automatically; new activity clears the snooze. DSH blocking waits cannot be snoozed.
- **Kim mute**: one click from the Kim row; muted conversations disappear from counts and the desk. The Sources panel lists them and unmutes even when offline.
- `attention.json` (pins/snoozes with `missingSince`) and `settings.kimMuted`, both 0600 atomic.

### Fixed

- Summary text only accepts real `text` content blocks; DSH thinking/reasoning blocks no longer leak into the row, and common Markdown markers are stripped.
- Kim unread and other `status: waiting` rows keep their snooze across the next GET; `stats.waiting` now excludes snoozed items.
- Group headers can no longer be snoozed without a visible restore action; only attention-bearing headers show summaries; pinned group heads do not duplicate actions; failed attention actions surface an error instead of failing silently.

### Changed

- Waiting now includes DSH approvals/questions; it ranks above review in the desk, island and snapshot.
- Reviews exclude snoozed items; bulk "Mark all reviewed" also leaves snoozed items alone.
- External sources scan concurrently with a cap of four; DSH still runs synchronously first.
- A failed job now reports `statusText: failed` instead of `completed`.

### Tests

- 207 checks, including DSH waiting end-to-end, snooze/pin override, snooze rejection on blocking waits, new-activity clearing, `missingSince`, external summaries, pinned/snoozed UI states, and muted-source UI.

## 0.15.0 - 2026-12-03

### Added

- Cross-Harness completion review: Antigravity, Claude Code, Codex and MyFlicker items that are observed `running → idle/changed` become reviewable task completions. DSH Sessions without a goal enter the same queue after at least 30 seconds of observed running. Completions are persisted in `completions.json` (0600, atomic) but never seeded from history; a 30-second observation gap prevents false completions.
- Review ranking puts task completions (goals, Team tasks, Harness completions) before failed shell jobs.

### Fixed

- DSH jobs that finish non-zero are now `failed` even when the service reports `status: completed`; `exitCode` or `detail: exit code: N` is honoured, and killed jobs stay out of review.
- `jobTitle` no longer yields `python3 "import` for inline code: inline `-c`/`-e` reduces to the interpreter, `curl` outranks a piped interpreter, and the shell fallback strips the loop and `sleep` prefix.
- A reviewable group header (Antigravity / DSH Session) now carries the same "待 review" badge and left highlight as its rows.
- A killed retry no longer suppresses an older failure; only a later success resolves it.

### Changed

- Successful and killed DSH jobs no longer enter review. Only the latest failed job per Session + semantic command signature is reviewable, and a later success clears the older failure.
- `jobTitle` unwraps shell loops/chains and extracts a semantic action (`npm publish`, `curl registry.npmjs.org`), so raw `for i in $(seq …)` commands no longer become review titles.
- Codex no longer becomes `done` after 24 hours; without an observed transition it stays `idle`.
- A reviewed observed completion immediately reverts to the source's own idle status instead of showing "done (observed)" for 72 hours.

### Tests

- State-machine tests with injected timestamps cover startup idle, running→idle, the 30-second gap, the 30-second DSH floor, goal/subagent exclusions, resume revocation, the 72-hour window, restart loading and on-disk persistence (150 checks).

## 0.14.1 - 2026-12-02

### Fixed

- `DeskPanel` now declares and syncs `refreshRef`; focusing the desk window no longer throws `ReferenceError` and refreshes immediately.
- The external capsule's dot is amber when anything needs review or is waiting on you (Kim unread and similar), not only when executing.
- Settings and review writes invalidate an in-flight state scan, so an immediate `GET /state` after a write cannot return the pre-write snapshot.
- Source metadata: Antigravity and Claude Code are `harness` / `machine`; Kim is `machine` scoped.
- Removed a duplicate `sourceKim` key in the English dictionary.

### Tests

- Added regressions for the desk focus callback, the `changed` status label, MyFlicker/Kim labels, and a concurrent settings-write/state-read check (116 checks).

### Changed

- README install notes now point at the published `0.14.1`; CHANGELOG is strictly newest-first; `assets/hero.png` shows the current task-grouped desk.

## 0.14.0 - 2026-12-02

### Changed

- DSH Session groups use DSH's own short title (`sessionTitle.get`) first, then the goal objective, then `cwd · time`.
- MyFlicker groups by workspace and titles each Session with its first real user message; only the last seven days are considered and each workspace keeps at most eight idle Sessions. Codex and Claude Code group by project.
- `readState` coalesces concurrent callers (single-flight), so the 3-second snapshot, the open desk and the island share one scan.
- The external pill width adapts to its metrics and turns amber when anything needs review; the in-page island refreshes immediately when the window regains focus.
- The files source skips `~/.claude` while the Claude Code adapter is present.

### Fixed

- Four confirmed bugs: Antigravity app open, the missing `changed` label, group/row kind labels, and `undefined` snapshot ids.

## 0.13.1 - 2026-12-02

### Fixed

- Antigravity rows can open the app again: `Antigravity` is now in the fixed app allowlist (it is not process-scanned).
- `changed` rows show "有变动" instead of "未知"; the status label had no `changed` branch.
- Group headers and row kind chips no longer fall back to "条目": `workspace`, `project`, `machine` and `kim` have labels, and MyFlicker rows say "MyFlicker" instead of "会话".
- The desktop snapshot uses `item.id`; it no longer writes `source:kind:undefined` ids.

## 0.13.0 - 2026-12-02

### Changed

- MyFlicker sessions now use the first real user message as their title (system reminders stripped) and group under their workspace. Only sessions from the last seven days are considered, and each workspace keeps at most eight idle sessions.
- Codex and Claude Code sessions group under their project (`cwd`) instead of appearing as separate top-level tasks.

## 0.12.3 - 2026-12-02

### Fixed

- Antigravity's live summaries DB is WAL-locked, so direct sqlite3 reads started failing. The Host now copies the DB (mode 0600), queries the copy, and deletes it immediately.

## 0.12.2 - 2026-12-02

### Fixed

- Antigravity conversations without a title are no longer listed as `Antigravity <id>` rows. Only titled conversations and a running untitled conversation are shown; 83 of the 86 local summaries had empty titles, which flooded the desk with opaque rows.

## 0.12.1 - 2026-12-01

### Changed

- The island card follows the same task grouping: it shows up to five owning tasks with an item count instead of raw job/command rows, and clicking a group opens its session or conversation.

## 0.12.0 - 2026-12-01

### Changed

- The desk is grouped by the task each row belongs to instead of by source. DSH jobs, goals, team tasks and schedules sit under their Session (header shows the Session's goal/objective); Codex, Antigravity, Claude Code, MyFlicker, Kim and WeChat conversations are their own task; files and processes fall into a "This machine" group. Each row carries a kind chip, and the task header is clickable when it has a target.

## 0.11.3 - 2026-12-01

### Changed

- Background job titles are extracted from the command instead of copying the whole shell string: a leading `cd … &&` is stripped, and a `for`/`while` loop is reduced to its last tool invocation (for example `npm publish`).

## 0.11.2 - 2026-12-01

### Changed

- Review affordance is explicit: rows that need review carry a "To review" badge, a brand left edge and tint, and a labelled "✓ Seen" pill instead of a small unlabelled circle. The bulk "Mark all reviewed" button is highlighted too.

## 0.11.1 - 2026-12-01

### Fixed

- Done/failed items without a completion timestamp no longer stay in the review queue forever (team tasks and ended schedules hit this). The review window requires a timestamp.

## 0.11.0 - 2026-12-01

### Added

- Claude Code source: reads `~/.claude/projects/**/*.jsonl` heads for the first user message, cwd and session id; recent writes (<3 min) are running, otherwise idle; no jump.
- Harness coverage in the Sources panel: DSH, Codex, Antigravity, Claude Code, MyFlicker and Cursor are listed with detected / adapted / enabled state, so "all harnesses" is visible instead of implied.

### Removed

- The generic Application Support discovery source. It could only prove that an app wrote a file, not that it had a task, and it duplicated dedicated sources. Chat sources (Kim, WeChat) stay enabled and opt-out through the existing switches.

## 0.10.0 - 2026-12-01

### Added

- Antigravity source: reads `~/.gemini/antigravity/conversation_summaries.db` read-only (sqlite3, fixed query) and lists the 24 most recent conversations with title, workspace, step count and status. `CASCADE_RUN_STATUS_RUNNING` maps to running; idle conversations stay idle and do not enter the review queue. Clicking a row opens Antigravity.
- Antigravity is excluded from the shallow app-discovery source so it no longer appears twice.

## 0.9.0 - 2026-12-01

### Changed

- The external island is now a pill only. Clicking it writes an open-desk request and activates DSH; the in-page island picks the request up on its next poll and switches the desk panel to `localdesk`. There is no second card outside the window, so the two islands can never present two different designs.
- The collapsed in-page island polls every four seconds so the hand-off is quick.

## 0.8.3 - 2026-12-01

### Changed

- The desktop card uses the in-page card's exact metrics: 380 px, 12 px radius, 38 px header, 34 px rows, 44 px footer, 13 px titles, 11 px kind labels. It now paints with an explicit near-white fill and light hairlines instead of the system separator color, so it no longer looks like a darker, boxier control.
- The helper stays on the primary display (`NSScreen.screens.first`) instead of following whichever screen is main.

## 0.8.2 - 2026-12-01

### Changed

- The desktop helper card now follows the in-page island's exact card spec: 380 px, 12 px radius, 33 px header, 30 px rows with separators, 12.5 px titles, kind labels, and a 40 px footer with the same button. Esc also collapses it (the helper becomes key while open).

## 0.8.1 - 2026-11-30

### Changed

- Only one island is visible: the in-page island hides when the DSH window loses focus, and the desktop helper hides when DSH is frontmost. Switching apps hands the island over instead of showing both.
- The desktop helper expands into the same compact card as the in-page island (380 px, single column, five rows, "Open desk" footer) instead of a full-width panel; dragging is removed so it stays top-center.

## 0.8.0 - 2026-11-30

### Changed

- Titles are identifiable: DSH sessions use the active goal's objective (or `label · HH:mm`), Codex sessions use the first user message (or `label · time`), MyFlicker sessions carry a time suffix. The duplicated `vibecoding` / `jason` rows are gone.
- Review queue starts clean: only completed/failed items from the last 72 hours and after the first install count; historical completions are treated as already seen. `reviewed.json` now carries `baselineAt`.
- Stats are split: **To review / Executing / Waiting on me / Apps open**. Executing excludes the process source, so open apps no longer inflate the number. The desktop island and panel follow the same four counts.

## 0.7.1 - 2026-11-30

### Fixed

- Stop watching Kim's data directory from the app-data source: reading Kim through `mycli` updates its DB/WAL mtimes, which made our own polling look like a Kim change. Kim now surfaces only through its unread source.

## 0.7.0 - 2026-11-30

### Added

- Manual review marks: completed or failed items carry `needsReview` until you press ✓ on the row (or "Mark all reviewed"). Marks live in `~/Library/Application Support/dsh-localdesk/reviewed.json` (0600, 30-day TTL); the desk shows a "To review" stat and filter, and the desktop island leads with the pending-review count.

### Fixed

- Discovered apps no longer include `@deepseek-ai`, `dsh-localdesk`, `CrashReporter`, or reverse-DNS directories (`com.*`, `org.*`, `cn.*`, `net.*`, `io.*`).
- The "changed" stat now counts rows whose status is changed, so the number matches the visible rows.
- Sessions without a live id no longer produce a `dsh:session:undefined` row.

## 0.6.0 - 2026-11-30

### Added

- Kim unread source: every 60 seconds the Host runs `mycli kim sessions` (read-only, session metadata only: title, unread count, last activity) and lists conversations with unread messages as `waiting`. Failures degrade silently; no message content, history, or raw database access. Source disabled unless mycli exists.
- Per-source switches in the panel (`Sources`): enable or disable codex, kim, myflicker, wechat, files, discovered and process; DSH stays on. Choices persist in `~/Library/Application Support/dsh-localdesk/settings.json` (0600) and apply without restarting the plugin.

### Fixed

- The desktop snapshot now sorts running items first instead of emitting the first 24 rows in section order.

## 0.5.0 - 2026-11-30

### Added

- Desktop island helper for macOS (`helper/`): a borderless always-on-top pill that shows the same counts outside the DSH window, expands to the top five rows, opens the app for app rows and DSH otherwise. It hides itself when DSH is frontmost (the in-page island takes over) or when the snapshot stops arriving, and installs as a LaunchAgent with `helper/install.sh`.
- The Host writes `~/Library/Application Support/dsh-localdesk/status.json` every three seconds (atomic rename, mode 0600, only its own cache directory) for the helper to read.
- The published package now includes the helper sources and scripts.
- Right-click menu: hide for an hour, show now, or quit until the next login; crashes restart automatically (`KeepAlive` on unsuccessful exit).

## 0.4.5 - 2026-11-30

### Added

- Auto-discovery source: scans `~/Library/Application Support`, keeps up to six directories whose files changed in the last six hours, and lists the app name and newest activity. Known apps (discovery excludes browsers, editors, and the sources above) are skipped; only directory names and mtimes are read, never file contents. Discovered rows have no jump.

## 0.4.4 - 2026-11-24

### Added

- MyFlicker source: reads `~/.myflicker/sessions/*` (workspace name, last activity, Claude transcript timestamps) and shows one row per session. A session is `running` while MyFlicker is open and the session changed in the last three minutes. Clicking a row opens MyFlicker through the existing allowlist.
- The source is optional: machines without MyFlicker simply see no section instead of an error.

## 0.4.3 - 2026-11-24

### Changed

- Added `repository`, `homepage`, and `bugs` metadata so the npm page links to the source.
- README now carries a real window screenshot of the desk header (`assets/hero.png`); the PNG is included in the published package.
- Island: metric labels are full words ("运行中" / "有变动") instead of abbreviations, hovering shows a small preview with the counts and the most relevant row, and decorative animations (sheen, breathing dot, gradients) are gone. The desk keeps the native DSH surface with a hover accent on rows.

## 0.4.2 - 2026-11-24

### Changed

- Renamed the package from `dsh-mydesk` to `dsh-localdesk`: the old name was published to npm by another author before this package could claim it. Routes moved to `/dsh-localdesk/*`, slot ids to `localdesk` / `localdesk-island`, and the test seam to `DSH_LOCALDESK_HOME`. Display name ("My desk" / 「我的工作台」) is unchanged.

## 0.4.1 - 2026-11-23

### Added

- `GET /dsh-mydesk/state` carries the Host version, and the desk warns when the Host half is older than the loaded page, telling the user to restart DSH. This covers the case where a client update lands but the Host module is still the previous generation.

### Fixed

- The "+N not shown" line no longer appears while a filter is active; the hidden count refers to rows the filter never evaluated.

## 0.4.0 - 2026-11-23

### Added

- Desk search box (title, path, owner, meta, tags) and status chips (All / Running / Waiting / Changed). Filtering is client-side; the summary stays global and section counts follow the filter.
- i18n coverage guard in `test/probe.mjs`: every `t('key')` must exist in both dictionaries, and EN/ZH key sets must match (68 keys each).

### Changed

- Kim verdict recorded: its local databases are SQLCipher-encrypted and only the external `mycli` can read them, so Kim stays covered by the generic app-data watcher (decision D11).
- Locale metadata and README describe the full source list and the island.

## 0.3.0 - 2026-11-23

### Added

- Frame-wide island in `shell.overlay`: collapsed run/wait/changed counts (10s), expandable card with the top five items and an **Open desk** button (2.5s while open), Esc/outside-click to collapse, hidden when there is nothing to show.
- Shared `activateItem` routing for desk rows and island rows.

## 0.2.0 - 2026-11-23

### Added

- `codex` source: parses `~/.codex/sessions/**/rollout-*.jsonl` (head 256KB, tail 64KB, per-file cache) for project, event count, CLI version, provider, and running/idle/done from `task_started` / `task_complete` / `turn_aborted`.
- `wechat` source: reads DSH's own `~/.dsh/channel-wechat/peer-sessions.json` and channel-log mtime; never touches WeChat's store.
- `files` source: newest change under `.claude`, `.cursor`, and Kim's known data subdirectories.
- `DSH_MYDESK_HOME` test seam so the probe runs against a fixture tree.

### Fixed

- Codex `session_meta` lines can exceed 16KB; the old head read truncated them and lost `cwd` and `session_id`.
- Kim's data subdirectories are directories, not files; the app-data watcher now considers directory mtimes too.

## 0.1.0 - 2026-11-23

### Added

- Unified `Item` / `Source` kernel with per-source probe, budget, timeout, and health so one failing source cannot blank the desk.
- `dsh` source: Sessions (turn state from each Session log), background jobs (registry events, all owners), scheduled tasks, goals, Team tasks (deduplicated by task id).
- `process` source: allowlisted `pgrep` for DeepSeek Harness, Kim, and WeChat.
- Sidebar entry and main panel; read-only `GET /dsh-mydesk/state` behind the app's connection trust; allowlisted `POST /dsh-mydesk/open` (app bundle or `http(s)` URL, fixed argv).
- `test/probe.mjs` contract harness running both halves against a fake Cordis context.
