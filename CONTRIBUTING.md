# Contributing

English | [简体中文](CONTRIBUTING.zh-CN.md)

Thanks for helping improve Bridge-DSH. Useful contributions include reproducible bug reports, documentation, translations, compatibility checks, tests, and focused fixes.

## Before opening an issue

- Search existing [issues](https://github.com/DRAG0NM/Bridge-DSH/issues) first.
- Include the bridge version/commit, Harness version and profile (`web` or `desktop`), operating system, Node.js version, and MCP client/version.
- Describe the expected and actual behavior, then provide the smallest safe reproduction you can.
- Use a disposable workspace and synthetic data for tests involving file changes, permissions, cancellation, or session cleanup. Do not reproduce destructive behavior against your real session history.
- Remove tokens, provider credentials, private prompts, local usernames, private paths, and sensitive file contents from logs and screenshots. Share only the relevant excerpt.
- Do not post vulnerability details in a public issue. Follow [SECURITY.md](SECURITY.md).

English and Chinese reports are both welcome. You do not need to translate your report into both languages.

## Development workflow

1. Fork the repository and create a focused branch.
2. Read the code you will change, including the affected tests and the matching Harness API contract. Read [docs/design.md](docs/design.md) for the ownership, transport, and approval invariants.
3. Install the locked dependencies and run the full offline gate:

   ```sh
   npm ci
   npm run check
   ```

   `npm run check` runs the type check, builds `dist-package/`, runs the seven offline suites (smoke, unit, regression, pipe-security, recheck, maintenance, toolbar-inspect; the transport suite covers Unix sockets and Windows named pipes), and validates the dist manifest with `scripts/verify-dist.mjs`.

   Passing these tests does **not** establish compatibility with a real Harness installation, a real browser toolbar, every MCP client, or every operating system. Say which level you actually verified: static check, offline/mocked test, isolated real-host install, or authenticated end-to-end round.

4. Add regression tests for behavior changes. Cover a successful path and the relevant failures.
5. Update both the English and Chinese documentation when user-facing behavior changes. Keep the verification boundaries honest (see [docs/development-plan.md](docs/development-plan.md)).
6. Open a pull request with the problem, approach, commands actually run, and any checks you could not run.

CI (`.github/workflows/ci.yml`) runs `npm ci` and `npm run check` on `ubuntu-latest` and `windows-latest` with Node 22.

## Changes that need extra care

- **Task lifecycle:** cancellation while queued or starting, concurrent work in the same session, disconnect/reconnect, restart, and terminal failure reporting.
- **Model routing:** actual provider/model/reasoning used for new and continued sessions, not only task metadata. Keep `normalizeLiveSelection` semantics when comparing a live session.
- **Session ownership:** `owned`, `unowned ledger live`, `external`, `subagent`, and disk-only behavior; never dispose an agent the plugin does not own. The Issue #1 matrix lives in `tests/regression.mjs`.
- **Permissions:** MCP client approval and Harness execution approval are separate. Never silently broaden either boundary.
- **Session maintenance:** preview/execution consistency, preserved active sessions, scope filters, last-activity accuracy, and containment of filesystem paths.
- **Persistence:** concurrent writes, interrupted writes, retention, and recovery when the data directory is unavailable.
- **Frontend:** slot typing, repeated edits, out-of-order responses, and visible errors.
- **Packaging:** `package.json` stays the single source for name/version/`engines.dsh`; `build.mjs` and `verify-dist` must agree.

Use temporary directories and synthetic records for deletion and recovery tests. Keep real credentials and personal Harness data out of tests and fixtures.

## Pull request scope

Keep each PR focused enough to review. Explain user-visible changes and compatibility implications. Include screenshots only when they help explain a UI change, with private information removed.

Do not add badges that imply unverified test results, measured savings, official endorsement, or supported platforms. Performance and cost claims need a reproducible method and stated conditions.

## License

This repository uses the existing [MIT License](LICENSE). Keep copyright and license notices intact. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream attribution and dependency licenses. Do not include code, assets, or data you do not have permission to contribute.
