# The documentation site

`docs/` holds an Astro + Starlight site (`docs/agents/`, the topic files of `AGENTS.md`, is no part of it), published to GitHub Pages at
<https://mnaoumov.dev/obsidian-test-mocks/> by `.github/workflows/build-pages.yml` (on a published
release, which re-dispatches itself on `main` because the `github-pages` environment refuses to deploy
from a tag). It has two halves:

- **Guides** — hand-written, in `docs/src/content/docs/guides/`. They are the README's overflow —
  the top-level `README.md` stays a concise overview + navigation, and everything longer lives here.
  This package is a library, not a plugin, so `docs/` is the correct destination (the demo-vault carve-out in
  the plugin README skeleton does not apply).
- **API reference** — GENERATED from this repo's own TSDoc by `@mnaoumov/typescript-dev-toolkit/docs-site` (ts-morph)
  into `docs/src/content/docs/api/`, plus `docs/src/generated-sidebar.json`. Both are gitignored; so are
  `docs/public/og` (per-page Open Graph cards rendered by satori + resvg) and `docs/dist`. Never hand-edit anything
  under `docs/src/content/docs/api`.

## The pipeline is the toolkit's

The site is the toolkit's `docs-site` export, as in `@mnaoumov/obsidian-lib` (2026-10-21). `scripts/docs-site-config.ts`
describes it once, and both `astro.config.ts` (`defineDocsSiteConfig`) and `scripts/docs-{build,dev,preview}.ts`
(`buildDocsSite` / `devDocsSite` / `previewDocsSite`) import it. The toolkit supplies the Astro config, the API page
components, the site title, the stylesheet, the route middleware, the Sätteri GitHub-alert and relative-link plugins,
the OG cards, and the link check that fails on a broken link or on a GitHub alert left as a plain blockquote. What
stays here is content: `docs/src/content/`, `docs/src/content.config.ts`, and the favicon.

This repo kept its own fork of the retired `obsidian-dev-utils` pipeline until then, because the toolkit had no
setting for where this package's surface differs. Toolkit 3.8.0 added them, and `scripts/docs-site-config.ts` passes:

1. **`importStatement`** — this package publishes BARREL entry points, so a namespace does not map to an import
   subpath. `obsidian/**` becomes a named import from `obsidian-test-mocks/obsidian`; `globals/**` is a side-effect
   import of `obsidian-test-mocks/setup`, because nothing there is imported by name. `src/obsidian-typings/` holds
   only the deprecated no-op setup entry points, which the generator skips.
2. **`memberRouteSegment`** — a mock-only member keeps the `-mock` route it always had (`create__` at
   `create-mock/`). The toolkit's own slug no longer collapses `create__` onto `create`, so this is about keeping
   published URLs, not about collisions.
3. **`excludedDirectories`** — `internal` and `jest`, on top of the toolkit's `@types`, `styles` and `test-helpers`.
4. **`externalTypeLinks`** — the CodeMirror, Moment and Turndown types this surface names, which the toolkit's
   generic table does not carry.
5. **`apiIndexIntro`** (toolkit 3.10.0) — the API index's opening prose, explaining the barrel arrangement in place of
   the generated intro.

**The favicon** (`docs/public/favicon.svg`, byte-identical copy in `docs/src/assets/favicon.svg`) is this package's
own mark: the Obsidian gem with a dashed copy of itself behind it (the mock) and a green check (the passing test). The
toolkit reads the `docs/public` copy as the site logo and the OG cards' mark; the `docs/src/assets` copy is the hero
image of `docs/src/content/docs/index.mdx`. Keep the two identical.

`docs/src/**/*.ts` is ignored by ESLint: those modules resolve `astro:content` through types Astro generates into the
gitignored `.astro/` at the REPO ROOT (the Astro project root is the root, whatever `srcDir` says), so linting them
before a build reports every Astro import as an unresolved `any`. The Astro build validates them instead. `docs/src/**` is
likewise out of markdownlint's scope (Starlight's frontmatter-driven conventions, plus the generated API markdown).

## `js-yaml` must stay on 4.x

The `js-yaml` override is pinned to `4.3.3`, the current `v4-legacy` release (recorded in `pinned-versions.json`). Astro and Starlight do
`import yaml from 'js-yaml'`, and js-yaml 5 is ESM-only with NO default export, so hoisting 5.x into
their subtree makes `astro build` die before it reads a single page. The update sweep will try to raise
it again — do not let it. Do not lower it either: `4.3.1` and every release below it sits inside
GHSA-2883-xcg3-v3hh (`maxTotalMergeKeys` does not limit CPU use for empty merge sources, `>=4.0.0
<4.3.2`), so `4.3.2` is the floor, and the major-4 line the ceiling. That is why `pinned-versions.json` now checks
the `v4-legacy` dist-tag rather than the range astro declares: an exact pin is invisible to the caret
sweep, so a backport landing on that tag is the only signal that this one has fallen behind.

## Testing

The docs pipeline is tested in `@mnaoumov/typescript-dev-toolkit`. Here, `npm run docs:build` is the check: it fails
on a broken link or an unrendered GitHub alert.
