# Changelog

All notable changes to `@drag0nm/bridge-dsh` are documented in this file.

## [0.5.0] - 2027-01-01

### Added
- **DeepSeek Harness `0.4.0-rc.2` support (with `0.3.0-rc.4` compatibility retained):**
  - Updated `engines.dsh` and `@deepseek-ai/dsh-*` peer ranges to `>=0.3.0-rc.4 <0.3.1 || >=0.4.0-rc.2 <0.4.1-0`, accepting both `0.3.0-rc.4` and `0.4.0-rc.2` while excluding `0.4.1-alpha.1`.
  - Upgraded all `@deepseek-ai/dsh-*` devDependencies to `0.4.0-rc.2`, `@deepseek-ai/cordis` to `~4.3.0`, and `@deepseek-ai/schemastery` to `~3.21.0`.
  - Added `scripts/dsh-range.mjs` bounded SemVer range validation shared by `build.mjs` and `scripts/verify-dist.mjs`.
  - Added regression coverage for DSH 0.4 default-environment resolution, broken/empty 0.4 workspaces, Windows 8.3 short-path / canonicalized lookup, and DSH 0.4 SQLite `sessionPersistence` (`rootPath` / `persistenceId`).

### Fixed
- **Workspace main-directory resolution (PR #4 completion & fixes):**
  - Resolved DSH 0.4 workspace directories via `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)` while retaining `workspace.path` fallback for DSH 0.3 records.
  - Fixed PR #4's blocking issue where missing/broken environments caused `findWorkspace`, `list_workspaces`, and `harness_status` to throw: added non-throwing `tryWorkspacePath()` returning `undefined` (serialized as `path: null` in listings/status), while keeping strict `workspacePath()` errors in `resolveTarget` when a concrete `cwd` is required.
  - Fixed Windows CI path mismatch (`RUNNER~1` 8.3 short path vs canonical `runneradmin`) by resolving `realpath` in `findWorkspace` and normalizing canonical comparisons in tests.
- **DSH 0.4 SQLite persistence & approval compatibility:**
  - Updated `resolveStorageRoot()` in `src/index.ts` to accept both `0.3` JSONL (`sessionPersistence.root`) and `0.4` SQLite (`rootPath` / `persistenceId` from `@deepseek-ai/dsh-session-persistence-sqlite`).
  - Added defensive `approvalPolicyOf()` fallback (`effectivePolicy` / `overrideOf`) and optional `path` handling in `src/client/index.tsx` and `src/client/cleanup.tsx`.

### Attribution
- Incorporates and completes community PR #4 (`LOBOFE:compat-dsh-04-rc2`).

## [0.4.0] - 2026-12-19

### Changed
- Adapted to DeepSeek Harness `0.3.0-rc.4` (`remote.models.catalog()`, `TurnEndReason` `interrupted`/`forked`, `NON_CONTINUABLE_ORIGIN` for `side`/`rewind`, `bridge_doctor` runtime version reporting, and `Tasks`/`Doctor` UI refinements).
