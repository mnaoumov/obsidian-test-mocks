# AGENTS.md

## Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-test-mocks/issues/new/choose), not as blank issues.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-test-mocks/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the version you used and your operating system.

## Project Overview

`obsidian-test-mocks` is a standalone npm package providing comprehensive test mocks for the Obsidian plugin API. It publishes as a dual-format (ESM + CJS) package with seven entry points: `obsidian`, `setup`, `vitest-setup`, `jest-setup`, and the three deprecated no-ops `obsidian-typings/setup`, `obsidian-typings/vitest-setup`, and `obsidian-typings/jest-setup`.

## Topic Files: Read One Before the Work It Names

This file holds only what every edit here needs. The rest is in `docs/agents/`, which neither the documentation site nor the npm package includes. When a line below matches your work, read its file before you start. An `L<n>` in those files is a rule under [Key Design Decisions](#key-design-decisions).

1. **A file under `src/internal/`: adding one, moving one, or finding which one holds a behavior**: [internal-modules.md](docs/agents/internal-modules.md)
2. **`Vault`, `FileManager` (trashing, attachment paths), an adapter, `TFile` or `TFolder`, or `normalizePath`**: [vault.md](docs/agents/vault.md)
3. **`MetadataCache`: when a note is indexed, `setCache__`, the link graph, `getFirstLinkpathDest`, `iterateRefsForFile`; or `stripHeadingForLink`**: [metadata-cache.md](docs/agents/metadata-cache.md)
4. **Frontmatter: `getFrontMatterInfo`, a `parseFrontMatter*` function, `getAllTags`, frontmatter links, or a block that is not valid YAML**: [frontmatter.md](docs/agents/frontmatter.md)
5. **`src/internal/markdown-parser/`: positions, line breaks, sections, headings, callouts, definitions, footnotes, block ids**: [markdown-blocks.md](docs/agents/markdown-blocks.md)
6. **`src/internal/markdown-parser/`: `listItems`, their parents, positions and nesting, and what hides an item**: [markdown-lists.md](docs/agents/markdown-lists.md)
7. **`Workspace`, `WorkspaceLeaf`, a split, a tab group or a sidebar: opening, activating, detaching, iterating, the saved layout, the tab header**: [workspace.md](docs/agents/workspace.md)
8. **`View` and its subclasses, `setViewState`, `openFile`, `App.viewRegistry`, or a view type nothing registered**: [views.md](docs/agents/views.md)
9. **`MarkdownView`, `MarkdownEditView`, `Editor`, `Editor.cm` or `Editor.exec`**: [markdown-view-and-editor.md](docs/agents/markdown-view-and-editor.md)
10. **`SettingTab`, `Setting`, a `*Component` class, declarative setting definitions, or `setTooltip`**: [settings-and-components.md](docs/agents/settings-and-components.md)
11. **`Menu`, `MenuItem`, `Modal`, `SuggestModal` or `Notice`**: [menus-modals-and-notices.md](docs/agents/menus-modals-and-notices.md)
12. **`Platform` or `Keymap`**: [platform-and-keymap.md](docs/agents/platform-and-keymap.md)
13. **`src/globals/`: `el.doc`, `el.win`, or another member Obsidian adds to the DOM**: [dom-globals.md](docs/agents/dom-globals.md)
14. **`App.plugins`, `App.commands` or `App.internalPlugins`**: [plugins.md](docs/agents/plugins.md)
15. **A Bases class: a `*Value`, `RenderContext`, or `App.fixFileLinks`. The unset defaults of `BasesViewConfig` are in the settings file above**: [bases.md](docs/agents/bases.md)
16. **A new `obsidian` or `obsidian-typings` version, or what an earlier one changed (`FileManager.createNewNote`, `TExternalFile`, `onHistoryBack`)**: [obsidian-releases.md](docs/agents/obsidian-releases.md)
17. **A test that mocks a Node builtin or runs outside `src/`, `scripts/vitest-config.ts`, a test timeout, or a red `check:quick-start`. Also the `Quick start` in `README.md` and the config examples of the Test Runner Setup and Importing Mocks guides, which that check runs**: [testing.md](docs/agents/testing.md)
18. **`scripts/eslint-config.ts`, an inline disable, a lint failure whose reason is not plain, or a script in `scripts/`**: [linting.md](docs/agents/linting.md)
19. **A release, `scripts/version.ts`, or a publish that failed**: [releasing.md](docs/agents/releasing.md)
20. **`docs/`, `scripts/docs-*.ts`, `astro.config.ts`, or an update of `js-yaml`**: [docs-site.md](docs/agents/docs-site.md)

**New text goes into a topic file, never here.** What a mock does and why goes into the file of its class. A new topic gets a line above in the same commit. AI coding tools load this whole file into every session, so it stays under 40000 characters.

## Rules That Hold in Every Edit

The reasons are in the topic file each rule links.

1. **A mock answer that looks wrong is often Obsidian's own.** Much of the package is ported from Obsidian's `app.js` and `worker.js`, quirks included. Read the topic file of the class before you "correct" one, and take a new behavior from the shipped bundle: the declarations alone do not show it.
2. **A change of what a mock answers changes its topic file in the same commit.**
3. A test outside `src/` belongs under `scripts/`, in the `node` Vitest project: no project collects one from another folder. Under `jsdom`, `vi.mock('node:fs')` without a factory does nothing and reports nothing ([testing.md](docs/agents/testing.md)).
4. In non-test `src/` files, every exported function, class, interface, type alias and enum, and every non-private method and property of an exported class, has a real TSDoc description, and every file has an `@file` overview ([linting.md](docs/agents/linting.md)).
5. Our own code says "no value" with `null`, never with `undefined` in a return type. A signature that mirrors Obsidian's keeps `undefined` under an inline disable ([linting.md](docs/agents/linting.md)).
6. A binding named like a keyword or a built-in type takes a `$` prefix (`$function`, `$string`), never a trailing underscore ([linting.md](docs/agents/linting.md)).
7. `src/` imports neither `@mnaoumov/typescript-dev-toolkit` nor `@mnaoumov/typescript-lib`, so the published package has no runtime dependency on them. `scripts/` uses both ([linting.md](docs/agents/linting.md)).
8. `js-yaml` stays on 4.x, whatever a dependency update offers ([docs-site.md](docs/agents/docs-site.md)), and `eslint-plugin-unicorn` takes a new major only when the toolkit does ([linting.md](docs/agents/linting.md)).
9. Nothing under `docs/src/content/docs/api` is edited by hand: it is generated from the TSDoc in `src/` ([docs-site.md](docs/agents/docs-site.md)).

## Commands

- `npm test` — run tests (Vitest)
- `npm run test:coverage` — run tests with v8 coverage
- `npm run test:watch` — watch mode
- `npm run lint` — run ESLint
- `npm run lint:fix` — auto-fix lint issues
- `npm run format` — format with dprint
- `npm run format:check` — check formatting
- `npm run lint:md` — lint markdown files
- `npm run lint:md:fix` — auto-fix markdown lint issues
- `npm run spellcheck` — spell check with cspell
- `npm run check:dependencies` — fail on an `npm audit` advisory or an `npm ci` warning (blocked install scripts, peer overrides); the release preflight runs it first, and a deliberate exception goes in `dependency-check-exceptions.json` with a reason and an expiry
- `npm run check:quick-start` - install the packed build in a clean project and run a plugin-shaped suite under the Vitest and Jest configs the docs show; needs `npm run build` first. See [The documented quick start](docs/agents/testing.md#the-documented-quick-start-runs-in-ci)
- `npm run build` — full build pipeline
- `npm run build:compile` — TypeScript type-check only
- `npm run release <major|minor|patch|...|x.y.z>` — cut a release (`scripts/version.ts`); see [releasing.md](docs/agents/releasing.md)
- `npm run docs:build` — generate the API reference + OG images, build the Astro site, then link-check it
- `npm run docs:dev` — regenerate the API reference, then run the Astro dev server
- `npm run docs:preview` — serve the already-built `docs/dist`

`.github/workflows/ci.yml` runs the static checks, the build, `check:quick-start`, `test:coverage` and `docs:build` on every push to `main` and every pull request.

## Architecture

### Directory Structure

- `src/obsidian/` — mocks for every class/function in `obsidian.d.ts`
- `src/obsidian-typings/` — deprecated no-op setup entry points, kept for one major so the ~30 consumer repos that name them in a Vitest/Jest config do not fail at runner startup. The bridge layer they used to install is gone: the mocks carry Obsidian's real internal names themselves (L4).
- `src/globals/` — prototype extensions Obsidian adds to DOM/JS builtins (HTMLElement, Document, Array, String, etc.)
- `src/internal/` — shared implementation details NOT exported from the package
- `docs/` — the Astro + Starlight documentation site (`docs/src` is its `srcDir`; `docs/dist` the build
  output; `docs/public` its static assets; `docs/agents` the topic files of this file, no part of the site). See [docs-site.md](docs/agents/docs-site.md).
- `scripts/docs-site-config.ts` — the documentation site's configuration for `@mnaoumov/typescript-dev-toolkit/docs-site`

### Key Design Decisions

L1. **Only expose what Obsidian actually has.** The package must mock exactly the public API — no extra classes, no internal helpers in the public surface. Anything Obsidian does not have belongs in `src/internal/`. "What Obsidian has" is `obsidian.d.ts` PLUS the internals `obsidian-typings` declares: a member such as `Menu.items` is real, merely undeclared publicly, so a mock may implement it (see L4). Only the package's EXPORTED classes stay strictly `obsidian.d.ts`-bound — an `obsidian-typings` type with no `obsidian.d.ts` counterpart (`Plugins`, `Commands`) never becomes a `src/obsidian/` export. It may still be implemented in `src/internal/`, which is exactly what L7 already does for the `DataAdapter` interface: `Plugins` lives in `src/internal/plugins.ts` and `App.plugins` points at it. That placement is invisible to the public surface yet fully typed for consumers, because `src/internal/` is emitted into `dist` and referenced by relative path from the public declarations (`FileSystemAdapter.d.mts` already imports `InMemoryAdapter` that way).

L2. **Meaningful implementations first.** Mocks should have real in-memory behavior (state tracking, callback invocation, data storage). Only use `noop()` (sync) or `await noopAsync()` (async) from `src/internal/noop.ts` for methods whose bodies would otherwise be completely empty (pure UI operations with no meaningful implementation, e.g., rendering, focus). If a method already has any logic in its body, do not add `noop()` or `await noopAsync()` — they are only for otherwise-empty methods.

L3. **No `obsidian-typings` imports in `src/`.** The `obsidian-typings` package uses `declare module 'obsidian'` augmentation which activates globally on import. To avoid side effects, all needed type shapes are inlined in `src/internal/types.ts`. It is a **devDependency only**, so the no-runtime-dependency guarantee holds. The one place that reads it is `scripts/helpers/obsidian-typings-surface.ts`, which builds its **own** throwaway `Program` for the conformance tests — the augmentation is visible inside that program and nowhere else, which is precisely why it does not violate this rule.

A shape inlined in `src/internal/types.ts` is **not** retired by `obsidian-typings` declaring it. That is the case L3 exists for, not a workaround waiting on a typings release: `src/` type-checks against `obsidian.d.ts` alone, so a member living only in the `declare module 'obsidian'` augmentation is invisible there however it is published. Measured on 2026-09-18 — `obsidian-typings` gained `ViewStateResult.close`, `layout` and `done`, and swapping `ViewStateResultInternal` for the real `ViewStateResult` still fails `build:compile` with nine `TS2339` / `TS2353` errors across `FileView.ts`, `WorkspaceLeaf.ts` and `FileView.test.ts`. What a typings release *can* retire is a shape the mocks model with **no** declaration behind it at all; the inline itself stays.

L4. **`__` suffix for members that do not exist in Obsidian AT ALL.** Any public member (field, method, static) Obsidian itself does not have must end with `__` to signal it is mock-only: factory methods (`create__()`), type bridges (`asOriginalType__()`), test helpers (`simulateClick__()`), and mock-only tracking fields (`cache__`, `menuItems__`).

The test is **"does Obsidian have this?"**, not "is it in `obsidian.d.ts`?". A member `obsidian-typings` declares — `Menu.items`, `Modal.bgEl`, `Vault.getConfig`, `Component._loaded` — is a real Obsidian internal that the public typings merely omit, so it takes its **real name with no suffix**. Marking it `__` would assert something false, and it is what forced the old `src/obsidian-typings/` bridge layer to exist at all: the bridges did nothing but map `items__` back to `items`. Implement the member under its real name and there is nothing left to bridge.

A member is implemented only when the mock can back it with real behavior or real state (L2). Everything else `obsidian-typings` declares stays unmocked and throws through the strict proxy — see `src/obsidian/obsidian-typings-conformance.test.ts`, which requires every augmented member to be either implemented or listed in `scripts/obsidian-typings-unimplemented.json`. Regenerate that inventory (and the guide's table) with `npm run build:generate:typings-surface`; it is deliberately NOT part of `npm run build`, because auto-regenerating would silently absorb exactly the drift the test exists to catch.

L5. **`create__()` factory pattern.** All mock classes have a static `create__()` factory method, regardless of whether the constructor is public in `obsidian.d.ts`. For classes with non-public constructors, the actual constructor is `protected`. This ensures all instance creation is spyable via `vi.spyOn(ClassName, 'create__')`. Internal code must always use `create__()` instead of `new` (except inside `create__()` itself). `super()` calls in subclass constructors are the only acceptable direct constructor invocations. When a subclass `create__()` has an incompatible signature with the base class, use `create2__()`, `create3__()`, etc. to avoid TypeScript static-side conflicts. Do NOT use `override` on `create__()` — use numbered variants instead.

L6. **`castTo<T>()` for type bridging** (intentionally allows `as unknown as T` casts). When mock types need to satisfy obsidian's type system (e.g., `EventRef.e` expects `obsidian.Events`), use `castTo<ObsidianType>(this)` from `src/internal/castTo.ts`. Every mock class exposes `asOriginalType__()` (instance method, mock → real type) and `fromOriginalType__()` (static method, real → mock type). The import alias convention is `XxxOriginal` (e.g., `import type { App as AppOriginal } from 'obsidian'`). When a subclass `fromOriginalType__()` has an incompatible static signature with the base class (e.g., generic → non-generic), use numbered variants (`fromOriginalType2__()`, `fromOriginalType3__()`, etc.) following the same convention as L5.

L7. **`DataAdapter` is an interface.** In `obsidian.d.ts`, `DataAdapter` is an interface, not a class. `FileSystemAdapter` and `CapacitorAdapter` implement it. The shared in-memory filesystem lives in `src/internal/in-memory-adapter.ts`.

L8. **Fields that shadow obsidian-typings.** When `obsidian-typings` declares a field as public (e.g. `Events._`, `Component._loaded`) but `obsidian.d.ts` does not, the mock implements it **public, under that exact name** — leading underscore included — per L4, and uses `castTo` where needed for type compatibility. Keep such a field private only when nothing outside the class needs it and no consumer reads it through the `obsidian-typings` types; a private field is then an implementation detail rather than a mocked member, and does not count as implementing it. `scripts/helpers/obsidian-typings-surface.ts` enforces that half (2026-12-24): it skips `private` and `protected` mock members, so a member declared by `obsidian-typings` and kept non-public lands in the unimplemented inventory and turns `obsidian-typings-conformance.test.ts` red.

L9. **`strictProxy` constructors with `constructor__()` hooks.** Every mock class (including abstract classes) must use `strictProxy(this)` in its constructor and provide a spyable `constructorN__()` method. The pattern is: `constructor(args) { /* init */ const self = strictProxy(this); self.constructorN__(args); return self; }` with a corresponding `public constructorN__(_args): void { noop(); }`. The `strictProxy()` call prevents access to unmocked properties. The `constructorN__()` method enables spying on construction via `vi.spyOn(Class.prototype, 'constructorN__')`. Numbering follows inheritance depth: a root class uses `constructor__()`, its child uses `constructor2__()`, grandchild `constructor3__()`, etc. — each class in the chain gets the next available number.

L10. **Never `override` a `__` method — always use numbered variants.** Any mock-only method ending with `__` must never use the `override` keyword. Instead, each subclass increments the numeric suffix: `methodName__()` → `methodName2__()` → `methodName3__()`, etc. This applies to all `__` methods: `create__`, `constructor__`, `asOriginalType__`, `fromOriginalType__`, and any future mock-only methods. The inherited base method remains callable at any level, returning the parent type.

L11. **Track every new `obsidian` release.** Whenever a new `obsidian` package is published, update this project so the mocks fully match the latest `obsidian.d.ts` public API — add mocks for newly introduced classes/functions/members, update changed signatures, and remove anything dropped from the public API. The mock surface must stay an exact, current reflection of `obsidian.d.ts` (consistent with L1 and L4): nothing in `obsidian.d.ts` may be left unmocked, and no mock-only addition may masquerade as public API (mock-only members keep the `__` suffix). Bump the `obsidian` devDependency/peerDependency range to cover the new version as part of the same change.

## TypeScript

- Extends `@tsconfig/strictest`
- Target: es2022, Module: node16

### Type Validation (manual `skipLibCheck` wrapper)

`tsconfig.json` sets `skipLibCheck: true`. This is a deliberate exception to the usual "never weaken `@tsconfig/strictest`" stance: it lets `tsc` type-check our `.ts` files without failing on broken upstream `.d.ts` files we do not control (e.g. a given version's `@vitest/runner` declarations, which ship optional properties that violate `exactOptionalPropertyTypes`). This replaces the old `patch-package` workaround — there is no longer a `patches/` directory or a `postinstall` hook.

The declarations we author are still fully validated. `scripts/build-compile.ts` (run by `build:compile`) calls `buildCompileTypeScript()` from `@mnaoumov/typescript-dev-toolkit/build`, which does two passes on TypeScript 7:

1. `tsc --build --force` — the normal compile, with `skipLibCheck: true`.
2. An in-memory re-check with `skipLibCheck: false`, reporting **only** diagnostics whose source file is under the project root and outside `node_modules`. It prints `Ignored N diagnostic(s) outside the validated set.` — when upstream is fixed and `N` reaches `0`, the workaround is no longer doing anything and `skipLibCheck` can go back to `false`.

The toolkit installs TypeScript 7 as `@typescript/native`, while the `typescript` package stays on 6 for ESLint. Both declare a `tsc` command, so a script runs the compiler with `resolveNativeTscCommand()` from `@mnaoumov/typescript-dev-toolkit/native-typescript`, as `scripts/build-types.ts` does for the published declarations.

## Testing

- The project aims for 100% test coverage.
- Test files are co-located with source files: `src/obsidian/App.test.ts` tests `src/obsidian/App.ts`.
- Vitest with explicit imports (globals: false) — always import `describe`, `it`, `expect`, etc. from `'vitest'`
- Coverage provider: v8

## Code Conventions

- Mock files in `src/obsidian/` use PascalCase to match the original obsidian class/function names (e.g., `App.ts`, `Vault.ts`). All other files (`src/internal/`, `scripts/`) follow the global kebab-case convention. Exception: `src/internal/castTo.ts` is camelCase to mirror its exported `castTo()` function.
- `unicorn/filename-case` enforces the above, accepting all three cases (`camelCase`, `kebabCase`, `pascalCase`) because the name is dictated by the API being mocked. `sanitizeHTMLToDom.ts` is listed in the rule's `ignore` — no case can express its embedded acronym, and the file mirrors Obsidian's spelling exactly.
