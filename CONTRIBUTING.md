# Contributing

Thanks for improving dsh-localdesk.

## Add a public harness adapter

1. Create `lib/sources/<harness>.js` with a read-only `scan(now, signal)` function returning light items.
2. Register its path/probe in `lib/paths.js` and its source descriptor in `index.js`.
3. Add the section to `SECTION_ORDER` and owner grouping.
4. Add completion eligibility only when `running -> idle` is a meaningful completion.
5. Add a synthetic fixture and assertions to `test/probe.mjs`. Never test against a developer's real home directory.
6. Run `npm run preflight`.

Adapters must:

- read files or SQLite snapshots only;
- never execute a harness or modify its configuration;
- prefer bounded head/tail reads;
- return timestamps as milliseconds;
- keep waiting detection conservative.

## Private local adapter

Put a user-owned module under:

```text
~/Library/Application Support/dsh-localdesk/custom-sources/<name>.mjs
```

It must export `id`, `label`, `kind`, `scope`, `depth`, `probe` and `scan`. Optional `jumpApps` and `jumpThreadSchemes` extend the Host allowlists. Private adapters are outside this repository and must not be committed.

## Tests

```bash
npm run preflight
npm pack --dry-run
```

The suite uses only temporary homes and fictional fixtures. Do not add screenshots or data from a real desktop.
