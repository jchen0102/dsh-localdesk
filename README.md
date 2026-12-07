# dsh-localdesk

English | [简体中文](README.zh-CN.md)

A local task radar for coding harnesses: see what is executing, what is waiting on you, and what finished without review — without sending data anywhere.

![Workbench overview with fictional demo tasks](assets/hero.png)

The desk groups work by **task**, not by source. A DSH Session owns its jobs, goals, team tasks and schedules; harness sessions group by project. The desktop capsule shows the same three numbers in a compact always-on-top form.

## Harness capability matrix

| Harness | Executing | Waiting for me | Review | Direct jump | Optional hooks |
| --- | --- | --- | --- | --- | --- |
| DSH | Yes | Approvals and questions | Yes | DSH Session | Native |
| Claude Code | Yes | Questions and approvals | Yes | — | Yes |
| Codex | Yes | Approvals and input | Yes | Local thread (`codex://`) | Yes |
| Cursor | Yes | Hook events | Yes | App | Yes |
| OpenCode | Yes | Hook events | Yes | — | Event bus |
| Gemini CLI | Yes | Hook events | Yes | — | Yes |
| Antigravity | Yes | `BUSY` / `WAITING` | Yes | App | — (WAL poll) |

## Desktop capsule

![Real PillView and CardView demo render](assets/capsule.png)

The Swift capsule is a separate always-on-top helper. It reads the Host snapshot and uses file-based actions for review and open; it never takes a screenshot or captures the screen. The demo image above is rendered offscreen from the real `PillView`/`CardView` code with fictional data.

## What it reads

- **DSH** — live agents, jobs, scheduled tasks, goals and team tasks from the running Host.
- **Claude Code** — project JSONL transcripts, read from the head/tail only.
- **Codex** — `codex.db` active turns and recent catalog, plus rollout JSONL tails.
- **Cursor** — `~/.cursor/projects/*/agent-transcripts/*/*.jsonl`.
- **OpenCode** — the local `opencode.db` through a WAL-safe copy.
- **Gemini CLI** — `~/.gemini/tmp/*/chats/*.json` and `*.jsonl` only.
- **Antigravity** — `conversation_summaries.db` through a private WAL-safe copy.
- **Machine** — allowlisted local apps and file-activity timestamps.

## Security and privacy

- **No network calls.** Nothing leaves the machine.
- **Read-only sources.** Transcripts and databases are read; external tool configuration is never rewritten automatically.
- **Metadata first.** Titles, states, timestamps and short summaries only.
- **Atomic local state.** Cache and attention files are written with mode `0600` under `~/Library/Application Support/dsh-localdesk/`.
- **Fixed-argv subprocesses.** No shell string is executed; app/URL opening is allowlisted.
- **Optional hooks are explicit.** `helper/hooks.mjs install` is the only path that edits external hook configuration, and it creates a backup first.

## Install

```bash
# From a local checkout
npm install
npm run preflight

# DSH plugin: install this directory through your DSH profile's plugin manager
# (or the equivalent local bundle entry).

# Desktop capsule
bash helper/install.sh
```

The plugin and capsule run independently; the capsule reads `status.json` and writes file actions back to the Host.

## Uninstall

```bash
# Desktop capsule
launchctl bootout "gui/$UID/com.dsh.localdesk.island" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.dsh.localdesk.island.plist"
rm -f "$HOME/Library/Application Support/dsh-localdesk/LocalDeskIsland"

# Optional hooks
node helper/hooks.mjs uninstall all
```

Remove the plugin through the DSH plugin manager. Cached state stays under `~/Library/Application Support/dsh-localdesk/` until you delete it.

## Optional hooks

Hooks improve accuracy but are never installed automatically.

```bash
node helper/hook-report.mjs claude   # reads one JSON event from stdin
node helper/hooks.mjs status
node helper/hooks.mjs install claude|codex|cursor
node helper/hooks.mjs uninstall claude|codex|cursor|all
```

Hook files live in `~/Library/Application Support/dsh-localdesk/events/` (`0600`). `waiting` events expire after 30 minutes, `running` after 15 minutes, and a newer source transcript invalidates an older event. The reporter is fail-open and silent.

## Private local sources

Add a file such as `~/Library/Application Support/dsh-localdesk/custom-sources/my-source.mjs`:

```js
export default {
  id: 'my-source',
  label: 'My Source',
  kind: 'session',
  scope: 'machine',
  depth: 'L1',
  jumpApps: ['My App'],
  jumpThreadSchemes: ['myapp'],
  probe: () => ({ available: true, confidence: 'high' }),
  scan: (now) => [{
    kind: 'session',
    key: 'demo-1',
    title: 'my task',
    subtitle: '/tmp/project',
    status: 'running',
    changedAt: now,
    jump: { kind: 'url', url: 'myapp://threads/demo-1' },
  }],
}
```

The Host loads user-owned `*.mjs` files from that directory, adds their sections and harness coverage, extends `/open` with declared apps/schemes, and writes `custom-schemes.json` for the capsule. Query strings and fragments are rejected for custom thread links. Private sources are intentionally outside this repository and are never published.

## Development

```bash
npm run preflight
npm pack --dry-run
```

The test suite uses synthetic fixtures only. See [CONTRIBUTING.md](CONTRIBUTING.md) for adapter guidance.

## Layout

- `index.js` — Host source registry, state pipeline, HTTP routes.
- `lib/paths.js` — path seam and public source registry.
- `lib/custom-sources.js` — user-owned adapter loader and scheme allowlist writer.
- `lib/sources/*.js` — public adapters.
- `client.js` — workbench UI and sidebar panel.
- `helper/` — Swift capsule and optional hook tools.
- `assets/` — generated, fictional demo images.

## License

MIT.
