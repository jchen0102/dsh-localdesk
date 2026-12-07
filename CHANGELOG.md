# Changelog

All notable changes to this package. Format follows [Keep a Changelog](https://keepachangelog.com/), versions follow SemVer.

## 0.19.0 - 2026-12-07

### Added

- A local extension mechanism: user-owned `custom-sources/*.mjs` adapters can add private sources without changing this repository.
- Host and desktop-capsule support for custom app targets and custom thread URL schemes.
- A public harness matrix, installation/uninstallation guide, privacy boundary, and contribution guide.

### Changed

- The public package contains only generic harness adapters: DSH, Claude Code, Codex, Cursor, OpenCode, Gemini CLI and Antigravity.
- Demo assets are generated from fictional tasks and contain no local or organizational data.

### Fixed

- Completion clock reuse across idle/waiting transitions.
- Historical Codex approval requests are no longer treated as active after later progress.
- Hook installer nested Codex entries, quoted script paths, and Codex notify kebab-case payloads.
- Cursor cache/path/subtitle handling, Claude pending-tool priority, Gemini chat filtering, and newest-session precedence for multi-source local adapters.

### Tests

- 273 automated checks covering the public sources, custom-source loading, URL allowlists, waiting/completion transitions, hooks, and installer behavior.

## 0.18.0 - 2026-12-07

### Added

- Cursor, OpenCode and Gemini CLI adapters.
- A fail-open local hook event bus and optional reporter/installer helpers.

### Fixed

- Waiting is treated as in-flight for completion tracking.
- Claude, Codex and Antigravity expose more accurate running/waiting states.

## 0.17.2 - 2026-12-04

### Added

- Strict thread deep links for supported local harnesses.

### Fixed

- Codex host-aware and local-only routing.

## 0.17.1 - 2026-12-04

### Fixed

- WAL-safe snapshots, catalog-only active turns, and Claude sessions without an id.

## 0.17.0 - 2026-12-03

### Added

- Review, pin, snooze, waiting counts, and the desktop capsule.

## 0.16.0 - 2026-12-02

### Added

- Cross-harness completion review and one-line summaries.
