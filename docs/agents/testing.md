# The two Vitest projects and the quick start check

## The two Vitest projects — where a test file runs depends on where it lives

`scripts/vitest-config.ts` splits the suite in two, and the split is load-bearing:

- **`unit-tests`** — `src/**/*.test.ts` only. `environment: 'jsdom'` plus
  `src/globals/vitest-setup.ts`, which is what supplies the `obsidian` mock.
- **`unit-tests:scripts`** — `scripts/**/*.test.ts` only. `environment: 'node'`, NO setup files (the scripts are
  build tooling, so a global `obsidian` mock would only get in the way). A test anywhere else, such as under
  `docs/src/`, is collected by neither project and never runs.

**Both projects spread `SHARED_TEST_DEFAULTS`, which is where the 30 s `testTimeout` comes from — and the
spread is the point, not the number.** Vitest 4 projects do NOT inherit the root-level `test` options, so
a project that omits `testTimeout` silently runs on the built-in 5000 ms default, with no warning and
nothing in the config to hint that one project is on a tighter budget than its sibling. That is how
`unit-tests` — whose `src/**` is the only tree `coverage.include` instruments, so it is the project that
actually pays for `npm run test:coverage`, the release gate `npm run release` runs — ended up with the
tightest budget in the repo while its uninstrumented sibling had 30 s. The
budget covers two costs a per-suite number cannot see: v8 coverage instrumentation (~2.2x, measured on
`obsidian-integration-testing`'s tree) and the CPU contention of a busy machine. Suites that are slow in
their own right — rendering an OG image with satori + resvg, building a ts-morph `Project` — sit
comfortably inside it. It is a ceiling, not a floor, so the fast suites sharing it cost nothing. Add a
project by spreading the defaults, not by remembering to write a timeout.

**Anything outside `src/` must stay in the `node` project — that is a correctness rule, not tidiness:
mocking a node builtin does not work under `jsdom`.** Measured on 2026-09-09 with a throwaway module
under `scripts/helpers/` importing `existsSync` from `node:fs`:

| | `jsdom` | `node` |
| --- | --- | --- |
| `vi.mock('node:fs')`, no factory | **silent no-op** — `vi.isMockFunction(existsSync)` is `false` even in the test file's own import, and every call reads the real disk | works — the spy reaches the test file AND the module under test |
| `vi.mock('node:fs', factory)` | works, but the factory must also return a `default`, or the module under test throws `No "default" export is defined on the "node:fs" mock` | works, with or without `default` |

The no-factory row is what makes this dangerous rather than merely annoying: nothing fails, so a suite
written against it silently asserts against the real filesystem and passes exactly where the real answer
happens to match what was expected. `scripts/helpers/package-manager.test.ts` was in that state while
`scripts/**` was collected by the jsdom project — 15 of its 31 tests green for the wrong reason, being
the ones whose expected value was the npm fallback the detection had fallen through to.

The per-file `@vitest-environment node` docblock tag is NOT a rescue: `src/globals/vitest-setup.ts` needs
a DOM, so pinning `node` per file inside the jsdom project trades the silent pass for
`document is not defined`. The project split is the fix.

Both projects' `include` globs are narrow on purpose, so a new test file cannot be collected by the
wrong one by accident. `npm test` is a bare `vitest run`, which runs every project.

## The documented quick start runs in CI

`scripts/check-quick-start.ts` (2026-12-31) reads the first `typescript` block (`javascript` for Jest) under `## Quick start` in `README.md` and under `## Vitest` and `## Jest` in the Test Runner Setup guide, and runs each as the config of a clean project that has the packed tarball and the LATEST `obsidian`, `vitest`, `jest` and `jsdom` installed. The Vitest runs also run the example under `## Overriding exported variables` in the Importing Mocks guide as a test. So those headings are part of the check, and each block must stay the first of its language under its heading. A red run without a change here means a new runner release broke the documented config, which is what it is for.

It exists because this repo cannot see the failure itself. The `obsidian` package has `"main": ""`, and Vite resolves an import before a setup file's `vi.mock` can replace it, so a consumer importing a VALUE from `obsidian` needs `resolve.alias` (measured on `vitest` 1 to 5 with `vite` 5 to 8: every pair fails without it and passes with it). The Vitest tests here import only types from `obsidian`, `test:jest` has its own `moduleNameMapper` to `dist` and does not run in CI, and the plugins get the alias from `@mnaoumov/obsidian-dev-toolkit`, so the README said for months that the setup file was enough. The check installs the latest Jest only: Jest 29 needs `customExportConditions` as well (measured on 29.7.0), which the guide says in a note.
